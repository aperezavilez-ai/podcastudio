// Flujo visible: el contrato renderer->nucleo es WebM y cada eslabon
// se declara en el registro. Regresion viva 2026-12-09: la sesion
// entera quedaba en 0 bytes sin una sola linea que dijera que llegaba
// (o no llegaba) al nucleo, con que mime grababa el renderer o si la
// cabecera EBML existio. Estas aserciones congelan la costura nueva.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const sinComentarios = (src) => src.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');

test('motor: en Electron el grabador SOLO puede elegir WebM (MP4 queda solo para web pura)', () => {
  const src = sinComentarios(read('src/utils/masterBroadcastEngine.js'));
  const bloque = src.slice(src.indexOf('const preferredMimes'), src.indexOf('const esWebPuro'));
  assert.ok(bloque.length > 0, 'bloque preferredMimes localizado');
  assert.ok(!bloque.includes('video/mp4'), 'la lista de Electron no contiene MP4: el nucleo consume WebM');
  assert.ok(src.includes('mimesMp4Primero'), 'el MP4 primero de navegador puro se conserva');
  assert.ok(src.includes('esWebPuro'), 'la distincion web puro / Electron se conserva');
});

test('motor: la identidad del grabador es consultable (mime, estado, cabecera)', () => {
  const src = read('src/utils/masterBroadcastEngine.js');
  assert.ok(src.includes('export function getMasterRecorderInfo()'));
  assert.ok(src.includes('cabeceraEBML='));
});

test('renderer: cada arranque de flujo reporta el grabador al nucleo', () => {
  const src = sinComentarios(read('src/App.jsx'));
  assert.ok(src.includes('getMasterRecorderInfo'));
  assert.ok(src.includes('reportRecorderInfoToCore'));
  const llamadas = src.split('reportRecorderInfoToCore();').length - 1;
  assert.ok(llamadas >= 2, `reporte en el arranque general y en grabar (hay ${llamadas})`);
});

test('puente y proceso principal: el reporte llega al registro', () => {
  assert.ok(read('electron/preload.js').includes("reportRecorderInfo: (text) => ipcRenderer.send('program-recorder-info'"));
  assert.ok(read('electron/main.js').includes("ipcMain.on('program-recorder-info'"));
  assert.ok(read('electron/main.js').includes('grabador del renderer:'));
});

test('nucleo: el censo del flujo escribe el primer fragmento, los descartes y la cabecera', () => {
  const src = read('electron/program-core.js');
  assert.ok(src.includes('[flujo] primer fragmento de la generacion'));
  assert.ok(src.includes('[flujo] fragmento descartado sin cabecera'));
  assert.ok(src.includes('[flujo] cabecera EBML alimentada al codificador'));
  assert.ok(src.includes('flowCensus = { seen: 0, discarded: 0, headerFed: false }'), 'el censo renace con cada codificador');
});

test('volcado de diagnostico: el nucleo guarda verbatim los primeros bytes del flujo', () => {
  const core = read('electron/program-core.js');
  assert.ok(core.includes('flujo-dump.bin'), 'el volcado vive junto al registro');
  assert.ok(core.includes('flowDumpPush(buf)'), 'cada fragmento que llega se vuelca antes de cualquier descarte');
  assert.ok(core.includes('volcado de diagnostico escrito'), 'la escritura del volcado se declara en el registro');
});

test('censo con hex: los primeros bytes del flujo se escriben en ambos extremos de la costura', () => {
  const core = read('electron/program-core.js');
  assert.ok(core.includes('hex=${hex}'), 'el nucleo vuelca los primeros 16 bytes de lo que recibe');
  const engine = read('src/utils/masterBroadcastEngine.js');
  assert.ok(engine.includes('primerosBytes='), 'el motor declara los primeros bytes que entrega');
  assert.ok(engine.includes('firstChunkHex = null'), 'el hex renace con cada grabador');
});
