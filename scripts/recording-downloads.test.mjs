// El video grabado cae DIRECTO en Descargas (orden de Luis, 2026-12-09):
// al finalizar la grabacion con exito, la app copia el MP4 maestro a la
// carpeta de Descargas de Windows por el puente save-to-downloads. La
// copia del proyecto queda como maestro de trabajo de la exportacion.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const main = readFileSync(new URL('../electron/main.js', import.meta.url), 'utf8');
const preload = readFileSync(new URL('../electron/preload.js', import.meta.url), 'utf8');

test('descargas: el handler del proceso principal copia a la carpeta de Descargas del sistema', () => {
  assert.ok(main.includes("ipcMain.handle('save-to-downloads'"), 'existe el handler save-to-downloads');
  assert.ok(main.includes("app.getPath('downloads')"), 'el destino es la carpeta de Descargas del sistema');
  assert.ok(preload.includes('saveToDownloads'), 'el puente del preload lo expone');
});

test('descargas: al detener la grabacion con exito se copia el maestro a Descargas', () => {
  const iStop = app.indexOf('stopRes = await window.api.stopRecording()');
  const iCopy = app.indexOf('window.api.saveToDownloads?.(', iStop);
  assert.ok(iStop > 0 && iCopy > iStop, 'la copia va despues de finalizar la grabacion');
  const bloque = app.slice(iCopy, iCopy + 900);
  assert.ok(bloque.includes('stopRes.path'), 'se copia el MP4 maestro finalizado');
  assert.ok(bloque.includes('Grabación guardada en Descargas'), 'el usuario ve el aviso de entrega en Descargas');
  assert.ok(bloque.includes('quedó en la carpeta del proyecto'), 'si la copia falla, se declara donde quedo (nada en silencio)');
});
