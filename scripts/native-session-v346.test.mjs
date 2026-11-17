// ============================================================================
// v3.4.6 — sesión nativa veraz: fallo persistente, aviso de piso,
// candado de programa, mensaje de ocupación veraz y portada en la
// exportación.
// ----------------------------------------------------------------------------
// Juicio en vivo de la v3.4.5 (2026-11-16), trazado en el streaming.log:
// (1) Facebook cortó el RTMPS a los ~7 s (la clave guardada era de otra
// sesión); el motor murió y la app solo lo avisó con un toast de 8 s
// que Luis no vio — la banda quedaba limpia y la app había dicho
// «transmitiendo». (2) La grabación salió 720p: el motor tomó la
// EasyCamera porque era la PGM al pulsar grabar (correcto), pero
// DURANTE la sesión la pantalla movió el tally/monitor a la Steren
// (divergencia pantalla↔motor) y el único aviso del piso 1080 fue una
// línea del log. (3) El mensaje «bloqueada o en uso por otra ventana»
// salió cuando la Steren estaba dentro del propio motor grabando.
// (4) Orden de producto: fuera los botones «Miniatura JPG»; la
// miniatura va SOLO como portada (attached_pic) de los exportados.
// ============================================================================

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { buildExportArgs } = require('../electron/export-args.js');

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const appSource = fs.readFileSync(path.join(repoRoot, 'src', 'App.jsx'), 'utf8');
const modalSource = fs.readFileSync(path.join(repoRoot, 'src', 'components', 'MultiFormatExportModal.jsx'), 'utf8');
const mainSource = fs.readFileSync(path.join(repoRoot, 'electron', 'main.js'), 'utf8');

const SRC = 'C:\\proyectos\\Demo\\Demo_2026-11-16_21-30-00_Master_1080p.mp4';
const OUT = 'C:\\proyectos\\Demo\\salida.mp4';
const COVER = 'C:\\Users\\apere\\AppData\\Local\\Temp\\cover-1234-5678.jpg';

// ---------------------------------------------------------------------------
// (a) export-args con portada
// ---------------------------------------------------------------------------

test('v3.4.6 · export con portada, caso COPIA: args exactos con attached_pic', () => {
  const b = buildExportArgs({
    sourcePath: SRC, outPath: OUT, formatKey: '16:9', cropMode: 'smart-crop',
    encoder: 'h264_nvenc', sourceWidth: 1920, sourceHeight: 1080, coverPath: COVER,
  });
  assert.equal(b.copy, true);
  assert.deepEqual(b.args, ['-y', '-i', SRC, '-i', COVER, '-map', '0:v', '-map', '0:a?', '-map', '1:v', '-c', 'copy', '-disposition:v:1', 'attached_pic', '-movflags', '+faststart', OUT]);
  assert.equal(b.codecKey, 'copy|faststart|cover');
});

test('v3.4.6 · export con portada, codificación simple: la portada es el flujo 1 y el codificador solo toca el 0', () => {
  const b = buildExportArgs({
    sourcePath: SRC, outPath: OUT, formatKey: '9:16', cropMode: 'smart-crop',
    encoder: 'h264_nvenc', sourceWidth: 1920, sourceHeight: 1080, coverPath: COVER,
  });
  assert.equal(b.copy, false);
  const iMap = b.args.indexOf('-map');
  assert.ok(iMap >= 0);
  assert.deepEqual(b.args.slice(iMap, iMap + 6), ['-map', '0:v', '-map', '0:a?', '-map', '1:v']);
  assert.ok(b.args.includes('-c:v:0'), 'el codificador debe ceñirse al flujo 0');
  assert.ok(!b.args.includes('-c:v'), 'no debe quedar un -c:v sin calificar');
  assert.ok(b.args.includes('-pix_fmt:v:0'));
  assert.ok(!b.args.includes('-pix_fmt'));
  const iDisp = b.args.indexOf('-disposition:v:1');
  assert.ok(iDisp >= 0 && b.args[iDisp + 1] === 'attached_pic');
  assert.ok(b.args.includes('-c:v:1'));
  assert.ok(b.codecKey.endsWith('|cover'));
});

