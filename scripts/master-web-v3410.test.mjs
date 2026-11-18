// ============================================================================
// v3.4.10 — DESCARGAS WEB VERACES. El juicio web de Luis (2026-11-17):
// «sí graba pero al descargar simplemente grabó 1 segundo». Medido por
// Lu en su reproducción: el «Master MP4» era el WebM crudo de
// MediaRecorder (duración N/A en la sonda) con el nombre forzado a
// .mp4, y los formatos 16:9 estampaban la duración DECLARADA por el
// temporizador, no la del medio. Estas pruebas fijan sobre la fuente:
// (1) el Master web se nombra por su contenedor real y estampa la
// duración medida; (2) los 16:9 miden antes de estampar; (3) el botón
// ya no promete «MP4»; (4) en navegador puro el MP4 va primero en la
// preferencia de MediaRecorder y en Electron el orden no se toca.
// ============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const app = fs.readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const modal = fs.readFileSync(new URL('../src/components/MultiFormatExportModal.jsx', import.meta.url), 'utf8');
const engine = fs.readFileSync(new URL('../src/utils/masterBroadcastEngine.js', import.meta.url), 'utf8');
const fix = fs.readFileSync(new URL('../src/utils/fixWebmDuration.js', import.meta.url), 'utf8');

test('fixWebmDuration.js exporta el medidor de duración real', () => {
  assert.ok(/export function medirDuracionBlob/.test(fix), 'medirDuracionBlob existe');
  assert.ok(/MAX_SAFE_INTEGER/.test(fix), 'la medición usa la búsqueda más allá del final');
});

test('el Master web se nombra por su contenedor real y estampa la duración medida', () => {
  const i = app.indexOf('onDownloadMp4={async (rec)');
  assert.ok(i > 0, 'el handler de descarga del Master existe');
  const tramo = app.slice(i, i + 2400);
  assert.ok(/medirDuracionBlob\(blobSalida\)/.test(tramo), 'mide la duración del blob antes de entregar');
  assert.ok(/fixWebmDuration\(blobSalida/.test(tramo), 'estampa la duración medida en el WebM');
  assert.ok(/esMp4Real \? 'mp4' : 'webm'/.test(tramo), 'la extensión sale del contenedor real');
  assert.ok(!/\.mp4`/.test(tramo.replace(/esMp4Real \? 'mp4' : 'webm'/, '')), 'no queda nombre .mp4 forzado en la rama web');
});

test('los formatos 16:9 del modal miden la duración antes de estamparla', () => {
  const usos = modal.match(/medirDuracionBlob\(outputBlob\)/g) || [];
  assert.ok(usos.length >= 2, `ambas ramas 16:9 miden (halladas: ${usos.length})`);
  assert.ok(!/Math\.round\(\(recording\.duration \|\| 1\) \* 1000\)/.test(modal), 'ya no se estampa la duración declarada a ciegas');
});

test('el botón de descarga ya no promete MP4', () => {
  assert.ok(!modal.includes('Descargar Master MP4'), 'la etiqueta «Descargar Master MP4» desapareció');
  assert.ok(modal.includes('Descargar Master'), 'la etiqueta veraz «Descargar Master» está');
});

test('navegador puro: MP4 primero; Electron: orden histórico intacto', () => {
  assert.ok(/const esWebPuro = typeof window !== 'undefined' && !window\.api;/.test(engine), 'la guarda de navegador puro existe');
  assert.ok(/esWebPuro \? \[\.\.\.mimesMp4Primero, \.\.\.preferredMimes\] : preferredMimes/.test(engine), 'el MP4 solo adelanta en web puro');
  const iHist = engine.indexOf("'video/webm;codecs=vp8,opus'");
  assert.ok(iHist > 0, 'la lista histórica de WebM sigue presente para Electron');
});
