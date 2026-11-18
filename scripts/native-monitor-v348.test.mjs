// ============================================================================
// v3.4.8 — arranque sin espera y monitor del motor.
// ----------------------------------------------------------------------------
// Juicio en vivo de la v3.4.6 (2026-11-16, streaming.log de Luis,
// 2026-11-17T06:33Z): el motor grabó BIEN (Steren COM-126, device-index
// 0, única fuente, máster VÁLIDO 1920×1080 de 80,16 s), pero:
// (A) el arranque tardó ~21 s desde el inicio del motor hasta la
//     tubería: start() corría gst-device-monitor DOS VECES EN
//     SECUENCIA en cada arranque (Video/Source ~11,5 s + Audio/Source
//     ~6,6 s medidos en su máquina). Corrección: enumeración en
//     PARALELO, una vez por corrida (caché + calentamiento), con
//     refresco auto-sanable si la cámara de programa no resuelve con
//     la caché.
// (B) el monitor máster quedaba en SIN SEÑAL durante la sesión (la
//     rama de programa termina en fakesink desde la v3.3.6 y la foto
//     fija se eliminó en la v3.4.0): Luis grabó a ciegas y concluyó
//     que grabó otra cámara. Corrección: rama de monitor opt-in en la
//     tubería (JPEG a ~6 fps, 640 px) + bombeo por IPC a la ventana.
//     La compuerta es el smoke: sin fotogramas no se publica.
// ============================================================================

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createNativeEngine, buildPipelineArgs, elegirFotogramaMasNuevo } = require('../electron/native-engine.js');

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const motorSource = fs.readFileSync(path.join(repoRoot, 'electron', 'native-engine.js'), 'utf8');
const mainSource = fs.readFileSync(path.join(repoRoot, 'electron', 'main.js'), 'utf8');
const preloadSource = fs.readFileSync(path.join(repoRoot, 'electron', 'preload.js'), 'utf8');
const appSource = fs.readFileSync(path.join(repoRoot, 'src', 'App.jsx'), 'utf8');
const smokeSource = fs.readFileSync(path.join(repoRoot, 'scripts', 'smoke-motor.mjs'), 'utf8');

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
async function esperarHasta(condicion, timeoutMs = 5000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    if (condicion()) return true;
    await esperar(50);
  }
  return condicion();
}

// ---------------------------------------------------------------------------
// (a) elegirFotogramaMasNuevo — la lógica pura del bombeo, de verdad
// ---------------------------------------------------------------------------

test('v3.4.8 · elegirFotogramaMasNuevo: null sin entradas utilizables', () => {
  assert.equal(elegirFotogramaMasNuevo(null), null);
  assert.equal(elegirFotogramaMasNuevo(undefined), null);
  assert.equal(elegirFotogramaMasNuevo([]), null);
  assert.equal(elegirFotogramaMasNuevo([{ nombre: 7, mtimeMs: 5 }, { mtimeMs: 9 }, null]), null);
});

test('v3.4.8 · elegirFotogramaMasNuevo: elige el de mtime mayor y salta entradas inválidas', () => {
  const entradas = [
    { nombre: 'frame-00001.jpg', mtimeMs: 100 },
    { nombre: 'frame-00003.jpg', mtimeMs: 300 },
    { nombre: 'frame-00002.jpg', mtimeMs: 200 },
    { nombre: 'basura', mtimeMs: 'tarde' },
  ];
  assert.equal(elegirFotogramaMasNuevo(entradas).nombre, 'frame-00003.jpg');
});

// ---------------------------------------------------------------------------
// (b) buildPipelineArgs — la rama de monitor SOLO con opt-in
// ---------------------------------------------------------------------------

const CAPS = { width: 1920, height: 1080, framerate: 30, format: 'NV12', raw: 'video/x-raw' };
const MONITOR_DIR = 'C:\\Users\\apere\\AppData\\Local\\Temp\\podcastudio-monitor-123';