test('v3.4.6 · export con portada, filtro complejo: [vout] + audio + portada mapeados', () => {
  const b = buildExportArgs({
    sourcePath: SRC, outPath: OUT, formatKey: '9:16', cropMode: 'blur-fill',
    encoder: 'h264_qsv', sourceWidth: 1920, sourceHeight: 1080, coverPath: COVER,
  });
  assert.equal(b.useComplex, true);
  assert.ok(b.args.includes('-filter_complex'));
  assert.ok(b.args.includes('[vout]'));
  assert.ok(b.args.includes('1:v'));
  assert.ok(b.args.includes('-c:v:0'));
  const iDisp = b.args.indexOf('-disposition:v:1');
  assert.ok(iDisp >= 0 && b.args[iDisp + 1] === 'attached_pic');
  assert.ok(b.codecKey.endsWith('|cover'));
});

test('v3.4.6 · export SIN portada: los args son los históricos, sin rastro de cover', () => {
  const copia = buildExportArgs({
    sourcePath: SRC, outPath: OUT, formatKey: '16:9', cropMode: 'smart-crop',
    encoder: 'h264_nvenc', sourceWidth: 1920, sourceHeight: 1080,
  });
  assert.deepEqual(copia.args, ['-y', '-i', SRC, '-c', 'copy', '-movflags', '+faststart', OUT]);
  assert.equal(copia.codecKey, 'copy|faststart');
  const cod = buildExportArgs({
    sourcePath: SRC, outPath: OUT, formatKey: '9:16', cropMode: 'smart-crop',
    encoder: 'h264_nvenc', sourceWidth: 1920, sourceHeight: 1080,
  });
  assert.equal(cod.args[cod.args.indexOf('-c:v') + 1], 'h264_nvenc');
  assert.ok(!cod.args.includes('attached_pic'));
  assert.ok(!cod.args.includes('1:v'));
  assert.ok(!cod.codecKey.includes('cover'));
});

// ---------------------------------------------------------------------------
// (b) App.jsx — las cuatro correcciones de la sesión nativa
// ---------------------------------------------------------------------------

test('v3.4.6 · fallo de sesión persistente: el vigilante deja el error en la banda y lo registra', () => {
  assert.ok(appSource.includes("setNativeStreamError(st.lastError || 'El motor nativo se detuvo sin aviso.')"), 'la rama de transmisión no persiste el error');
  assert.ok(appSource.includes("setNativeNotice(`La grabación se detuvo: ${st.lastError || 'el motor nativo se detuvo sin aviso.'}`)"), 'la rama de grabación no persiste el aviso');
  const registros = appSource.split('sesión nativa terminada sin orden de parada').length - 1;
  assert.ok(registros >= 2, `el logDiagnostic de muerte de sesión debe estar en ambas ramas (hallados ${registros})`);
  // Y una transmisión confirmada lo limpia (el ciclo no queda roto).
  const iConf = appSource.indexOf('const confirmarTransmisionNativa');
  const cuerpoConf = appSource.slice(iConf, appSource.indexOf('const confirmarGrabacionNativa', iConf));
  assert.ok(cuerpoConf.includes("setNativeStreamError('')"), 'confirmarTransmisionNativa no limpia el error persistente');
});

test('v3.4.6 · aviso de piso 1080 antes de arrancar', () => {
  assert.ok(appSource.includes('const alturaConocidaPrograma'), 'falta el lector de altura de programa');
  assert.ok(appSource.includes('const avisarPiso1080SiAplica'), 'falta el avisador de piso');
  assert.ok(appSource.includes('por debajo del piso de 1080 del producto'), 'falta el texto del aviso de piso');
  assert.ok(appSource.includes('aviso de piso: programa CAM'), 'falta el registro del aviso de piso');
  const llamadas = appSource.split('avisarPiso1080SiAplica(prep)').length - 1;
  assert.ok(llamadas >= 2, `el aviso debe llamarse al grabar y al transmitir (halladas ${llamadas})`);
});

test('v3.4.6 · candado de programa: ref declarada, armada en ambas confirmaciones y vigilada', () => {
  assert.ok(appSource.includes('const nativeSessionProgramRef = useRef(null);'), 'falta la ref del programa de sesión');
  const armas = appSource.split('nativeSessionProgramRef.current = activeCamRef.current || 1;').length - 1;
  assert.equal(armas, 2, 'el candado debe armarse en confirmarTransmisionNativa y confirmarGrabacionNativa');
  assert.ok(appSource.includes('Durante la sesión nativa la cámara de programa no cambia: es la que el motor tomó al iniciar. Detén la sesión para cambiarla.'), 'falta el texto del candado');
  assert.ok(appSource.includes('if (!isRecording && !isStreaming) nativeSessionProgramRef.current = null;'), 'falta la limpieza del candado al terminar la sesión');
});

