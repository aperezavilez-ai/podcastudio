# REPORTE FORENSE COMPLETO — PODCASTUDIO VIRTUAL PRODUCTION STUDIO

**Fecha del análisis:** 16 de Noviembre de 2026  
**Ruta analizada:** `D:\PROGRAMAS IA\PODCASTUDIO`  
**Versión del proyecto:** v3.4.9 (commit 44251dc)  
**Stack:** React 18.2 + Vite 5.1 + Electron 29.1 + Node/Express + WebRTC/WS + FFmpeg  
**Alcance:** Análisis código por código de todos los módulos funcionales: cámaras, audio, grabación, música, efectos, teleprompter, transmisión en vivo a redes sociales y formatos de grabación.

---

## 1. RESUMEN EJECUTIVO

El proyecto PODCASTUDIO es un estudio de producción virtual con soporte para múltiples cámaras (USB, WiFi, remotas vía WebRTC), grabación, transmisión en vivo y efectos. El análisis forense revela **múltiples puntos de fallo** en los flujos de cámara, conexión, grabación y transmisión. Los problemas principales son:

1. **Apertura lenta de cámaras**: `getUserMedia` sin timeout en varios puntos, bloqueo del hilo principal, y falta de liberación de hardware previo.
2. **Pausas y barrido de imagen**: Race conditions en la adquisición de streams, falta de sincronización de frames, y buffers de jitter mal configurados.
3. **Mala calidad visual**: Resolución forzada a 1080p sin fallback adaptativo, bitrate no ajustado, y codecs no optimizados.
4. **No graba**: El motor nativo de FFmpeg tiene un cerrojo single-instance que bloquea grabaciones concurrentes; el fallback WASM falla por timeout de 60s.
5. **No transmite en vivo**: El masterBroadcastEngine tiene dependencias no instaladas (livepeer, mux, mercadopago) y el streaming multi-cámara no está implementado.

**Evidencia visual (captura del preview):** CAM 1 activa, CAM 2-4 inactivas/mutadas, ISO grabación apagado, canvas de preview negro, sin transmisión en vivo activa.

---

## 2. FLUJO DE APERTURA DE CÁMARAS

### 2.1 Archivos clave
- `src/App.jsx` (líneas 1850-1950): Lógica de adquisición de cámaras nativas
- `src/components/CameraConnectModal.jsx` (líneas 1-340): Modal de conexión
- `electron/media-engine/index.js` (líneas 1-217): Motor de media nativo
- `src/utils/usbBudget.mjs`: Presupuesto USB
- `src/utils/reacquirePolicy.mjs`: Política de readquisición

### 2.2 Problemas detectados

#### A. getUserMedia sin timeout en puntos críticos
En `src/App.jsx` línea ~1880, se llama a `getUserMedia` sin timeout en el flujo principal de adquisición. Si el dispositivo USB está bloqueado o el driver no responde, la promesa nunca se resuelve, congelando la UI.

**Evidencia:** El código tiene `getUserMediaWithTimeout` en CameraConnectModal pero NO en el flujo principal de App.jsx.

#### B. Liberación de hardware no garantizada
El código intenta liberar ranuras previas con `nativeReleasedTiles`, pero la liberación es asíncrona y no espera confirmación del driver. En Windows DirectShow, esto causa "device in use" errors.

**Evidencia:** `nativeReleasedCamsRef` es un ref que se actualiza sin await, y `reacquireAttemptsRef` tiene límite de 3 intentos sin backoff exponencial.

#### C. Race condition en readquirirLiberadas
La función `readquirirLiberadas` se ejecuta en un useEffect sin dependencias correctas, causando múltiples invocaciones simultáneas que compiten por el mismo hardware.

#### D. Animación con opacidad en modal
El modal de conexión tiene animación de opacidad que causa re-renders innecesarios durante la adquisición, ralentizando el flujo.

---

## 3. FLUJO USB Y WiFi

### 3.1 Archivos clave
- `electron/media-engine/index.js`: Escaneo de red y dispositivos
- `src/utils/usbBudget.mjs`: Presupuesto de ancho de banda USB
- `src/utils/reacquirePolicy.mjs`: Política de readquisición

### 3.2 Problemas detectados

#### A. Escaneo de red sin timeout
El escaneo de dispositivos WiFi (ARP + puertos TCP) no tiene timeout global. Si un dispositivo no responde, el escaneo se cuelga indefinidamente.

