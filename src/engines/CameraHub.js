/**
 * ============================================================================
 * CONMUTADOR CENTRAL: CameraHub.js (Virtual Patchbay & Router)
 * ============================================================================
 * Orquesta la convergencia limpia y en paralelo de los 3 motores independientes:
 * - Motor 1 (EngineUSB): Hardware USB / UVC / Capturadoras / Pantallas
 * - Motor 2 (EngineNetworkIP): Cámaras WiFi / RTSP / ONVIF / IP
 * - Motor 3 (EngineWebRTC): Celulares remotos / QR / Cloud / P2P
 *
 * Principio de Aislamiento y Blindaje:
 * - Cada ranura (CAM 1 a CAM 12) tiene un único dueño de motor en cada momento.
 * - Conectar o desconectar una cámara en cualquier motor NO afecta en nada a los otros.
 * - El Switcher, Canvas 60fps, Grabación (FFmpeg) y Transmisión en vivo consumen
 *   únicamente de CameraHub, garantizando CERO caída de frames.
 * ============================================================================
 */

import { logger } from '../utils/logger.js';
import { engineUSB } from './EngineUSB.js';
import { engineNetworkIP } from './EngineNetworkIP.js';
import { engineWebRTC } from './EngineWebRTC.js';
import { decisionCompuertaMotor, errorRanuraOcupada } from '../utils/slotGuard.mjs';

export const MAX_SLOTS = 12;

export class CameraHub {
  constructor() {
    this.slots = new Map(); // slotIdx (0..11) -> { slot, engineType, stream, meta, status }
    this.subscribers = new Set();

    // Inicializar slots vacíos
    for (let i = 0; i < MAX_SLOTS; i++) {
      this.slots.set(i, {
        slot: i,
        engineType: null,
        stream: null,
        meta: null,
        status: 'empty',
      });
    }

    // Vincular eventos de los 3 motores de forma no invasiva
    this._bindEngineEvents();
  }

  _bindEngineEvents() {
    // Motor 1: USB
    engineUSB.on('stream-connected', ({ slot, stream, meta }) => {
      this._updateSlot(slot, 'usb', stream, meta, 'active');
    });
    engineUSB.on('stream-disconnected', ({ slot }) => {
      if (this.getEngineType(slot) === 'usb' || this.getEngineType(slot) === 'screen') {
        this.disconnectSlot(slot);
      }
    });

    // Motor 2: WiFi / IP
    engineNetworkIP.on('stream-connected', ({ slot, stream, meta }) => {
      this._updateSlot(slot, 'wifi', stream, meta, 'active');
    });
    engineNetworkIP.on('stream-disconnected', ({ slot }) => {
      if (this.getEngineType(slot) === 'wifi') {
        this.disconnectSlot(slot);
      }
    });

    // Motor 3: WebRTC / Celulares
    engineWebRTC.on('stream-connected', ({ slot, stream, meta }) => {
      this._updateSlot(slot, 'remote', stream, meta, 'active');
    });
    engineWebRTC.on('guest-disconnected', ({ slot }) => {
      if (this.getEngineType(slot) === 'remote') {
        this.disconnectSlot(slot);
      }
    });
  }

  _updateSlot(slot, engineType, stream, meta, status = 'active') {
    if (slot < 0 || slot >= MAX_SLOTS) return;
    // Compuerta de la capa de motores (Fase 2): ni un evento de motor
    // puede sobrescribir una ranura con señal viva de OTRA fuente. La
    // misma fuente (mismo stream o misma identidad) sí se actualiza.
    if (stream && status === 'active') {
      const actual = this.slots.get(slot);
      const decision = decisionCompuertaMotor(
        actual ? { stream: actual.stream, identidad: actual.meta?.deviceId || actual.meta?.url || actual.meta?.id || null } : null,
        { stream, identidad: meta?.deviceId || meta?.url || meta?.id || null },
      );
      if (decision === 'ocupada') {
        logger.error(`[CameraHub] Escritura rechazada: CAM ${slot + 1} está ocupada por otra fuente viva.`);
        return;
      }
    }
    this.slots.set(slot, {
      slot,
      engineType,
      stream,
      meta,
      status,
      updatedAt: Date.now(),
    });
    this.notify();
  }

  registerSlot(slot, engineType, stream, meta) {
    this._updateSlot(slot, engineType, stream, meta, 'active');
  }

  subscribe(callback) {
    this.subscribers.add(callback);
    return () => this.subscribers.delete(callback);
  }

  notify() {
    const snapshot = this.getSnapshot();
    this.subscribers.forEach(cb => {
      try { cb(snapshot); } catch (e) { logger.error('[CameraHub] Error en suscriptor:', e); }
    });
  }

  getSnapshot() {
    const streams = {};
    const meta = {};
    for (const [slot, entry] of this.slots.entries()) {
      if (entry.stream) streams[slot] = entry.stream;
      if (entry.meta) meta[slot] = entry.meta;
    }
    return { streams, meta, slots: Array.from(this.slots.values()) };
  }

  // --------------------------------------------------------------------------
  // Consultas de slots
  // --------------------------------------------------------------------------
  getSlotStream(slot) {
    const entry = this.slots.get(slot);
    if (!entry || !entry.stream) return null;
    const tracks = entry.stream.getVideoTracks ? entry.stream.getVideoTracks() : [];
    if (tracks.length === 0 || tracks.every(t => t.readyState === 'ended')) {
      return null;
    }
    return entry.stream;
  }

