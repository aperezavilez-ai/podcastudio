// Batería v3.4.9-web — el máster del estudio WEB con cámaras propias.
//
// Defecto (2026-11-17, reproducido por Lu en un navegador real con cámara
// simulada): en el estudio web las cámaras se veían en la tira inferior y
// el monitor máster quedaba negro para siempre. Mecanismo probado en el
// DOM vivo y en el código: renderMonitorLayout devolvía SIEMPRE el lienzo
// espejo PgmFeedCanvas cuando !isElectronMaster, sin importar que la
// instancia tuviera cámaras propias; ese lienzo solo pinta fotogramas del
// feed que manda una PC máster, así que sin PC máster es negro eterno y
// las baldosas de programa jamás se renderizaban.
//
// Corrección: el espejo solo aparece cuando la instancia NO tiene ninguna
// cámara propia con señal (visor puro). Con cámaras, mandan las baldosas.
// En Electron la rama ni se alcanza (isElectronMaster) — sin cambios ahí.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const main = readFileSync(new URL('../src/main.jsx', import.meta.url), 'utf8');

test('el espejo PgmFeedCanvas del máster exige instancia sin cámaras propias', () => {
  assert.match(
    app,
    /if \(!isElectronMaster && !camSlots\.some\(\(id\) => getCamStream\(id\)\)\) \{\s*return \(\s*<div className="w-full h-full relative overflow-hidden bg-black flex items-center justify-center">\s*<PgmFeedCanvas \/>/
  );
});

test('ya no existe el espejo incondicional por !isElectronMaster en el monitor', () => {
  assert.doesNotMatch(app, /if \(!isElectronMaster\) \{\s*return \(\s*<div className="w-full h-full relative overflow-hidden bg-black/);
});

test('las baldosas persistentes de programa siguen siendo el camino del máster', () => {
  assert.match(app, /cam-persistent-slot-\$\{id\}/);
  assert.match(app, /<VideoTile \{\.\.\.getTileProps\(id\)\} className="w-full h-full" \/>/);
});

test('el compuesto del canvas solo cubre el máster con sesión viva o transición', () => {
  assert.match(
    app,
    /\{!enModoMotor && \(isRecording \|\| isStreaming \|\| isoRecordingEnabled \|\| isTransitioning\) && <MasterProgramMonitor \/>\}/
  );
  assert.doesNotMatch(app, /\{!enModoMotor && <MasterProgramMonitor \/>\}/);
});

test('Grabar en la web ejecuta la grabación local (el comando remoto ya no devuelve)', () => {
  assert.match(
    app,
    /if \(!isElectronMaster\) \{\s*dispatchRemoteCommand\('TOGGLE_RECORD'\);\s*\}/
  );
  assert.doesNotMatch(app, /dispatchRemoteCommand\('TOGGLE_RECORD'\);\s*return;/);
});

test('los fragmentos en modo web llegan a la acumulación de descarga', () => {
  assert.match(
    app,
    /programFlowRef\.current\.mode !== 'webm' && programFlowRef\.current\.mode !== 'web' && !selfTestFlowRef\.current\) return;/
  );
});

test('Transmitir en la web lo dice en pantalla en vez de callar (sin transporte RTMP en el navegador)', () => {
  assert.match(app, /dispatchRemoteCommand\('TOGGLE_STREAM'\);\s*\/\/ v3\.4\.9-web: en el navegador NO existe transporte RTMP/);
  assert.match(app, /Desde la web aún no se puede transmitir a Facebook, YouTube o TikTok/);
});

test('el despacho de rutas no cambia: el mando y la cámara remota son superficies aparte', () => {
  assert.match(main, /isStudioRemote \? <StudioRemoteControl \/>/);
  assert.match(main, /isRemoteCam \? <RemoteCam \/>/);
  assert.match(main, /<WebAccessGate><App \/><\/WebAccessGate>/);
});
