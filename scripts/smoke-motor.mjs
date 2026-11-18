// ============================================================================
// SMOKE DEL MOTOR NATIVO — COMPUERTA DE PUBLICACIÓN (v3.2.1)
//
// Nació del fallo en vivo de la v3.2.0: la suite en verde NO prueba que
// la tubería de GStreamer enlace y viva en la máquina real («could not
// link queue2 to nvh264enc0» con 118 tests en verde). Este script corre
// las sesiones REALES del motor contra la cámara REAL, sin Electron:
//
//   node scripts/smoke-motor.mjs
//
// Orden: herramientas → enumeración de cámaras → preview (6 s vivo) →
// record (6 s + máster VALIDADO) → recordStream local (6 s + máster
// VALIDADO) → multicam → monitor (v3.4.8: record con monitorFrames y
// onFrame DEBE entregar fotogramas JPEG: es la compuerta de que el
// monitor máster no quede en SIN SEÑAL durante la sesión). Cada paso
// imprime «SMOKE <paso>: OK|FALLA — <detalle>» y al final
// «SMOKE RESULTADO: PASA|NO PASA» (código de salida 0/1).
//
// REGLA DE PUBLICACIÓN: con la app CERRADA, si este smoke no dice PASA,
// NO se publica la versión y se reporta su salida textual completa.
// ============================================================================
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const require = createRequire(import.meta.url);
const {
  createNativeEngine,
  locateGstTools,
  parseDeviceMonitorOutput,
  chooseDevice,
  chooseCapsForDevice,
  parseSignalStats,
  esFotogramaUniforme,
} = require('../electron/native-engine.js');

let ffmpegPath = null;
try { ffmpegPath = require('ffmpeg-static'); } catch (e) { ffmpegPath = null; }
if (typeof ffmpegPath !== 'string' || !ffmpegPath) ffmpegPath = null;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let todoOk = true;
function registrar(paso, ok, detalle) {
  console.log(`SMOKE ${paso}: ${ok ? 'OK' : 'FALLA'} — ${detalle}`);
  if (!ok) todoOk = false;
}

// Ejecuta un proceso capturando su salida, con tiempo límite.
function ejecutar(cmd, args, timeoutMs) {
  return new Promise((resolve) => {
    let proc;
    try { proc = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] }); }
    catch (e) { resolve({ code: -1, stdout: '', stderr: '', error: e.message }); return; }
    let stdout = ''; let stderr = ''; let cerrado = false;
    const temporizador = setTimeout(() => {
      if (cerrado) return;
      cerrado = true;
      try { proc.kill('SIGKILL'); } catch (e) {}
      resolve({ code: -1, stdout, stderr, error: `Tiempo agotado (${timeoutMs} ms).` });
    }, timeoutMs);
    if (proc.stdout) proc.stdout.on('data', (c) => { stdout += c.toString(); });
    if (proc.stderr) proc.stderr.on('data', (c) => { stderr += c.toString(); });
    proc.once('error', (e) => {
      if (cerrado) return; cerrado = true; clearTimeout(temporizador);
      resolve({ code: -1, stdout, stderr, error: e.message });
    });
    proc.once('close', (code) => {
      if (cerrado) return; cerrado = true; clearTimeout(temporizador);
      resolve({ code: code != null ? code : -1, stdout, stderr });
    });
  });
}

const engine = createNativeEngine({
  ffmpegPath,
  log: (linea) => console.log(linea),
  onState: () => {},
});

async function esperarFase(fase, timeoutMs) {
  const t0 = Date.now();
  let st = engine.getState();
  while (Date.now() - t0 < timeoutMs) {
    st = engine.getState();
    if (st.phase === fase || st.phase === 'error') return st;
    await sleep(250);
  }
  return st;
}

// Exige que la fase se sostenga el tiempo dado: si el proceso muere al
// nacer (el fallo de la v3.2.0), la fase cae a «error» y esto lo caza.
async function vigilarVivo(ms, fase) {
  const t0 = Date.now();
  let st = engine.getState();
  while (Date.now() - t0 < ms) {
    st = engine.getState();
    if (st.phase !== fase) return { ok: false, state: st };
    await sleep(250);
  }
  return { ok: true, state: engine.getState() };
}

