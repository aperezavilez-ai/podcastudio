// ============================================================================
// slotGuard.mjs — Compuerta de ranura para la CAPA DE MOTORES (Fase 2).
//
// El predicado de la UI (fuentesDeOcupacion, remoteCameraSlots.mjs) decide
// dónde SE PIDE colocar una cámara. Esta compuerta decide en la capa que
// ESCRIBE las ranuras (CameraHub y los tres motores): ningún motor puede
// escribir una ranura con señal viva de OTRA fuente, ni siquiera si un
// llamador nuevo o futuro se salta la guarda de la UI. Hasta la Fase 2 el
// Hub desconectaba al ocupante de otro motor «de forma limpia» y los
// motores WiFi/WebRTC/pantalla sobrescribían su mapa sin preguntar: la
// expulsión seguía viva por esos caminos aunque la UI la bloqueara.
//
// Regla de Luis: una ranura con cámara conectada queda ocupada y
// bloqueada ante TODOS los caminos; solo la desconexión manual la libera.
// La MISMA fuente (misma identidad o el mismo objeto stream) sí puede
// re-escribir su ranura: es su reconexión, no una ocupante nueva.
// ============================================================================

// ¿El stream tiene al menos una pista de vídeo viva?
export function streamVivo(stream) {
  if (!stream || typeof stream.getVideoTracks !== 'function') return false;
  const tracks = stream.getVideoTracks();
  return tracks.length > 0 && tracks.some((t) => t && t.readyState === 'live');
}

// Decide si una escritura de ranura procede.
//   actual:   { stream, identidad } | null  — lo que hoy vive en la ranura
//   entrante: { stream, identidad }         — lo que quiere escribir
// Devuelve 'libre' (sin señal viva), 'misma' (la misma fuente: procede) u
// 'ocupada' (otra fuente viva: la escritura se RECHAZA, jamás expulsa).
export function decisionCompuertaMotor(actual, entrante) {
  if (!actual || !streamVivo(actual.stream)) return 'libre';
  if (entrante && entrante.stream && entrante.stream === actual.stream) return 'misma';
  if (entrante && entrante.identidad && actual.identidad && entrante.identidad === actual.identidad) return 'misma';
  return 'ocupada';
}

// Error estándar de rechazo: los llamadores lo muestran tal cual.
export function errorRanuraOcupada(slot) {
  const err = new Error(`CAM ${slot + 1} ya está ocupada por otra cámara. Desconecta primero la que está para liberar la ranura.`);
  err.code = 'SLOT_OCCUPIED';
  return err;
}
