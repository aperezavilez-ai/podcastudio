// ============================================================================
// camera-registry.test.mjs — LA ESPECIFICACIÓN del proceso de cámaras.
// Un solo registro, una sola compuerta: cada escenario de secuestro que
// apareció en vivo (sala cloud, LAN, modal, reconexión, tercera cámara)
// está aquí como caso, y el registro debe rechazarlos TODOS.
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { createCameraRegistry } from '../src/cameras/cameraRegistry.mjs';

const vivo = () => ({ getVideoTracks: () => [{ readyState: 'live' }] });
const reg = () => createCameraRegistry(4);

test('colocacion en orden: primera libre, sin saltos', () => {
  const r = reg();
  assert.equal(r.place({ stream: vivo(), meta: { deviceId: 'A' } }).slot, 0);
  assert.equal(r.place({ stream: vivo(), meta: { deviceId: 'B' } }).slot, 1);
  assert.equal(r.place({ stream: vivo(), meta: { deviceId: 'C' } }).slot, 2);
  assert.equal(r.snapshot().list.length, 3);
});

test('destino explicito libre: ahi; ocupado por otra: RECHAZO y la ocupante intacta', () => {
  const r = reg();
  const sA = vivo();
  r.place({ stream: sA, meta: { deviceId: 'A' }, requestedSlot: 1 });
  const res = r.place({ stream: vivo(), meta: { deviceId: 'B' }, requestedSlot: 1 });
  assert.deepEqual(res, { ok: false, reason: 'occupied', slot: 1 });
  assert.equal(r.get(1).stream, sA, 'la ocupante sigue siendo A');
  assert.equal(r.slotOfDevice('B'), null, 'B no nacio en ninguna ranura');
});

test('la conocida vuelve a SU ranura aunque pida otra', () => {
  const r = reg();
  r.place({ stream: vivo(), meta: { deviceId: 'A' }, requestedSlot: 2 });
  r.place({ stream: vivo(), meta: { deviceId: 'B' } });
  const sA2 = vivo();
  const res = r.place({ stream: sA2, meta: { deviceId: 'A' }, requestedSlot: 0 });
  assert.equal(res.slot, 2);
  assert.equal(res.via, 'propia');
  assert.equal(r.get(2).stream, sA2);
});

test('SECUESTRO CLOUD: la tercera camara NO mueve a la segunda', () => {
  const r = reg();
  r.place({ stream: vivo(), meta: { deviceId: 'USB' } });                    // CAM 1
  const sB = vivo();
  r.place({ stream: sB, meta: { deviceId: 'MOVIL-B' } });                    // CAM 2
  const res = r.place({ stream: vivo(), meta: { deviceId: 'MOVIL-C' } });    // entra la 3a
  assert.equal(res.slot, 2, 'la tercera cae en CAM 3');
  assert.equal(r.get(1).stream, sB, 'CAM 2 sigue siendo el movil B');
  // y si la tercera INSISTE en la ranura de la segunda (sala fija):
  const res2 = r.place({ stream: vivo(), meta: { deviceId: 'MOVIL-C2' }, requestedSlot: 1 });
  assert.equal(res2.ok, false);
  assert.equal(r.get(1).stream, sB);
});

test('reconectar no mueve: el mismo movil re-emite y queda en su ranura', () => {
  const r = reg();
  r.place({ stream: vivo(), meta: { deviceId: 'USB' } });
  r.place({ stream: vivo(), meta: { deviceId: 'MOVIL-B' } });
  r.place({ stream: vivo(), meta: { deviceId: 'MOVIL-C' } });
  for (let i = 0; i < 5; i += 1) {
    const res = r.place({ stream: vivo(), meta: { deviceId: 'MOVIL-B' } });
    assert.equal(res.slot, 1);
  }
  assert.equal(r.snapshot().list.length, 3, 'sin duplicados ni fantasmas');
});

test('reserva del auto-despacho: re-pedir conserva la ranura; otro no la toma', () => {
  const r = reg();
  r.place({ stream: vivo(), meta: { deviceId: 'USB' } });
  assert.equal(r.reserve('MOVIL-B'), 1);
  assert.equal(r.reserve('MOVIL-B'), 1, 're-pedir conserva');
  const resOtro = r.place({ stream: vivo(), meta: { deviceId: 'MOVIL-C' }, requestedSlot: 1 });
  assert.equal(resOtro.ok, false, 'la reserva ocupa frente a terceros');
  const resDuena = r.place({ stream: vivo(), meta: { deviceId: 'MOVIL-B' }, requestedSlot: 1 });
  assert.equal(resDuena.ok, true, 'la duena de la reserva si entra');
  assert.equal(resDuena.slot, 1);
});

