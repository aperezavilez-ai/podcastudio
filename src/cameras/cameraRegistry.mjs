// ============================================================================
// cameraRegistry.mjs — EL ÚNICO DUEÑO de las ranuras de cámara.
//
// Reconstrucción desde cero (orden de Luis, 2026-12-08): se acabaron los
// registros paralelos. Antes convivían slotStreams (estado y ref),
// cameraMeta (estado y ref), assignedSlotsRef, el mapa del CameraHub y el
// mapa de cada motor — cinco verdades para una ranura, y cada corrección
// cerraba una puerta mientras otra quedaba abierta. Aquí hay UNA:
//
//   - Un solo mapa ranura -> { stream, deviceId, label, type, connectionId }.
//   - Una sola función que escribe: place(). Una sola que libera: release().
//   - Los transportes (USB, WiFi, pantalla, cloud, LAN, modal) solo
//     PRODUCEN { stream, meta } y piden colocación; ninguno guarda ranuras.
//   - La vista lee SOLO de aquí (vía snapshot): lo que se ve es lo que el
//     registro dice, sin capas intermedias.
//
// Reglas de colocación (las de Luis, sin excepciones):
//   1. Una cámara conocida (su deviceId ya está colocado y vivo) vuelve a
//      SU ranura: se actualiza ahí, nunca nace en otra.
//   2. Destino explícito: si la ranura pedida está libre, ahí; si la ocupa
//      OTRA cámara viva, se RECHAZA (occupied) — jamás se expulsa a la
//      ocupante ni se reubica en silencio.
//   3. Sin destino: la primera ranura libre, en orden. Sin libres: rechazo.
//   4. Una ranura solo se libera por su dueña (mismo deviceId), por su
//      conexión (mismo connectionId) o por desconexión manual (force).
//   5. Una RESERVA (deviceId sin stream aún, del auto-despacho) ocupa la
//      ranura frente a terceros, pero no frente a su propia dueña.
// ============================================================================

function streamVivo(stream) {
  if (!stream || typeof stream.getVideoTracks !== 'function') return false;
  const tracks = stream.getVideoTracks();
  return tracks.length > 0 && tracks.some((t) => t && t.readyState === 'live');
}

