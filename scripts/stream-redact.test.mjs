// Redacción RTMP en el registro: ninguna clave llega a disco.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { redactStreamText } = require('../electron/stream-error.js');

test('redactStreamText oculta la clave en URLs RTMPS de errores y tuberías', () => {
  const key = 'live_123456_SECRETO';
  const line = `[rtmps @ 0x1] error abriendo rtmps://live-api-s.facebook.com:443/rtmp/${key} fin`;
  const out = redactStreamText(line);
  assert.ok(!out.includes(key), 'la clave no sobrevive en el texto redactado');
  assert.ok(out.includes('live-api-s.facebook.com'), 'el host se conserva para diagnosticar');
  assert.ok(out.includes('[clave oculta]'));
});

test('redactStreamText oculta query strings y el último segmento en rtmp simple', () => {
  const out = redactStreamText('location=rtmp://a.rtmp.youtube.com/live2/abc-def?secret=1');
  assert.ok(!out.includes('abc-def'));
  assert.ok(!out.includes('secret=1'));
});

test('redactStreamText no toca texto sin URLs RTMP', () => {
  assert.equal(redactStreamText('Destino conectado a 4500 kbps'), 'Destino conectado a 4500 kbps');
});