test('v3.4.8 · tubería SIN monitorFrames: ningún token de monitor (byte-idéntica en lo suyo)', () => {
  for (const session of ['record', 'stream', 'recordStream']) {
    const tokens = buildPipelineArgs({ session, caps: CAPS, encoder: 'nvh264enc', outFile: 'C:\\x\\m.mp4', streamUrls: session === 'record' ? [] : ['rtmp://127.0.0.1/live/x'] });
    assert.ok(!tokens.includes('multifilesink'), `${session}: sin opt-in no hay multifilesink`);
    assert.ok(!tokens.includes('jpegenc'), `${session}: sin opt-in no hay jpegenc`);
    assert.ok(tokens.includes('fakesink'), `${session}: la rama de programa histórica sigue`);
  }
  // monitorFrames sin monitorDir tampoco emite la rama.
  const sinDir = buildPipelineArgs({ session: 'record', caps: CAPS, encoder: 'nvh264enc', outFile: 'C:\\x\\m.mp4', monitorFrames: true });
  assert.ok(!sinDir.includes('multifilesink'), 'sin monitorDir no hay rama aunque se pida');
});

test('v3.4.8 · tubería CON monitorFrames: la pierna del tee de programa vuelca JPEG (forma probada v3.5.0)', () => {
  const tokens = buildPipelineArgs({ session: 'record', caps: CAPS, encoder: 'nvh264enc', outFile: 'C:\\x\\m.mp4', monitorFrames: true, monitorDir: MONITOR_DIR });
  const texto = tokens.join(' ');
  // La pierna cambió DELIBERADAMENTE dos veces: la original de la
  // v3.4.8 (con filtros framerate=6/1 y width=640) torcía la
  // negociación compartida y entregaba fotogramas VERDES; la vigente
  // es la probada por sonda en la tubería completa (v3.5.0).
  assert.ok(texto.includes('tprog. ! queue max-size-buffers=2 leaky=downstream ! d3d11download ! videoconvert ! jpegenc quality=65 ! multifilesink'), 'la pierna del monitor es EXACTAMENTE la probada en la tubería completa (sondas A/B en la máquina de Luis, 2026-11-18): DESCARGA PRIMERO y ni un filtro fijo ni conversor de GPU — la pierna con d3d11convert primero mató la fuente por not-negotiated a los 0,7 s (a-master.mp4 = 0 bytes) porque disputa la fijación de la salida del compositor contra la rama del codificador; la de descarga primero no impone formato alguno, el compositor queda anclado por el codificador y fluyó todo (b-master.mp4 = 222 MB y b-frame-*.jpg de ~206 KB rotando). El límite de fotogramas lo hace el bombeo, no la tubería.');
  assert.ok(tokens.includes('location=C:/Users/apere/AppData/Local/Temp/podcastudio-monitor-123/frame-%05d.jpg'), 'la ruta del multifilesink va con barras normales y patrón frame-%05d.jpg');
  assert.ok(tokens.includes('max-files=3'));
  assert.ok(tokens.includes('post-messages=false'));
});

test('v3.4.8 · tubería CON monitorFrames en stream y multicámara: la rama también está', () => {
  const stream = buildPipelineArgs({ session: 'stream', caps: CAPS, encoder: 'nvh264enc', streamUrls: ['rtmp://127.0.0.1/live/x'], monitorFrames: true, monitorDir: MONITOR_DIR });
  assert.ok(stream.includes('multifilesink'), 'stream con monitor lleva la rama');
  const multi = buildPipelineArgs({
    session: 'record', caps: CAPS, encoder: 'nvh264enc', outFile: 'C:\\x\\m.mp4',
    sources: [
      { deviceIndex: 0, devicePath: null, caps: CAPS },
      { deviceIndex: 1, devicePath: null, caps: { width: 1280, height: 720, framerate: 30, format: 'NV12', raw: 'video/x-raw' } },
    ],
    programIndex: 0, monitorFrames: true, monitorDir: MONITOR_DIR,
  });
  assert.ok(multi.includes('multifilesink'), 'multicámara con monitor lleva la rama');
});

