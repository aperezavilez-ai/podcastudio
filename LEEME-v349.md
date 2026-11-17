# PodcastStudio v3.4.9 — la sesión que grabó 0 bytes: raíz y compuerta

Reemplazo completo sobre la v3.4.8 publicada (commit 6929cbd + los
parches web hasta 633e157). Los archivos congelados no se tocaron
(masterBroadcastEngine.js, teleprompter.mjs, ventana-diag-core.js,
byte-idénticos) y la superficie web tampoco: esto es solo motor nativo
y su aviso en la app de escritorio.

## La evidencia (juicio en vivo de la v3.4.8, 2026-11-17)

Luis grabó con **CAM 2 (EasyCamera) de programa** — CAM 2 había quedado
como máster — y reportó «sigue desconectando la cámara 2 al poner
grabar» y «la cámara en uso no es la Easy, es la Steren». El registro
(`streaming.log`, sesión 2026-11-17T18:15Z) zanjó el caso:

- El motor tomó la EasyCamera (device-index=1, 1280×720), CAM 2 mostró
  «En el motor nativo» y la guarda bloqueó reconectarla: **esa parte
  funcionó como está diseñada**. Al detener, la readquisición retornó
  la EasyCamera a CAM 2 (línea `[ranura]`).
- **La grabación salió NO válida: 0 bytes.** La tubería arrancó sin una
  sola línea de error y no escribió nada en minutos. En el monitor se
  veía la Steren porque el motor no produjo fotogramas: la única
  cámara entregando imagen era la de la ventana.
- La diferencia con TODAS las grabaciones válidas del registro: la
  tubería de la Steren fija su micrófono por identificador
  (`wasapi2src device={...}`); la de esta sesión salió con
  **`wasapi2src` a secas** — el dispositivo por defecto de Windows —
  porque ningún micrófono coincide por nombre con «EasyCamera» y el
  motor caía al default «declarado» solo en el registro. Esa rama
  estanca el preroll de la tubería entera: proceso vivo, cero errores,
  cero bytes.

## Correcciones (electron/native-engine.js, src/App.jsx)

1. **Prohibido el dispositivo por defecto.** Si ningún micrófono de la
   cámara de programa se puede fijar por identificador, la sesión va
   **SIN rama de audio** (solo vídeo) y el estado lo declara
   (`audioDevice.sinAudio`). La app lo avisa AL ARRANCAR: aviso
   persistente en la banda + toast («La sesión va SIN audio…») y el
   panel Motor Nativo dice «sin audio — la sesión graba solo vídeo».
2. **Compuerta de flujo.** Toda sesión que escribe a archivo (o bombea
   fotogramas de monitor) se verifica a los 6 s y a los 12 s: si sigue
   en **0 bytes**, el motor la detiene como error declarado («La
   sesión no recibió datos…») en vez de «grabar» en vacío hasta que el
   usuario detenga. Cubre la clase entera de estancamientos al
   arrancar, no solo este.

## Verificación de Lu

- Suite completa: **348/348** (la prueba del «dispositivo por defecto
  declarado» ahora exige argv SIN wasapi2src y estado sinAudio; nueva
  prueba de la compuerta con un stub estancado en 0 bytes).
- `vite build` verde. `node --check` sobre el motor.
- Congelados byte-idénticos (sha256 verificados).

## Lo que sigue en la máquina de Luis (orden obligatorio)

1. **Compuerta de humo ANTES de publicar**: con la app cerrada,
   `node scripts/smoke-motor.mjs`. Si alguna sesión muere, NO se
   publica y se pega la salida del humo.
2. Suite, `npm run build:app`, `npm run build:exe`, paridad de
   versiones (lanzador 3.4.9.0 == app 3.4.9) e instalar.
3. **Juicio en vivo**:
   - Grabar ~20 s con CAM 1 (Steren) de programa: máster VÁLIDO con
     audio, como siempre.
   - Poner CAM 2 de programa y grabar ~20 s: debe salir el aviso
     «SIN audio», el monitor debe mostrar la imagen de la EasyCamera
     (el motor sí la está capturando) y al detener la validación debe
     ser **VÁLIDA** (720p, solo vídeo).
   - Devolver el programa a CAM 1 al terminar.

Pendiente que NO entra en esta versión (punto siguiente, en orden):
el preview negro del calibrador de CAM 2 en reposo (captura de Luis
del 2026-11-17 11:17, anterior a la sesión).
