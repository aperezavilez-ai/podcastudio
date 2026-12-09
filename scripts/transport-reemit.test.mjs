// ============================================================================
// Re-anuncios del transporte cloud = titileo (corrección 2026-12-08).
//
// EL FALLO EN VIVO (máquina de Luis): con las cámaras remotas conectadas,
// la imagen de la ranura TITILABA. La bitácora [ranura] mostraba ráfagas
// de «actualizar (re-emisión)» — varias por segundo — sobre la misma
// ranura. La causa estaba en el transporte (streamTransport.js): cada
// ontrack / onunmute / cambio de estado llamaba dispatchStreamUpdate,
// que construía un MediaStream FRESCO con las mismas pistas y emitía
// streamConnected; el estudio reemplazaba el stream de la ranura en
// cada anuncio y el elemento de video se re-inicializaba sin parar.
//
// LA REGLA QUE ESTA BATERÍA BLINDA: el transporte solo emite
// streamConnected cuando el conjunto de pistas cambia de verdad, y lo
// que entrega es el stream ESTABLE de la conexión (el que se mantiene
// sincronizado con las pistas vivas), no un objeto nuevo por anuncio.
// La firma de pistas vive en remoteCameraSlots.mjs (función pura).
// ============================================================================

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { firmaDePistasRemotas } from '../src/utils/remoteCameraSlots.mjs';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const transportSource = fs.readFileSync(path.join(repoRoot, 'src', 'utils', 'streamTransport.js'), 'utf8');

const streamCon = (tracks) => ({ getTracks: () => tracks });

test('firma de pistas: el mismo conjunto en otro orden da la misma firma', () => {
  const a = streamCon([{ id: 'v1', kind: 'video' }, { id: 'a1', kind: 'audio' }]);
  const b = streamCon([{ id: 'a1', kind: 'audio' }, { id: 'v1', kind: 'video' }]);
  assert.equal(firmaDePistasRemotas(a), firmaDePistasRemotas(b));
  assert.notEqual(firmaDePistasRemotas(a), '');
});

test('firma de pistas: una pista nueva o reemplazada cambia la firma', () => {
  const base = streamCon([{ id: 'v1', kind: 'video' }]);
  const conAudio = streamCon([{ id: 'v1', kind: 'video' }, { id: 'a1', kind: 'audio' }]);
  const reemplazada = streamCon([{ id: 'v2', kind: 'video' }]);
  assert.notEqual(firmaDePistasRemotas(base), firmaDePistasRemotas(conAudio));
  assert.notEqual(firmaDePistasRemotas(base), firmaDePistasRemotas(reemplazada));
});

test('firma de pistas: sin stream o sin pistas, firma vacía', () => {
  assert.equal(firmaDePistasRemotas(null), '');
  assert.equal(firmaDePistasRemotas(undefined), '');
  assert.equal(firmaDePistasRemotas(streamCon([])), '');
});

test('transporte: dispatchStreamUpdate no re-emite con las mismas pistas y entrega el stream estable', () => {
  assert.ok(transportSource.includes('lastEmittedTrackSig'),
    'el transporte recuerda la última firma emitida por conexión');
  assert.ok(transportSource.includes('sig === lastEmittedTrackSig'),
    'un re-anuncio con la misma firma se descarta en origen');
  assert.ok(!transportSource.includes('new MediaStream(liveTracks)'),
    'ya no se construye un MediaStream fresco por anuncio');
  assert.ok(transportSource.includes("this.emit('streamConnected', slotIndex, stableStream, callerLabel, this.deviceIds.get(slotIndex) || null)"),
    'lo que se emite es el stream estable de la conexión, con el deviceId real del celular');
});
