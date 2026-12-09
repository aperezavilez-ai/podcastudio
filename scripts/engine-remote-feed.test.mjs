// engine-remote-feed.test.mjs — La raiz del "secuestro" de CAM 2
// (2026-12-09): el motor tomaba video de la lista remoteCams (una lista
// de UI) con el respaldo "rc.slot ? rc.slot + 1 : 2": toda remota cuya
// entrada no trajera ranura (el camino LAN/WebRTC no la escribia) caia
// en CAM 2 y pisaba el elemento de su baldosa en cada sincronizacion —
// la baldosa alternaba entre la EasyCamera y el celular (titileo),
// mientras el registro y el PGM seguian correctos. Estas pruebas fijan
// que ese camino no vuelva:
//   1. syncVideoStreams NO alimenta ningun elemento desde remoteCams.
//   2. No queda ningun respaldo ": 2" para la ranura de una remota en el
//      motor (ni video ni audio).
//   3. La entrada remoteCams del camino LAN/WebRTC lleva su ranura.
//   4. La baldosa de una remota usa marco fijo (cover, como el PGM):
//      girar el celular ya no cambia el formato de la baldosa.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
// Las aserciones van sobre el CODIGO, no sobre los comentarios que
// documentan la correccion (que citan el patron viejo para explicarlo).
const sinComentarios = (src) => src
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/^\s*\/\/.*$/gm, '');
const motor = sinComentarios(readFileSync(join(raiz, 'src/utils/masterBroadcastEngine.js'), 'utf8'));
const app = readFileSync(join(raiz, 'src/App.jsx'), 'utf8');

test('el motor no alimenta video desde remoteCams', () => {
  const ini = motor.indexOf('function syncVideoStreams()');
  assert.ok(ini >= 0, 'syncVideoStreams existe');
  const seccion = motor.slice(ini, motor.indexOf('\n}', ini));
  assert.ok(!seccion.includes('remoteCams'), 'syncVideoStreams no menciona remoteCams');
  assert.ok(!seccion.includes('rc.stream'), 'syncVideoStreams no toca streams de la lista remota');
});

test('ningun respaldo ": 2" decide la ranura de una remota en el motor', () => {
  assert.ok(!motor.includes('rc.slot ? rc.slot + 1 : 2'), 'sin fallback a CAM 2');
  assert.ok(!/rc\.slot \?/.test(motor), 'ningun ternario sobre rc.slot en el motor');
});

test('la entrada remoteCams del camino LAN/WebRTC lleva su ranura', () => {
  assert.ok(
    app.includes('{ id, stream: stableStream, slot: targetSlot,'),
    'setRemoteCams de assignSlotOnce incluye slot: targetSlot',
  );
});

test('la baldosa usa marco fijo (cover) tambien para remotas', () => {
  assert.ok(!app.includes("? 'contain' : 'cover'"), 'ya no hay contain para remotas en el mosaico');
});