// ---------------------------------------------------------------------------
// (c) enumeración: fuente — paralelo, caché, refresco, calentamiento
// ---------------------------------------------------------------------------

test('v3.4.8 · enumeración: vídeo y audio corren en UN Promise.all (fuera las dos pasadas en secuencia)', () => {
  const idx = motorSource.indexOf('async function enumerarDispositivos');
  assert.ok(idx >= 0, 'falta el helper enumerarDispositivos');
  const cuerpo = motorSource.slice(idx, idx + 1400);
  assert.ok(cuerpo.includes('Promise.all'), 'las dos enumeraciones deben correr en paralelo');
  assert.ok(cuerpo.includes("['Video/Source']") && cuerpo.includes("['Audio/Source']"), 'el helper enumera vídeo y audio');
  assert.ok(!motorSource.includes('await ejecutar(tools.monitor,'), 'no debe quedar ninguna llamada secuencial await al monitor');
  assert.ok(motorSource.includes('let enumCache') && motorSource.includes('desdeCache'), 'la caché por corrida y su marca deben existir');
});

test('v3.4.8 · enumeración: la lista de audio de start() sale de la enumeración única (enumRes.audio)', () => {
  assert.ok(motorSource.includes('const dispositivosAudio = enumRes.audio || [];'), 'el paso de audio debe consumir la lista cacheada');
});

test('v3.4.8 · refresco auto-sanable: se invalida la caché y se reintenta la resolución del programa', () => {
  assert.ok(motorSource.includes('invalidarEnumCache();'), 'el refresco debe invalidar la caché');
  assert.ok(motorSource.includes('await refrescarEnumeracion();'), 'start() debe refrescar antes de la negativa');
  const refrescos = motorSource.split('await refrescarEnumeracion();').length - 1;
  assert.equal(refrescos, 2, 'el refresco se intenta en los DOS caminos de resolución (sources y cameraName)');
  assert.ok(motorSource.includes('if (!device && vinoDeCache)'), 'el camino sources refresca solo si vino de caché');
  assert.ok(motorSource.includes('!nombresCamaraCoinciden(cameraName, device.name) && vinoDeCache'), 'el camino cameraName refresca solo si vino de caché');
});

test('v3.4.8 · calentamiento: la fábrica exporta precalentar() y main.js lo llama al crear el motor', () => {
  assert.ok(motorSource.includes('function precalentar()'), 'falta precalentar en el motor');
  assert.ok(motorSource.includes('return { start, stop, getState, setPreviewText, precalentar };'), 'la fábrica debe devolver precalentar');
  assert.ok(mainSource.includes('nativeEngineHost.precalentar();'), 'main.js debe calentar la enumeración tras crear el motor');
});

// ---------------------------------------------------------------------------
// (d) bombeo y cableado: fuente
// ---------------------------------------------------------------------------

test('v3.4.8 · bombeo: onFrame con data URL JPEG, intervalo de 200 ms y limpieza en stop/muerte', () => {
  assert.ok(motorSource.includes('function iniciarBombeoMonitor'), 'falta el bombeo');
  assert.ok(motorSource.includes('data:image/jpeg;base64,'), 'los fotogramas viajan como data URL JPEG');
  assert.ok(motorSource.includes(', 200)'), 'el bombeo revisa cada ~200 ms');
  assert.ok(motorSource.includes('function limpiarMonitor()'), 'falta la limpieza del monitor');
  const limpiezas = motorSource.split('limpiarMonitor();').length - 1;
  assert.ok(limpiezas >= 3, `limpiarMonitor debe llamarse en stop, en la muerte y en el arranque fallido (hay ${limpiezas})`);
});

