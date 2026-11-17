// ============================================================================
// v3.4.7 — distribución web: landing en la raíz, release descargable y
// compuerta de acceso al estudio.
// ----------------------------------------------------------------------------
// Hasta la v3.4.6, www.podcastudio.mx abría DIRECTO en el estudio
// (vercel.json traía el catch-all SPA hacia /index.html y el renderer no
// tenía ninguna compuerta), y no existía ninguna release descargable.
// Esta batería vigila las piezas del lado web SIN tocar el estudio:
//  (a) la landing existe y resuelve la última release de GitHub;
//  (b) vercel.json manda "/" a la landing, conserva el catch-all DESPUÉS
//      de esa regla y "/studio" entra directo a /index.html;
//  (c) la compuerta valida contra POST /api/auth/login (endpoint que ya
//      existía) y guarda la sesión con su clave propia;
//  (d) main.jsx envuelve SOLO el estudio: las rutas de invitado
//      (RemoteCam y StudioRemoteControl) quedan fuera, porque el enlace
//      ES su acceso.
// ============================================================================

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const leer = (...partes) => fs.readFileSync(path.join(repoRoot, ...partes), 'utf8');

// ---------------------------------------------------------------------------
// (a) landing
// ---------------------------------------------------------------------------

test('v3.4.7 · landing: existe y resuelve el instalador de la última release', () => {
  const landingPath = path.join(repoRoot, 'public', 'landing.html');
  assert.ok(fs.existsSync(landingPath), 'falta public/landing.html');
  const landing = leer('public', 'landing.html');
  assert.ok(
    landing.includes('api.github.com/repos/aperezavilez-ai/podcastudio/releases/latest'),
    'la landing debe consultar la última release de GitHub',
  );
  assert.ok(landing.includes('PodcastStudio Setup'), 'la landing debe buscar el asset «PodcastStudio Setup … .exe»');
  assert.ok(landing.includes('id="btn-descargar"'), 'falta el botón de descarga de Windows');
  assert.ok(
    landing.includes('https://github.com/aperezavilez-ai/podcastudio/releases/latest'),
    'el botón debe nacer apuntando a la página de releases (respaldo si la API falla)',
  );
});

test('v3.4.7 · landing: el botón «Usar en la Web» entra a /index.html', () => {
  const landing = leer('public', 'landing.html');
  assert.ok(landing.includes('Usar en la Web'), 'falta el botón «Usar en la Web»');
  assert.ok(landing.includes('href="/index.html"'), '«Usar en la Web» debe apuntar a /index.html');
});

// ---------------------------------------------------------------------------
// (b) vercel.json
// ---------------------------------------------------------------------------

test('v3.4.7 · vercel.json: la raíz REDIRIGE a la landing (redirect, no rewrite) y el catch-all queda intacto', () => {
  // Redirect y no rewrite, a propósito: Vercel sirve el index.html
  // existente ANTES de aplicar rewrites, así que un rewrite de "/"
  // nunca ganaría contra el estudio (probado en producción con la
  // landing de GAFCoreAI). Los redirects sí corren antes del sistema
  // de archivos.
  const vercel = JSON.parse(leer('vercel.json'));
  const raiz = (vercel.redirects || []).find((r) => r.source === '/');
  assert.ok(raiz, 'falta el redirect de la raíz');
  assert.equal(raiz.destination, '/landing.html');
  assert.equal(raiz.permanent, false);
  assert.ok(
    !(vercel.rewrites || []).some((r) => r.source === '/'),
    'no debe existir rewrite de "/" (lo taparía el index.html existente)',
  );
  const idxCatchAll = vercel.rewrites.findIndex(
    (r) => typeof r.source === 'string' && r.source.includes('(?!') && r.destination === '/index.html',
  );
  assert.ok(idxCatchAll >= 0, 'el catch-all SPA debe seguir presente en los rewrites');
});

test('v3.4.7 · vercel.json: "/studio" entra directo a /index.html y "/studio/:path*" no cambia', () => {
  const vercel = JSON.parse(leer('vercel.json'));
  const studio = vercel.redirects.find((r) => r.source === '/studio');
  assert.ok(studio, 'falta el redirect /studio');
  assert.equal(studio.destination, '/index.html');
  const studioPath = vercel.redirects.find((r) => r.source === '/studio/:path*');
  assert.ok(studioPath, 'falta el redirect /studio/:path*');
  assert.equal(studioPath.destination, '/:path*');
});

// ---------------------------------------------------------------------------
// (c) compuerta de acceso
// ---------------------------------------------------------------------------

test('v3.4.7 · compuerta: valida contra /api/auth/login y guarda la sesión con su clave', () => {
  const gate = leer('src', 'components', 'WebAccessGate.jsx');
  assert.ok(gate.includes('/api/auth/login'), 'la compuerta debe validar contra POST /api/auth/login');
  assert.ok(gate.includes('ps_web_session_v1'), 'la sesión debe guardarse con la clave ps_web_session_v1');
  assert.ok(gate.includes('expires_at'), 'la validez de la sesión se juzga por expires_at');
});

test('v3.4.7 · compuerta: Electron queda fuera y la sesión se puede cerrar', () => {
  const gate = leer('src', 'components', 'WebAccessGate.jsx');
  assert.ok(gate.includes('window.api'), 'con window.api (Electron) la compuerta debe dejar pasar el estudio');
  assert.ok(gate.includes('Cerrar sesión'), 'falta el botón «Cerrar sesión» del chip de sesión');
  assert.ok(gate.includes('localStorage.removeItem'), 'cerrar sesión debe borrar la clave guardada');
});

// ---------------------------------------------------------------------------
// (d) main.jsx: solo el estudio va envuelto
// ---------------------------------------------------------------------------

test('v3.4.7 · main.jsx: <WebAccessGate> aparece exactamente una vez y envuelve solo a <App />', () => {
  const main = leer('src', 'main.jsx');
  const veces = main.split('<WebAccessGate>').length - 1;
  assert.equal(veces, 1, '<WebAccessGate> debe aparecer exactamente una vez');
  assert.ok(
    main.includes('<WebAccessGate><App /></WebAccessGate>'),
    'la compuerta debe envolver el render del estudio',
  );
});

test('v3.4.7 · main.jsx: las rutas de invitado NO van envueltas (el enlace es su acceso)', () => {
  const main = leer('src', 'main.jsx');
  assert.ok(main.includes('<RemoteCam />'), 'el montaje de RemoteCam debe quedar como estaba');
  assert.ok(main.includes('<StudioRemoteControl />'), 'el montaje de StudioRemoteControl debe quedar como estaba');
  assert.ok(!main.includes('<WebAccessGate><RemoteCam'), 'RemoteCam no debe ir dentro de la compuerta');
  assert.ok(!main.includes('<WebAccessGate><StudioRemoteControl'), 'StudioRemoteControl no debe ir dentro de la compuerta');
});