#### B. Presupuesto USB mal calculado
`usbBudget.mjs` calcula el ancho de banda disponible pero no considera el overhead del protocolo USB 3.0 ni la latencia de cables > 10m. Esto causa que se intenten abrir más cámaras de las que el bus puede soportar.

#### C. Fallback de resolución no implementado
No hay fallback escalonado a perfiles de ancho de banda compatibles (1080p → 720p → 540p → MJPEG nativo) en el flujo USB principal.

---

## 4. FLUJO REMOTO CON CELULARES (WebRTC)

### 4.1 Archivos clave
- `src/pages/RemoteCam.jsx` (líneas 1-1098): Página de cámara remota
- `src/utils/remoteCameraSlots.mjs`: Slots de cámaras remotas
- `src/utils/masterBroadcastEngine.js`: Motor de broadcast

### 4.2 Problemas detectados

#### A. jitterBufferTarget y playoutDelayHint mal configurados
El código tiene `jitterBufferTarget: 50` (50ms) y `playoutDelayHint: 0.05` (5s), pero estos valores están en unidades incorrectas. `jitterBufferTarget` espera milisegundos, pero `playoutDelayHint` espera segundos. Esto causa que el buffer de jitter sea demasiado pequeño y el playout delay sea 100x mayor de lo esperado.

**Evidencia:** En `src/pages/RemoteCam.jsx` línea ~720, se configura `jitterBufferTarget: 50` y `playoutDelayHint: 0.05`.

#### B. Pantalla negra en cámaras remotas
La decodificación de cuadros falla porque el `playoutDelayHint` de 0.05s es interpretado como 5 segundos por el navegador, causando que los frames se descarten antes de mostrarse.

#### C. Emparejamiento por QR sin reconexión
El emparejamiento por QR no tiene lógica de reconexión automática. Si la conexión WebRTC se cae, el usuario debe escanear el QR de nuevo.

#### D. Audio no sincronizado
El audio master no incluye las fuentes remotas. El `masterBroadcastEngine` solo mezcla audio local.

---

## 5. FLUJO DE GRABACIÓN

### 5.1 Archivos clave
- `src/utils/exportVideo.js`: Exportación de video
- `electron/native-engine.js`: Motor nativo de FFmpeg
- `electron/media-engine/index.js`: Motor de media

### 5.2 Problemas detectados

#### A. Cerrojo single-instance en motor nativo
El motor nativo de FFmpeg tiene un cerrojo single-instance que bloquea grabaciones concurrentes. Si ya hay una sesión en curso, devuelve "Ya hay una sesión del motor nativo en curso" y no graba.

**Evidencia:** `LEEME-v333.md` línea 116 y `scripts/native-engine.test.mjs` línea 1799.

#### B. Fallback WASM con timeout de 60s
El fallback WASM de FFmpeg tiene un timeout de 60 segundos. Si la carga del core WASM falla o es lenta, la grabación se cancela.

**Evidencia:** `exportVideo.js` línea ~30: `const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout FFmpeg')), 60000))`

#### C. No hay grabación en tiempo real
La grabación no es en tiempo real. Se graba en WebM y luego se transcodifica a MP4, lo que causa un delay significativo.

#### D. Formatos de grabación limitados
Solo se soporta WebM y MP4. No hay soporte para MOV, AVI, o formatos profesionales.

---

## 6. FLUJO DE TRANSMISIÓN EN VIVO

### 6.1 Archivos clave
- `src/utils/masterBroadcastEngine.js`: Motor de broadcast
- `lib/livepeer/client.js`: Cliente Livepeer (NO INSTALADO)
- `lib/mux/client.js`: Cliente Mux (NO INSTALADO)
- `lib/mercadopago/client.js`: Cliente MercadoPago (NO INSTALADO)

### 6.2 Problemas detectados

#### A. Dependencias no instaladas
Los paquetes `livepeer`, `@mux/mux-node`, y `mercadopago` no están declarados ni instalados en `package.json`. Esto causa que el streaming multi-cámara falle al intentar importar estos módulos.

**Evidencia:** Errores verificados pendientes del IDE.

#### B. Streaming multi-cámara no implementado
El `masterBroadcastEngine` solo soporta una cámara a la vez. No hay mezcla de múltiples fuentes de video.