test('v3.4.8 · cableado: main.js reenvía por native-engine-frame y preload expone onNativeFrame', () => {
  assert.ok(mainSource.includes("mainWindow.webContents.send('native-engine-frame', dataUrl)"), 'main.js debe reenviar el fotograma a la ventana');
  assert.ok(preloadSource.includes('onNativeFrame'), 'preload debe exponer onNativeFrame');
  assert.ok(preloadSource.includes("ipcRenderer.on('native-engine-frame'"), 'onNativeFrame escucha el canal native-engine-frame');
});

test('v3.4.8 · App: las sesiones de los botones piden monitorFrames y el monitor pinta nativeFrameUrl', () => {
  const pedidos = appSource.split('monitorFrames: true').length - 1;
  assert.equal(pedidos, 2, 'prepararFuentesSesionNativa debe pedir el monitor en sus dos salidas');
  assert.ok(appSource.includes('const [nativeFrameUrl, setNativeFrameUrl] = useState(null);'), 'falta el estado del fotograma');
  assert.ok(appSource.includes('bridge.onNativeFrame('), 'la App debe suscribirse a onNativeFrame');
  assert.ok(appSource.includes('sesionNativaViva && nativeFrameUrl'), 'el monitor máster debe pintar el fotograma en sesión nativa viva');
  assert.ok(appSource.includes('<img src={nativeFrameUrl}'), 'el fotograma se pinta como <img> donde iba el vídeo');
});

test('v3.4.8 · smoke: la quinta comprobación exige ≥2 JPEG válidos vía onFrame', () => {
  assert.ok(smokeSource.includes("registrar('monitor'"), 'el smoke debe registrar el paso monitor (bloqueante vía todoOk)');
  assert.ok(smokeSource.includes('monitorFrames: true'), 'el smoke arranca la sesión con monitorFrames');
  assert.ok(smokeSource.includes('0xFF') && smokeSource.includes('0xD8'), 'el smoke valida la cabecera JPEG FF D8');
  assert.ok(smokeSource.includes('validos >= 2'), 'el smoke exige al menos 2 fotogramas válidos');
});

// ---------------------------------------------------------------------------
// (e) motor con spawn stub: caché real, auto-sanación real y bombeo real
// ---------------------------------------------------------------------------

const VIDEO_UNA = String.raw`
Probing devices...
Device found:
	name  : Steren COM-126
	class : Source/Video
	caps  : video/x-raw, format=NV12, width=1920, height=1080, framerate=30/1
`;
const VIDEO_DOS = String.raw`
Probing devices...
Device found:
	name  : Steren COM-126
	class : Source/Video
	caps  : video/x-raw, format=NV12, width=1920, height=1080, framerate=30/1
Device found:
	name  : EasyCamera
	class : Source/Video
	caps  : video/x-raw, format=NV12, width=1280, height=720, framerate=30/1
`;

function crearSpawnStub(getVideo) {
  const llamadas = { monitorVideo: 0, monitorAudio: 0 };
  const spawnImpl = (cmd, args) => {
    const proc = new EventEmitter();
    proc.stdout = new EventEmitter();
    proc.stderr = new EventEmitter();
    proc.pid = 4321;
    proc.kill = () => { setImmediate(() => proc.emit('close', 0)); };
    const comando = String(cmd);
    const esMonitor = comando.includes('gst-device-monitor');
    const esLaunch = comando.includes('gst-launch');
    if (esMonitor && args[0] === 'Video/Source') llamadas.monitorVideo++;
    if (esMonitor && args[0] === 'Audio/Source') llamadas.monitorAudio++;
    setImmediate(() => {
      if (esMonitor && args[0] === 'Video/Source') { proc.stdout.emit('data', Buffer.from(getVideo())); proc.emit('close', 0); }
      else if (esMonitor && args[0] === 'Audio/Source') { proc.stdout.emit('data', Buffer.from('')); proc.emit('close', 0); }
      else if (esLaunch) { /* la sesión vive hasta que stop() la mate */ }
      else { proc.emit('close', 0); }
    });
    return proc;
  };
  return { spawnImpl, llamadas };
}

