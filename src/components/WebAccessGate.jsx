import React, { useState } from 'react';

// ============================================================================
// v3.4.7 — COMPUERTA DE ACCESO WEB.
//
// Hasta la v3.4.6, www.podcastudio.mx abría DIRECTO en el estudio: el
// renderer no tenía ninguna compuerta y cualquiera con el enlace entraba.
// Esta compuerta envuelve SOLO el estudio en la web (main.jsx): sin una
// sesión válida muestra la pantalla de acceso y valida contra el endpoint
// que ya existía, POST /api/auth/login (Supabase Auth vía
// lib/supabase/serverLogin.js — ese archivo NO se toca: su mapa de
// correos es intencional).
//
// Fuera de la compuerta, por diseño:
// - Electron (window.api presente): la app de escritorio jamás la ve.
// - Las rutas de invitado (RemoteCam y StudioRemoteControl): el enlace
//   ES el acceso; main.jsx no las envuelve con esta compuerta.
//
// La sesión se guarda en localStorage con el JSON EXACTO que devuelve el
// endpoint ({ access_token, refresh_token, expires_at, user }) y es
// válida mientras access_token exista y expires_at no haya pasado.
// ============================================================================

const SESSION_KEY = 'ps_web_session_v1';

function leerSesionGuardada() {
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const sesion = JSON.parse(raw);
    if (!sesion || !sesion.access_token) return null;
    if (!sesion.expires_at || sesion.expires_at * 1000 <= Date.now()) return null;
    return sesion;
  } catch {
    return null;
  }
}

export function WebAccessGate({ children }) {
  const isElectron = typeof window !== 'undefined' && Boolean(window.api);
  const [session, setSession] = useState(() => (isElectron ? null : leerSesionGuardada()));
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [verContrasena, setVerContrasena] = useState(false);
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  // Electron: la compuerta no existe; el estudio se monta tal cual.
  if (isElectron) return children;

  if (session) {
    const correo = session.user?.email || '';
    return (
      <>
        {children}
        <div className="fixed left-3 top-16 z-[9999] flex flex-col items-start gap-1.5 rounded-xl border border-white/10 bg-black/70 px-3 py-2 text-[11px] text-zinc-300 shadow-lg backdrop-blur">
          <span className="max-w-[180px] truncate">{correo}</span>
          <button
            type="button"
            onClick={() => {
              try { window.localStorage.removeItem(SESSION_KEY); } catch { /* sin almacenamiento: la recarga basta */ }
              window.location.reload();
            }}
            className="rounded-full bg-white/10 px-2.5 py-1 font-semibold text-zinc-100 transition hover:bg-red-600 hover:text-white"
          >
            Cerrar sesión
          </button>
        </div>
      </>
    );
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (enviando) return;
    setError('');
    setEnviando(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data && data.access_token) {
        try { window.localStorage.setItem(SESSION_KEY, JSON.stringify(data)); } catch { /* la sesión vive en memoria este turno */ }
        setSession(data);
        return;
      }
      setError((data && data.error) || 'Correo o contraseña incorrectos.');
    } catch {
      setError('No se pudo contactar el servidor. Inténtalo de nuevo.');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#0a0a0a] px-4 text-zinc-100">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#131316] p-8 shadow-2xl"
      >
        <div className="mb-1 flex items-center gap-3">
          <img src="/icon.png" alt="PodcastStudio" className="h-10 w-10 flex-none rounded-xl" />
          <h1 className="text-2xl font-extrabold tracking-tight">
            Podca<span className="text-orange-500">Studio</span>
          </h1>
        </div>
        <p className="mb-6 text-sm text-zinc-400">Accede con tu correo y contraseña</p>

        <label className="mb-4 block">
          <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-zinc-400">Correo</span>
          <input
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="tucorreo@ejemplo.com"
            className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2.5 text-sm text-zinc-100 outline-none transition placeholder:text-zinc-600 focus:border-orange-500/60 focus:ring-2 focus:ring-orange-500/30"
          />
        </label>

        <label className="mb-5 block">
          <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-zinc-400">Contraseña</span>
          <span className="relative block">
            <input
              type={verContrasena ? 'text' : 'password'}
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full rounded-lg border border-white/10 bg-black/40 py-2.5 pl-3 pr-11 text-sm text-zinc-100 outline-none transition placeholder:text-zinc-600 focus:border-orange-500/60 focus:ring-2 focus:ring-orange-500/30"
            />
            <button
              type="button"
              onClick={() => setVerContrasena((v) => !v)}
              aria-label={verContrasena ? 'Ocultar contraseña' : 'Mostrar contraseña'}
              title={verContrasena ? 'Ocultar contraseña' : 'Mostrar contraseña'}
              className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-zinc-400 transition hover:text-zinc-100"
            >
              {verContrasena ? (
                <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" /><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" /><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" /><line x1="2" x2="22" y1="2" y2="22" /></svg>
              ) : (
                <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" /><circle cx="12" cy="12" r="3" /></svg>
              )}
            </button>
          </span>
        </label>

        {error ? (
          <p role="alert" className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
            {error}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={enviando}
          className="w-full rounded-lg bg-gradient-to-r from-orange-500 to-red-600 px-4 py-2.5 text-sm font-bold text-white shadow-lg transition hover:brightness-110 disabled:cursor-wait disabled:opacity-60"
        >
          {enviando ? 'Entrando…' : 'Entrar'}
        </button>
      </form>
    </div>
  );
}

export default WebAccessGate;
