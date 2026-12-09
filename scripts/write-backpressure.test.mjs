// Fase 3 — writeWithBackpressure debe asentarse por TODAS las vías.
// Regresión del cuelgue en Windows: write() devolvía false (tubo lleno)
// y el FFmpeg del destino moría sin emitir 'drain' ni llamar al callback
// de escritura; la promesa quedaba pendiente para siempre y la batería
// program-core terminaba con «Promise resolution is still pending but
// the event loop has already resolved» (313 s, pruebas en verde).
import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { writeWithBackpressure, killProcHard } = require('../electron/program-core.js');

function fakeStream(writeResult) {
  const s = new EventEmitter();
  s.destroyed = false;
  s.write = (buf, cb) => writeResult;
  return s;
}
function fakeProc() {
  return new EventEmitter();
}
async function settlesWithin(promise, ms = 1000) {
  return Promise.race([
    promise.then(() => 'resolved', (e) => `rejected:${e.message}`),
    new Promise((r) => setTimeout(() => r('PENDING'), ms)),
  ]);
}

test('write inmediato (true) resuelve sin esperar drain', async () => {
  const out = await settlesWithin(writeWithBackpressure(fakeStream(true), Buffer.from('x'), fakeProc()));
  assert.equal(out, 'resolved');
});

test('backpressure: drain asienta la promesa', async () => {
  const s = fakeStream(false);
  const p = writeWithBackpressure(s, Buffer.from('x'), fakeProc());
  setImmediate(() => s.emit('drain'));
  assert.equal(await settlesWithin(p), 'resolved');
});

test('backpressure: si el PROCESO muere sin drain, la promesa se rechaza (el cuelgue de Windows)', async () => {
  const s = fakeStream(false);
  const proc = fakeProc();
  const p = writeWithBackpressure(s, Buffer.from('x'), proc);
  setImmediate(() => proc.emit('close', 1));
  const out = await settlesWithin(p);
  assert.match(out, /^rejected:/);
});

test('backpressure: si el stdin se cierra sin drain, la promesa se rechaza', async () => {
  const s = fakeStream(false);
  const p = writeWithBackpressure(s, Buffer.from('x'), fakeProc());
  setImmediate(() => s.emit('close'));
  const out = await settlesWithin(p);
  assert.match(out, /^rejected:/);
});

test('backpressure: el callback de write con exito asienta aunque drain NUNCA llegue (el cuelgue en vivo)', async () => {
  // Forma exacta del fallo en la maquina de Luis: write() devuelve
  // false, Node entrega el dato y llama al callback sin error, pero
  // 'drain' jamas se emite en el tubo del proceso hijo. El codigo
  // anterior ignoraba el exito del callback y la promesa quedaba
  // pendiente para siempre: la cola de admision moria y el maestro
  // quedaba en 0 bytes sin una sola linea en el registro.
  const s = new EventEmitter();
  s.destroyed = false;
  s.write = (buf, cb) => { setImmediate(() => cb(null)); return false; };
  const out = await settlesWithin(writeWithBackpressure(s, Buffer.from('x'), fakeProc()));
  assert.equal(out, 'resolved');
});

test('backpressure: sin callback ni drain, el plazo rechaza en vez de colgar en silencio', async () => {
  const s = fakeStream(false);
  s.destroy = () => {};
  const out = await settlesWithin(writeWithBackpressure(s, Buffer.from('x'), fakeProc(), { timeoutMs: 60 }), 1000);
  assert.match(out, /^rejected:.*sin drenar/);
});

test('stdin destruido de entrada: rechazo inmediato', async () => {
  const s = fakeStream(true);
  s.destroyed = true;
  const out = await settlesWithin(writeWithBackpressure(s, Buffer.from('x'), fakeProc()));
  assert.match(out, /^rejected:/);
});

// --- killProcHard: la escalada que garantiza la muerte del hijo ---
function fakeChild() {
  const p = new EventEmitter();
  p.stdin = { destroy() {} };
  p.exitCode = null;
  p.signalCode = null;
  p.signals = [];
  p.kill = (sig) => { p.signals.push(sig); return true; };
  return p;
}

test('killProcHard: un hijo que ya cerro no recibe ninguna senal', () => {
  const p = fakeChild();
  p.exitCode = 0;
  killProcHard(p);
  assert.deepEqual(p.signals, []);
});

test('killProcHard: SIGINT primero; si el hijo cierra, no hay escalada', async () => {
  const p = fakeChild();
  killProcHard(p);
  assert.deepEqual(p.signals, ['SIGINT']);
  p.exitCode = 0;
  await new Promise((r) => setTimeout(r, 1700));
  assert.deepEqual(p.signals, ['SIGINT']);
});

test('killProcHard: si el hijo ignora SIGINT, a los 1,5 s llega SIGKILL', async () => {
  const p = fakeChild();
  killProcHard(p);
  await new Promise((r) => setTimeout(r, 1700));
  assert.deepEqual(p.signals, ['SIGINT', 'SIGKILL']);
});