function crearMotorStub(getVideo, extraDeps = {}) {
  const { spawnImpl, llamadas } = crearSpawnStub(getVideo);
  const logs = [];
  const engine = createNativeEngine({
    ffmpegPath: '/stub/ffmpeg',
    log: (linea) => logs.push(linea),
    onState: () => {},
    spawnImpl,
    env: { PATH: '/stub' },
    fsExists: () => true,
    ...extraDeps,
  });
  return { engine, llamadas, logs };
}

// La señal de que la enumeración del calentamiento YA resolvió y
// cacheó (contar llamadas no basta: el conteo sube al lanzar el
// proceso, antes de que su salida se parseé y se guarde).
const cacheLista = (logs) => logs.some((l) => l.includes('Precalentamiento: enumeración lista'));

test('v3.4.8 · caché real: tras precalentar, start() NO vuelve a enumerar', async () => {
  const { engine, llamadas, logs } = crearMotorStub(() => VIDEO_UNA);
  engine.precalentar();
  assert.ok(await esperarHasta(() => cacheLista(logs)), 'el calentamiento debe enumerar vídeo y audio una vez y cachear');
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'podcastudio-test-cache-'));
  const res = await engine.start({ session: 'record', outDir });
  assert.equal(res.success, true, `start() debe arrancar con la caché: ${res.error || ''}`);
  assert.equal(llamadas.monitorVideo, 1, 'con la enumeración cacheada no hay segunda pasada de vídeo');
  assert.equal(llamadas.monitorAudio, 1, 'con la enumeración cacheada no hay segunda pasada de audio');
  await engine.stop();
});

test('v3.4.8 · auto-sanación real: si el programa no resuelve con la caché, se re-enumera una vez y arranca', async () => {
  let videoActual = VIDEO_UNA;
  const { engine, llamadas, logs } = crearMotorStub(() => videoActual);
  engine.precalentar();
  assert.ok(await esperarHasta(() => cacheLista(logs)), 'el calentamiento deja la caché con una sola cámara');
  videoActual = VIDEO_DOS; // la EasyCamera «aparece» con la app abierta
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'podcastudio-test-heal-'));
  const res = await engine.start({ session: 'record', cameraName: 'EasyCamera', outDir });
  assert.equal(res.success, true, `con el refresco, la sesión debe arrancar con la cámara nueva: ${res.error || ''}`);
  assert.equal(llamadas.monitorVideo, 2, 'debe haber exactamente UN refresco de la enumeración');
  assert.equal(engine.getState().cameraName, 'EasyCamera');
  await engine.stop();
});

test('v3.4.8 · bombeo real: el fotograma escrito en la carpeta llega por onFrame y stop() borra la carpeta', async () => {
  const fotogramas = [];
  const { engine } = crearMotorStub(() => VIDEO_UNA, { onFrame: (url) => fotogramas.push(url) });
  const antes = new Set(fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith('podcastudio-monitor-')));
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'podcastudio-test-pump-'));
  const res = await engine.start({ session: 'record', outDir, monitorFrames: true });
  assert.equal(res.success, true, `start() con monitor debe arrancar: ${res.error || ''}`);
  const nuevas = fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith('podcastudio-monitor-') && !antes.has(n));
  assert.equal(nuevas.length, 1, 'la sesión crea UNA carpeta de monitor');
  const dirMonitor = path.join(os.tmpdir(), nuevas[0]);
  // v3.4.10: el fixture ahora es un JPEG COMPLETO (termina en FF D9):
  // el bombeo exige la marca de fin de imagen para no entregar
  // fotogramas leídos a mitad de escritura.
  const jpeg = Buffer.from([0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46, 0x00, 0x01, 0xFF, 0xD9]);
  fs.writeFileSync(path.join(dirMonitor, 'frame-00001.jpg'), jpeg);
  assert.ok(await esperarHasta(() => fotogramas.length >= 1, 4000), 'el bombeo debe entregar el fotograma por onFrame');
  assert.ok(fotogramas[0].startsWith('data:image/jpeg;base64,'), 'el fotograma viaja como data URL JPEG');
  await engine.stop();
  assert.ok(!fs.existsSync(dirMonitor), 'stop() borra la carpeta del monitor');
});

