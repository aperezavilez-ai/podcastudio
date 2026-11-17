# PodcastStudio v3.4.6 — sesión nativa veraz

Árbol completo corregido sobre la v3.4.5 publicada (commit 2e5e6d8).
Todas las correcciones son del LADO DE LA APP: el motor nativo
(electron/native-engine.js) queda byte-idéntico — ya probó en vivo
grabar y validar a 1080p — y los archivos congelados no se tocaron.

## Por qué esta versión (juicio en vivo de la v3.4.5, 2026-11-16)

Luis juzgó la v3.4.5 en vivo y la reprobó como sesión completa:
cámaras, teleprompter y música funcionaron; transmitir y grabar, no.
La traza del streaming.log de esa sesión separó las causas:

1. **Facebook cortó el RTMPS a los ~7 s.** El motor SÍ conectó y
   envió; el servidor cerró («RTMP send error», «Could not connect
   to RTMP stream», proceso muerto código 1). La clave que la app
   envió era de OTRA sesión de Facebook (el ID de sesión enviado no
   coincidía con el de la pantalla Producer de Luis): la clave
   guardada estaba muerta. Y la app solo avisó de la muerte con un
   toast de 8 s que Luis no vio (estaba en Chrome): en pantalla la
   app había dicho «transmitiendo».
2. **La grabación salió 720p.** El motor tomó la EasyCamera porque
   era la PGM al pulsar grabar — grabó exactamente la cámara de
   programa, a su 720p real (máster válido de 42,6 s). El defecto
   probado es la DIVERGENCIA pantalla↔motor: durante la grabación la
   pantalla mostró la Steren como programa (tally y monitor) mientras
   el motor grababa la EasyCamera, y el único aviso de que saldría
   bajo el piso de 1080 fue una línea «declarado» en el log.
3. **El mensaje «bloqueada o en uso por otra ventana» mintió**: salió
   al reconectar la Steren mientras ella estaba dentro del PROPIO
   motor nativo de PodcastStudio grabando (la segunda grabación de
   esa noche, con la Steren de programa, produjo un máster VÁLIDO
   1920×1080 de 72,5 s con su micrófono emparejado).
4. **Orden de producto de Luis**: fuera los botones «Miniatura JPG»
   del modal de exportación; la miniatura va SOLO como portada del
   video.

## Correcciones

1. **Fallo de sesión PERSISTENTE** (src/App.jsx, efecto vigilante).
   Cuando el motor muere sin orden de parada, además del toast: la
   rama de transmisión deja el error fijo en la banda
   (nativeStreamError, que una transmisión confirmada limpia en
   confirmarTransmisionNativa) y la de grabación deja el aviso en la
   banda (nativeNotice); ambas registran el hecho en el log del
   motor («sesión nativa terminada sin orden de parada»). Nunca más
   una muerte de sesión que solo vive 8 segundos en un toast.
2. **Aviso de piso 1080 ANTES de arrancar** (src/App.jsx). Al
   preparar una grabación o transmisión nativa, si la cámara de
   programa está entregando menos de 1080 (altura de su pista viva
   o de su meta guardada), la app avisa EN PANTALLA antes de
   arrancar: «la sesión saldrá en ${h}p, por debajo del piso de
   1080 del producto», y lo registra. La sesión ya no sale 720p en
   silencio.
3. **Candado de programa en sesión nativa** (src/App.jsx). Al
   confirmarse la sesión, se guarda la ranura que el motor tomó
   (nativeSessionProgramRef). Mientras la sesión viva, cualquier
   cambio de cámara activa en la UI se revierte a esa ranura con
   aviso: la pantalla no puede enseñar otra cámara como programa
   mientras el motor graba/transmite la suya. Al terminar la sesión
   el candado se suelta. CORRECCIÓN DEL MISMO DÍA: el primer build
   traía los efectos del candado ANTES de la declaración de
   isStreaming y la app no abría (ReferenceError de zona muerta
   temporal al evaluar las dependencias del efecto); los efectos
   quedaron reubicados tras las declaraciones y la batería trae
   una prueba de posición que lo vigila.