test('v3.4.6 · candado SIN zona muerta temporal: los efectos van tras las declaraciones de sus dependencias', () => {
  // Regresión real del primer build v3.4.6: los efectos del candado
  // quedaron ANTES de `const [isStreaming...]` y la app no abría
  // (ReferenceError: Cannot access 'isStreaming' before initialization).
  // Un useEffect evalúa su arreglo de dependencias durante el render:
  // el efecto debe vivir DESPUÉS de las tres declaraciones.
  const idxCandado = appSource.indexOf('Durante la sesión nativa la cámara de programa no cambia');
  assert.ok(idxCandado > 0, 'falta el efecto del candado');
  for (const decl of ['const [isRecording, setIsRecording]', 'const [isStreaming, setIsStreaming]', 'const [activeCam, setActiveCam]']) {
    const idxDecl = appSource.indexOf(decl);
    assert.ok(idxDecl > 0, `falta la declaración ${decl}`);
    assert.ok(idxCandado > idxDecl, `el candado debe ir DESPUÉS de ${decl} (zona muerta temporal)`);
  }
});

test('v3.4.6 · mensaje de cámara ocupada veraz: primero se comprueba el motor propio', () => {
  assert.ok(appSource.includes('está en uso por el motor nativo de PodcastStudio'), 'falta el mensaje veraz de ocupación');
  const iMsg = appSource.indexOf('está en uso por el motor nativo de PodcastStudio');
  const iCulpa = appSource.indexOf('está bloqueada o en uso por otra ventana', iMsg - 2000);
  assert.ok(iCulpa > iMsg, 'el mensaje veraz debe lanzarse ANTES de culpar a otra ventana');
  assert.ok(appSource.includes('nativeReleasedCamsRef.current || {}'), 'falta la comprobación del registro de liberadas');
  assert.ok(appSource.includes("['grabando', 'transmitiendo', 'grabando-transmitiendo'].includes(faseMotor)"), 'falta la comprobación de fase del motor');
});

// ---------------------------------------------------------------------------
// (c) Modal y handler — la miniatura solo como portada
// ---------------------------------------------------------------------------

test('v3.4.6 · modal: fuera el botón «Miniatura JPG» y sus descargas sueltas', () => {
  assert.ok(!modalSource.includes('Miniatura JPG'), 'el modal aún ofrece la miniatura como descarga');
  assert.ok(!modalSource.includes('downloadThumbnailForPreset'), 'sigue existiendo la descarga por preset');
  assert.ok(!modalSource.includes('handleDownloadAllThumbnails'), 'sigue existiendo la descarga de todas');
  assert.ok(!modalSource.includes('downloadThumbnailFile'), 'el modal ya no debe descargar archivos de miniatura');
});

test('v3.4.6 · modal: ambas exportaciones (suelta y pack) envían coverDataUrl', () => {
  const envios = modalSource.split('coverDataUrl:').length - 1;
  assert.ok(envios >= 2, `exportSocialFormat debe recibir coverDataUrl en la descarga suelta y en el pack (hallados ${envios})`);
  assert.ok(modalSource.includes("(thumbnails || []).find(t => t.id === preset.id)?.dataUrl || null"), 'la portada debe salir de la miniatura del preset');
});

test('v3.4.6 · handler: acepta coverDataUrl, la escribe a temporal y la pasa a buildExportArgs', () => {
  const iHandler = mainSource.indexOf("ipcMain.handle('export-social-format'");
  const cuerpo = mainSource.slice(iHandler, mainSource.indexOf("ipcMain.handle('export-highlight-clip'", iHandler));
  assert.ok(cuerpo.includes('coverDataUrl'), 'el handler no acepta coverDataUrl');
  assert.ok(cuerpo.includes('data:image\\/(jpeg|png);base64,'), 'el handler no valida el formato de la portada');
  assert.ok(cuerpo.includes('os.tmpdir()'), 'la portada no se escribe en el temporal del sistema');
  assert.ok(cuerpo.includes('coverPath,'), 'el handler no pasa coverPath a buildExportArgs');
  assert.ok(cuerpo.includes('limpiarCoverTemporal()'), 'el temporal de portada no se limpia');
});
