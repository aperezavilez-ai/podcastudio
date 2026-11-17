# PodcastStudio v3.4.8 — arranque sin espera, monitor del motor y distribución web

Árbol completo sobre la v3.4.6 publicada (commit 9b45a6d). Trae DOS
frentes en un solo reemplazo:

- La **distribución web construida como v3.4.7 y nunca publicada por
  separado** (landing en la raíz, release descargable y compuerta de
  acceso con correo y contraseña): se conserva íntegra y sale con
  esta versión.
- Las **dos correcciones de grabación** que salieron del juicio en
  vivo de la v3.4.6: el arranque de ~21 s y el monitor máster en
  SIN SEÑAL durante la sesión.

Los archivos congelados no se tocaron (masterBroadcastEngine.js,
teleprompter.mjs, ventana-diag-core.js, byte-idénticos), y el endpoint
de acceso y su serverLogin.js tampoco.

## Frente 1 — grabación: la evidencia (juicio en vivo v3.4.6)

Del streaming.log de Luis (sesión 2026-11-17T06:33Z): **el motor grabó
BIEN** — Steren COM-126 (device-index 0) como única fuente, con su
micrófono emparejado, y el máster quedó **VÁLIDO: 1920×1080, 80,16 s,
111.579.410 bytes**. Lo que falló fue la experiencia:

**(A) El arranque tardó ~21 s** desde el inicio del motor hasta la
tubería. Causa trazada en el código: `start()` corría
`gst-device-monitor` **dos veces en secuencia en cada arranque**
(Video/Source al principio y Audio/Source en el paso de audio, con
15 s de límite cada una); en la máquina de Luis la enumeración de
vídeo toma ~11,5 s y la de audio ~6,6 s.

**(B) El monitor máster quedó en SIN SEÑAL durante toda la sesión.**
La rama de programa de la tubería termina en fakesink desde la
v3.3.6 (la ventana nativa en sesión mató una transmisión real en
2026-11-13) y la foto fija que la sustituía se eliminó en la v3.4.0:
sin ventana, sin foto y sin señal, Luis grabó a ciegas y concluyó
que el motor grababa otra cámara.

### Correcciones (electron/native-engine.js, main.js, preload.js, App.jsx)

1. **Enumeración una vez por corrida.** Vídeo y audio se enumeran
   **en paralelo** (un solo `Promise.all`) y el resultado se cachea
   por corrida de la app; la fábrica exporta `precalentar()` y
   main.js lo dispara al crear el motor, sin bloquear el arranque:
   el primer Grabar/Transmitir encuentra la enumeración lista. La
   semántica de error es la de siempre (el fallo fatal del monitor
   de vídeo y la enumeración vacía niegan el arranque con los mismos
   textos; la lista de audio puede venir vacía y la regla de audio
   declara el dispositivo por defecto). **Auto-sanación**: si la
   cámara de programa no resuelve con datos de la caché, la caché se
   invalida, se re-enumera UNA vez y la resolución se reintenta; con
   enumeración fresca no hay reintento y manda la negativa declarada
   de siempre.
2. **Monitor del motor (opt-in `monitorFrames`).** Las sesiones de
   los botones reales lo piden siempre. La tubería suma UNA pierna
   al tee de programa: baja la señal a ~6 fps, la saca de la memoria
   D3D11, la escala a 640 px y la vuelca como JPEG numerados en una
   carpeta temporal propia de la sesión (multifilesink, máx. 3
   archivos). El motor bombea el fotograma más nuevo cada ~200 ms
   por `onFrame` → main.js lo reenvía por IPC (`native-engine-frame`)
   → preload lo expone como `onNativeFrame` → la App lo pinta como
   imagen en el monitor máster, donde iba el vídeo, SOLO mientras la
   fase real del motor dice que hay sesión nativa viva; al terminar,
   la imagen se retira. **Sin el opt-in, las tuberías quedan
   byte-idénticas a las de siempre.** El teleprompter (z-[45]) y los
   cintillos quedan por encima, sin tocar. La carpeta temporal se
   borra al detener la sesión o si el motor muere.
3. **Compuerta nueva del smoke.** `scripts/smoke-motor.mjs` suma la
   quinta comprobación: una sesión record CON monitorFrames y
   onFrame cableado debe entregar **al menos 2 fotogramas JPEG
   válidos** (cabecera FF D8). Si no hay fotogramas, el smoke dice
   NO PASA y **esta versión no se publica**: la rama de monitor solo
   se da por buena corriendo en la máquina real.

## Frente 2 — distribución web (lo construido como v3.4.7)

Pedido de Luis (2026-11-16): que la app se pueda instalar en otra
computadora descargándola desde la página, que la página tenga su
página de inicio con la descarga, y que el proyecto web pida correo y
contraseña como sus otros productos (las cuentas ya viven en
Supabase).

Verificado en código antes de tocar nada:

- **El endpoint de acceso YA EXISTÍA y funciona**: POST
  /api/auth/login (api/auth/login.js → lib/supabase/serverLogin.js →
  Supabase Auth) devuelve { access_token, refresh_token, expires_at,
  user }, con límite de 5 intentos por minuto por IP. NO se tocó, ni
  serverLogin.js: su mapa de correos es intencional (Luis entra con
  aperezavilez@gmail.com y el mapa lo convierte a su correo admin).
- **El renderer NO tenía ninguna compuerta**: main.jsx despachaba por
  ruta y la rama por defecto montaba <App /> (el estudio) sin más.
- **vercel.json** traía los redirects de host a www y el catch-all SPA
  hacia /index.html: por eso la raíz abría el estudio.