// v3.4.10: el bombeo solo entrega JPEG completos (FF D9 al final):
// leer el fotograma a mitad de escritura del multifilesink entregaba
// imágenes truncadas al monitor.
test('v3.4.10 · el bombeo del monitor exige el JPEG completo (FF D9)', () => {
  const src = fs.readFileSync(new URL('../electron/native-engine.js', import.meta.url), 'utf8');
  // v3.6.0: la lectura vive en el pulso compartido crearPulsoFotograma
  // (lo usan el monitor de programa y los monitores por fuente).
  const i = src.indexOf('function crearPulsoFotograma');
  assert.ok(i > 0, 'el pulso del bombeo existe');
  const tramo = src.slice(i, i + 2600);
  assert.ok(/0xFF/.test(tramo) && /0xD9/.test(tramo), 'la comprobación FF D9 está en el bombeo');
  assert.ok(tramo.indexOf('0xD9') < tramo.indexOf('entregar('), 'la comprobación va ANTES de entregar el fotograma');
});

// ---------------------------------------------------------------------------
// (f) v3.6.0 — monitores POR FUENTE (baldosas vivas): una pierna de la
// forma probada colgando de un tee en CADA cadena de fuente, bombeo por
// onSourceFrame y cableado hasta la baldosa de App.jsx.
// ---------------------------------------------------------------------------

const DIR_FUENTE_A = 'C:\\Users\\apere\\AppData\\Local\\Temp\\podcastudio-monitor-123\\src-0';
const DIR_FUENTE_B = 'C:\\Users\\apere\\AppData\\Local\\Temp\\podcastudio-monitor-123\\src-1';
const FUENTES_DOS = [
  { deviceIndex: 0, devicePath: null, caps: CAPS },
  { deviceIndex: 1, devicePath: null, caps: { width: 1280, height: 720, framerate: 30, format: 'NV12', raw: 'video/x-raw' } },
];

test('v3.6.0 · tubería con sourceMonitorDirs: un tee y una pierna probada por fuente', () => {
  const tokens = buildPipelineArgs({
    session: 'record', caps: CAPS, encoder: 'nvh264enc', outFile: 'C:\\x\\m.mp4',
    sources: FUENTES_DOS, programIndex: 0, monitorFrames: true, monitorDir: MONITOR_DIR,
    sourceMonitorDirs: [DIR_FUENTE_A, DIR_FUENTE_B],
  });
  const texto = tokens.join(' ');
  assert.ok(texto.includes('tee name=tsrc0'), 'la cadena de programa lleva su tee de monitor');
  assert.ok(texto.includes('tsrc0. ! queue ! d3d11compositor'), 'el tee de programa enlaza al compositor');
  assert.ok(texto.includes('tsrc0. ! queue max-size-buffers=2 leaky=downstream ! d3d11download ! videoconvert ! jpegenc quality=65 ! multifilesink location=C:/Users/apere/AppData/Local/Temp/podcastudio-monitor-123/src-0/frame-%05d.jpg'), 'la pierna de la fuente 0 es la probada y vuelca en SU directorio');
  assert.ok(texto.includes('tee name=tsrc1'), 'la cadena PiP lleva su tee de monitor');
  assert.ok(texto.includes('tsrc1. ! queue max-size-buffers=2 leaky=downstream ! d3d11download ! videoconvert ! jpegenc quality=65 ! multifilesink location=C:/Users/apere/AppData/Local/Temp/podcastudio-monitor-123/src-1/frame-%05d.jpg'), 'la pierna de la fuente 1 es la probada y vuelca en SU directorio');
  assert.ok(texto.includes('tprog. ! queue max-size-buffers=2 leaky=downstream ! d3d11download ! videoconvert ! jpegenc'), 'la pierna de programa sigue presente');
});

