// ============================================================================
// Bateria del atoron de exportacion (electron/main.js, handler
// 'export-social-format').
//
// EL FALLO EN VIVO (2026-12-10): con el maestro ya grabado y valido,
// "Generando Pack (1/4)" se quedaba en 15% PARA SIEMPRE: sin proceso
// ffmpeg vivo, sin archivo de salida y sin error en el modal. Causa:
// el bloque de dedupe LEIA `dedupeSource` sin declararla jamas —
// ReferenceError dentro del executor async de la promesa del handler,
// que deja la promesa externa sin resolver eternamente (el invoke del
// renderer nunca vuelve). Reproducido en Node: el patron identico
// lanza ReferenceError y la promesa jamas se asienta.
//
// LA REGLA QUE ESTA BATERIA BLINDA: (1) dedupeSource se declara antes
// de leerse; (2) el cuerpo del handler va envuelto en try/catch que
// RESUELVE con error visible — ningun throw dentro del handler puede
// volver a colgar una exportacion en silencio.
// ============================================================================

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const mainSrc = fs.readFileSync(path.join(repoRoot, 'electron', 'main.js'), 'utf8');

function handlerBody() {
  const start = mainSrc.indexOf("ipcMain.handle('export-social-format'");
  assert.ok(start !== -1, 'el handler existe');
  const end = mainSrc.indexOf("ipcMain.handle('export-highlight-clip'", start);
  assert.ok(end !== -1, 'el handler siguiente acota el cuerpo');
  return mainSrc.slice(start, end);
}

test('export: dedupeSource se declara antes de su primera lectura', () => {
  const body = handlerBody();
  const decl = body.indexOf('let dedupeSource = null;');
  assert.ok(decl !== -1, 'debe existir la declaracion de dedupeSource');
  const firstRead = body.indexOf('if (dedupeSource)');
  assert.ok(firstRead !== -1 && decl < firstRead, 'la declaracion precede a la lectura');
});

test('export: el cuerpo del handler resuelve con error ante un throw inesperado', () => {
  const body = handlerBody();
  assert.ok(body.includes('} catch (err) {'), 'el handler envuelve su cuerpo en try/catch');
  assert.ok(body.includes('Error inesperado en la exportación'), 'el catch resuelve con el error visible');
  assert.ok(body.includes('error inesperado en el handler'), 'el catch deja el error en el registro');
});

test('export: con la variable declarada, el bloque de dedupe asienta la promesa', async () => {
  // Control conductual del mecanismo (la mitad vieja — leer la
  // variable sin declarar dentro del executor async — se probo fuera
  // de la bateria: lanza ReferenceError y la promesa jamas se asienta;
  // dentro de node --test ese rechazo no controlado tumba el proceso,
  // por eso aqui solo se blinda la conducta corregida).
  const nuevo = new Promise(async (resolve) => {
    let dedupeSource = null;
    const cachedPath = null;
    const siblingPath = null;
    if (cachedPath) dedupeSource = cachedPath;
    else if (siblingPath) dedupeSource = siblingPath;
    if (dedupeSource) resolve({ deduped: true });
    resolve({ ok: true });
  });
  const asentada = await Promise.race([
    nuevo.then(() => true, () => true),
    new Promise((r) => setTimeout(() => r(false), 300)),
  ]);
  assert.equal(asentada, true, 'con la variable declarada la promesa resuelve');
});
