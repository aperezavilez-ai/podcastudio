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

// ---------------------------------------------------------------------------
// Identidad de una meta para la compuerta: SOLO identificadores de la
// FUENTE (deviceId persistente, URL de una camara IP, id real de la
// conexion). Un id derivado de la RANURA ("remote_3") NO es identidad:
// nombra el destino, no a la fuente, y dos camaras distintas escritas en
// la misma ranura compartirian ese "id" — la compuerta las leeria como
// "la misma" y dejaria pasar la sobrescritura. Esos ids se descartan.
// ---------------------------------------------------------------------------
export function identidadDeMeta(meta) {
  if (!meta) return null;
  if (meta.deviceId) return String(meta.deviceId);
  if (meta.url) return String(meta.url);
  const id = meta.id ? String(meta.id) : '';
  if (id && !/^remote_\d+$/.test(id)) return id;
  return null;
}

// ---------------------------------------------------------------------------
// Que stream se MUESTRA en una ranura. El mapa compuertado (slotStreams,
// el que escriben todos los caminos con decision registrada) es la UNICA
// fuente de verdad de la imagen: si tiene una camara viva, esa se ve. El
// registro paralelo del Hub solo rellena cuando el mapa no tiene nada
// vivo en la ranura — jamas puede cambiar la imagen de una ranura que el
// mapa ya tiene ocupada (un asiento viejo o mal asentado del Hub no
// secuestra la vista aunque su stream siga "vivo").
// ---------------------------------------------------------------------------
export function elegirStreamVisible(delMapa, delHub) {
  if (streamVivo(delMapa)) return delMapa;
  if (streamVivo(delHub)) return delHub;
  return null;
}