test('v3.6.0 · SIN sourceMonitorDirs no hay ni un tee de fuente (byte-seguridad)', () => {
  const tokens = buildPipelineArgs({
    session: 'record', caps: CAPS, encoder: 'nvh264enc', outFile: 'C:\\x\\m.mp4',
    sources: FUENTES_DOS, programIndex: 0, monitorFrames: true, monitorDir: MONITOR_DIR,
  });
  const texto = tokens.join(' ');
  assert.ok(!texto.includes('tsrc'), 'sin la opción no aparece ningún tee de fuente');
});

test('v3.6.0 · una sola fuente con sourceMonitorDirs: la pierna cuelga de su cadena', () => {
  const tokens = buildPipelineArgs({
    session: 'record', caps: CAPS, encoder: 'nvh264enc', outFile: 'C:\\x\\m.mp4',
    monitorFrames: true, monitorDir: MONITOR_DIR, sourceMonitorDirs: [DIR_FUENTE_A],
  });
  const texto = tokens.join(' ');
  assert.ok(texto.includes('tee name=tsrc0'), 'la cadena única lleva su tee');
  assert.ok(texto.includes('src-0/frame-%05d.jpg'), 'y su pierna vuelca en src-0');
});

test('v3.6.0 · bombeo real por fuente: el fotograma de src-0 llega por onSourceFrame(0) y stop() borra todo', async () => {
  const recibidos = [];
  const { engine } = crearMotorStub(() => VIDEO_UNA, { onSourceFrame: (indice, url) => recibidos.push({ indice, url }) });
  const antes = new Set(fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith('podcastudio-monitor-')));
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'podcastudio-test-srcpump-'));
  const res = await engine.start({ session: 'record', outDir, monitorFrames: true });
  assert.equal(res.success, true, `start() con monitor debe arrancar: ${res.error || ''}`);
  const nuevas = fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith('podcastudio-monitor-') && !antes.has(n));
  assert.equal(nuevas.length, 1, 'la sesión crea UNA carpeta de monitor');
  const dirMonitor = path.join(os.tmpdir(), nuevas[0]);
  const dirFuente = path.join(dirMonitor, 'src-0');
  assert.ok(fs.existsSync(dirFuente), 'la sesión crea el subdirectorio de la fuente 0');
  const jpeg = Buffer.from([0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46, 0x00, 0x01, 0xFF, 0xD9]);
  fs.writeFileSync(path.join(dirFuente, 'frame-00001.jpg'), jpeg);
  assert.ok(await esperarHasta(() => recibidos.length >= 1, 4000), 'el bombeo por fuente debe entregar el fotograma');
  assert.equal(recibidos[0].indice, 0, 'el fotograma llega con su índice de fuente');
  assert.ok(recibidos[0].url.startsWith('data:image/jpeg;base64,'), 'viaja como data URL JPEG');
  await engine.stop();
  assert.ok(!fs.existsSync(dirMonitor), 'stop() borra la carpeta del monitor con sus fuentes');
});

test('v3.6.0 · cableado de baldosas: main/preload/App llevan la señal por fuente', () => {
  const main = fs.readFileSync(new URL('../electron/main.js', import.meta.url), 'utf8');
  const preload = fs.readFileSync(new URL('../electron/preload.js', import.meta.url), 'utf8');
  const app = fs.readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
  assert.ok(main.includes("onSourceFrame") && main.includes("'native-source-frame'"), 'main.js reenvía por native-source-frame');
  assert.ok(preload.includes('onNativeSourceFrame'), 'preload expone onNativeSourceFrame');
  assert.ok(app.includes('onNativeSourceFrame') && app.includes('nativeSourceFrames'), 'App se suscribe y guarda los fotogramas por fuente');
  assert.ok(app.includes('nativeSourceSlotsRef') && app.includes('frameFuenteTile'), 'App mapea índice→ranura y pinta la baldosa con su fotograma');
});
