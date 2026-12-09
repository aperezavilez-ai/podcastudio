// Dueña de la sala (raíz del secuestro de CAM 2, 2026-12-08): con 2
// cámaras conectadas, la 3ª remota que entraba a la MISMA sala cerraba
// la conexión de la ocupante en el transporte y el estudio escribía
// su stream sobre CAM 2. Cadena completa en la auditoría: la sala era
// la identidad y nadie comparaba dispositivo. Estas pruebas fijan el
// veredicto de propiedad (función pura), el escenario de la reserva
// del auto-despacho (M2) y el cableado en transporte/celular/estudio.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { evaluarOfertaDeSala, findAvailableRemoteCameraSlot } from '../src/utils/remoteCameraSlots.mjs';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const read = (rel) => fs.readFileSync(path.join(repoRoot, rel), 'utf8');

test('sala sin dueña o con la conexión muerta: la oferta se acepta', () => {
  assert.equal(evaluarOfertaDeSala({}), 'aceptar');
  assert.equal(evaluarOfertaDeSala({ ownerConnectionId: 'c1', ownerState: null, connectionId: 'c2' }), 'aceptar');
  for (const dead of ['failed', 'disconnected', 'closed']) {
    assert.equal(
      evaluarOfertaDeSala({ ownerConnectionId: 'c1', ownerDeviceId: 'phoneA', ownerState: dead, connectionId: 'c2', deviceId: 'phoneB' }),
      'aceptar', `estado ${dead} libera la sala`,
    );
  }
});

test('dueña viva + oferta de OTRO dispositivo: se rechaza, la sala no se toca', () => {
  for (const alive of ['new', 'connecting', 'connected']) {
    assert.equal(
      evaluarOfertaDeSala({ ownerConnectionId: 'c1', ownerDeviceId: 'phoneA', ownerState: alive, connectionId: 'c2', deviceId: 'phoneB' }),
      'rechazar-ocupada', `estado ${alive} protege a la dueña`,
    );
  }
  // Intrusa sin deviceId (página vieja): también se rechaza.
  assert.equal(
    evaluarOfertaDeSala({ ownerConnectionId: 'c1', ownerDeviceId: 'phoneA', ownerState: 'connected', connectionId: 'c2' }),
    'rechazar-ocupada',
  );
});

test('la dueña sí vuelve: misma conexión o mismo dispositivo se aceptan', () => {
  assert.equal(
    evaluarOfertaDeSala({ ownerConnectionId: 'c1', ownerDeviceId: 'phoneA', ownerState: 'connected', connectionId: 'c1', deviceId: 'phoneA' }),
    'aceptar',
  );
  // Recarga del celular: conexión nueva, MISMO dispositivo.
  assert.equal(
    evaluarOfertaDeSala({ ownerConnectionId: 'c1', ownerDeviceId: 'phoneA', ownerState: 'connected', connectionId: 'c9', deviceId: 'phoneA' }),
    'aceptar',
  );
});

test('M2: con su identidad real, el celular auto-asignado reutiliza SU reserva', () => {
  // El despacho reservó CAM 2 (índice 1) para phone_xxx; CAM 1 ocupada.
  const slot = findAvailableRemoteCameraSlot({
    slotsCount: 12,
    streams: { 0: {} },
    cameraMeta: { 0: { deviceId: 'usb-1' } },
    assignedSlots: { 1: 'phone_xxx' },
    requestingDeviceId: 'phone_xxx',
  });
  assert.equal(slot, 1);
  // Con la identidad falsa de antes (cloud_1) la misma reserva lo
  // desplazaba a CAM 3: la prueba deja constancia del defecto.
  const desplazado = findAvailableRemoteCameraSlot({
    slotsCount: 12,
    streams: { 0: {} },
    cameraMeta: { 0: { deviceId: 'usb-1' } },
    assignedSlots: { 1: 'phone_xxx' },
    requestingDeviceId: 'cloud_1',
  });
  assert.equal(desplazado, 2);
});

test('cableado: el transporte consulta el veredicto y avisa room-busy sin cerrar a la dueña', () => {
  const t = read('src/utils/streamTransport.js');
  assert.match(t, /evaluarOfertaDeSala\(/);
  assert.match(t, /room-busy/);
  assert.match(t, /this\.deviceIds\.set\(slotIndex, payload\.deviceId\)/);
  assert.match(t, /this\.deviceIds\.delete\(slotIndex\)/);
});

test('cableado: el celular se identifica (deviceId en la oferta) y obedece room-busy', () => {
  const r = read('src/pages/RemoteCam.jsx');
  assert.match(r, /deviceId: deviceSessionIdRef\.current/);
  assert.match(r, /payload\.type === 'room-busy'/);
  // La desconexión de reinicio viaja con el connectionId ANTERIOR.
  assert.match(r, /connectionId: previousConnectionId/);
});

test('cableado: el estudio coloca por el registro unico con la identidad real del dispositivo', () => {
  const a = read('src/App.jsx');
  assert.match(a, /deviceId: deviceIdReal \|\| null, connectionId: `sala_\$\{slotIdx\}`/);
  assert.match(a, /cameraRegistry\.place\(\{ stream, meta: metaCloud, requestedSlot: slotIdx \}\)/);
  // M4 (reconstruido): un rechazo del registro detiene la colocación
  // del modal: sin escritura y con el rechazo en el instrumento.
  assert.match(a, /camino=modal dispositivo=\$\{identidadModal \|\| 'remota'\} pedida=CAM \$\{slot \+ 1\} decision=rechazar/);
});

test('cableado: el lanzador confirma la muerte antes de lanzar y ya no muere a los 60 s', () => {
  const l = read('launcher.cs');
  assert.match(l, /WaitForExit\(5000\)/);
  assert.match(l, /waitedMs < 180000/);
});
