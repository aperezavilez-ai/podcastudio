// ============================================================================
// Identidad de dispositivo en TODOS los caminos remotos (corrección
// 2026-12-08, tercera puerta del secuestro de ranuras).
//
// EL FALLO QUE QUEDABA VIVO tras «dueña de la sala»: el camino LAN
// (la página /camara que sirve el propio main.js y cuyo enlace de
// invitado la app entrega como guestRoomUrl) no tenía identidad ni
// orden de ranura:
//   - main.js asignaba el clientId AL AZAR en cada socket
//     (`Client_<fecha>_<random>`): cada reconexión del mismo celular
//     nacía como un desconocido y el estudio no podía reconocerlo
//     como dueño de su ranura — su fantasma y su nueva conexión se
//     disputaban la colocación.
//   - la página pedía la CAM 2 POR DEFECTO (`slot || '2'`): todo
//     celular que abría el enlace de invitado (?auto=true, sin slot)
//     demandaba la misma ranura.
//   - el auto-despacho cloud decidía cada petición DESDE CERO: un
//     celular que re-pedía (recarga/reconexión) podía ser movido a
//     la primera libre de ese instante, saltando de ranura.
//   - la meta cloud guardaba como deviceId la SALA (`cloud_<n>`), no
//     el dispositivo: el registro de quién es dueño de la ranura no
//     nombraba a nadie.
//
// LA REGLA QUE ESTA BATERÍA BLINDA: cada celular tiene UNA identidad
// persistente (deviceId) en los dos caminos; el enlace automático no
// pide ninguna ranura; el despacho conserva la ranura ya asignada; y
// la meta de la ranura nombra al dispositivo real.
// ============================================================================

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const mainSource = fs.readFileSync(path.join(repoRoot, 'electron', 'main.js'), 'utf8');
const appSource = fs.readFileSync(path.join(repoRoot, 'src', 'App.jsx'), 'utf8');
const transportSource = fs.readFileSync(path.join(repoRoot, 'src', 'utils', 'streamTransport.js'), 'utf8');

test('LAN: el clientId del WebSocket nace del deviceId persistente cuando la página lo manda', () => {
  assert.ok(mainSource.includes("searchParams.get('deviceId')"),
    'el servidor lee el deviceId de la URL del WebSocket');
  assert.ok(/deviceIdParam\)\s*\n?\s*\? deviceIdParam/.test(mainSource) || mainSource.includes('? deviceIdParam'),
    'con deviceId válido, el clientId ES el dispositivo');
  assert.ok(mainSource.includes('Client_${Date.now()'),
    'sin deviceId se conserva el id aleatorio (mando, tally y demás clientes no cambian)');
});

test('LAN: la página /camara persiste su identidad y la manda en el WebSocket', () => {
  assert.ok(mainSource.includes("localStorage.getItem('ps_device_id')"),
    'la página guarda su deviceId en localStorage (sobrevive recargas y reconexiones)');
  assert.ok(mainSource.includes("':3000?deviceId='") && mainSource.includes("':3001?deviceId='"),
    'las dos URLs del WebSocket (segura y LAN) llevan el deviceId');
  assert.ok(mainSource.includes('deviceId: psDeviceId'),
    'la oferta también declara el deviceId');
});

test('LAN: el enlace automático NO pide la CAM 2 por defecto', () => {
  assert.ok(mainSource.includes("const guestSlot = urlParams.get('slot') || '';"),
    'sin ?slot= la petición es automática (primera libre), no la CAM 2');
  assert.ok(!mainSource.includes("urlParams.get('slot') || '2'"),
    'el defecto que hacía pelear a todos por la CAM 2 ya no existe');
  assert.ok(mainSource.includes('if (guestSlot) offerMsg.slot = guestSlot;'),
    'el slot solo viaja en la oferta cuando el enlace lo pidió explícitamente');
});

test('cloud: el transporte entrega el deviceId real al estudio y la meta lo nombra', () => {
  assert.ok(transportSource.includes('this.deviceIds.get(slotIndex) || null'),
    'streamConnected lleva el deviceId real del celular');
  assert.ok(appSource.includes('(stream, label, deviceIdReal)'),
    'el estudio recibe el deviceId real');
  assert.ok(appSource.includes('deviceIdReal || assignedSlotsRef.current?.[slotIdx]'),
    'la decisión cloud juzga con la identidad real, no con la sala');
  assert.ok(appSource.includes('deviceId: deviceIdReal || `cloud_${placedSlot}`'),
    'la meta de la ranura nombra al dispositivo real');
});

test('cloud: el auto-despacho conserva la ranura ya asignada al mismo dispositivo', () => {
  const idxReserva = appSource.indexOf('if (v === deviceId) { targetSlot = Number(k); break; }');
  const idxBuscar = appSource.indexOf('targetSlot = findAvailableRemoteCameraSlot({');
  assert.ok(idxReserva > 0, 'el despacho busca primero la reserva vigente del dispositivo');
  assert.ok(idxBuscar > idxReserva, 'solo si no tiene ranura se busca la primera libre');
});
