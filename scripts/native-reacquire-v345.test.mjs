// ============================================================================
// v3.4.5 — la cámara que vuelve del motor recupera SU ranura
// ----------------------------------------------------------------------------
// Juicio en vivo de la v3.4.4 (2026-11-16): al detener la grabación,
// la Steren volvió en CAM 2 y no en CAM 1, y el Master quedó en SIN
// SEÑAL. Causa trazada en código: la liberación conserva la meta de la
// cámara en su ranura (carga el emparejamiento de micrófono), y el
// juez de readquisición contaba esa meta residual como «ocupada» — la
// cámara se bloqueaba a sí misma y se reubicaba a la primera libre.
// (El código sí la eximía de su registro de liberada, pero no de su
// meta.) Corrección: fuentesDeOcupacion no marca «meta» cuando el
// deviceId de la meta es el de la propia cámara que pide la ranura
// (requestingDeviceId), y elegirRanuraReadquisicion lo recibe y lo
// pasa al predicado. La meta de cualquier otro dispositivo, un stream
// vivo o una reserva ajena siguen bloqueando igual.
// ============================================================================

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { elegirRanuraReadquisicion, fuentesDeOcupacion } from '../src/utils/remoteCameraSlots.mjs';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const appSource = fs.readFileSync(path.join(repoRoot, 'src', 'App.jsx'), 'utf8');

const DEV_STEREN = 'dev-steren-com-126';
const DEV_OTRA = 'dev-easycamera';

// ---------------------------------------------------------------------------
// El caso de Luis, reproducido: CAM 1 conserva la meta de la Steren
// tras la liberación (sin stream, sin registro de liberada propio).
// ---------------------------------------------------------------------------

test('v3.4.5 · la cámara que vuelve recupera CAM 1 aunque su meta siga en la ranura', () => {
  const destino = elegirRanuraReadquisicion({
    ranuraOriginal: 0,
    slotsCount: 12,
    streams: {},
    cameraMeta: { 0: { deviceId: DEV_STEREN, label: 'Steren COM-126', type: 'usb' } },
    assignedSlots: {},
    liberadasAlMotor: {},
    localStreamActive: false,
    requestingDeviceId: DEV_STEREN,
  });
  assert.deepEqual(destino, { slot: 0, reubicada: false });
});

test('v3.4.5 · sin identificar a la que vuelve, la meta residual sigue bloqueando (el defecto de la v3.4.4)', () => {
  const destino = elegirRanuraReadquisicion({
    ranuraOriginal: 0,
    slotsCount: 12,
    streams: {},
    cameraMeta: { 0: { deviceId: DEV_STEREN, label: 'Steren COM-126', type: 'usb' } },
    assignedSlots: {},
    liberadasAlMotor: {},
    localStreamActive: false,
  });
  assert.deepEqual(destino, { slot: 1, reubicada: true });
});

test('v3.4.5 · la meta de OTRA cámara en la ranura original sí bloquea y reubica', () => {
  const destino = elegirRanuraReadquisicion({
    ranuraOriginal: 0,
    slotsCount: 12,
    streams: {},
    cameraMeta: { 0: { deviceId: DEV_OTRA, label: 'EasyCamera', type: 'usb' } },
    assignedSlots: {},
    liberadasAlMotor: {},
    localStreamActive: false,
    requestingDeviceId: DEV_STEREN,
  });
  assert.deepEqual(destino, { slot: 1, reubicada: true });
});

test('v3.4.5 · un stream vivo en la ranura original bloquea aunque la meta sea la propia', () => {
  const destino = elegirRanuraReadquisicion({
    ranuraOriginal: 0,
    slotsCount: 12,
    streams: { 0: { id: 'stream-ajeno' } },
    cameraMeta: { 0: { deviceId: DEV_STEREN, label: 'Steren COM-126', type: 'usb' } },
    assignedSlots: {},
    liberadasAlMotor: {},
    localStreamActive: false,
    requestingDeviceId: DEV_STEREN,
  });
  assert.deepEqual(destino, { slot: 1, reubicada: true });
});

test('v3.4.5 · el préstamo de OTRA cámara en la ranura original sigue bloqueando', () => {
  const destino = elegirRanuraReadquisicion({
    ranuraOriginal: 0,
    slotsCount: 12,
    streams: {},
    cameraMeta: { 0: { deviceId: DEV_STEREN, label: 'Steren COM-126', type: 'usb' } },
    assignedSlots: {},
    liberadasAlMotor: { 0: { deviceId: DEV_OTRA, label: 'EasyCamera' } },
    localStreamActive: false,
    requestingDeviceId: DEV_STEREN,
  });
  assert.deepEqual(destino, { slot: 1, reubicada: true });
});

