// modal-view-remote.test.mjs — El boton "Verla aqui" de la caja verde
// (2026-12-09): fijaba el canal de la remota recien conectada y el
// efecto de auto-avance del recuadro (pestana remota + ranura ocupada =
// saltar a la siguiente libre) lo regresaba en el mismo ciclo — la
// vista solo parpadeaba. La excepcion: una ranura ocupada por una
// REMOTA conectada no auto-avanza, porque el recuadro tiene vista de
// conectada (preview) para ella. Estas pruebas fijan esa excepcion y
// que la caja verde con su boton siguen existiendo.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const modal = readFileSync(join(raiz, 'src/components/CameraConnectModal.jsx'), 'utf8');

test('el auto-avance de la pestana remota exime a la remota conectada', () => {
  assert.ok(modal.includes('esRemotaConectada'), 'existe la excepcion de remota conectada');
  assert.ok(
    modal.includes("metaOcupante?.type === 'remote'") && modal.includes("metaOcupante?.type === 'mobile'"),
    'la excepcion reconoce remotas y moviles por su meta',
  );
  assert.ok(
    modal.includes('const isOccupied = !esRemotaConectada &&'),
    'la ocupacion que auto-avanza excluye a la remota conectada',
  );
});

test('la caja verde con "Verla aqui" sigue llevando al canal real', () => {
  assert.ok(modal.includes('remotaNuevaEnOtroCanal'), 'la deteccion de remota en otro canal existe');
  assert.ok(modal.includes('onClick={() => setTargetSlot(remotaNuevaEnOtroCanal)}'), 'el boton fija el canal de la remota');
});