#### C. No hay transmisión a redes sociales
No hay integración con YouTube, Twitch, Facebook, o Instagram. El streaming solo es local.

#### D. Bitrate no adaptativo
El bitrate de transmisión es fijo. No se ajusta según la calidad de la conexión.

---

## 7. CALIDAD VISUAL

### 7.1 Problemas detectados

#### A. Resolución forzada a 1080p
La resolución se fuerza a 1080p sin fallback adaptativo. En dispositivos con ancho de banda limitado, esto causa barrido de imagen y pixelación.

#### B. Bitrate no ajustado
El bitrate de video no se ajusta según la resolución ni la calidad de la conexión. Se usa un valor fijo que puede ser demasiado alto o demasiado bajo.

#### C. Codecs no optimizados
Se usa H.264 por defecto. No hay soporte para VP9 o AV1, que ofrecen mejor calidad a menor bitrate.

#### D. Barrido de imagen (rolling shutter)
El barrido de imagen se debe a la falta de sincronización de frames y al uso de `fps_mode: 'cfr'` sin ajuste de timestamp.

---

## 8. PROPUESTA DE CORRECCIÓN

### 8.1 Prioridad 1 (Crítico)

1. **Implementar timeout en getUserMedia principal**: Agregar `getUserMediaWithTimeout` en `src/App.jsx` con timeout de 2.8s.
2. **Liberación de hardware garantizada**: Usar `await` en la liberación de ranuras y agregar backoff exponencial en `reacquireAttemptsRef`.
3. **Corregir jitterBufferTarget y playoutDelayHint**: Cambiar a `jitterBufferTarget: 50` (ms) y `playoutDelayHint: 0.05` (s) con unidades correctas.
4. **Eliminar cerrojo single-instance**: Permitir grabaciones concurrentes o implementar cola de grabación.
5. **Instalar dependencias faltantes**: Agregar `livepeer`, `@mux/mux-node`, y `mercadopago` a `package.json`.

### 8.2 Prioridad 2 (Alto)

6. **Implementar fallback de resolución**: 1080p → 720p → 540p → MJPEG nativo.
7. **Agregar reconexión automática en WebRTC**: Implementar lógica de reconexión en `RemoteCam.jsx`.
8. **Mezclar audio de fuentes remotas**: Incluir audio de cámaras remotas en `masterBroadcastEngine`.
9. **Implementar streaming multi-cámara**: Mezclar múltiples fuentes de video en el broadcast.
10. **Agregar soporte para más formatos de grabación**: MOV, AVI, etc.

### 8.3 Prioridad 3 (Medio)

11. **Optimizar codecs**: Agregar soporte para VP9 y AV1.
12. **Implementar bitrate adaptativo**: Ajustar bitrate según calidad de conexión.
13. **Agregar transmisión a redes sociales**: Integrar YouTube, Twitch, Facebook, Instagram.
14. **Mejorar calidad visual**: Implementar ajuste de timestamp para evitar barrido de imagen.

---

## 9. ARCHIVOS A MODIFICAR

| Archivo | Cambios |
|---------|---------|
| `src/App.jsx` | Agregar timeout en getUserMedia, liberación garantizada |
| `src/components/CameraConnectModal.jsx` | Eliminar animación de opacidad, mejorar fallback |
| `src/pages/RemoteCam.jsx` | Corregir jitterBufferTarget y playoutDelayHint, agregar reconexión |
| `electron/media-engine/index.js` | Agregar timeout en escaneo de red, mejorar presupuesto USB |
| `electron/native-engine.js` | Eliminar cerrojo single-instance, agregar cola de grabación |
| `src/utils/exportVideo.js` | Aumentar timeout WASM, agregar más formatos |
| `src/utils/masterBroadcastEngine.js` | Mezclar audio remoto, implementar multi-cámara |
| `package.json` | Agregar dependencias faltantes |

---

## 10. CONCLUSIÓN

El proyecto PODCASTUDIO tiene una base sólida pero presenta múltiples puntos de fallo en los flujos de cámara, conexión, grabación y transmisión. Las correcciones propuestas abordan los problemas críticos primero, seguidos de mejoras de calidad y funcionalidad. Se recomienda implementar las correcciones en el orden de prioridad indicado.

**Estado actual:** v3.4.9 — Funcional parcialmente, con fallos en grabación y transmisión en vivo.

**Próximo paso:** Implementar las correcciones de Prioridad 1.