// ---------------------------------------------------------------------------
// fuentesDeOcupacion: la exención es solo de la meta propia
// ---------------------------------------------------------------------------

test('v3.4.5 · fuentes: la meta propia no aparece; la ajena sí', () => {
  const base = {
    streams: {},
    cameraMeta: { 0: { deviceId: DEV_STEREN, label: 'Steren COM-126' } },
    assignedSlots: {},
    liberadasAlMotor: {},
    localStreamActive: false,
  };
  assert.deepEqual(fuentesDeOcupacion(0, { ...base, requestingDeviceId: DEV_STEREN }), []);
  assert.deepEqual(fuentesDeOcupacion(0, { ...base, requestingDeviceId: DEV_OTRA }), ['meta']);
  assert.deepEqual(fuentesDeOcupacion(0, base), ['meta']);
});

test('v3.4.5 · fuentes: una meta por URL (remota/wifi) no se exime por deviceId', () => {
  const fuentes = fuentesDeOcupacion(2, {
    streams: {},
    cameraMeta: { 2: { url: 'http://192.168.1.50/stream', label: 'WiFi' } },
    assignedSlots: {},
    liberadasAlMotor: {},
    localStreamActive: false,
    requestingDeviceId: DEV_STEREN,
  });
  assert.deepEqual(fuentes, ['meta']);
});

// ---------------------------------------------------------------------------
// La fontanería en App.jsx: readquirirLiberadas identifica a la cámara
// ---------------------------------------------------------------------------

test('v3.4.5 · fuente: readquirirLiberadas pasa el deviceId propio a las dos decisiones y al registro', () => {
  const i0 = appSource.indexOf('const readquirirLiberadas');
  const i1 = appSource.indexOf('const sourceNamesEfectivos', i0);
  assert.ok(i0 >= 0 && i1 > i0, 'no se localizó el cuerpo de readquirirLiberadas');
  const cuerpo = appSource.slice(i0, i1);
  const pases = cuerpo.split('requestingDeviceId: info?.deviceId').length - 1;
  assert.ok(pases >= 3, `readquirirLiberadas debe identificar a la cámara en las dos decisiones y en el registro (hallados ${pases} pases)`);
});

// ---------------------------------------------------------------------------
// v3.4.5 (árbol completo) · H1, H2, H4 y la palabra «ranura»
// ---------------------------------------------------------------------------

test('v3.4.5 · H1: la readquisición marca la ranura en vuelo y la libera al asentarse', () => {
  assert.ok(appSource.includes('reacquireInFlightRef.current.add(slotIdx)'), 'falta la marca en vuelo');
  assert.ok(appSource.includes('if (reacquireInFlightRef.current.has(slotIdx)) continue;'), 'la pasada no salta las cámaras en vuelo');
  const bajas = appSource.split('reacquireInFlightRef.current.delete(slotIdx)').length - 1;
  assert.ok(bajas >= 5, `la marca debe liberarse en todos los asentamientos (halladas ${bajas})`);
});

test('v3.4.5 · H2: la contabilidad muerta «retenidas» ya no existe en App.jsx', () => {
  assert.ok(!appSource.includes('const retenidas'), 'la variable «retenidas» sigue declarada');
  assert.ok(!appSource.includes('retenidas[slotKey]'), '«retenidas» sigue escribiéndose');
});

test('v3.4.5 · H4: ningún alert() bloqueante queda en las superficies tocadas', () => {
  assert.ok(!/^\s*alert\(/m.test(appSource), 'App.jsx aún contiene una llamada alert(');
  const tp = fs.readFileSync(new URL('../src/components/BroadcastTeleprompter.jsx', import.meta.url), 'utf8');
  assert.ok(!/^\s*alert\(/m.test(tp), 'BroadcastTeleprompter aún contiene una llamada alert(');
  assert.ok(tp.includes('setFileError('), 'el teleprompter no usa el aviso no bloqueante');
});

test('v3.4.5 · main.js: la lista de prefijos del registro incluye «ranura»', () => {
  const main = fs.readFileSync(new URL('../electron/main.js', import.meta.url), 'utf8');
  const m = main.match(/DIAG_PING_PREFIXES = new Set\(\[([^\]]*)\]\)/);
  assert.ok(m, 'no se encontró DIAG_PING_PREFIXES');
  assert.ok(m[1].includes("'ranura'"), '«ranura» no está en la lista de prefijos');
});
