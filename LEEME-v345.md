# PodcastStudio v3.4.5 — ÁRBOL COMPLETO (reemplazo total de la carpeta raíz)

Orden de Luis del 2026-11-16: se acabaron los parches. Este paquete es el
proyecto COMPLETO, construido sobre un clon fresco de lo publicado
(v3.4.4, commit `025c499` de GitHub) con todas las correcciones del libro
de errores aplicadas. Luis conserva su `.env` y su `.git`, elimina el
contenido de su carpeta raíz y pone este árbol en su lugar.

## Correcciones que lleva (cada una con su blindaje en la suite)

1. **El regreso de la cámara a SU ranura** (el fallo del juicio en vivo
   de la v3.4.4: la Steren volvía en CAM 2): la liberación conserva la
   meta de la cámara en su ranura — carga el emparejamiento de
   micrófono — y el juez de readquisición la contaba como «ocupada»:
   la cámara se bloqueaba a sí misma. Ahora la meta cuyo deviceId es el
   de la propia cámara que vuelve no cuenta como ocupación
   (`src/utils/remoteCameraSlots.mjs`, `src/App.jsx`).
2. **La palabra «ranura» en `electron/main.js`**: las decisiones de
   ranura se emiten con ese prefijo desde la era v3.3.x y el filtro del
   registro las descartó en silencio desde entonces — el instrumento
   nació muerto. Es el ÚNICO cambio en main.js (comentario + una
   palabra en la lista `DIAG_PING_PREFIXES`; diff verificado).
3. **H1 — readquisición en vuelo**: el vigilante (cada 2 s) podía
   reprocesar una cámara cuya apertura anterior seguía pendiente
   (doble conteo de intentos, riesgo de doble apertura). La ranura se
   marca en vuelo al abrir y se libera al asentarse.
4. **H2 — contabilidad muerta fuera**: la estructura «retenidas» se
   construía en cada pasada y nadie la leía jamás. Eliminada.
5. **H4 — último `alert()` bloqueante fuera**: el error de lectura de
   un .docx en el teleprompter de emisión congelaba la ventana; ahora
   es un aviso no bloqueante dentro del panel
   (`src/components/BroadcastTeleprompter.jsx`).

## Limpieza aplicada (recuperable desde GitHub, commit 025c499)

- `scratch/` — scripts de prueba sueltos de Antigravity y un .flv de
  sesión que entraron al repo por un `git add -A`.
- `test_output/` — salidas de corridas forenses (HTML, JSON, .flv).
- `engine/` — pruebas de concepto v2 sin una sola referencia en el
  código (verificado por búsqueda en todo el árbol).
- `INFORMES/`, `docs/releases/` y los 21 `LEEME-*.md` de versiones
  anteriores + `RELEASE_v1.4.0.md` — notas superadas; queda este único
  LEEME vigente. Se conservan `BLINDAJE.md` y `ROADMAP.md`.

## Declarado NO corregido (con su evidencia; no entra en silencio)

- **Monitor en negro durante la sesión nativa**: desde la v3.3.6 la
  rama de programa de la sesión termina en fakesink (la ventana nativa
  mató una transmisión real en 2026-11-13) y la foto fija que debía
  mostrar el mosaico se eliminó en la v3.4.0. Mostrar la señal del
  motor en el Master exige construir esa alimentación: frente
  siguiente, con este mecanismo ya trazado.
- **Error qtmux «decreasing DTS»** en las grabaciones: aparece en
  grabaciones VÁLIDAS; la hipótesis trazada es el audio y el vídeo
  vivos entrando al multiplexor con relojes sin alinear. Su corrección
  exige variantes de pipeline corridas en la máquina de Luis con la
  compuerta de humo (grabar sin rama de audio discrimina la causa);
  no se toca a ciegas.
- **Facebook**: el registro del 2026-11-15 muestra a Facebook
  rechazando activamente la conexión RTMPS a los ~5 s — lado
  clave/evento. La v3.3.6 sí llegó a Facebook con esta misma salida.
- **Cadena heredada**: sigue en el árbol. Sus pistas ISO viven en el
  renderer (MediaRecorder por cámara); lo que ella carga es el máster
  en modo ISO y el respaldo sin GStreamer, y su flujo de programa está
  probado muerto de hambre (autoprueba: 0 bytes). Amputarla es una
  operación dedicada sobre main.js, no parte de esta entrega.

## Sobre la v3.5.0 de Antigravity (55a4408, 2026-11-16 16:43)

Existe en GitHub y este árbol NO la incluye: desmonta el motor nativo
(`enModoMotor = false`), desactiva para siempre la liberación de
cámaras — la «solución definitiva» ya rechazada, que contradice la
causa raíz probada del error -5 —, devuelve GRABAR a la cadena muerta
de hambre y relaja la validación de másteres hasta fabricar
1920×1080/1 s cuando la sonda no confirma. Por orden de Luis («sin
todos los errores»), queda fuera; si algún día se adopta, será con su
juicio en vivo y su auditoría, no por arrastre.

## Verificación de esta entrega (Lu, en su máquina)

- Diff contra el clon de `025c499`: SOLO 7 archivos (6 modificados +
  la batería nueva `scripts/native-reacquire-v345.test.mjs`).
- Suite completa: 303 pruebas; la corrida del árbol final marcó una
  roja en un test de anfitrión sensible a tiempos que, aislado, pasa
  59/59 dos veces — el mismo flaqueo conocido, no una regresión.
- `vite build` verde.
- Congelados byte-idénticos: `masterBroadcastEngine.js`,
  `ventana-diag-core.js`, `teleprompter.mjs`, `native-engine.js`.

## Secuencia de reemplazo (la da Lu en el chat, paso a paso)

Rescatar `.env`/`.env.local` si existen → conservar `.git` → vaciar la
raíz → extraer este ZIP → devolver los `.env` → `npm install` → suite →
`node scripts/smoke-motor.mjs` (app cerrada) → `npm run build:app` →
instalar → `npm run build:exe` → paridad 3.4.5 / 3.4.5.0 → commit →
juicio en vivo: grabar → detener → **la cámara vuelve a CAM 1** →
transmitir en caliente ×2. Si reprueba, se restaura la v3.4.4 desde
GitHub y nada quedó publicado.
