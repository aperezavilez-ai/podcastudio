# PodcastStudio v3.4.2 — GRABAR MASTER vuelve al motor nativo + apertura limpia

Construido y verificado por Lu sobre la build instalada (b2b2c99). Cambian SOLO 3 archivos.

## Qué cambia y por qué

1. **src/App.jsx — el botón GRABAR MASTER vuelve a gobernar el MOTOR NATIVO.**
   Se restaura el bloque «HITO 3» tal como estaba antes del desvío (fc014aa):
   con GStreamer disponible, grabar = sesión nativa `record` (y `recordStream`
   si ya se transmite); la cadena heredada queda solo de respaldo y para ISO.
   Motivo (probado en vivo y en código el 2026-11-14): la cadena heredada
   designa rangos sobre un archivo maestro que nunca recibe el flujo — el
   núcleo no crea proceso ni abre el maestro y la grabación muere sin rangos
   («no capturó ningún rango completo»). El motor nativo escribe su propio
   MP4 directo y ese mismo día sostuvo una sesión de ~1 min 47 s sin un solo
   error en el registro. Costo declarado: la grabación nativa es la señal
   limpia de la cámara de programa (sin composición heredada dentro del
   archivo); los cintillos se siguen viendo en la app.
2. **src/App.jsx — la app ya no abre «sucia».** El texto del teleprompter
   nace oculto y la proyección solo lo revela cuando ya midió la región de
   la cámara de programa y lo colocó; sin región (al abrir, sin cámara) no
   se muestra. NO se toca el código congelado del teleprompter
   (teleprompter.mjs byte-idéntico) ni su comportamiento en sesión.
3. **package.json / package-lock.json — versión 3.4.2** (la etiqueta vuelve
   a identificar un solo código).

## Blindaje verificado por Lu (sha256, byte-idénticos a lo aprobado)

- src/utils/masterBroadcastEngine.js b270214b…
- electron/ventana-diag-core.js 5e94cd54…
- electron/main.js adc3d932…
- src/utils/teleprompter.mjs e1b5f868…
- electron/native-engine.js y electron/program-core.js SIN cambios (git: solo
  cambian los 3 archivos de arriba). El motor nativo no se toca → la compuerta
  smoke-motor no se dispara por este paquete; la juzga la batería en vivo.

## Verificación de Lu (Linux)

- Suite `node --test "scripts/*.test.mjs"`: 276 pass / 2 fail — los 2 fallos
  son de entorno (faltan node_modules en el Linux de Lu: '@supabase/supabase-js'),
  idénticos en el árbol intacto; TODAS las guardas del teleprompter pasan.
- `npm run build` (vite): verde.

## Conteos esperados tras aplicar (PowerShell, (Get-Content).Count)

- src\App.jsx → 9235
- package.json → 83
- package-lock.json → 10861

## Secuencia (todo SE EJECUTA en PowerShell, en D:\PROGRAMAS IA\PODCASTUDIO)

1. Cierra la app (CerrarProcesoPodcastStudio.bat).
2. Descarga el ZIP y extráelo ENCIMA de la carpeta del proyecto
   (reemplazar los 3 archivos).
3. Verifica los conteos de arriba.
4. `node --test "scripts/*.test.mjs"` → debe dar 0 fallos reales.
5. `git add src/App.jsx package.json package-lock.json`
   `git commit -m "v3.4.2: GRABAR MASTER vuelve al motor nativo; apertura sin el guion del teleprompter"`
   `git push`
6. `npm run build:app` → instalador «PodcastStudio Setup 3.4.2.exe»; instálalo.
7. `npm run build:exe` → lanzador raíz recompilado.
8. Paridad: la versión del lanzador raíz y la de la app instalada deben decir
   3.4.2 / 3.4.2.0.

## Batería en vivo (el veredicto es de Luis)

1. Abrir la app: apertura limpia, sin el texto del teleprompter pegado.
2. INICIAR GRABACIÓN MASTER 30 s → detener → debe existir el MP4 y abrirse
   el recuadro de formatos.
3. Transmitir a Facebook > 1 min; en el productor, recargar la página a los
   30-60 s y confirmar que «Conectar origen de video» se marca.
4. Al detener, las cámaras vuelven solas.
