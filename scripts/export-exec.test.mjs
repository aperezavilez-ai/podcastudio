// ============================================================================
// Bateria de EJECUCION de la exportacion social (electron/export-args.js
// contra FFmpeg real).
//
// EL FALLO EN VIVO (2026-12-10): con el maestro ya valido, el pack
// exportaba los dos 16:9 (copia) pero TikTok 9:16 e Instagram 1:1
// FALLABAN siempre. Causa: con portada hay DOS flujos de video de
// salida (el programa filtrado y la imagen en copia) y los argumentos
// llevaban el filtro con -vf SIN CALIFICAR: FFmpeg lo amarraba al
// flujo en copia y rechazaba todo ("Filtering and streamcopy cannot
// be used together"). La bateria de argumentos (export-args.test.mjs)
// solo afirmaba cadenas: nunca ejecuto un solo argumento. Esta
// bateria EJECUTA los argumentos construidos contra un maestro real
// y verifica los flujos del archivo producido. Contra el codigo viejo
// el FFmpeg sale con error y no hay archivo: discrimina.
// ============================================================================

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { buildExportArgs } = require('../electron/export-args.js');

function findBin(name) {
  const r = spawnSync(name, ['-version'], { encoding: 'utf8' });
  return r.status === 0 ? name : null;
}
const ffmpegBin = findBin('ffmpeg');
const ffprobeBin = findBin('ffprobe');

function makeFixtures(tmp) {
  const master = path.join(tmp, 'master.mp4');
  const cover = path.join(tmp, 'cover.jpg');
  let r = spawnSync(ffmpegBin, ['-hide_banner', '-loglevel', 'error',
    '-f', 'lavfi', '-i', 'testsrc2=size=1920x1080:rate=30:duration=4',
    '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=4',
    '-c:v', 'libx264', '-preset', 'veryfast', '-b:v', '8000k', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', '-y', master], { encoding: 'utf8' });
  assert.equal(r.status, 0, `master: ${r.stderr}`);
  r = spawnSync(ffmpegBin, ['-hide_banner', '-loglevel', 'error',
    '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=1:duration=0.1',
    '-frames:v', '1', '-y', cover], { encoding: 'utf8' });
  assert.equal(r.status, 0, `cover: ${r.stderr}`);
  return { master, cover };
}

function probeStreams(file) {
  const r = spawnSync(ffprobeBin, ['-v', 'error', '-show_entries', 'stream=codec_type,width,height', '-of', 'csv', file], { encoding: 'utf8' });
  assert.equal(r.status, 0, `ffprobe: ${r.stderr}`);
  // En Windows la salida de ffprobe cierra cada linea con \r\n: sin
  // recortar el \r, 'video,1080,1920\r' jamas iguala 'video,1080,1920'
  // y la bateria marcaba en rojo una exportacion sana (en vivo
  // 2026-12-10: los flujos correctos estaban, el \r los escondia).
  return (r.stdout || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => l.replace(/^stream,/, ''));
}

for (const [formatKey, w, h] of [['9:16', 1080, 1920], ['1:1', 1080, 1080]]) {
  test(`export-exec: ${formatKey} smart-crop CON portada produce video+audio+portada`, { skip: !ffmpegBin || !ffprobeBin, timeout: 120000 }, () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ps-exp-'));
    try {
      const { master, cover } = makeFixtures(tmp);
      const out = path.join(tmp, `out_${formatKey.replace(':', 'x')}.mp4`);
      const built = buildExportArgs({
        sourcePath: master, outPath: out, formatKey, cropMode: 'smart-crop',
        encoder: 'libx264', sourceWidth: 1920, sourceHeight: 1080, coverPath: cover,
      });
      const r = spawnSync(ffmpegBin, built.args, { encoding: 'utf8' });
      assert.equal(r.status, 0, `ffmpeg debe cerrar limpio; stderr: ${(r.stderr || '').slice(-400)}`);
      assert.ok(fs.existsSync(out) && fs.statSync(out).size > 0, 'el archivo de salida existe');
      const streams = probeStreams(out);
      assert.ok(streams.includes(`video,${w},${h}`), `video principal ${w}x${h}; flujos: ${streams.join(' | ')}`);
      assert.ok(streams.some((s) => s.startsWith('audio')), 'audio presente');
      assert.ok(streams.filter((s) => s.startsWith('video')).length === 2, 'la portada viaja como segundo flujo de video');
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
}