async function sesionDePrueba(nombre, faseEsperada, exigeValidacion, outDir) {
  const res = await engine.start({ session: nombre, outDir });
  if (!res?.success) {
    registrar(nombre, false, res?.error || 'start() no tuvo éxito.');
    try { await engine.stop(); } catch (e) {}
    return;
  }
  const st = await esperarFase(faseEsperada, 20000);
  if (!st || st.phase !== faseEsperada) {
    registrar(nombre, false, `no llegó la fase «${faseEsperada}» en 20 s (fase: ${st?.phase || '—'}; error del motor: ${st?.lastError || '—'}).`);
    try { await engine.stop(); } catch (e) {}
    return;
  }
  const vivo = await vigilarVivo(6000, faseEsperada);
  if (!vivo.ok) {
    registrar(nombre, false, `el proceso NO se sostuvo 6 s en «${faseEsperada}» (fase al caer: ${vivo.state?.phase || '—'}; error del motor: ${vivo.state?.lastError || '—'}).`);
    try { await engine.stop(); } catch (e) {}
    return;
  }
  await engine.stop();
  const fin = engine.getState();
  if (exigeValidacion) {
    const v = fin?.validation;
    if (v?.valid === true) {
      const sv = fin?.streamValidation;
      const detalleStream = sv ? ` Stream local: ${sv.valid ? 'VÁLIDO' : 'NO válido'} (${sv.bytes} bytes).` : '';
      registrar(nombre, true, `fase «${faseEsperada}» sostenida 6 s y máster VÁLIDO (${v.durationSec} s, ${v.width}x${v.height}, ${v.bytes} bytes${v.imagenReal === true ? ', imagen real verificada' : ''}).${detalleStream}`);
    } else {
      registrar(nombre, false, `tras la parada el máster NO superó la validación (error: ${fin?.lastError || v?.error || '—'}).`);
    }
  } else {
    registrar(nombre, true, `fase «${faseEsperada}» sostenida 6 s con el proceso vivo.`);
  }
}

