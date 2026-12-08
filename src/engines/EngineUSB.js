/**
 * ============================================================================
 * MOTOR 1: CÁMARAS USB / UVC / HARDWARE LOCAL & CAPTURA DE PANTALLA
 * ============================================================================
 * Maneja de forma 100% aislada:
 * - Cámaras web UVC, capturadoras HDMI a USB (Cam Link, etc.)
 * - Captura de pantalla de escritorio (Electron / Desktop Capturer)
 * - Cola secuencial estricta para evitar bloqueos del driver DirectShow de Windows
 * - Presupuesto de bus USB (escalonamiento inteligente 1080p / 720p)
 * - Detección y readquisición de hardware sin afectar jamás a WiFi o WebRTC
 * ============================================================================
 */

import { logger } from '../utils/logger.js';
import { decideUsbOpenTier, nextUsbTierDown, usbTierConstraints } from '../utils/usbBudget.mjs';
import { decisionCompuertaMotor, errorRanuraOcupada } from '../utils/slotGuard.mjs';
import { getVideoTrackInfo, getVideoTrackResolution } from '../utils/videoStream.js';

export class EngineUSB {
  constructor() {
    this.name = 'EngineUSB';
    // Mapa de slots asignados: slotIdx -> { stream, deviceId, label, type: 'usb'|'screen', meta }
    this.activeStreams = new Map();
    // Cola secuencial de apertura UVC
    this.usbOpenQueue = Promise.resolve();
    // Conjunto de identificadores de apertura en vuelo (anti-double-click)
    this.inFlightOpens = new Set();
    // Suscriptores a eventos de hardware
    this.listeners = new Map();

    this._bindDeviceChange();
  }

