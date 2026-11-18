// ============================================================================
// v3.4.10 — PREVIEW DEL CALIBRADOR: la limpieza del efecto de dibujo
// pausaba y desadjuntaba el stream del <video> compartido sin ser su
// dueña (el dueño es el efecto de adjunte, deps [stream]). Al cambiar
// filterStyle/lutId/lookPreset — la sincronización al abrir el modal o
// cambiar de ranura — el preview quedaba negro permanente (reporte de
// Luis, CAM 2 en reposo, 2026-11-17). Estas pruebas fijan la propiedad
// sobre la fuente: la limpieza de dibujo no toca srcObject ni pause.
// ============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const src = fs.readFileSync(new URL('../src/components/CameraCalibratorModal.jsx', import.meta.url), 'utf8');

test('la limpieza del efecto de dibujo no desadjunta ni pausa el vídeo compartido', () => {
  const iDibujo = src.indexOf('requestAnimationFrame(render)');
  assert.ok(iDibujo > 0, 'el bucle de dibujo existe');
  const tramo = src.slice(iDibujo, iDibujo + 1400);
  assert.ok(!/srcObject\s*=\s*null/.test(tramo), 'la limpieza de dibujo NO pone srcObject = null');
  assert.ok(!/\.pause\(\)/.test(tramo), 'la limpieza de dibujo NO pausa el vídeo');
  assert.ok(/cancelAnimationFrame/.test(tramo), 'la limpieza sí detiene su propio bucle');
});

test('el efecto dueño sigue adjuntando el stream al vídeo', () => {
  assert.ok(/v\.srcObject !== stream/.test(src) && /v\.srcObject = stream/.test(src), 'el efecto de adjunte asigna el stream');
  assert.ok(/\}, \[stream\]\)/.test(src), 'el efecto de adjunte depende solo de [stream]');
});
