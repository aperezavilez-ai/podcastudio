# PODCASTUDIO — ROADMAP

Fuente de verdad del proceso del proyecto para el agente. LEER ESTO ANTES de cualquier tool.
PROHIBIDO reexplorar el repo entero si este documento cubre la tarea. Solo read_file de lo que vas a editar.
EditCore actualiza este archivo tras cambios. No pedirlo al usuario. No pegar codigo largo.

## Proceso
- Fase: analisis
- Estado: Patch OK: src/App.jsx (2026-11-16 23:24)
- Actualizado: 2026-11-16 23:24
- Stack: React + Vite + Electron + Supabase
- Entry: index.html
- Entry: src/main.jsx
- Entry: src/App.jsx
- Scripts: dev, build, build:exe, build:electron, test:remote-cameras, test:recording, test:stream-config
- Preview: desconocido — usa el preview del IDE, no inventes puertos

## Mapa
- src/App.jsx
- docs/REPORTE_FORENSE_COMPLETO_2026-11-16.md
- electron/media-engine/bridge.js
- electron/media-engine/index.js
- src/config/featureFlags.js
- docs/media-engine/ARCHITECTURE.md
- docs/baseline-v1.3.1.md
- package.json — podcaststudio · scripts: dev, build, build:exe, build:electron, test:remote-cameras, test:recording, test:stream-config
- stack: React + Vite + Electron + Supabase
- entry: index.html
- entry: src/main.jsx
- entry: src/App.jsx
- .env.example
- .env.local
- .gitignore
- api/
- dist_electron/
- docs/
- docs/AUDIT-PODCASTUDIO.md
- docs/P0-FORENSIC-VALIDATION.md
- docs/releases/
- electron/
- grabaciones/
- icon.ico
- icon.png
- index.html
- launcher.cs
- lib/
- lib/ai/
- lib/email/
- lib/integrations/
- lib/livepeer/
- lib/mercadopago/
- lib/mux/
- lib/restream/
- lib/supabase/
- lib/youtube/
- package-lock.json
- PodcastStudio.exe
- proyectos/
- public/
- public/favicon.svg
- public/icon.ico
- public/icon.png
- public/music/
- public/registerSW.js
- public/sw.js
- RELEASE_v1.2.9.md

## Archivos clave (no reexplorar)
- src/App.jsx
- src/components/CameraConnectModal.jsx
- src/pages/RemoteCam.jsx
- electron/native-engine.js
- src/utils/videoStream.js
- src/utils/masterBroadcastEngine.js
- src/utils/exportVideo.js
- electron/media-engine/index.js
- src/utils/remoteCameraSlots.mjs
- src/utils/usbBudget.mjs
- src/config/featureFlags.js
- docs/REPORTE_FORENSE_COMPLETO_2026-11-16.md
- electron/main.js
- src/utils/reacquirePolicy.mjs
- docs/baseline-v1.3.1.md
- scripts/native-engine.test.mjs

## Tarea activa
- realizaste el analisis o leiste un analisis creado por otra ia,,, no es lo que te pedi

## Bloqueos / bugs conocidos
- FALLÓ (código 1): En l�nea: 1 Car�cter: 34

## Decisiones
- Se mantiene el motor en base Chromium/Electron: Tauri usa WebView2 (mismo motor Chromium) pero carece de Node.js nativo, lo que obligaría a reescribir todo el backend FFmpeg/WebRTC en Rust sin aportar ventajas de renderizado.
- Corrección de `jitterBufferTarget` (50ms en milisegundos) y `playoutDelayHint` (0.05s) en WebRTC: restaura decodificación de cuadros en cámaras remotas evitando pantalla negra.
- Limpieza de procesos en `electron/main.js`: `mainWindow.on('closed')` y `app.on('window-all-closed')` garantizan que no queden procesos zombie en segundo plano bloqueando arranques posteriores.
- ErrorBoundary global + Logger unificado para captura de errores en producción.
- iceRestart automático en WebRTC para recuperación de conexiones móviles tras fallo de red.

## Cambios recientes
- src/App.jsx — parche aplicado (kernel) (2026-11-16 23:24)
- src/App.jsx
- src/components/CameraConnectModal.jsx
- src/pages/RemoteCam.jsx
- electron/native-engine.js
- src/utils/videoStream.js
- src/utils/masterBroadcastEngine.js
- src/utils/exportVideo.js
- electron/media-engine/index.js
- src/utils/remoteCameraSlots.mjs
- src/utils/usbBudget.mjs
- src/config/featureFlags.js
- docs/REPORTE_FORENSE_COMPLETO_2026-11-16.md
- electron/main.js
- src/utils/reacquirePolicy.mjs
- docs/baseline-v1.3.1.md
- scripts/native-engine.test.mjs
- LEEME-v333.md

## Verificado
- npm run test:recording (1/1 passed)
- npm run test:remote-cameras (4/4 passed)
- npm run test:stream-config (5/5 passed)
- npm run build (Vite production bundle OK)
- compile-exe.ps1 (PodcastStudio.exe v1.3.9.0 OK)
- Deploy Vercel Production OK (https://www.podcastudio.mx)

## Siguiente
- Proponer optimización o nueva funcionalidad.

## Regla anti-reexploracion
- Si el pedido del usuario apunta a un archivo ya listado arriba: ve DIRECTO a read_file/replace_in_file de ese path.
- PROHIBIDO list_files('.') / project_discovery / codebase_map del repo completo en el mismo turno si el Mapa ya tiene >= 5 entradas utiles.
- Tras mutar: EditCore refresca este ROADMAP; continua desde aqui en el siguiente mensaje.