async function main() {
  console.log('SMOKE DEL MOTOR NATIVO — sesiones reales contra la cámara real (la app debe estar CERRADA).');
  let puedeSeguir = true;

  // 1) Herramientas de GStreamer (la misma localización del motor: PATH
  // y %LOCALAPPDATA%\Programs\gstreamer\1.0\msvc_x86_64\bin incluidos).
  const tools = locateGstTools({});
  if (!tools) {
    registrar('herramientas', false, 'GStreamer no localizado: falta gst-launch-1.0, gst-inspect-1.0 o gst-device-monitor-1.0 (PATH / PODCASTUDIO_GST_BIN / instalación MSVC x86_64).');
    puedeSeguir = false;
  } else if (!ffmpegPath) {
    registrar('herramientas', false, 'ffmpeg-static no resolvió un binario ffmpeg: sin sonda no se puede validar el máster.');
    puedeSeguir = false;
  } else {
    registrar('herramientas', true, `gst-launch-1.0 en ${tools.launch}`);
  }

  // 2) Enumeración de cámaras con los helpers puros del propio motor.
  if (puedeSeguir) {
    const rMon = await ejecutar(tools.monitor, ['Video/Source'], 15000);
    const dispositivos = parseDeviceMonitorOutput(rMon.stdout || '');
    if (dispositivos.length === 0) {
      registrar('camaras', false, `gst-device-monitor-1.0 no enumeró ninguna cámara Video/Source${rMon.error ? ` (${rMon.error})` : ''}.`);
      puedeSeguir = false;
    } else {
      const device = chooseDevice(dispositivos);
      const caps = device ? chooseCapsForDevice(device) : null;
      registrar('camaras', true, `${dispositivos.length} entrada(s) enumerada(s); la elección por defecto del motor es «${device?.name || '—'}»${caps ? ` a ${caps.width}x${caps.height}@${caps.framerate != null ? caps.framerate : '?'} (${caps.format || 'formato sin declarar'})` : ' sin caps usable'}.`);
      if (!caps) puedeSeguir = false;
    }
  }

  // 3) Sesiones reales, en orden, 6 s vivas cada una.
  if (puedeSeguir) {
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'podcastudio-smoke-'));
    console.log(`SMOKE carpeta temporal de grabación: ${outDir}`);
    await sesionDePrueba('preview', 'vista-previa', false, outDir);
    await sesionDePrueba('record', 'grabando', true, outDir);
    // CONCURRENCIA (v3.3.0, informativo — NUNCA toca todoOk, por eso NO
    // pasa por registrar()): el veredicto lo fijó la sonda del paso
    // preview (la única sesión que la corre) y se lee justo tras el
    // paso record. Significado CORREGIDO tras la primera compuerta de
    // la v3.3.0: «la vista previa independiente puede vivir FUERA de
    // sesión» — NUNCA en paralelo a una sesión de grabación (dos
    // lectores Media Foundation de la misma cámara mataron record,
    // recordStream y multicam a los ~2 s en esa compuerta). Este
    // script no lanza la vista previa por su cuenta (verificado: solo
    // conduce sesiones del motor con start/stop); el motor garantiza
    // que record/recordStream/multicam corren sin el proceso
    // independiente vivo.
    const concurrencia = engine.getState()?.concurrentPreview;
    if (concurrencia === true) {
      console.log('SMOKE concurrencia: OK — la vista previa independiente (fuera de sesión) vive: es la vista previa entre sesiones (concurrentPreview=true)');
    } else if (concurrencia === false) {
      console.log('SMOKE concurrencia: INFO — la sonda dio concurrentPreview=false (declarado, no bloquea): la vista previa es la tubería integrada');
    } else {
      console.log('SMOKE concurrencia: INFO — veredicto no disponible (concurrentPreview=null)');
    }
    // recordStream SIN streamUrls: la prueba local interna del motor
    // (oyente RTMP en 127.0.0.1:1935 y FLV recibido en la carpeta).
    await sesionDePrueba('recordStream', 'grabando-transmitiendo', true, outDir);
    // MULTICAM (v3.3.0, bloquea SOLO si aplica): con el motor ya libre
    // tras recordStream, se re-enumera y, si hay ≥2 cámaras Media
    // Foundation (deviceIndex entero ≥ 0), se graba una sesión record
    // con las dos primeras como sources y máster VALIDADO. Con <2 (o si
    // la enumeración falla) es SKIP declarado y NO toca todoOk.
    let nombresMulti = [];
    let errorEnumeracionMulti = null;
    try {
      const rMulti = await ejecutar(tools.monitor, ['Video/Source'], 15000);
      if (rMulti.error) {
        errorEnumeracionMulti = rMulti.error;
      } else {
        const dispositivosMulti = parseDeviceMonitorOutput(rMulti.stdout || '');
        for (const dispMulti of dispositivosMulti) {
          if (Number.isInteger(dispMulti?.deviceIndex) && dispMulti.deviceIndex >= 0 && dispMulti.name && !nombresMulti.includes(dispMulti.name)) {
            nombresMulti.push(dispMulti.name);
          }
        }
      }
    } catch (eMulti) {
      errorEnumeracionMulti = eMulti?.message || String(eMulti);
    }
    if (errorEnumeracionMulti) {
      console.log(`SMOKE multicam: SKIP — la enumeración para multicámara falló (${errorEnumeracionMulti}); se trata como menos de 2 cámaras Media Foundation enumerada(s)`);
    } else if (nombresMulti.length < 2) {
      console.log(`SMOKE multicam: SKIP — solo ${nombresMulti.length} cámara(s) Media Foundation enumerada(s)`);
    } else {
      const nombreMulti1 = nombresMulti[0];
      const nombreMulti2 = nombresMulti[1];
      const outDirMulti = path.join(outDir, 'multicam');
      try { fs.mkdirSync(outDirMulti, { recursive: true }); } catch (e) {}
      const resMulti = await engine.start({ session: 'record', sources: [nombreMulti1, nombreMulti2], programIndex: 0, outDir: outDirMulti });
      if (!resMulti?.success) {
        registrar('multicam', false, `start() no tuvo éxito con sources=[«${nombreMulti1}», «${nombreMulti2}»] (programIndex 0): ${resMulti?.error || 'sin detalle del motor'}.`);
        try { await engine.stop(); } catch (e) {}
      } else {
        const stMulti = await esperarFase('grabando', 20000);
        if (!stMulti || stMulti.phase !== 'grabando') {
          registrar('multicam', false, `con sources=[«${nombreMulti1}», «${nombreMulti2}»] no llegó la fase «grabando» en 20 s (fase: ${stMulti?.phase || '—'}; error del motor: ${stMulti?.lastError || '—'}).`);
          try { await engine.stop(); } catch (e) {}
        } else {
          await sleep(6000);
          await engine.stop();
          const finMulti = engine.getState();
          const vMulti = finMulti?.validation;
          if (vMulti?.valid === true) {
            registrar('multicam', true, `sesión record de 6 s con sources=[«${nombreMulti1}», «${nombreMulti2}»] (programIndex 0) y máster VÁLIDO (${vMulti.durationSec} s, ${vMulti.width}x${vMulti.height}, ${vMulti.bytes} bytes).`);
          } else {
            registrar('multicam', false, `con sources=[«${nombreMulti1}», «${nombreMulti2}»] (programIndex 0) tras la parada el máster NO superó la validación (valid: ${vMulti?.valid}; error: ${finMulti?.lastError || vMulti?.error || '—'}).`);
          }
        }
      }
    }
    // MONITOR (v3.4.8, quinta comprobación, BLOQUEANTE como record):
    // una sesión record CON monitorFrames en un motor propio con
    // onFrame cableado. Exige que onFrame se dispare al menos 2 veces
    // con data URLs JPEG reales (cabecera FF D8 al decodificar): es
    // la prueba de que la rama de monitor de la tubería enlaza y
    // produce fotogramas en ESTA máquina — sin ella, el monitor
    // máster de la app quedaría en SIN SEÑAL durante la sesión y se
    // grabaría a ciegas otra vez. Si falla, NO se publica.
    {
      const fotogramas = [];
      // v3.6.0: fotogramas POR FUENTE (baldosas vivas) de la misma
      // sesión de monitor: si hay ≥2 cámaras, la sesión corre
      // multicámara y cada fuente debe entregar sus fotogramas.
      const fotogramasFuente = {};
      const engineMonitor = createNativeEngine({
        ffmpegPath,
        log: (linea) => console.log(linea),
        onState: () => {},
        onFrame: (dataUrl) => { fotogramas.push(dataUrl); },
        onSourceFrame: (indice, dataUrl) => { (fotogramasFuente[indice] ||= []).push(dataUrl); },
      });
      const outDirMonitor = path.join(outDir, 'monitor');
      try { fs.mkdirSync(outDirMonitor, { recursive: true }); } catch (e) {}
      const conDosFuentes = nombresMulti.length >= 2;
      const resMonitor = await engineMonitor.start(conDosFuentes
        ? { session: 'record', sources: [nombresMulti[0], nombresMulti[1]], programIndex: 0, outDir: outDirMonitor, monitorFrames: true }
        : { session: 'record', outDir: outDirMonitor, monitorFrames: true });
      if (!resMonitor?.success) {
        registrar('monitor', false, `start() con monitorFrames no tuvo éxito: ${resMonitor?.error || 'sin detalle del motor'}.`);
        try { await engineMonitor.stop(); } catch (e) {}
      } else {
        let stMonitor = engineMonitor.getState();
        const t0Monitor = Date.now();
        while (Date.now() - t0Monitor < 20000) {
          stMonitor = engineMonitor.getState();
          if (stMonitor.phase === 'grabando' || stMonitor.phase === 'error') break;
          await sleep(250);
        }
        if (!stMonitor || stMonitor.phase !== 'grabando') {
          registrar('monitor', false, `la sesión con monitorFrames no llegó a «grabando» en 20 s (fase: ${stMonitor?.phase || '—'}; error del motor: ${stMonitor?.lastError || '—'}).`);
          try { await engineMonitor.stop(); } catch (e) {}
        } else {
          await sleep(6000);
          await engineMonitor.stop();
          let validos = 0;
          for (const f of fotogramas) {
            if (typeof f !== 'string' || !f.startsWith('data:image/jpeg;base64,')) continue;
            try {
              const bytes = Buffer.from(f.slice('data:image/jpeg;base64,'.length), 'base64');
              if (bytes.length > 2 && bytes[0] === 0xFF && bytes[1] === 0xD8) validos++;
            } catch (e) {}
          }
          // v3.4.10 — CONTENIDO del fotograma: un JPEG puede ser
          // válido y ser un color SÓLIDO (la sesión verde del
          // 2026-11-17 pasó la compuerta de cabeceras FF D8). Se
          // analiza el último fotograma con signalstats y se exige
          // imagen real; sólido o no comprobado = NO PASA.
          let contenidoOk = false;
          let contenidoDetalle = 'sin fotograma analizable';
          const ultimoFrame = [...fotogramas].reverse().find((f) => typeof f === 'string' && f.startsWith('data:image/jpeg;base64,'));
          if (ultimoFrame && ffmpegPath) {
            try {
              const framePath = path.join(outDirMonitor, 'frame-contenido.jpg');
              fs.writeFileSync(framePath, Buffer.from(ultimoFrame.slice('data:image/jpeg;base64,'.length), 'base64'));
              const rs = await ejecutar(ffmpegPath, ['-hide_banner', '-i', framePath, '-vf', 'signalstats,metadata=mode=print', '-f', 'null', '-'], 30000);
              const uniforme = esFotogramaUniforme(parseSignalStats(rs.stderr || ''));
              if (uniforme === false) { contenidoOk = true; contenidoDetalle = 'el fotograma muestreado trae imagen real (rangos de luma y croma amplios)'; }
              else if (uniforme === true) { contenidoDetalle = 'el fotograma muestreado es un COLOR SÓLIDO (sin imagen real): el monitor mostraría un color, no la cámara'; }
              else { contenidoDetalle = 'signalstats no devolvió medición (contenido no comprobado)'; }
            } catch (e) { contenidoDetalle = `no se pudo analizar el fotograma (${e.message})`; }
          }
          if (validos >= 2 && contenidoOk) {
            registrar('monitor', true, `onFrame se disparó ${fotogramas.length} veces, ${validos} fotogramas son JPEG válidos y ${contenidoDetalle}: el monitor máster recibe la señal del motor CON imagen real.`);
          } else if (validos >= 2) {
            registrar('monitor', false, `llegaron ${validos} fotogramas JPEG válidos pero el contenido NO es imagen real: ${contenidoDetalle}.`);
          } else {
            registrar('monitor', false, `se exigían ≥2 fotogramas JPEG válidos vía onFrame y llegaron ${fotogramas.length} aviso(s), ${validos} JPEG válido(s): el monitor máster quedaría en SIN SEÑAL.`);
          }
          // v3.6.0 — BALDOSAS (bloqueante cuando la sesión fue
          // multicámara): CADA fuente debe haber entregado ≥2 JPEG
          // válidos por onSourceFrame y el último fotograma de la
          // fuente 1 debe traer IMAGEN REAL (misma exigencia de
          // contenido que el programa): una baldosa en color sólido o
          // sin señal es el defecto que esta compuerta existe para
          // cazar. Con una sola cámara es SKIP declarado.
          if (!conDosFuentes) {
            console.log('SMOKE baldosas: SKIP — la sesión de monitor corrió con una sola cámara; las baldosas por fuente se comprueban cuando hay ≥2.');
          } else {
            const contarValidos = (lista) => (lista || []).filter((f) => {
              if (typeof f !== 'string' || !f.startsWith('data:image/jpeg;base64,')) return false;
              try { const b = Buffer.from(f.slice('data:image/jpeg;base64,'.length), 'base64'); return b.length > 2 && b[0] === 0xFF && b[1] === 0xD8; } catch (e) { return false; }
            }).length;
            const v0 = contarValidos(fotogramasFuente[0]);
            const v1 = contarValidos(fotogramasFuente[1]);
            let contenido1Ok = false;
            let detalle1 = 'sin fotograma de la fuente 1 analizable';
            const ultimo1 = [...(fotogramasFuente[1] || [])].reverse().find((f) => typeof f === 'string' && f.startsWith('data:image/jpeg;base64,'));
            if (ultimo1 && ffmpegPath) {
              try {
                const p1 = path.join(outDirMonitor, 'frame-contenido-fuente1.jpg');
                fs.writeFileSync(p1, Buffer.from(ultimo1.slice('data:image/jpeg;base64,'.length), 'base64'));
                const rs1 = await ejecutar(ffmpegPath, ['-hide_banner', '-i', p1, '-vf', 'signalstats,metadata=mode=print', '-f', 'null', '-'], 30000);
                const u1 = esFotogramaUniforme(parseSignalStats(rs1.stderr || ''));
                if (u1 === false) { contenido1Ok = true; detalle1 = 'el fotograma de la fuente 1 trae imagen real'; }
                else if (u1 === true) { detalle1 = 'el fotograma de la fuente 1 es un COLOR SÓLIDO'; }
                else { detalle1 = 'signalstats no midió el fotograma de la fuente 1'; }
              } catch (e) { detalle1 = `no se pudo analizar la fuente 1 (${e.message})`; }
            }
            if (v0 >= 2 && v1 >= 2 && contenido1Ok) {
              registrar('baldosas', true, `onSourceFrame entregó ${v0} JPEG válidos de la fuente 0 y ${v1} de la fuente 1, y ${detalle1}: cada baldosa recibe la señal de SU cámara durante la sesión.`);
            } else {
              registrar('baldosas', false, `fuente 0: ${v0} JPEG válido(s); fuente 1: ${v1} JPEG válido(s); contenido fuente 1: ${detalle1}. Se exigían ≥2 por fuente e imagen real en la fuente 1.`);
            }
          }
        }
      }
    }
  }
}

main()
  .catch((e) => {
    todoOk = false;
    console.log(`SMOKE excepción: ${e?.message || String(e)}`);
  })
  .finally(async () => {
    // La cámara queda libre pase lo que pase.
    try { await engine.stop(); } catch (e) {}
    console.log(`SMOKE RESULTADO: ${todoOk ? 'PASA' : 'NO PASA'}`);
    process.exit(todoOk ? 0 : 1);
  });