- **Las rutas de invitado son PÚBLICAS POR DISEÑO**: RemoteCam
  (/remote-cam, /camara, ?slot=, ?room=) y StudioRemoteControl
  (/control, /mando) entran por enlace — el enlace ES el acceso — y
  quedan FUERA de la compuerta.
- **Electron no se entera**: donde hay window.api (la app instalada),
  la compuerta deja pasar el estudio tal cual.

Cambios:

1. **Landing nueva** (public/landing.html, autocontenida, sin
   dependencias): hero de PodcastStudio con dos botones — «Usar en la
   Web» (→ /index.html) y «Descargar para Windows». El de Windows nace
   apuntando a la página de releases y un script lo resuelve a la
   ÚLTIMA release de GitHub (busca el asset «PodcastStudio Setup
   ….exe» y muestra su versión); si la API de GitHub falla, el botón
   se queda con la página de releases. Sección de capacidades con solo
   rasgos reales del producto (motor nativo, hasta 12 cámaras USB y
   remotas por enlace, teleprompter, cintillos y gráficos, música y
   efectos en la mezcla, mando desde iPad, máster 1080p–4K,
   exportación a formatos de redes) y sección de descarga. Sin cifras
   inventadas: ni usuarios, ni precios, ni planes.
2. **vercel.json** (edición mínima): la raíz "/" REDIRIGE a
   "/landing.html" (redirect temporal, no rewrite: Vercel sirve el
   index.html existente antes de aplicar rewrites, así que un rewrite
   de "/" jamás ganaría contra el estudio — probado en producción con
   la landing de GAFCoreAI; los redirects sí corren antes) y el
   redirect "/studio" ahora apunta a "/index.html" para entrar
   directo al estudio sin pasar por la landing. El catch-all SPA
   queda intacto. Nada más cambió.
3. **Compuerta de acceso web** (src/components/WebAccessGate.jsx):
   envuelve SOLO el estudio en main.jsx. Sin sesión válida muestra la
   pantalla de acceso (correo + contraseña contra /api/auth/login; el
   error del servidor se muestra tal cual, p. ej. «Correo o
   contraseña incorrectos.»). La sesión se guarda en localStorage
   (clave ps_web_session_v1) con el JSON exacto del endpoint y vale
   mientras expires_at no pase. Con sesión, el estudio monta normal y
   un chip discreto abajo a la izquierda muestra el correo con su
   botón «Cerrar sesión» (borra la clave y recarga).
4. **Batería** (scripts/web-access-v347.test.mjs, 8 pruebas): landing
   y su resolución de release, vercel.json, la compuerta y main.jsx.

## Verificación (en el árbol de Lu)

- Suite completa: 323 pruebas de la v3.4.7 + 16 nuevas de la v3.4.8
  (scripts/native-monitor-v348.test.mjs: función pura de fotogramas,
  constructor de tuberías con y sin monitor, aserciones de fuente de
  la enumeración/caché/bombeo/cableado, y el motor con spawn stub —
  caché real tras precalentar, auto-sanación real con re-enumeración
  y bombeo real con limpieza de la carpeta), 0 fallos.
- `npx vite build` en verde y dist/landing.html presente en la salida
  (la landing viaja con el despliegue de Vercel).
- Congelados byte-idénticos: masterBroadcastEngine.js,
  teleprompter.mjs y ventana-diag-core.js con su sha256 de siempre;
  lib/supabase/serverLogin.js y api/auth/login.js idénticos a la base.
- El motor solo cambió en: enumeración/caché/calentamiento, rama de
  monitor y bombeo. main.js solo en la creación del motor (onFrame +
  precalentar). preload.js solo en onNativeFrame.

## Publicación (la corre Luis) y comprobación en vivo

Secuencia completa, en orden:

1. **Reemplazo** del árbol (el procedimiento de siempre: rescatar
   .env/.env.local y el .git como COPIA, vaciar, extraer, restaurar).
2. `npm install` y la **suite completa**: deben pasar todas (339).
3. **COMPUERTA — smoke del motor** con la app CERRADA:
   `node scripts/smoke-motor.mjs`. Debe decir **SMOKE RESULTADO:
   PASA**, incluida la línea **«SMOKE monitor: OK»** con fotogramas
   JPEG válidos. Si el monitor no entrega fotogramas en esta máquina,
   NO se publica: se reporta la salida textual completa del smoke.
4. `npm run build:app`, instalar el Setup, `npm run build:exe` y
   comprobar la paridad de versiones (app y lanzador raíz en 3.4.8).
5. Commit y push (la web se redespliega sola en Vercel con el push a
   main).
6. **Release con el instalador**:

       gh release create v3.4.8 "dist_electron/PodcastStudio Setup 3.4.8.exe" --title "PodcastStudio v3.4.8" --notes "Instalador de Windows de PodcastStudio v3.4.8."

Comprobaciones en vivo que cierran la versión:

- **Arranque**: el primer Grabar/Transmitir del día ya no paga las
  dos enumeraciones en secuencia (la enumeración se calentó al abrir
  la app; el registro trae la línea de precalentamiento).
- **Monitor**: durante la grabación/transmisión, el monitor máster
  enseña la señal del motor (la cámara de programa, viva, a ~6 fps)
  en vez del SIN SEÑAL.
- **Web**: www.podcastudio.mx/ muestra la LANDING (ya no el estudio);
  «Descargar para Windows» baja el instalador de la v3.4.8 y junto a
  él se lee «Versión 3.4.8 para Windows»; «Usar en la Web» pide correo
  y contraseña y con las de Luis entra al estudio; un enlace de
  cámara remota sigue entrando DIRECTO, sin pedir acceso.