export function createCameraRegistry(maxSlots = 12) {
  const entries = new Map(); // slot -> entry
  const listeners = new Set();
  let version = 0;

  const viva = (e) => Boolean(e && (e.reserved ? e.deviceId : streamVivo(e.stream)));

  function snapshot() {
    const streams = {};
    const meta = {};
    const list = [];
    for (const [slot, e] of entries) {
      if (e.reserved) { list.push({ slot, reserved: true, deviceId: e.deviceId }); continue; }
      streams[slot] = e.stream;
      meta[slot] = e.meta;
      list.push({ slot, deviceId: e.deviceId, meta: e.meta });
    }
    return { streams, meta, list, version };
  }

  function notify() {
    version += 1;
    const snap = snapshot();
    for (const fn of listeners) { try { fn(snap); } catch (err) {} }
  }

  function slotOfDevice(deviceId) {
    if (!deviceId) return null;
    for (const [slot, e] of entries) {
      if (e.deviceId === deviceId && viva(e)) return slot;
    }
    return null;
  }

  function firstFree() {
    for (let i = 0; i < maxSlots; i += 1) {
      const e = entries.get(i);
      if (!e || !viva(e)) return i;
    }
    return null;
  }

  // Coloca una cámara. Devuelve { ok:true, slot, via } o
  // { ok:false, reason:'occupied'|'full', slot? }.
  function place({ stream, meta = {}, requestedSlot = null }) {
    const deviceId = meta.deviceId || null;
    const connectionId = meta.connectionId || null;
    if (!streamVivo(stream)) return { ok: false, reason: 'dead-stream' };
    // Regla 1: la conocida vuelve a su ranura — por su deviceId o por el
    // MISMO objeto stream ya colocado (una re-emision del mismo flujo).
    let own = slotOfDevice(deviceId);
    if (own === null) {
      for (const [slot, e] of entries) {
        if (!e.reserved && e.stream === stream && streamVivo(e.stream)) { own = slot; break; }
      }
    }
    if (own !== null) {
      entries.set(own, { stream, deviceId, connectionId, meta });
      notify();
      return { ok: true, slot: own, via: 'propia' };
    }
    // Regla 2: destino explícito.
    if (requestedSlot !== null && requestedSlot !== undefined) {
      const slot = Number(requestedSlot);
      if (!Number.isInteger(slot) || slot < 0 || slot >= maxSlots) return { ok: false, reason: 'bad-slot', slot };
      const occ = entries.get(slot);
      if (occ && viva(occ)) {
        const esSuReserva = occ.reserved && deviceId && occ.deviceId === deviceId;
        const esSuConexion = !occ.reserved && connectionId && occ.connectionId && occ.connectionId === connectionId;
        if (!esSuReserva && !esSuConexion) return { ok: false, reason: 'occupied', slot };
      }
      entries.set(slot, { stream, deviceId, connectionId, meta });
      notify();
      return { ok: true, slot, via: 'pedida' };
    }
    // Regla 3: primera libre.
    const free = firstFree();
    if (free === null) return { ok: false, reason: 'full' };
    entries.set(free, { stream, deviceId, connectionId, meta });
    notify();
    return { ok: true, slot: free, via: 'primera-libre' };
  }

  // Reserva una ranura para un deviceId que aún no tiene stream
  // (auto-despacho cloud). Si ya tiene ranura (reserva o cámara), la
  // conserva: re-pedir nunca mueve a nadie.
  function reserve(deviceId) {
    if (!deviceId) return null;
    const own = slotOfDevice(deviceId);
    if (own !== null) return own;
    const free = firstFree();
    if (free === null) return null;
    entries.set(free, { reserved: true, deviceId });
    notify();
    return free;
  }

  // Libera una ranura. Solo su dueña, su conexión o la desconexión manual.
  function release(slot, { deviceId = null, connectionId = null, force = false } = {}) {
    const e = entries.get(slot);
    if (!e) return false;
    if (!force) {
      const porDuena = deviceId && e.deviceId === deviceId;
      const porConexion = connectionId && e.connectionId && e.connectionId === connectionId;
      if (!porDuena && !porConexion) return false;
    }
    entries.delete(slot);
    notify();
    return true;
  }

  function releaseByDevice(deviceId) {
    const slot = slotOfDevice(deviceId);
    if (slot === null) return false;
    return release(slot, { deviceId });
  }

  function releaseReservation(deviceId) {
    for (const [slot, e] of entries) {
      if (e.reserved && e.deviceId === deviceId) {
        entries.delete(slot);
        notify();
        return true;
      }
    }
    return false;
  }

  // Compacta tras quitar una ranura a mano (removeCam): las entradas por
  // encima bajan un puesto, en orden, sin perder su identidad.
  function compactFrom(removedSlot) {
    const above = [...entries.entries()]
      .filter(([slot]) => slot > removedSlot)
      .sort((a, b) => a[0] - b[0]);
    entries.delete(removedSlot);
    for (const [slot] of above) entries.delete(slot);
    for (const [slot, e] of above) entries.set(slot - 1, e);
    notify();
  }

  function get(slot) { return entries.get(slot) || null; }

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function updateMeta(slot, patch) {
    const e = entries.get(slot);
    if (!e || e.reserved) return false;
    e.meta = { ...e.meta, ...patch };
    notify();
    return true;
  }

  return { place, reserve, release, releaseByDevice, releaseReservation, compactFrom, get, slotOfDevice, firstFree, snapshot, subscribe, updateMeta };
}

// Instancia única de la app.
export const cameraRegistry = createCameraRegistry(12);
