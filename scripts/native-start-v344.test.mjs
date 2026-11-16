// ============================================================================
// v3.4.4 — arranque nativo sin carrera ni doble clic.
//
// Contexto (juicio en vivo de la v3.4.3, 2026-11-16): tras grabar y
// detener, Transmitir (y el segundo Grabar) murieron con error SIN que
// el motor escribiera una sola línea: el rechazo ocurrió en la ventana,
// antes de llamar al motor. Dos defectos lo hacían posible:
//
//  1. La rama «sin stream» de etiquetaLocalElegible solo miraba el
//     registro de liberadas: si ese registro no estaba en el instante
//     del clic, la cámara de programa se juzgaba inexistente aunque su
//     identidad constara en la meta de la propia ranura.
//  2. La guarda de arranque (nativeRecordPendingRef /
//     nativeStreamPendingRef) solo se armaba AL FINAL del arranque,
//     tras la respuesta del motor: durante los segundos del lanzamiento
//     un segundo clic volvía a llamar start() y el motor lo rechazaba
//     con «Ya hay una sesión…» sin dejar registro. El estado
//     isStartingRecording (botón deshabilitado, «INICIANDO…») solo
//     servía a la cadena heredada.
//
// Estas pruebas fijan ambas conductas: si alguien las deshace, la
// suite lo grita antes de que Luis lo sufra en vivo.
// ============================================================================

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { componerFuentesPrograma } from '../src/utils/nativeProgramSources.mjs';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const appSource = fs.readFileSync(path.join(repoRoot, 'src', 'App.jsx'), 'utf8');
const sourcesSource = fs.readFileSync(path.join(repoRoot, 'src', 'utils', 'nativeProgramSources.mjs'), 'utf8');
const mainSource = fs.readFileSync(path.join(repoRoot, 'electron', 'main.js'), 'utf8');
const preloadSource = fs.readFileSync(path.join(repoRoot, 'electron', 'preload.js'), 'utf8');

const cuerpo = (desde, hasta) => {
  const i = appSource.indexOf(desde);
  const j = appSource.indexOf(hasta);
  assert.ok(i >= 0, `no se encontró ${desde}`);
  assert.ok(j > i, `no se encontró ${hasta} después de ${desde}`);
  return appSource.slice(i, j);
};

// ---------------------------------------------------------------------------
// Fix 1 — elegibilidad sin stream: el juego completo de candidatas
// ---------------------------------------------------------------------------

test('v3.4.4 · sin stream y SIN registro de liberadas: la identidad de la meta compone la de programa', () => {
  const comp = componerFuentesPrograma({
    camSlots: [1],
    programaCamId: 1,
    cameraMeta: { 0: { type: 'usb', deviceId: 'dev-1', label: 'Steren COM-126 (09da:2704)' } },
    slotStreams: {},
    localStream: null,
    releasedLabels: {},
  });
  assert.equal(comp.programa?.etiqueta, 'Steren COM-126 (09da:2704)');
  assert.deepEqual(comp.sources, ['Steren COM-126 (09da:2704)']);
});

test('v3.4.4 · sin stream: la liberada manda si es válida; si es GUID, cae a la meta', () => {
  const conLiberada = componerFuentesPrograma({
    camSlots: [1],
    programaCamId: 1,
    cameraMeta: { 0: { type: 'usb', deviceId: 'dev-1', label: 'Nombre Meta' } },
    slotStreams: {},
    localStream: null,
    releasedLabels: { 0: 'Nombre Liberado' },
  });
  assert.equal(conLiberada.programa?.etiqueta, 'Nombre Liberado');
  const liberadaGuid = componerFuentesPrograma({
    camSlots: [1],
    programaCamId: 1,
    cameraMeta: { 0: { type: 'usb', deviceId: 'dev-1', label: 'Nombre Meta' } },
    slotStreams: {},
    localStream: null,
    releasedLabels: { 0: '25203b73-1f2a-439d-a5f6-689e9b16d2cf' },
  });
  assert.equal(liberadaGuid.programa?.etiqueta, 'Nombre Meta');
});

test('v3.4.4 · sin stream y sin NINGÚN nombre válido (GUID en todo): la ranura sigue sin ser elegible', () => {
  const comp = componerFuentesPrograma({
    camSlots: [1],
    programaCamId: 1,
    cameraMeta: { 0: { type: 'usb', deviceId: '25203b73-1f2a-439d-a5f6-689e9b16d2cf', label: '25203b73-1f2a-439d-a5f6-689e9b16d2cf' } },
    slotStreams: {},
    localStream: null,
    releasedLabels: { 0: '25203b73-1f2a-439d-a5f6-689e9b16d2cf' },
  });
  assert.equal(comp.programa, null);
  assert.deepEqual(comp.sources, []);
});

