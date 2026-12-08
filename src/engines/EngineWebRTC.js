/**
 * ============================================================================
 * MOTOR 3: CÁMARAS REMOTAS CELULARES / WEBRTC / P2P / CLOUD
 * ============================================================================
 * Maneja de forma 100% aislada:
 * - Invitados remotos conectándose con sus celulares mediante código QR o enlace
 * - Conexiones RTCPeerConnection / Supabase Signalling / Cloud Transport
 * - Manejo de suspensión de pantalla del celular o saltos de red (4G/5G <-> Wi-Fi)
 * - Blindaje total: caídas o congelamientos de un celular jamás afectan a USB ni a Wi-Fi
 * ============================================================================
 */

import { logger } from '../utils/logger.js';
import { createStreamTransport } from '../utils/streamTransport.js';
import { decisionCompuertaMotor, errorRanuraOcupada } from '../utils/slotGuard.mjs';

export class EngineWebRTC {
  constructor() {
    this.name = 'EngineWebRTC';
    // Transporte cloud singleton
    this.transport = null;
    // Mapa de slots asignados: slotIdx -> { stream, mobileId, label, peerId, meta }
    this.activeStreams = new Map();
    // Mapa de PeerConnections locales si aplica: peerId -> RTCPeerConnection
    this.peerConnections = new Map();
    this.candidateBuffers = new Map();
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
        try { cb(data); } catch (e) { logger.error('[EngineWebRTC] Error en callback:', e); }
      });
    }
  }

  // --------------------------------------------------------------------------
  // Inicialización de transporte en la nube
  // --------------------------------------------------------------------------
  initTransport(transportType = 'p2p') {
    if (this.transport) return this.transport;
    try {
      this.transport = createStreamTransport(transportType);
      logger.log(`[EngineWebRTC] Transporte WebRTC inicializado: ${transportType}`);
      return this.transport;
    } catch (err) {
      logger.error('[EngineWebRTC] Error inicializando transporte WebRTC:', err);
      return null;
    }
  }

  // --------------------------------------------------------------------------
  // Conectar y escuchar una sala de ranura en la nube
  // --------------------------------------------------------------------------
  listenSlot(slot, roomCode, onStreamArrived) {
    if (!this.transport) {
      this.initTransport();
    }
    if (!this.transport) return;

    try {
      this.transport.connectSlot?.(slot, roomCode);
      this.transport.on?.('streamConnected', slot, (stream, label) => {
        logger.log(`[EngineWebRTC] Stream recibido para slot ${slot + 1} (${roomCode}):`, label);
        if (onStreamArrived) {
          onStreamArrived(stream, label);
        }
      });
    } catch (err) {
      logger.warn(`[EngineWebRTC] Error escuchando slot ${slot}:`, err);
    }
  }

  // --------------------------------------------------------------------------
  // Asignar un flujo remoto proveniente de un celular
  // --------------------------------------------------------------------------
  assignGuestStream(slot, stream, meta = {}) {
    if (!stream) return null;

    const guestId = meta.id || meta.mobileId || `remote_${slot}`;

    // Compuerta (Fase 2): una ranura con señal viva de OTRO invitado no
    // se sobrescribe: se rechaza con error declarado. El mismo invitado
    // (misma identidad o mismo stream) sí actualiza su propia ranura.
    const previa = this.activeStreams.get(slot);
    if (previa) {
      const decision = decisionCompuertaMotor(
        { stream: previa.stream, identidad: previa.guestId || null },
        { stream, identidad: guestId },
      );
      if (decision === 'ocupada') throw errorRanuraOcupada(slot);
    }
    const label = meta.label || `Cámara ${slot + 1} (Celular)`;

    const guestMeta = {
      deviceId: guestId,
      mobileId: guestId,
      label,
      type: 'remote',
      ...meta,
    };

    this.activeStreams.set(slot, {
      stream,
      guestId,
      label,
      type: 'remote',
      meta: guestMeta,
      assignedAt: Date.now(),
    });

    // Detectar si la pista se desconecta por bloqueo o corte del celular
    const vTrack = stream.getVideoTracks()?.[0];
    if (vTrack) {
      vTrack.onended = () => {
        logger.warn(`[EngineWebRTC] Flujo remoto de slot ${slot + 1} desconectado`);
        this.emit('guest-disconnected', { slot, guestId });
      };
    }

    this.emit('stream-connected', { slot, stream, meta: guestMeta });
    return guestMeta;
  }

  // --------------------------------------------------------------------------
  // Liberación de ranura remota
  // --------------------------------------------------------------------------
  async releaseGuestStream(slot) {
    const entry = this.activeStreams.get(slot);
    if (!entry) return;

    if (this.transport) {
      try {
        await this.transport.disconnectSlot?.(slot);
      } catch (e) {
        logger.warn(`[EngineWebRTC] Error en transport.disconnectSlot(${slot}):`, e);
      }
    }

    const localStreamId = entry.guestId;
    if (localStreamId && this.peerConnections.has(localStreamId)) {
      try {
        this.peerConnections.get(localStreamId).close();
      } catch {}
      this.peerConnections.delete(localStreamId);
      this.candidateBuffers.delete(localStreamId);
    }

    if (entry.stream) {
      try {
        entry.stream.getTracks().forEach(t => {
          try { t.stop(); } catch {}
        });
      } catch {}
    }

    this.activeStreams.delete(slot);
    this.emit('stream-disconnected', { slot, guestId: localStreamId });
  }

  getSlotStream(slot) {
    return this.activeStreams.get(slot)?.stream || null;
  }

  getSlotMeta(slot) {
    return this.activeStreams.get(slot)?.meta || null;
  }
}

// Instancia singleton para el motor de celulares remotos WebRTC
export const engineWebRTC = new EngineWebRTC();
