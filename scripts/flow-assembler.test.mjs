// ============================================================================
// Bateria del ENSAMBLADOR del flujo WebM (electron/program-core.js).
//
// El fallo en vivo (2026-12-09): el MediaRecorder entrega su flujo en
// fragmentos SIN garantizar que la cabecera EBML venga alineada al
// inicio de uno — el volcado flujo-dump.bin probo un flujo concatenado
// VALIDO (Matroska, Opus + H264 1080p) cuyo primer fragmento media
// 1 byte (0x1A) y cuya firma quedaba partida entre fragmentos. La
// deteccion vieja exigia la firma al frente de UN fragmento: ninguno
// la traia, todo se descartaba y el maestro quedaba en 0 bytes
// ("EBML header parsing failed", "ningun rango completo").
//
// Esta bateria alimenta el nucleo con UN WebM real re-troceado en la
// forma exacta del fallo: la firma partida en los offsets 1, 2 y 3, y
// el corte dentro del DocType. En cada forma, la grabacion debe
// derivar un MP4 valido. Contra el codigo viejo, las formas partidas
// mueren de hambre (waitForFlow = false): la bateria discrimina.
// ============================================================================

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createProgramCore } = require('../electron/program-core.js');
const { createStreamEncoderSession } = require('../electron/stream-encoder.js');
const { classifyStreamError } = require('../electron/stream-error.js');

function findBin(name) {
  const r = spawnSync(name, ['-version'], { encoding: 'utf8' });
  return r.status === 0 ? name : null;
}
const ffmpegBin = findBin('ffmpeg');
const ffprobeBin = findBin('ffprobe');

function generateWebm(file) {
  const r = spawnSync(ffmpegBin, ['-hide_banner', '-loglevel', 'error',
    '-f', 'lavfi', '-i', 'testsrc=size=640x360:rate=30:duration=5',
    '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=5',
    '-c:v', 'libvpx', '-b:v', '800k', '-deadline', 'realtime', '-cpu-used', '5',
    '-c:a', 'libopus', '-f', 'webm', '-y', file], { encoding: 'utf8' });
  assert.equal(r.status, 0, `ffmpeg generador: ${r.stderr}`);
  return fs.readFileSync(file);
}

function makeCore(tmp, logs) {
  const session = createStreamEncoderSession({ spawnImpl: spawn, ffmpegPath: ffmpegBin });
  return createProgramCore({
    spawnImpl: spawn,
    ffmpegPath: ffmpegBin,
    sessionEncoder: session,
    classifyError: classifyStreamError,
    log: (line) => logs.push(String(line)),
    sessionsDir: path.join(tmp, 'sessions'),
    selfTestDir: path.join(tmp, 'selftest'),
  });
}

async function feedInSlices(core, webm, firstCuts) {
  let off = 0;
  for (const len of firstCuts) {
    core.writeWebmChunk(webm.subarray(off, off + len));
    off += len;
    await new Promise((r) => setTimeout(r, 5));
  }
  while (off < webm.length) {
    const len = Math.min(8192, webm.length - off);
    core.writeWebmChunk(webm.subarray(off, off + len));
    off += len;
    await new Promise((r) => setTimeout(r, 1));
  }
}

async function recordAndStop(t, webm, firstCuts, label) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ps-asm-'));
  const logs = [];
  const core = makeCore(tmp, logs);
  t.after(async () => { try { await core.shutdown(); } catch {} });
  const partialPath = path.join(tmp, 'programa.partial.mp4');
  core.setSessionActive(true);
  const attach = await core.attachRecording({ partialPath });
  assert.equal(attach.success, true, `${label}: attach: ${JSON.stringify(attach)}`);
  await feedInSlices(core, webm, firstCuts);
  const flow = await core.waitForFlow(25000);
  assert.equal(flow, true, `${label}: el flujo ensamblado debe superar la compuerta; logs: ${logs.slice(-5).join(' | ')}`);
  // El archivo se alimenta de golpe (no en tiempo real): hay que
  // esperar a que el codificador DRENE la cola — los bytes del rango
  // dejan de crecer — antes de detener, o el MP4 sale truncado.
  const deadline = Date.now() + 40000;
  let lastBytes = -1;
  let stable = 0;
  for (;;) {
    const st = core.getRecordingState();
    const bytes = st?.bytesWritten ?? 0;
    if (bytes > 20000 && bytes === lastBytes) { stable += 1; if (stable >= 4) break; }
    else stable = 0;
    lastBytes = bytes;
    if (Date.now() > deadline) assert.fail(`${label}: la grabacion no dreno (real: ${bytes}); logs: ${logs.slice(-5).join(' | ')}`);
    await new Promise((r) => setTimeout(r, 500));
  }
  const stopRes = await core.stopRecording();
  assert.equal(stopRes.code, 0, `${label}: stopRecording: ${JSON.stringify(stopRes)}; logs: ${logs.slice(-5).join(' | ')}`);
  assert.ok(fs.existsSync(partialPath), `${label}: el MP4 derivado existe`);
  if (ffprobeBin) {
    const probe = spawnSync(ffprobeBin, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', partialPath], { encoding: 'utf8' });
    const d = parseFloat((probe.stdout || '').trim());
    assert.ok(Number.isFinite(d) && d > 3, `${label}: el MP4 dura >3 s (real: ${d})`);
  }
  await core.shutdown();
  fs.rmSync(tmp, { recursive: true, force: true });
}

test('ensamblador: flujo sano en lonchas normales (control)', { skip: !ffmpegBin, timeout: 120000 }, async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ps-gen-'));
  const webm = generateWebm(path.join(tmp, 'in.webm'));
  fs.rmSync(tmp, { recursive: true, force: true });
  await recordAndStop(t, webm, [], 'control');
});

test('ensamblador: la firma EBML partida tras el byte 1 (la forma exacta del fallo en vivo)', { skip: !ffmpegBin, timeout: 120000 }, async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ps-gen-'));
  const webm = generateWebm(path.join(tmp, 'in.webm'));
  fs.rmSync(tmp, { recursive: true, force: true });
  await recordAndStop(t, webm, [1, 7, 64], 'firma-tras-1');
});

test('ensamblador: la firma partida en 2 y el corte dentro del DocType', { skip: !ffmpegBin, timeout: 120000 }, async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ps-gen-'));
  const webm = generateWebm(path.join(tmp, 'in.webm'));
  fs.rmSync(tmp, { recursive: true, force: true });
  await recordAndStop(t, webm, [2, 1, 29, 128], 'firma-en-2-y-doctype');
});
