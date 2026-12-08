/**
 * ============================================================================
 * MOTOR 2: CÁMARAS WI-FI / RED LOCAL / RTSP / ONVIF / IP
 * ============================================================================
 * Maneja de forma 100% aislada:
 * - Cámaras de seguridad y domótica (TP-Link Tapo, Dahua, Hikvision, EZVIZ, etc.)
 * - Protocolos de red RTSP, ONVIF, HTTP MJPEG
 * - Conversión de flujo de red a MediaStream mediante Canvas de alto rendimiento (~30fps)
 * - Control de jitter, mitigación de barrido y reconexión automática sin afectar a USB o WebRTC
 * - Si el router Wi-Fi o la cámara pierde paquetes, el motor aísla el error
 * ============================================================================
 */

import { logger } from '../utils/logger.js';
import { decisionCompuertaMotor, errorRanuraOcupada } from '../utils/slotGuard.mjs';

export class EngineNetworkIP {
  constructor() {
    this.name = 'EngineNetworkIP';
    // Mapa de slots asignados: slotIdx -> { stream, url, label, canvas, animId, checkInterval, isAlive, meta }
    this.activeStreams = new Map();
    // Suscriptores a eventos
    this.listeners = new Map();
  }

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
        try { cb(data); } catch (e) { logger.error('[EngineNetworkIP] Error en callback:', e); }
      });
    }
  }

  // --------------------------------------------------------------------------
  // Creación aislada de MediaStream desde URL de red (RTSP / MJPEG / HTTP)
  // --------------------------------------------------------------------------
  createNetworkMediaStream(url, slot) {
    return new Promise((resolve, reject) => {
      let effectiveUrl = url;
      const isRtsp = url && url.startsWith('rtsp://');
      if (isRtsp) {
        const host = typeof window !== 'undefined' && window.location.hostname ? window.location.hostname : 'localhost';
        effectiveUrl = `http://${host}:3001/api/rtsp-stream?url=${encodeURIComponent(url)}`;
      }

      const canvas = document.createElement('canvas');
      canvas.width = 1920;
      canvas.height = 1080;
      const ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });
      if (ctx) {
        ctx.fillStyle = '#05070a';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }

      let isAlive = true;
      let animId = null;
      let resolved = false;

      const isMjpegStream = isRtsp || (effectiveUrl && (effectiveUrl.includes('/api/rtsp-stream') || effectiveUrl.includes('.mjpg') || effectiveUrl.includes('.mjpeg')));

      const video = !isMjpegStream ? document.createElement('video') : null;
      if (video) {
        video.crossOrigin = 'anonymous';
        video.autoplay = true;
        video.muted = true;
        video.playsInline = true;
      }

      const img = new Image();
      img.crossOrigin = 'anonymous';

      let checkInterval = null;

      const cleanupResources = () => {
        isAlive = false;
        if (animId) cancelAnimationFrame(animId);
        if (checkInterval) clearInterval(checkInterval);
        try {
          if (video) {
            video.pause();
            video.src = '';
            video.load();
          }
        } catch {}
        try {
          img.src = '';
        } catch {}
      };

      const finishConnect = () => {
        if (resolved) return;
        resolved = true;
        clearTimeout(failTimeout);
        if (checkInterval) clearInterval(checkInterval);

        let lastDraw = 0;
        const renderFrame = () => {
          if (!isAlive) return;
          const now = performance.now();
          // Cadencia controlada a ~30fps reales (cada 33ms) para evitar barrido y saturación de CPU
          if (now - lastDraw >= 32) {
            try {
              if (!isMjpegStream && video && video.readyState >= 2) {
                ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
              } else if (img && img.naturalWidth > 0) {
                ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
              }
            } catch (err) {
              // Frame dropped, proceed cleanly
            }
            lastDraw = now;
          }
          animId = requestAnimationFrame(renderFrame);
        };
        animId = requestAnimationFrame(renderFrame);

        const stream = canvas.captureStream(30);
        const track = stream.getVideoTracks()[0];
        if (track) {
          const origStop = track.stop.bind(track);
          track.stop = () => {
            cleanupResources();
            origStop();
          };
        }

        resolve({ stream, cleanup: cleanupResources });
      };

      if (video) {
        video.oncanplay = () => finishConnect();
        video.onerror = () => {
          if (!resolved) {
            // Fallback como MJPEG vía Image
            img.src = effectiveUrl;
          }
        };
      }

      img.onload = () => finishConnect();
      img.onerror = (e) => {
        logger.warn(`[EngineNetworkIP] Error cargando imagen para slot ${slot + 1}:`, e);
        if (!resolved) {
          resolved = true;
          cleanupResources();
          clearTimeout(failTimeout);
          reject(new Error('La cámara Wi-Fi rechazó la conexión. Verifica IP, puerto RTSP (554), usuario y contraseña.'));
        }
      };

      checkInterval = setInterval(() => {
        if (!resolved) {
          if (img.naturalWidth > 0) {
            finishConnect();
          } else if (video && video.readyState >= 2) {
            finishConnect();
          }
        }
      }, 300);

      const failTimeout = setTimeout(() => {
        if (!resolved) {
          resolved = true;
          cleanupResources();
          reject(new Error('Tiempo de espera agotado conectando con cámara Wi-Fi / IP. Verifica que esté en la misma red local.'));
        }
      }, 15000);

      try {
        if (isMjpegStream) {
          img.src = effectiveUrl;
        } else if (video) {
          video.src = effectiveUrl;
        }
      } catch (err) {
        clearTimeout(failTimeout);
        cleanupResources();
        reject(err);
      }
    });
  }

  // --------------------------------------------------------------------------
  // Conexión de cámara de red en una ranura
  // --------------------------------------------------------------------------
  async connectStream(slot, { url, label = 'Cámara Wi-Fi / IP' }) {
    // Compuerta (Fase 2): si esta ranura ya tiene señal viva de OTRA
    // fuente (otra URL), se rechaza — jamás se desconecta al ocupante
    // para entrar. La misma URL es la reconexión de la misma cámara y
    // sí procede (se libera su propio stream anterior y se reconecta).
    const previa = this.activeStreams.get(slot);
    if (previa) {
      const decision = decisionCompuertaMotor(
        { stream: previa.stream, identidad: previa.url || null },
        { stream: null, identidad: url || null },
      );
      if (decision === 'ocupada') throw errorRanuraOcupada(slot);
      this.disconnectStream(slot);
    }

    let streamObj = null;
    let lastErr = null;

    // Hasta 3 reintentos automáticos aislados
    for (let attempt = 0; attempt <= 2; attempt++) {
      try {
        streamObj = await this.createNetworkMediaStream(url, slot);
        break;
      } catch (err) {
        lastErr = err;
        if (attempt < 2) {
          await new Promise(r => setTimeout(r, 1200));
        }
      }
    }

    if (!streamObj || !streamObj.stream) {
      throw (lastErr || new Error('No se pudo conectar a la cámara Wi-Fi / IP.'));
    }

    const { stream, cleanup } = streamObj;
    const meta = {
      url,
      label: label || `WiFi Cam ${slot + 1}`,
      type: 'wifi',
      resolution: '1920×1080',
    };

    this.activeStreams.set(slot, {
      stream,
      url,
      label,
      cleanup,
      meta,
      connectedAt: Date.now(),
    });

    this.emit('stream-connected', { slot, stream, meta });
    return { stream, meta };
  }

  // --------------------------------------------------------------------------
  // Desconexión limpia de stream de red
  // --------------------------------------------------------------------------
  disconnectStream(slot) {
    const entry = this.activeStreams.get(slot);
    if (!entry) return;

    try {
      if (entry.cleanup) {
        entry.cleanup();
      }
      if (entry.stream) {
        entry.stream.getTracks().forEach(t => {
          try { t.stop(); } catch {}
        });
      }
    } catch (e) {
      logger.warn(`[EngineNetworkIP] Error liberando slot ${slot}:`, e);
    }

    this.activeStreams.delete(slot);
    this.emit('stream-disconnected', { slot, url: entry.url });
  }

  getSlotStream(slot) {
    return this.activeStreams.get(slot)?.stream || null;
  }

  getSlotMeta(slot) {
    return this.activeStreams.get(slot)?.meta || null;
  }
}

// Instancia singleton para el motor de red WiFi/IP
export const engineNetworkIP = new EngineNetworkIP();