4. **Mensaje de cámara ocupada VERAZ** (src/App.jsx). Antes de
   culpar a «otra ventana», la app comprueba si la cámara está en
   su propio motor (registro de liberadas o fase de sesión con la
   cámara entre las fuentes) y, si es así, lo dice: «está en uso
   por el motor nativo de PodcastStudio… Detén la sesión para
   liberarla».
5. **La miniatura solo como portada** (modal + export-args +
   handler). El modal ya no tiene botón «Miniatura JPG» ni descarga
   JPG sueltos: la miniatura de cada formato viaja como coverDataUrl
   y el handler «export-social-format» la escribe a un temporal y la
   incrusta como attached_pic (portada) del MP4 exportado — en el
   caso copia y en el de codificación. Si la portada falla, la
   exportación sigue sin ella. Sin portada, los argumentos de ffmpeg
   son byte-idénticos a los de la v3.4.5. Y con portada NO hay
   dedupe: ni la caché por firma ni el archivo hermano distinguen
   QUÉ imagen es la portada, así que con portada se codifica
   siempre desde la fuente (si no, un formato podría heredar la
   portada de otro).

## Declarado NO corregido (con su frente)

- **La portada aplica a los formatos EXPORTADOS** (los que produce
  el modal). El MP4 máster crudo del motor es fragmentado y su
  miniatura en el Explorador de Windows es asunto del muxer: frente
  aparte, no se tocó el pipeline del motor.
- **El monitor del motor en sesión sigue en fakesink** (desde la
  v3.3.6): ver la señal del motor en la ventana durante la sesión
  sigue siendo el frente siguiente declarado; esta versión amarra
  el tally a la cámara real del motor, no inventa una señal.
- **Qtmux «decreasing DTS» sigue declarado**: los relojes de audio
  y vídeo llegan sin alinear al multiplexor; los másteres validan.
  Su corrección exige variantes de pipeline corridas en la máquina
  de Luis con la compuerta de humo, no un cambio a ciegas.
- **La clave de Facebook debe ser la de la sesión en vivo abierta**:
  las claves de sesión mueren al cerrar la sesión en el navegador.
  La app ahora SÍ reporta el rechazo de forma persistente (punto 1),
  pero ninguna versión puede transmitir con una clave de una sesión
  ya cerrada: al transmitir, la clave pegada debe ser la de la
  sesión de Facebook abierta en ese momento.

## Verificación (en el árbol de Lu)

- Suite completa: **314/314** (303 de la v3.4.5 + 11 nuevas de la
  batería scripts/native-session-v346.test.mjs: portada en
  export-args — copia exacta, codificación simple y compleja, y sin
  portada byte-idéntico —, aserciones de fuente de las cuatro
  correcciones en App.jsx, y del modal/handler).
- `npx vite build` en verde.
- Congelados byte-idénticos: masterBroadcastEngine.js,
  teleprompter.mjs, ventana-diag-core.js; electron/native-engine.js
  idéntico a la v3.4.5.
- Diff contra la v3.4.5: package.json, package-lock.json (solo la
  versión), src/App.jsx, src/components/MultiFormatExportModal.jsx,
  electron/export-args.js, electron/main.js (solo el handler
  «export-social-format»), scripts/native-session-v346.test.mjs
  (nuevo) y este LEEME (sustituye al de la v3.4.5).

## Juicio en vivo que cierra la versión

Instalar, abrir la app y correr la sesión: transmitir pegando la
clave de la sesión de Facebook ABIERTA en ese momento (si Facebook
corta, la app debe decirlo en la banda y quedarse el error, no un
toast perdido); grabar con la PGM en la EasyCamera debe avisar
ANTES que saldrá 720p; durante la sesión, intentar cambiar la
cámara de programa debe revertirse con el aviso del candado;
detener y reconectar la cámara del motor no debe acusar a «otra
ventana».
