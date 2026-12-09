// ============================================================================
// registry-wiring.test.mjs — La reconstruccion de camaras (2026-12-09):
// UN solo registro dueno de las ranuras. Estas invariantes vigilan que
// ningun camino vuelva a escribir ranuras por su cuenta:
//   - Los espejos (slotStreams/cameraMeta/refs) SOLO se alimentan de la
//     suscripcion al registro: no existe setSlotStreams/setCameraMeta en
//     ningun handler.
//   - El CameraHub (registro paralelo) no existe ni se referencia.
//   - getCamStream lee solo el espejo del registro.
//   - Cada camino de conexion coloca por cameraRegistry.place y el
//     despacho reserva por cameraRegistry.reserve.
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const app = fs.readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');

test('los espejos solo se alimentan del registro: ningun handler escribe slotStreams/cameraMeta', () => {
  for (const m of app.matchAll(/setSlotStreams\(/g)) {
    assert.ok(app.startsWith('setSlotStreams(s.streams)', m.index), 'setSlotStreams fuera del espejo del registro');
  }
  for (const m of app.matchAll(/setCameraMeta\(/g)) {
    assert.ok(app.startsWith('setCameraMeta(s.meta)', m.index), 'setCameraMeta fuera del espejo del registro');
  }
  assert.ok(!app.includes('slotStreamsRef.current = {'), 'un handler reescribe el ref de streams');
  assert.ok(!app.includes('cameraMetaRef.current = {'), 'un handler reescribe el ref de meta');
  assert.ok(!/cameraMetaRef\.current\[[^\]]+\]\s*=/.test(app), 'un handler muta la meta por el ref');
});

test('el CameraHub no existe ni se referencia en ninguna parte', () => {
  assert.equal(fs.existsSync(new URL('../src/engines/CameraHub.js', import.meta.url)), false);
  assert.ok(!app.includes('cameraHub'), 'App.jsx referencia el Hub');
  const index = fs.readFileSync(new URL('../src/engines/index.js', import.meta.url), 'utf8');
  assert.ok(!index.includes('CameraHub'), 'engines/index.js aun exporta el Hub');
});

test('getCamStream lee solo el espejo del registro', () => {
  const i = app.indexOf('const getCamStream');
  const seg = app.slice(i, i + 1400);
  assert.ok(seg.includes('slotStreams[slotIdx]'), 'getCamStream no lee el espejo');
  assert.ok(!seg.includes('getSlotStream'), 'getCamStream consulta otro registro');
});

test('cada camino coloca por el registro unico', () => {
  const lugares = [...app.matchAll(/cameraRegistry\.place\(/g)].length;
  assert.ok(lugares >= 8, `se esperaban >= 8 sitios de place (cloud x2, LAN x2, modal x2, USB x2, WiFi, pantalla, vuelta del motor, auto-apertura): hay ${lugares}`);
  assert.ok(app.includes('cameraRegistry.reserve(deviceId)'), 'el auto-despacho no reserva por el registro');
  assert.ok(app.includes('cameraRegistry.releaseByDevice(id)'), 'la desconexion LAN no libera por el registro');
  assert.ok(app.includes('cameraRegistry.release(placedSlot, { connectionId: `sala_${slotIdx}` })'), 'la desconexion cloud no libera por conexion');
  assert.ok(app.includes('cameraRegistry.compactFrom(removeIdx)'), 'removeCam no compacta por el registro');
  assert.ok(app.includes("import { cameraRegistry } from './cameras/cameraRegistry.mjs';"), 'falta el import del registro');
});
