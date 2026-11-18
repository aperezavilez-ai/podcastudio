# PodcastStudio v3.4.10 — la superficie de cámaras y grabación, corregida y con compuertas de contenido

Orden de Luis (2026-11-17): UNA sola cosa — todo el motor o conexión que
esté en cámaras, grabación y cualquier convergencia entre eso:
corregirlo, solamente eso, y blindarlo. Esta versión es esa corrección
completa; el blindaje se asienta cuando Luis la juzgue en vivo al 100 %.

## El verde del monitor (juicio v3.4.9)

La sesión de las 15:10 grabó el máster CON LA IMAGEN REAL (fotograma del
segundo 5 extraído por Luis: su cuarto, colores correctos) mientras el
monitor máster enseñaba un VERDE SÓLIDO. El registro probó que la sesión
nació bien en todo lo configurable (Steren MF 0, 1080p NV12, nvh264enc,
audio fijado al micrófono Steren por GUID). El daño vivía solo en la
pierna del monitor: bajaba el NV12 de la GPU sin fijar formato
(d3d11download → videoconvert) y el conversor pintaba los fotogramas
verdes.

- La pierna ahora normaliza en GPU a BGRA (d3d11convert + caps
  D3D11Memory/BGRA, el formato de despliegue D3D11 de siempre), baja
  ese formato sin ambigüedad y fija format=I420 a la entrada del
  jpegenc.
- El bombeo solo entrega JPEG COMPLETOS (marca FF D9): leer el archivo
  a mitad de escritura del multifilesink entregaba fotogramas
  truncados.

## Las compuertas aprenden a mirar la imagen

Lección del verde: todas las compuertas validaban bytes, duración y
cabeceras — un fotograma de color sólido las pasaba todas.

- validarArchivo (motor): tras la sonda, extrae UN fotograma y mide su
  uniformidad con signalstats de ffmpeg. Si es un color sólido, la
  validación CAE con la causa declarada («La imagen es un color
  sólido…») y el resultado lleva imagenReal. Si no se puede medir,
  imagenReal queda null (declarado) y manda la sonda.
- Humo (scripts/smoke-motor.mjs): el chequeo de monitor exige IMAGEN
  REAL en el fotograma (signalstats), no solo la cabecera FF D8; con
  la pierna vieja habría dado NO PASA en la máquina de Luis.

## Calibrador: preview negro en reposo

Causa raíz leída en la fuente: la limpieza del efecto de DIBUJO de
CameraCalibratorModal pausaba el <video> y anulaba su srcObject sin
ser la dueña de adjuntar el stream (la dueña es el efecto de adjunte,
deps [stream]). Al abrir el modal, la sincronización de filtro/LUT
disparaba esa limpieza y el preview quedaba negro para siempre. La
limpieza de dibujo ahora solo detiene su propio bucle. Barrido del
mismo patrón en el resto de la app: no aparece en ningún otro sitio.

## Grabación web: la descarga mentía

Medido por Lu en su reproducción: el «Master MP4» era el WebM crudo de
MediaRecorder (duración N/A) con el nombre forzado a .mp4, y los
formatos 16:9 estampaban la duración DECLARADA por el temporizador.
El armado del máster y la parada quedaron EXONERADOS en la lectura
(stopBroadcastEngine espera el vaciado completo de fragmentos).

- La descarga del Master web estampa la duración MEDIDA del medio
  (medirDuracionBlob: búsqueda más allá del final) y nombra el
  archivo por su contenedor real (.webm / .mp4). Los 16:9 del modal
  miden igual antes de estampar.
- En navegador puro (sin window.api), MediaRecorder prefiere MP4
  cuando el navegador lo soporta de verdad: MP4 real con duración
  declarada. En Electron el orden histórico NO se toca (el núcleo
  heredado consume fragmentos WebM). NOTA DE BLINDAJE: este cambio
  toca masterBroadcastEngine.js bajo la orden expresa de Luis de
  corregir toda la superficie de grabación; el archivo se re-blinda
  con su nuevo hash cuando la versión quede juzgada en vivo.
- El botón «Descargar Master MP4» pasa a «Descargar Master» (en la
  web no siempre es MP4; en escritorio el archivo sí lo es).
- Verificado por Lu en su reproducción tras la corrección: archivo
  .webm con Duration 00:00:10.92 en cabecera y 10,77 s de medio real
  (antes: Duration N/A y nombre .mp4).

## Órdenes directas de Luis en esta versión

- Botón HIGHLIGHT eliminado de la barra («no me interesa»).
- Cuenta regresiva de grabación RESTAURADA: el despliegue sobrevivió
  pero el disparador se había eliminado al reconstruir el flujo; al
  darle grabar corre el 3·2·1 (clic de nuevo = cancelar) y solo al
  llegar a cero arranca la grabación, nativa o heredada.
- package.json: "author": "PodcastStudio" — el instalador dejará de
  decir «GitHub» como editor desde esta compilación.

## Verificación de Lu (en su máquina, antes de entregar)

- Suite completa: ver el conteo al publicar (baterías nuevas:
  native-engine 61 con signalstats, native-monitor con FF D9 y la
  pierna BGRA, calibrator-preview 2, master-web-v3410 5).
- vite build en verde; node --check en los archivos de superficie.

## Publicación (la secuencia de siempre, con el humo primero)

1. Sobreponer el paquete en D:\PROGRAMAS IA\PODCASTUDIO.
2. **node scripts/smoke-motor.mjs** con la app cerrada: la línea de
   monitor debe decir «imagen real». Si dice color sólido, NO se
   publica y se reporta la salida.
3. Suite completa.
4. npm run build:app y npm run build:exe; paridad 3.4.10.0 == 3.4.10.
5. Instalar y juicio en vivo: calibrador con imagen en reposo ·
   grabar CAM 1 viendo el monitor CON imagen · detener y validar ·
   grabar CAM 2 (aviso SIN audio y monitor con la EasyCamera) ·
   cuenta regresiva visible · web: grabar y descargar (duración real).
6. Commit, push y release v3.4.10 con el Setup.