test('v3.4.4 · sin stream: una ranura REMOTA sigue fuera aunque tenga etiqueta en la meta', () => {
  const comp = componerFuentesPrograma({
    camSlots: [1],
    programaCamId: 1,
    cameraMeta: { 0: { type: 'remote', label: 'Celular' } },
    slotStreams: {},
    localStream: null,
    releasedLabels: {},
  });
  assert.equal(comp.programa, null);
});

test('v3.4.4 · la rama sin stream del módulo usa el juego completo de candidatas', () => {
  const i = sourcesSource.indexOf('if (!stream || stream.mobileId)');
  assert.ok(i >= 0, 'no se encontró la rama sin stream');
  const rama = sourcesSource.slice(i, i + 2400);
  assert.ok(
    rama.includes('releasedLabels?.[slotIdx], meta?.label, meta?.videoInfo?.label'),
    'la rama sin stream debe caer a meta.label / meta.videoInfo.label tras la liberada',
  );
});

// ---------------------------------------------------------------------------
// Fix 2 — la guarda de arranque se arma ANTES de cualquier espera
// ---------------------------------------------------------------------------

test('v3.4.4 · grabar: la guarda de lanzamiento se arma antes del primer bridge.start y enciende el botón «INICIANDO»', () => {
  const grabar = cuerpo('const iniciarGrabacionNativa', 'const detenerGrabacionNativa');
  const iGuarda = grabar.indexOf('lanzando: true');
  const iStart = grabar.indexOf('bridge.start');
  assert.ok(iGuarda >= 0, 'iniciarGrabacionNativa debe armar el pendiente de lanzamiento');
  assert.ok(iStart > iGuarda, 'la guarda debe armarse ANTES de llamar al motor');
  assert.ok(grabar.includes('setIsStartingRecording(true)'), 'el arranque nativo debe encender el estado «iniciando» del botón');
  assert.ok(grabar.includes('pendActual.token === tokenLanzamiento'), 'el finally debe liberar SOLO la guarda de lanzamiento, nunca el pendiente armado');
});

test('v3.4.4 · grabar: confirmar y declarar fallo apagan el estado «iniciando»', () => {
  const confirmar = cuerpo('const confirmarGrabacionNativa', 'const declararFalloArranqueNativo');
  assert.ok(confirmar.includes('setIsStartingRecording(false)'), 'confirmarGrabacionNativa debe apagar «iniciando»');
  const fallo = cuerpo('const declararFalloArranqueNativo', 'const cancelarPendientesNativos');
  assert.ok(fallo.includes('setIsStartingRecording(false)'), 'declararFalloArranqueNativo debe apagar «iniciando»');
});

test('v3.4.4 · transmitir: la guarda de lanzamiento se arma antes del primer bridge.start', () => {
  const transmitir = cuerpo('const iniciarTransmisionNativa', 'const detenerTransmisionNativa');
  const iGuarda = transmitir.indexOf('lanzando: true');
  const iStart = transmitir.indexOf('bridge.start');
  assert.ok(iGuarda >= 0, 'iniciarTransmisionNativa debe armar el pendiente de lanzamiento');
  assert.ok(iStart > iGuarda, 'la guarda debe armarse ANTES de llamar al motor');
  assert.ok(transmitir.includes('if (nativeStreamPendingRef.current || isStreamStartingRef.current) return;'), 'un segundo clic durante el arranque debe salir en la puerta');
});

// ---------------------------------------------------------------------------
// Fix 3 — ningún rechazo de arranque sin línea en el streaming.log
// ---------------------------------------------------------------------------

test('v3.4.4 · registro: main atiende el canal de diagnóstico y lo escribe en el streaming.log', () => {
  assert.ok(mainSource.includes("ipcMain.on('native-engine:diagnostic'"), 'main.js debe atender native-engine:diagnostic');
  assert.ok(mainSource.includes('appendStreamLog(`[arranque-nativo] ${texto}`)'), 'el aviso debe aterrizar en el streaming.log con prefijo [arranque-nativo]');
  assert.ok(preloadSource.includes("logDiagnostic: (line) => ipcRenderer.send('native-engine:diagnostic'"), 'preload debe exponer logDiagnostic en el puente del motor');
});

test('v3.4.4 · registro: la negativa de la compuerta previa se anuncia con el estado de la composición', () => {
  const prep = cuerpo('const prepararFuentesSesionNativa', 'const iniciarGrabacionNativa');
  assert.ok(prep.includes('logDiagnostic?.(detalle)'), 'prepararFuentesSesionNativa debe anunciar el rechazo');
  assert.ok(prep.includes('rechazo de arranque: la cámara de programa no compuso'), 'el aviso debe nombrar el rechazo y su estado');
});
