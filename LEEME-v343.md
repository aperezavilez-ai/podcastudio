# PodcastStudio v3.4.3 — Ciclo de vida de la sesión nativa y exportación

Construido y verificado sobre la base v3.4.2.

## Qué cambia y por qué

1. **electron/native-engine.js — guarda de inicio con espera de parada limpia.**
   Si la sesión previa está en fase `validando` o el proceso GStreamer aún está cerrando bajo orden de parada, la nueva llamada espera la finalización limpia (hasta 10 s) en lugar de abortar al instante con «Ya hay una sesión del motor nativo en curso». Si se supera el límite, fuerza el cierre seguro. Se conserva intacta la cesión de la vista previa (defecto C).
2. **src/App.jsx y src/utils/nativeProgramSources.mjs — conservación de cámaras liberadas durante la readquisición en vuelo.**
   La etiqueta y metadatos de las cámaras liberadas se mantienen en `nativeReleasedCamsRef.current` hasta que la readquisición asíncrona confirma una pista en estado `live`. Si el usuario arranca una transmisión o grabación inmediatamente tras detener otra sesión, `nativeProgramSources` cuenta con la etiqueta de respaldo para adoptar la cámara en el motor nativo sin dar «La cámara de programa no está disponible para el motor nativo».
3. **electron/main.js — ampliación de la sonda de metadatos de exportación social.**
   Se amplía el timeout de la sonda ffprobe en `export-social-format` de 5 000 ms a 30 000 ms para videos largos/pesados. Única línea modificada en el archivo.
4. **src/components/MultiFormatExportModal.jsx — sustitución del `alert()` bloqueante.**
   El aviso de error al reencuadrar se maneja ahora mediante el estado de notificación `clipNotice` del propio modal sin congelar el hilo de render.
5. **package.json / package-lock.json / launcher.cs — versión 3.4.3 / 3.4.3.0.**

## Blindaje verificado (sha256, byte-idénticos a lo aprobado)

- `src/utils/masterBroadcastEngine.js`: B270214B11FC7F68D05120F0180ED89472DE760F55A2B7464CB229D42D98558E
- `electron/ventana-diag-core.js`: 5E94CD54C3F60B3816D841881A46609625025265877F30774D207B772C7693E7
- `src/utils/teleprompter.mjs`: E1B5F868A8907DA4F9D91BF160AC30EE3B5E76A239D4B0C16F72D948C3BBD630
- `electron/main.js` (1 línea modificada): 66D31ECD2037329CBE47C28952B21ED573AAF7B771FE5AF56F84E9BB7581AA31
