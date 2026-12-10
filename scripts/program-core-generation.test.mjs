// ============================================================================
// Generación del flujo WebM = frontera EBML (corrección 2026-12-08).
//
// EL FALLO EN VIVO (máquina de Luis, streaming.log 2026-12-09T01:14–01:16Z):
// el MediaRecorder del renderer reinicia en cada arranque de grabación /
// directo / autoprueba y emite una cabecera EBML NUEVA (otra generación
// del contenedor, marcas de tiempo desde cero). El núcleo empalmaba los
// clusters de la generación nueva en el demuxer FFmpeg vivo: «EBML
// header parsing failed», el codificador moría y el archivo maestro de
// sesión quedaba en 0 bytes — sin keyframes no hay rangos, y al detener
// la grabación saltaba «no capturó ningún rango completo». Todos los
// master-*.flv de la máquina medían 0 bytes.
//
// LA REGLA QUE ESTA BATERÍA BLINDA: una cabecera EBML que llega con el
// codificador ya alimentado ROTA el grafo (codificador + archivo de
// sesión nuevos); la grabación congela su rango en el archivo viejo y
// abre el siguiente en el nuevo. Ninguna generación se empalma en otra.
//
// Se prueba contra el núcleo real con un spawn falso determinista: el
// «FFmpeg» falso emite por stdout el FLV sintético que el propio repo
// usa en program-core.test.mjs (cabecera + secuencias AVC/AAC +
// keyframes), así el scanner del archivo maestro ve etiquetas reales.
// ============================================================================

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { createProgramCore } = require('../electron/program-core.js');

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const coreSource = fs.readFileSync(path.join(repoRoot, 'electron', 'program-core.js'), 'utf8');

// ---------- FLV sintético (mismo patrón que program-core.test.mjs) ----------
function flvHeader() {
  return Buffer.from([0x46, 0x4c, 0x56, 0x01, 0x05, 0, 0, 0, 9, 0, 0, 0, 0]);
}
function flvTag(type, timestamp, payload) {
  const head = Buffer.alloc(11);
  head[0] = type;
  head.writeUIntBE(payload.length, 1, 3);
  head.writeUIntBE(timestamp & 0xffffff, 4, 3);
  head[7] = (timestamp >> 24) & 0xff;
  const prev = Buffer.alloc(4);
  prev.writeUInt32BE(11 + payload.length, 0);
  return Buffer.concat([head, payload, prev]);
}
function flvGenBytes() {
  const parts = [flvHeader()];
  parts.push(flvTag(9, 0, Buffer.from([0x17, 0x00, 0, 0, 0, 1, 2, 3, 4]))); // AVC seq
  parts.push(flvTag(8, 0, Buffer.from([0xaf, 0x00, 0x11, 0x90]))); // AAC seq
  parts.push(flvTag(9, 0, Buffer.from([0x17, 0x01, 0, 0, 0, 9, 9, 9]))); // keyframe
  parts.push(flvTag(9, 33, Buffer.from([0x27, 0x01, 0, 0, 0, 5, 5])));
  parts.push(flvTag(8, 33, Buffer.from([0xaf, 0x01, 7, 7, 7])));
  parts.push(flvTag(9, 66, Buffer.from([0x17, 0x01, 0, 0, 0, 8, 8, 8]))); // keyframe
  parts.push(flvTag(9, 99, Buffer.from([0x27, 0x01, 0, 0, 0, 6, 6])));
  return Buffer.concat(parts);
}

// Cabeceras minimas REALISTAS (2026-12-09): el ensamblador del flujo
// valida una cabecera por su DocType (webm/matroska tras la firma,
// como en el flujo real de Chrome); una firma pelada ya no basta.
const EBML_A = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0xa3, 0x42, 0x82, 0x88]), Buffer.from('matroska', 'ascii')]);
const EBML_B = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0xa3, 0x42, 0x82, 0x84]), Buffer.from('webm', 'ascii')]);

function makeFakeProc() {
  const proc = new EventEmitter();
  proc.stdin = new PassThrough();
  proc.stdout = new PassThrough();
  proc.stderr = new PassThrough();
  proc.stdio = [proc.stdin, proc.stdout, proc.stderr, new PassThrough()];
  proc.exitCode = null;
  proc.signalCode = null;
  proc.kill = () => {
    if (proc.exitCode === null) {
      proc.exitCode = 0;
      proc.emit('close', 0);
    }
    return true;
  };
  return proc;
}

const tick = (ms = 60) => new Promise((r) => setTimeout(r, ms));

async function waitFor(cond, timeoutMs = 3000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (cond()) return true;
    await tick(25);
  }
  return cond();
}

test('generación WebM: una cabecera EBML nueva rota el grafo y la grabación sigue en el archivo nuevo', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ps-gen-'));
  const procs = [];
  const spawnImpl = () => {
    const proc = makeFakeProc();
    procs.push(proc);
    return proc;
  };
  const core = createProgramCore({
    ffmpegPath: 'ffmpeg',
    sessionsDir: tmp,
    selfTestDir: path.join(tmp, 'selftest'),
    spawnImpl,
    log: () => {},
  });
  try {
    const attach = await core.attachRecording({ partialPath: path.join(tmp, 'out.partial.mp4') });
    assert.equal(attach.success, true);
    assert.equal(procs.length, 1, 'el enganche arranca el primer codificador');
    const file1 = core.getState().sessionFile;
    assert.ok(file1 && file1.endsWith('.flv'));

    // Generación A: cabecera + flujo FLV del codificador falso.
    core.writeWebmChunk(EBML_A);
    await tick();
    assert.equal(procs.length, 1, 'la primera cabecera NO rota: abre la generación');
    procs[0].stdout.write(flvGenBytes());
    const grew = await waitFor(() => {
      try { return fs.statSync(file1).size > 0; } catch { return false; }
    });
    assert.ok(grew, 'el archivo maestro de la generación A recibe bytes');
    const stateA = core.getRecordingState();
    assert.ok(stateA && !stateA.failure);

    // Generación B: el renderer reinició su MediaRecorder (otra cabecera).
    core.writeWebmChunk(EBML_B);
    await tick();
    assert.equal(procs.length, 2, 'la cabecera nueva con el codificador alimentado ROTA el grafo');
    const file2 = core.getState().sessionFile;
    assert.ok(file2 && file2 !== file1, 'la rotación abre un archivo de sesión nuevo');

    procs[1].stdout.write(flvGenBytes());
    const grew2 = await waitFor(() => {
      try { return fs.statSync(file2).size > 0; } catch { return false; }
    });
    assert.ok(grew2, 'el archivo maestro de la generación B recibe bytes');
    const stateB = core.getRecordingState();
    assert.ok(stateB && !stateB.failure, 'la grabación no se declara fallida por la rotación');
    assert.ok(stateB.bytesWritten > 0, 'la grabación conserva bytes útiles entre generaciones (rango A congelado + rango B)');
  } finally {
    try { core.shutdown(); } catch {}
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('generación WebM: invariantes de cableado en el núcleo', () => {
  assert.ok(coreSource.includes('rotación de generación del flujo WebM'),
    'writeWebm rota el grafo ante una cabecera EBML con el codificador alimentado');
  assert.ok(coreSource.includes('destinations.size > 0 || hadRecording'),
    'si el codificador cae con una grabación activa, el grafo renace (no queda muerto en silencio)');
});
