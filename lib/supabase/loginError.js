// Clasificación de errores de inicio de sesión (raíz del «<none>»,
// 2026-12-08): el handler de login decidía el 401 buscando texto en
// e.message («invalid login» / «invalid_credentials»), pero el error
// que Supabase Auth entrega en producción trae message «<none>» y el
// código estable en e.code / e.status — la búsqueda nunca coincidía,
// TODO intento fallido salía como HTTP 500 con el texto crudo
// «<none>» en la pantalla del usuario. Aquí se clasifica por código
// y estado primero, por mensaje solo como respaldo, y el mensaje
// crudo jamás llega al cliente: si no es un error conocido, sale el
// genérico.

// Devuelve { status, error } listo para responder.
export function classifyLoginError(e) {
  const code = e?.code || ''
  const status = typeof e?.status === 'number' ? e.status : 0
  const msg = (e?.message || '').toLowerCase()

  if (
    code === 'invalid_credentials' ||
    status === 400 ||
    msg.includes('invalid login') ||
    msg.includes('invalid_credentials')
  ) {
    return { status: 401, error: 'Correo o contraseña incorrectos.' }
  }
  if (code === 'email_not_confirmed' || msg.includes('not confirmed')) {
    return { status: 403, error: 'Tu correo aún no está confirmado. Revisa tu bandeja de entrada.' }
  }
  if (code === 'over_request_rate_limit' || status === 429 || msg.includes('rate limit')) {
    return { status: 429, error: 'Demasiados intentos. Espera un minuto e inténtalo de nuevo.' }
  }
  return { status: 500, error: 'Error al iniciar sesión. Inténtalo de nuevo.' }
}
