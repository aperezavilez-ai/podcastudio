// Corredor de suite SECUENCIAL (Fase 3, cierre del atoron de Windows).
//
// Por que existe: en la maquina Windows de Luis, `node --test` con
// varios archivos a la vez (subprocesos en paralelo) se quedo colgado
// tres veces a nivel del corredor — todas las pruebas en verde y el
// proceso sin salir jamas — mientras que cada archivo por separado
// salia siempre limpio, y la misma corrida conjunta con un modulo de
// diagnostico cargado tambien salio limpia (30/30 en 31,6 s). El
// defecto vive en la interaccion de los subprocesos paralelos del
// corredor sobre Windows, no en las pruebas ni en la app.
//
// Este corredor elimina esa interaccion de raiz: corre cada archivo
// en su propio proceso, uno tras otro, hereda su salida tal cual y
// agrega los veredictos por codigo de salida.
//
// Uso:
//   node scripts/run-suite.mjs                 -> todos los scripts/*.test.mjs
//   node scripts/run-suite.mjs a.test.mjs ...  -> solo esos archivos
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptsDir = path.dirname(fileURLToPath(import.meta.url));
let files = process.argv.slice(2);
if (files.length === 0) {
  files = fs.readdirSync(scriptsDir)
    .filter((f) => f.endsWith('.test.mjs'))
    .sort()
    .map((f) => path.join('scripts', f));
}

const FILE_TIMEOUT_MS = 240000;
const failed = [];
const started = Date.now();
for (const file of files) {
  console.log(`\n=== ${file} ===`);
  const r = spawnSync(process.execPath, ['--test', file], { stdio: 'inherit', timeout: FILE_TIMEOUT_MS });
  if (r.error && r.error.code === 'ETIMEDOUT') {
    console.log(`SIN CIERRE LIMPIO: ${file} supero los ${FILE_TIMEOUT_MS / 1000} s y fue terminado.`);
    failed.push(file);
  } else if (r.status !== 0) {
    failed.push(file);
  }
}
const secs = ((Date.now() - started) / 1000).toFixed(1);
console.log(`\n=== RESUMEN: ${files.length - failed.length}/${files.length} archivos en verde (${secs} s) ===`);
if (failed.length) {
  console.log(`Con fallos o sin cierre limpio: ${failed.join(', ')}`);
  process.exit(1);
}