  // --------------------------------------------------------------------------
  // Eventos internos
  // --------------------------------------------------------------------------
  on(event, callback) {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event).add(callback);
    return () => this.listeners.get(event)?.delete(callback);
  }

  emit(event, data) {
    const callbacks = this.listeners.get(event);
    if (callbacks) {
      callbacks.forEach(cb => {
        try { cb(data); } catch (e) { logger.error('[EngineUSB] Error en callback:', e); }
      });
    }
  }

  _bindDeviceChange() {
    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.addEventListener) {
      let debounceTimer = null;
      navigator.mediaDevices.addEventListener('devicechange', async () => {
        if (debounceTimer) clearTimeout(debounceTimer);
        debounceTimer = setTimeout(async () => {
          logger.log('[EngineUSB] Cambio de hardware USB detectado (devicechange)');
          try {
            const devices = await this.enumerateDevices();
            this.emit('devices-changed', devices);
          } catch (e) {
            logger.warn('[EngineUSB] Error enumerando tras devicechange:', e);
          }
        }, 600);
      });
    }
  }

  // --------------------------------------------------------------------------
  // Encolado secuencial de hardware
  // --------------------------------------------------------------------------
  enqueue(task) {
    const run = this.usbOpenQueue.then(task, task);
    this.usbOpenQueue = run.then(() => {}, () => {});
    return run;
  }

  // --------------------------------------------------------------------------
  // Enumeración de dispositivos
  // --------------------------------------------------------------------------
  async enumerateDevices() {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
      return [];
    }
    try {
      const allDevs = await navigator.mediaDevices.enumerateDevices();
      return allDevs.filter(d => d.kind === 'videoinput');
    } catch (err) {
      logger.error('[EngineUSB] Error enumerando dispositivos:', err);
      return [];
    }
  }

  // --------------------------------------------------------------------------
  // getUserMedia con timeout protegido
  // --------------------------------------------------------------------------
  getUserMediaWithTimeout(constraints, timeoutMs = 6000) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error('TIMEOUT_EXCEEDED'));
        }
      }, timeoutMs);

      navigator.mediaDevices.getUserMedia(constraints)
        .then((stream) => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            resolve(stream);
          } else {
            try { stream.getTracks().forEach(t => t.stop()); } catch {}
          }
        })
        .catch((err) => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            reject(err);
          }
        });
    });
  }

  // --------------------------------------------------------------------------
  // Apertura probada de hardware UVC con escalonamiento de bus
  // --------------------------------------------------------------------------
  async openProvenStream(deviceId, tier = '1080p', { strict = false } = {}) {
    const constraintsFor = (t) => {
      const c = t ? usbTierConstraints(t, { strict }) : null;
      return {
        video: deviceId
          ? { deviceId: { exact: deviceId }, ...(c || {}) }
          : (c || true),
        audio: false,
      };
    };

    try {
      return await this.getUserMediaWithTimeout(constraintsFor(tier), 6000);
    } catch (err) {
      if (err?.name !== 'OverconstrainedError') throw err;
      try {
        const lowerTier = nextUsbTierDown(tier);
        return await this.getUserMediaWithTimeout(constraintsFor(lowerTier), 6000);
      } catch (err2) {
        if (err2?.name !== 'OverconstrainedError') throw err2;
        // Fallback nativo
        return await this.getUserMediaWithTimeout({
          video: deviceId ? { deviceId: { exact: deviceId } } : true,
          audio: false,
        }, 6000);
      }
    }
  }

  // --------------------------------------------------------------------------
  // Adquisición de stream USB para una ranura
  // --------------------------------------------------------------------------
  async acquireStream(slot, { deviceId, label, requestedProfile = '1080p', activeSlotsMap = {} }) {
    return this.enqueue(async () => {
      // 1. Si la ranura ya tiene este mismo deviceId activo, mantenerlo
      const current = this.activeStreams.get(slot);
      const activeTrack = current?.stream?.getVideoTracks()?.[0];
      const activeDevId = activeTrack?.getSettings?.()?.deviceId;

      if (activeTrack && activeTrack.readyState === 'live' && (activeDevId === deviceId || !deviceId)) {
        return { stream: current.stream, meta: current.meta, reused: true };
      }

      // 2. Comprobar que no reemplace una cámara viva sin desconexión previa
      if (activeTrack && activeTrack.readyState === 'live' && activeDevId !== deviceId) {
        throw new Error(`CAM ${slot + 1} ya está en uso. Desconéctala primero o selecciona una ranura libre.`);
      }

      // 3. Comprobar que el deviceId físico no esté ya asignado a otra ranura activa
      for (const [otherSlot, entry] of this.activeStreams.entries()) {
        if (otherSlot !== slot && entry?.deviceId === deviceId) {
          const track = entry.stream?.getVideoTracks()?.[0];
          if (track && track.readyState === 'live') {
            throw new Error(`Esta cámara ya está conectada en CAM ${otherSlot + 1}. Desconéctala antes de moverla.`);
          }
        }
      }

      // 4. Guardia anti-vuelo
      const flightKey = deviceId || `slot-${slot}`;
      if (this.inFlightOpens.has(flightKey)) {
        throw new Error('Esa cámara ya se está conectando. Espera a que termine el intento anterior.');
      }
      this.inFlightOpens.add(flightKey);

      let stream = null;
      let lastError = null;

      // 5. Presupuesto de bus USB
      const liveFormats = [];
      for (const [sKey, entry] of this.activeStreams.entries()) {
        if (sKey !== slot && entry?.stream?.getVideoTracks()?.length) {
          const st = entry.stream.getVideoTracks()[0]?.getSettings?.() || {};
          liveFormats.push({ width: st.width || 0, height: st.height || 0 });
        }
      }
      const openTier = decideUsbOpenTier(liveFormats, slot === 0 ? requestedProfile : '1080p');

      try {
        // Estricto SOLO en la principal: su escalón viene del perfil
        // que el usuario seleccionó (regla de Luis, 2026-12-08). El
        // resto abre con ideal y entrega lo que la cámara puede.
        stream = await this.openProvenStream(deviceId, openTier, { strict: slot === 0 });
      } catch (err) {
        lastError = err;
      } finally {
        this.inFlightOpens.delete(flightKey);
      }

      if (!stream) {
        const errName = lastError?.name || '';
        const errMsg = lastError?.message || '';
        logger.error('[EngineUSB] Error abriendo hardware USB:', errName, errMsg);

        if (errName === 'NotReadableError' || errMsg.includes('Device in use') || errMsg.includes('could not start')) {
          throw new Error(`La cámara "${label || 'USB'}" está bloqueada o en uso por otra ventana en tu PC (ej. Zoom, Teams, Cámara de Windows). Ciérrala en esa ventana para que PodcastStudio pueda tomarla.`);
        }
        if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
          throw new Error(`Permiso denegado para la cámara "${label || 'USB'}". Revisa la privacidad de cámaras en Windows.`);
        }
        if (errName === 'OverconstrainedError') {
          throw new Error(`La cámara "${label || 'USB'}" no soporta los formatos solicitados.`);
        }
        throw new Error(`No se pudo abrir la cámara "${label || 'USB'}". Verifica que no esté abierta en otra aplicación o vuelve a conectar el cable.`);
      }

      // 6. Optimización de latencia en pista
      const vTrack = stream.getVideoTracks()[0];
      if (vTrack && 'contentHint' in vTrack) {
        vTrack.contentHint = 'motion';
      }

      const videoInfo = getVideoTrackInfo(stream);
      const resolution = getVideoTrackResolution(stream);
      const meta = {
        deviceId,
        resolution,
        videoInfo,
        label: label || 'Cámara USB',
        type: 'usb',
        openTier,
      };

      this.activeStreams.set(slot, { stream, deviceId, label, type: 'usb', meta });

      // Escuchar desconexión física de la pista (cable extraído)
      if (vTrack) {
        vTrack.onended = () => {
          logger.warn(`[EngineUSB] Pista USB de ranura ${slot + 1} finalizó inesperadamente (cable desconectado)`);
          this.emit('stream-disconnected', { slot, deviceId, type: 'usb' });
        };
      }

      this.emit('stream-connected', { slot, stream, meta });
      return { stream, meta, reused: false };
    });
  }

  // --------------------------------------------------------------------------
  // Captura de pantalla de escritorio (Ventana / Pantalla de PC)
  // --------------------------------------------------------------------------
  async acquireScreenStream(slot, { sourceId, label = 'Ventana PC' }) {
    // Compuerta (Fase 2): la captura de pantalla no pasaba por ninguna
    // guarda y sobrescribía la ranura. Si hay señal viva de otra fuente,
    // se rechaza; la misma fuente (mismo sourceId) puede re-adquirirse.
    const previa = this.activeStreams.get(slot);
    if (previa) {
      const decision = decisionCompuertaMotor(
        { stream: previa.stream, identidad: previa.deviceId || null },
        { stream: null, identidad: sourceId || null },
      );
      if (decision === 'ocupada') throw errorRanuraOcupada(slot);
    }
    let stream;
    try {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            mandatory: {
              chromeMediaSource: 'desktop',
              chromeMediaSourceId: sourceId,
              minWidth: 1280,
              maxWidth: 1920,
              minHeight: 720,
              maxHeight: 1080
            }
          }
        });
      } catch (err) {
        // Fallback moderno
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            deviceId: { exact: sourceId },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
            frameRate: { ideal: 30 }
          }
        });
      }
    } catch (err) {
      logger.error('[EngineUSB/Screen] Error adquiriendo pantalla:', err);
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        throw new Error('Permiso denegado para captura de pantalla. Autoriza en la configuración del navegador.');
      }
      if (err.name === 'NotFoundError') {
        throw new Error('Fuente de pantalla no encontrada. Vuelve a seleccionar la ventana.');
      }
      throw err;
    }

    const meta = {
      deviceId: sourceId,
      label,
      type: 'screen',
      resolution: getVideoTrackResolution(stream),
    };

    this.activeStreams.set(slot, { stream, deviceId: sourceId, label, type: 'screen', meta });

    const track = stream.getVideoTracks()[0];
    if (track) {
      track.onended = () => {
        logger.log(`[EngineUSB/Screen] Captura finalizada por el usuario en slot ${slot + 1}`);
        this.emit('stream-disconnected', { slot, deviceId: sourceId, type: 'screen' });
      };
    }

    this.emit('stream-connected', { slot, stream, meta });
    return { stream, meta };
  }

  // --------------------------------------------------------------------------
  // Liberación segura de una ranura
  // --------------------------------------------------------------------------
  releaseStream(slot) {
    const entry = this.activeStreams.get(slot);
    if (!entry) return;

    try {
      if (entry.stream) {
        entry.stream.getTracks().forEach(t => {
          try { t.stop(); } catch {}
        });
      }
    } catch (e) {
      logger.warn(`[EngineUSB] Error deteniendo tracks de slot ${slot}:`, e);
    }

    this.activeStreams.delete(slot);
    this.emit('stream-released', { slot, deviceId: entry.deviceId });
  }

  getSlotStream(slot) {
    return this.activeStreams.get(slot)?.stream || null;
  }

  getSlotMeta(slot) {
    return this.activeStreams.get(slot)?.meta || null;
  }

  isDeviceInUse(deviceId) {
    for (const [, entry] of this.activeStreams.entries()) {
      if (entry.deviceId === deviceId) {
        const tr = entry.stream?.getVideoTracks()?.[0];
        if (tr && tr.readyState === 'live') return true;
      }
    }
    return false;
  }
}

// Instancia singleton para el motor de hardware USB
export const engineUSB = new EngineUSB();
