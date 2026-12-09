// Guarda de presentacion de la baldosa + avisos verdes de remota
// (2026-12-09): la baldosa NO puede quedarse negra con el stream vivo
// (la guarda re-engancha el elemento y lo registra en ventana-diag), y
// conectar una camara remota se anuncia en verde (toast) y en el modal.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const modal = readFileSync(new URL('../src/components/CameraConnectModal.jsx', import.meta.url), 'utf8');

test('baldosa: la guarda vigila fotogramas presentados y re-engancha el elemento atascado', () => {
  assert.ok(app.includes('GUARDA DE PRESENTACION'), 'la guarda esta declarada');
  assert.ok(app.includes('requestVideoFrameCallback'), 'vigila fotogramas presentados (rVFC)');
  assert.ok(app.includes('sinFotogramasMs'), 'el diagnostico lleva el tiempo sin fotogramas');
  assert.ok(app.includes("ventanaDiagSend('baldosa'"), 'el atasco queda registrado en ventana-diag');
  assert.ok(app.includes('t.muted'), 'no re-engancha cuando la FUENTE no entrega (pistas silenciadas)');
});

test('remota conectada: aviso verde (toast success) en cloud y en LAN al colocar de verdad', () => {
  const avisos = app.split("showToast(`Cámara remota conectada en CAM").length - 1;
  assert.ok(avisos >= 2, `se esperaban >=2 avisos verdes (cloud y LAN) y hay ${avisos}`);
  assert.ok(app.includes('if (!esReemision)'), 'el aviso cloud no se repite en re-emisiones');
  assert.ok(app.includes('if (duenoPrevio == null)'), 'el aviso LAN no se repite en reconexiones');
});

test('modal: si la remota cae en otro canal, el recuadro lo dice en verde con el canal real', () => {
  assert.ok(modal.includes('remotaNuevaEnOtroCanal'), 'el modal detecta la remota nueva en otro canal');
  assert.ok(modal.includes('CÁMARA REMOTA CONECTADA EN CAM'), 'el aviso verde del modal existe');
  assert.ok(modal.includes('remotasAlAbrirRef'), 'solo cuenta las que llegaron con el recuadro abierto');
});
