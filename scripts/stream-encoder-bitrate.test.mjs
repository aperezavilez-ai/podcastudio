// Fase 3 — el bitrate del codificador de streaming lo manda el PERFIL.
// Antes buildStreamEncoderArgs llevaba 4500k cableados en los tres
// codificadores y el -maxrate del llamador solo recortaba el pico.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { buildStreamEncoderArgs } = require('../electron/stream-encoder.js');

function rateOf(args) {
  const i = args.indexOf('-b:v');
  return i >= 0 ? args[i + 1] : null;
}

test('el bitrate pedido llega a los tres codificadores', () => {
  assert.equal(rateOf(buildStreamEncoderArgs('h264_nvenc', 4, 8000)), '8000k');
  assert.equal(rateOf(buildStreamEncoderArgs('h264_mf', 4, 2500)), '2500k');
  assert.equal(rateOf(buildStreamEncoderArgs('libx264', 4, 12000)), '12000k');
});

test('sin bitrate explícito conserva el histórico 4500k', () => {
  assert.equal(rateOf(buildStreamEncoderArgs('h264_nvenc', 4)), '4500k');
  assert.equal(rateOf(buildStreamEncoderArgs('libx264', 2)), '4500k');
});

test('un bitrate inválido o diminuto se acota a un piso sano', () => {
  assert.equal(rateOf(buildStreamEncoderArgs('h264_mf', 4, 0)), '4500k');
  assert.equal(rateOf(buildStreamEncoderArgs('h264_mf', 4, 50)), '200k');
  assert.equal(rateOf(buildStreamEncoderArgs('h264_mf', 4, NaN)), '4500k');
});