test('liberar: solo la duena, su conexion o la desconexion manual', () => {
  const r = reg();
  r.place({ stream: vivo(), meta: { deviceId: 'A', connectionId: 'conn-1' }, requestedSlot: 0 });
  assert.equal(r.release(0, { meta: { deviceId: 'OTRA' } }), false);
  assert.equal(r.release(0, { connectionId: 'conn-9' }), false);
  assert.ok(r.get(0), 'sigue ocupada tras intentos ajenos');
  assert.equal(r.release(0, { connectionId: 'conn-1' }), true);
  r.place({ stream: vivo(), meta: { deviceId: 'A' }, requestedSlot: 0 });
  assert.equal(r.release(0, { force: true }), true, 'la manual siempre puede');
});

test('sin ranuras libres: rechazo full, nadie se mueve', () => {
  const r = reg();
  ['A', 'B', 'C', 'D'].forEach((d) => r.place({ stream: vivo(), meta: { deviceId: d } }));
  assert.deepEqual(r.place({ stream: vivo(), meta: { deviceId: 'E' } }), { ok: false, reason: 'full' });
  assert.equal(r.snapshot().list.length, 4);
});

test('una camara muerta no ocupa: su ranura se puede tomar', () => {
  const r = reg();
  const muerto = { getVideoTracks: () => [{ readyState: 'ended' }] };
  entriesSetup(r, muerto);
  function entriesSetup(rr, m) { rr.place({ stream: vivo(), meta: { deviceId: 'A' } }); rr.place({ stream: m, meta: { deviceId: 'B' } }); }
  // B nacio muerta: place la rechazo (dead-stream), asi que la ranura 1 esta libre
  assert.equal(r.slotOfDevice('B'), null);
  assert.equal(r.place({ stream: vivo(), meta: { deviceId: 'C' } }).slot, 1);
});

test('compactFrom: quitar CAM 2 baja a las demas conservando identidad', () => {
  const r = reg();
  r.place({ stream: vivo(), meta: { deviceId: 'A' } });
  r.place({ stream: vivo(), meta: { deviceId: 'B' } });
  r.place({ stream: vivo(), meta: { deviceId: 'C' } });
  r.release(1, { force: true });
  r.compactFrom(1);
  assert.equal(r.slotOfDevice('A'), 0);
  assert.equal(r.slotOfDevice('C'), 1);
  assert.equal(r.slotOfDevice('B'), null);
});

test('snapshot: streams y meta por ranura, reservas fuera de streams', () => {
  const r = reg();
  const s = vivo();
  r.place({ stream: s, meta: { deviceId: 'A', label: 'USB', type: 'usb' } });
  r.reserve('MOVIL-B');
  const snap = r.snapshot();
  assert.equal(snap.streams[0], s);
  assert.equal(snap.meta[0].deviceId, 'A');
  assert.equal(snap.streams[1], undefined, 'una reserva no es un stream');
});

test('la misma conexion (sala cloud) re-emite en su ranura; otra conexion no', () => {
  const r = reg();
  r.place({ stream: vivo(), meta: { connectionId: 'sala_3' }, requestedSlot: 2 });
  const s2 = vivo();
  const re = r.place({ stream: s2, meta: { connectionId: 'sala_3' }, requestedSlot: 2 });
  assert.equal(re.ok, true);
  assert.equal(r.get(2).stream, s2);
  const otra = r.place({ stream: vivo(), meta: { connectionId: 'sala_9' }, requestedSlot: 2 });
  assert.equal(otra.ok, false);
  assert.equal(r.get(2).stream, s2);
});

test('updateMeta cambia campos sin tocar la colocacion', () => {
  const r = reg();
  const s = vivo();
  r.place({ stream: s, meta: { deviceId: 'A', label: 'USB' } });
  assert.equal(r.updateMeta(0, { audioDeviceId: 'mic-1' }), true);
  assert.equal(r.get(0).stream, s);
  assert.equal(r.snapshot().meta[0].audioDeviceId, 'mic-1');
  assert.equal(r.snapshot().meta[0].deviceId, 'A');
});

test('el mismo objeto stream ya colocado se actualiza en SU ranura', () => {
  const r = reg();
  const s = vivo();
  r.place({ stream: s, meta: { deviceId: 'A' }, requestedSlot: 2 });
  const res = r.place({ stream: s, meta: {}, requestedSlot: 0 });
  assert.equal(res.slot, 2);
  assert.equal(res.via, 'propia');
});