  getCamStream(camId) {
    // camId 1..12 -> slot 0..11
    return this.getSlotStream(camId - 1);
  }

  getAllStreams() {
    const res = {};
    for (const [slot, entry] of this.slots.entries()) {
      if (entry.stream) {
        res[slot] = entry.stream;
      }
    }
    return res;
  }

  getSlotMeta(slot) {
    return this.slots.get(slot)?.meta || null;
  }

  getAllMeta() {
    const res = {};
    for (const [slot, entry] of this.slots.entries()) {
      if (entry.meta) {
        res[slot] = entry.meta;
      }
    }
    return res;
  }

  getEngineType(slot) {
    return this.slots.get(slot)?.engineType || null;
  }

  isSlotOccupied(slot) {
    const entry = this.slots.get(slot);
    if (!entry) return false;
    return Boolean(entry.stream && entry.status === 'active');
  }

  findAvailableSlot(preferredSlot = 0, slotsCount = 4) {
    // Si la preferida está libre, concederla
    if (!this.isSlotOccupied(preferredSlot)) {
      return preferredSlot;
    }
    // Buscar la primera ranura libre dentro de las ranuras visibles
    for (let i = 0; i < slotsCount; i++) {
      if (!this.isSlotOccupied(i)) {
        return i;
      }
    }
    // Si todas están ocupadas y hay espacio hasta 12, dar la siguiente libre
    for (let i = slotsCount; i < MAX_SLOTS; i++) {
      if (!this.isSlotOccupied(i)) {
        return i;
      }
    }
    return null;
  }

  // --------------------------------------------------------------------------
  // Conexión arbitrária delegada al motor correspondiente
  // --------------------------------------------------------------------------
  async connectCamera(engineType, slot, config = {}) {
    logger.log(`[CameraHub] Solicitud de conexión: Motor=${engineType}, Slot=CAM ${slot + 1}`);

    // Compuerta ÚNICA de la capa de motores (Fase 2): una ranura con
    // señal viva NO se expulsa jamás para conectar otra — ni del mismo
    // motor ni de otro. Antes este método DESCONECTABA al ocupante de
    // otro motor «de forma limpia»: esa era la expulsión. La única vía
    // que libera una ranura es disconnectSlot (desconexión manual).
    {
      const actual = this.slots.get(slot);
      const decision = decisionCompuertaMotor(
        actual ? { stream: actual.stream, identidad: actual.meta?.deviceId || actual.meta?.url || actual.meta?.id || null } : null,
        { stream: config.stream || null, identidad: config.deviceId || config.url || config.sourceId || config.meta?.deviceId || config.meta?.id || null },
      );
      if (decision === 'ocupada') throw errorRanuraOcupada(slot);
    }

    if (engineType === 'usb') {
      const res = await engineUSB.acquireStream(slot, config);
      this._updateSlot(slot, 'usb', res.stream, res.meta, 'active');
      return res;
    }

    if (engineType === 'screen') {
      const res = await engineUSB.acquireScreenStream(slot, config);
      this._updateSlot(slot, 'screen', res.stream, res.meta, 'active');
      return res;
    }

    if (engineType === 'wifi') {
      const res = await engineNetworkIP.connectStream(slot, config);
      this._updateSlot(slot, 'wifi', res.stream, res.meta, 'active');
      return res;
    }

    if (engineType === 'remote') {
      const meta = engineWebRTC.assignGuestStream(slot, config.stream, config.meta);
      this._updateSlot(slot, 'remote', config.stream, meta, 'active');
      return { stream: config.stream, meta };
    }

    throw new Error(`Tipo de motor no reconocido: ${engineType}`);
  }

  // Re-numeración tras quitar una ranura intermedia (Fase 2): las
  // entradas posteriores bajan un índice CON su stream y su meta, y la
  // entrada eliminada desaparece. Sin este método, el Hub conservaba la
  // numeración vieja mientras la UI re-numeraba: dos verdades distintas
  // sobre qué cámara vive en cada ranura.
  reindexAfterRemoval(removeIdx) {
    const next = new Map();
    for (let i = 0; i < MAX_SLOTS; i++) {
      next.set(i, { slot: i, engineType: null, stream: null, meta: null, status: 'empty' });
    }
    for (const [slot, entry] of this.slots.entries()) {
      if (slot === removeIdx) continue;
      const t = slot > removeIdx ? slot - 1 : slot;
      next.set(t, { ...entry, slot: t });
    }
    this.slots = next;
    this.notify();
  }

  // --------------------------------------------------------------------------
  // Desconexión aislada por ranura
  // --------------------------------------------------------------------------
  async disconnectSlot(slot) {
    const entry = this.slots.get(slot);
    if (!entry) return;

    const { engineType } = entry;
    logger.log(`[CameraHub] Desconectando CAM ${slot + 1} (Motor: ${engineType})`);

    if (engineType === 'usb' || engineType === 'screen') {
      engineUSB.releaseStream(slot);
    } else if (engineType === 'wifi') {
      engineNetworkIP.disconnectStream(slot);
    } else if (engineType === 'remote') {
      await engineWebRTC.releaseGuestStream(slot);
    }

    this.slots.set(slot, {
      slot,
      engineType: null,
      stream: null,
      meta: null,
      status: 'empty',
    });

    this.notify();
  }
}

// Instancia global compartida del conmutador de cámaras
export const cameraHub = new CameraHub();
