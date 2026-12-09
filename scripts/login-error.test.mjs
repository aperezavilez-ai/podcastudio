// Clasificación de errores de login (raíz del «<none>» en producción,
// 2026-12-08): el error real de Supabase trae message «<none>» y el
// código en e.code — la clasificación por texto nunca coincidía y
// todo intento fallido salía como 500 con «<none>» en pantalla.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyLoginError } from '../lib/supabase/loginError.js';

test('el error real de producción (message <none>, code invalid_credentials) es 401 amable', () => {
  const r = classifyLoginError({ message: '<none>', code: 'invalid_credentials', status: 400 });
  assert.equal(r.status, 401);
  assert.equal(r.error, 'Correo o contraseña incorrectos.');
});

test('un 400 de Supabase Auth es credenciales, aunque el mensaje no diga nada útil', () => {
  assert.equal(classifyLoginError({ message: '<none>', status: 400 }).status, 401);
  assert.equal(classifyLoginError({ message: 'Invalid login credentials' }).status, 401);
  assert.equal(classifyLoginError({ message: 'invalid_credentials' }).status, 401);
});

test('correo no confirmado tiene su propio mensaje', () => {
  const r = classifyLoginError({ code: 'email_not_confirmed', message: 'Email not confirmed' });
  assert.equal(r.status, 403);
  assert.match(r.error, /no está confirmado/);
});

test('el mensaje crudo NUNCA llega al cliente', () => {
  for (const e of [{ message: '<none>' }, { message: '' }, {}, null, undefined, new Error('<none>')]) {
    const r = classifyLoginError(e);
    assert.equal(r.status, 500);
    assert.equal(r.error, 'Error al iniciar sesión. Inténtalo de nuevo.');
    assert.ok(!r.error.includes('<none>'));
  }
});
