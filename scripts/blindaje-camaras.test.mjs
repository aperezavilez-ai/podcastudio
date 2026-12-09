// blindaje-camaras.test.mjs — BLINDAJE del frente de camaras
// (orden de Luis, 2026-12-09: "blinda todo lo que ya funciona que no
// se rompa de nuevo"). Cada asercion corresponde a un comportamiento
// que Luis verifico EN VIVO en su maquina; si un cambio futuro rompe
// alguna, esta bateria lo detiene antes de publicar:
//   1. El registro unico es el unico dueno de las ranuras (sin Hub).
//   2. El motor no alimenta video desde remoteCams ni hereda CAM 2.
//   3. La guarda de presentacion de la baldosa sigue activa.
//   4. El aviso verde de remota conectada existe en cloud y en LAN.
//   5. El modal anuncia la remota en verde y "Verla aqui" no rebota.
//   6. La baldosa remota usa marco fijo (cover), como el programa.
//   7. La grabacion se copia a Descargas al detener.
//   8. La barra superior no tiene boton de transmision (vive solo en
//      la seccion Transmision y Redes).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const sinComentarios = (src) => src
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/^\s*\/\/.*$/gm, '');
const app = readFileSync(join(raiz, 'src/App.jsx'), 'utf8');
const appCodigo = sinComentarios(app);
const motor = sinComentarios(readFileSync(join(raiz, 'src/utils/masterBroadcastEngine.js'), 'utf8'));
const modal = readFileSync(join(raiz, 'src/components/CameraConnectModal.jsx'), 'utf8');

test('1. registro unico: no existe CameraHub y todo coloca por el registro', () => {
  assert.ok(!existsSync(join(raiz, 'src/engines/CameraHub.js')), 'CameraHub.js no debe existir');
  const colocaciones = (app.match(/cameraRegistry\.place\(/g) || []).length;
  assert.ok(colocaciones >= 8, `colocaciones por el registro: ${colocaciones} (minimo 8)`);
  assert.ok(app.includes('const syncCameraMirrors'), 'los espejos se alimentan solo del registro');
});

test('2. el motor no alimenta video desde remoteCams ni hereda CAM 2', () => {
  const ini = motor.indexOf('function syncVideoStreams()');
  const seccion = motor.slice(ini, motor.indexOf('\n}', ini));
  assert.ok(!seccion.includes('remoteCams'), 'syncVideoStreams no menciona remoteCams');
  assert.ok(!motor.includes('rc.slot ? rc.slot + 1 : 2'), 'sin respaldo a CAM 2');
});

test('3. la guarda de presentacion de la baldosa sigue activa', () => {
  assert.ok(app.includes('onStall'), 'VideoTile recibe onStall');
  assert.ok(app.includes("'baldosa'"), 'el canal [baldosa] de ventana-diag existe');
  assert.ok(app.includes('requestVideoFrameCallback'), 'la guarda vigila fotogramas presentados');
});

test('4. el aviso verde de remota conectada existe en cloud y en LAN', () => {
  const avisos = (app.match(/Cámara remota conectada en CAM/g) || []).length;
  assert.ok(avisos >= 2, `avisos verdes: ${avisos} (cloud + LAN)`);
});

test('5. el modal anuncia en verde y "Verla aqui" no rebota', () => {
  assert.ok(modal.includes('remotaNuevaEnOtroCanal'), 'deteccion de remota en otro canal');
  assert.ok(modal.includes('esRemotaConectada'), 'excepcion de auto-avance para la remota conectada');
});

test('6. la baldosa usa marco fijo cover (sin contain para remotas)', () => {
  assert.ok(!app.includes("? 'contain' : 'cover'"), 'el mosaico no elige contain');
});

test('7. la grabacion se copia a Descargas al detener', () => {
  assert.ok(app.includes('window.api.saveToDownloads'), 'saveToDownloads se invoca tras detener');
});

test('8. la barra superior no tiene boton de transmision', () => {
  assert.ok(!appCodigo.includes('TRANSMITIR EN VIVO'), 'sin boton TRANSMITIR en el codigo');
  assert.ok(!appCodigo.includes('DETENER EN VIVO'), 'sin boton DETENER en el codigo');
  assert.ok(app.includes('Configurar Transmisión'), 'la seccion Transmision y Redes conserva su boton');
  assert.ok(app.includes('REC MASTER'), 'la pastilla REC MASTER sigue en la barra');
});
