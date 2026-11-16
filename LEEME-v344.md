# PodcastStudio v3.4.4 — arranque nativo sin carrera ni rechazos mudos

Base: v3.4.3 publicada (d30f2b5). Construida por Lu, auditada contra el
árbol de la v3.4.3. Origen: el juicio en vivo de la v3.4.3 (2026-11-16) —
la primera grabación validó (93.07 s), pero Transmitir y el segundo
Grabar murieron SIN que el motor escribiera una línea: el rechazo
ocurrió en la ventana, antes de llamar al motor, y no dejó rastro.

## Los tres arreglos

1. **Compuerta previa sin carrera** (`src/utils/nativeProgramSources.mjs`):
   la rama «sin stream» de la elegibilidad solo miraba el registro de
   cámaras liberadas; si ese registro no estaba en el instante del clic,
   la cámara de programa se juzgaba inexistente aunque su identidad
   constara en la meta de su propia ranura. Ahora usa el mismo juego de
   candidatas que las demás ramas (liberada → meta.label →
   meta.videoInfo.label, siempre con el filtro anti-GUID). El motor
   queda como autoridad final por nombre: si la cámara de verdad no
   está, él la rechaza (PROGRAMA_NO_DISPONIBLE) y eso SÍ queda en el
   registro. Nunca se promueve a otra ranura.

2. **Arranque protegido desde el primer clic** (`src/App.jsx`): la
   guarda de arranque de grabar y transmitir se arma de forma síncrona,
   ANTES de cualquier espera (hasta la v3.4.3 solo se armaba tras la
   respuesta del motor: un segundo clic durante el arranque volvía a
   llamar start() y el motor lo rechazaba con «Ya hay una sesión…» sin
   registrarlo). El botón de grabar además entra en «INICIANDO…» y se
   deshabilita en la ruta nativa (ese estado solo servía a la cadena
   heredada). La guarda de lanzamiento se libera sola si el arranque
   falla; si el pendiente de confirmación la sustituye, no se toca.

3. **Ningún rechazo mudo** (`src/App.jsx`, `electron/preload.js`,
   `electron/main.js`): todo rechazo de arranque previo al motor — la
   cámara de programa no compuso, o la transmisión sin destinos con
   URL — se escribe en el streaming.log como `[arranque-nativo] …` con
   el estado de la composición (ranura, meta, stream, pistas, etiqueta
   liberada, fase del motor). El cambio en main.js es SOLO el handler
   nuevo (11 líneas añadidas, 0 borradas), autorizado por Luis el
   2026-11-16; el resto del archivo queda byte-idéntico.

## Lo que NO se tocó

- `electron/native-engine.js`: byte-idéntico (el motor no era el fallo;
  su guarda de la v3.4.3 ni siquiera llegó a correr en el juicio).
- Congelados byte-idénticos: masterBroadcastEngine.js,
  ventana-diag-core.js, teleprompter.mjs.
- La cadena heredada (program-core/master-file), los cintillos, el
  teleprompter y el enrutado nativo de GRABAR: sin cambios.

## Verificación de Lu (Linux)

- Suite completa: **291 tests / 291 pass** (281 de la v3.4.3 + 10
  nuevos de blindaje en scripts/native-start-v344.test.mjs). Una
  corrida intermedia marcó 1 fallo en la integración heredada de 21 s
  (sensible a tiempos bajo carga paralela); aislada y en la corrida
  final pasa — mismo flaqueo conocido, no regresión.
- `vite build` verde.
- Diff contra la v3.4.3: solo los 6 archivos del paquete + la prueba
  nueva; main.js difiere únicamente en el handler autorizado.

## Aceptación (en vivo, máquina de Luis)

La misma secuencia en caliente que falló con la v3.4.3: grabar 30 s →
detener → transmitir SIN esperar, dos veces; transmitir >1 min con
recarga del productor de Facebook; exportar tras grabar. Si algo se
rechaza, el streaming.log ahora trae la línea `[arranque-nativo]` con
el motivo — pegar esa línea basta para diagnosticar.
