// ============================================================================
// Fase 2 — Compuerta de ranuras en la capa de motores.
// (a) La decisión pura (slotGuard.mjs): ocupada jamás se expulsa; la
//     misma fuente sí se re-escribe; ranura sin señal viva está libre.
// (b) Cableado: el Hub ya no desconecta al ocupante de otro motor, los
//     tres motores consultan la compuerta, y los handlers WiFi/pantalla
//     de App ya no detienen los tracks de la ocupante antes de decidir.
// (c) removeCam re-indexa refs y Hub; la reconexión sin ranura libre no
//     despacha a la ranura activa; chooseReconnectCameraSlot juzga con
//     el predicado único (reserva y señal local cuentan).
// ============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decisionCompuertaMotor, streamVivo, errorRanuraOcupada } from '../src/utils/slotGuard.mjs';
import { chooseReconnectCameraSlot } from '../src/utils/remoteCameraSlots.mjs';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const read = (rel) => fs.readFileSync(path.join(repoRoot, rel), 'utf8');
const appSource = read('src/App.jsx');
const hubExiste = fs.existsSync(path.join(repoRoot, 'src/engines/CameraHub.js'));

function fakeStream(live = true, id = null) {
  return {
    _id: id,
    getVideoTracks: () => [{ readyState: live ? 'live' : 'ended', getSettings: () => ({ deviceId: id }) }],
  };
}

test('compuerta: ranura vacía o con señal muerta está libre', () => {
  assert.equal(decisionCompuertaMotor(null, { stream: fakeStream() }), 'libre');
  assert.equal(decisionCompuertaMotor({ stream: fakeStream(false), identidad: 'a' }, { stream: fakeStream(), identidad: 'b' }), 'libre');
  assert.equal(streamVivo(null), false);
  assert.equal(streamVivo(fakeStream()), true);
});

test('compuerta: otra fuente viva = ocupada, jamás expulsada', () => {
  const actual = { stream: fakeStream(true, 'usb-1'), identidad: 'usb-1' };
  assert.equal(decisionCompuertaMotor(actual, { stream: fakeStream(true, 'wifi-9'), identidad: 'wifi-9' }), 'ocupada');
  assert.equal(decisionCompuertaMotor(actual, { stream: null, identidad: 'rtsp://otra' }), 'ocupada');
});

test('compuerta: la misma fuente sí se re-escribe (su reconexión)', () => {
  const s = fakeStream(true, 'cam-1');
  assert.equal(decisionCompuertaMotor({ stream: s, identidad: 'cam-1' }, { stream: s, identidad: 'cam-1' }), 'misma');
  assert.equal(decisionCompuertaMotor({ stream: fakeStream(true, 'cam-1'), identidad: 'cam-1' }, { stream: fakeStream(true, 'cam-1'), identidad: 'cam-1' }), 'misma');
  const err = errorRanuraOcupada(1);
  assert.equal(err.code, 'SLOT_OCCUPIED');
  assert.match(err.message, /CAM 2/);
});

test('cableado: el Hub ya no existe y los motores conservan su compuerta de adquisición', () => {
  // Reconstruccion 2026-12-09: el CameraHub (registro paralelo) fue
  // ELIMINADO; la autoridad de colocacion es cameraRegistry. Los motores
  // conservan su compuerta interna de adquisicion como segunda barrera.
  assert.equal(hubExiste, false, 'CameraHub.js debe estar eliminado');
  assert.ok(!appSource.includes('cameraHub'), 'App.jsx aun referencia el Hub');
  assert.ok(appSource.includes('cameraRegistry.place'), 'App.jsx no coloca por el registro unico');
  for (const rel of ['src/engines/EngineNetworkIP.js', 'src/engines/EngineWebRTC.js', 'src/engines/EngineUSB.js']) {
    assert.ok(read(rel).includes('decisionCompuertaMotor'), `${rel} no consulta la compuerta`);
  }
});

test('cableado: WiFi y pantalla ya no detienen los tracks de la ocupante', () => {
  for (const handler of ['handleWifiConnect', 'handleScreenConnect']) {
    const i = appSource.indexOf(`const ${handler}`);
    const seg = appSource.slice(i, i + 2600);
    assert.ok(seg.includes('fuentesDeOcupacion'), `${handler} no consulta el predicado único`);
    assert.ok(seg.includes('NO reemplazó'), `${handler} no declara el rechazo`);
  }
});

test('cableado: removeCam compacta el registro y re-indexa los libros ajenos; reconexión sin libre no cae en la activa', () => {
  const i = appSource.indexOf('const removeCam');
  const seg = appSource.slice(i, i + 5200);
  assert.ok(seg.includes('cameraRegistry.compactFrom(removeIdx)'), 'removeCam no compacta el registro unico');
  for (const ref of ['nativeReleasedCamsRef', 'colocacionCloudRef']) {
    assert.ok(seg.includes(`${ref}.current =`), `removeCam no re-indexa ${ref}`);
  }
  const j = appSource.indexOf('const handleReconnectSavedCamera');
  const segR = appSource.slice(j, j + 2400);
  assert.ok(!segR.includes('chosen !== null ? chosen : (activeCam - 1)'), 'la reconexión conserva el respaldo a la ranura activa');
  assert.ok(segR.includes('chosen === null'), 'la reconexión no trata el caso sin ranuras libres');
});

test('chooseReconnectCameraSlot: la reserva de otro y la señal local cuentan como ocupación', () => {
  const base = {
    previousSlot: 1,
    camSlots: [1, 2, 3],
    streams: {},
    cameraMeta: {},
    liberadasAlMotor: {},
  };
  // CAM 1 con stream, CAM 2 reservada por otro celular y CAM 3 libre:
  // debe ir a CAM 3 (índice 2), no a la reservada.
  assert.equal(chooseReconnectCameraSlot({ ...base, streams: { 0: fakeStream() }, assignedSlots: { 1: 'otro-celular' } }), 2);
  // Todo ocupado/reservado: null (antes la reserva no contaba y devolvía CAM 2).
  assert.equal(chooseReconnectCameraSlot({ ...base, assignedSlots: { 1: 'otro' }, streams: { 0: fakeStream(), 2: fakeStream() } }), null);
  // CAM 1 con señal local viva no es libre para la reconexión.
  assert.equal(chooseReconnectCameraSlot({ ...base, previousSlot: 0, localStreamActive: true, streams: { 1: fakeStream() }, assignedSlots: { 2: 'otro' } }), null);
});
