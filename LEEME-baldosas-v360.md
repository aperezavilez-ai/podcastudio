PodcastStudio v3.6.0 — BALDOSAS VIVAS DEL MOTOR (etapa 1 del switcher)

Orden de Luis (2026-11-18): cada baldosa debe funcionar con su camara
durante la sesion. El motor cuelga de CADA fuente una pierna de monitor
con la forma probada de la v3.5.0 (descarga primero, sin filtros, cola
con fuga) y bombea sus fotogramas a la ventana: la baldosa liberada
pinta la senal del motor de SU camara en vez del fondo con rotulo.

El humo gana la comprobacion BLOQUEANTE "baldosas": con 2 camaras,
cada fuente debe entregar >=2 JPEG validos y la fuente 1 imagen real.

Verificado por Lu: suite 362/362, vite build verde, node --check en
main/preload/native-engine. Version 3.6.0 en package.json y lock.

Orden de aplicacion: DESPUES de publicar la v3.5.0. Aplicar sobre
D:\PROGRAMAS IA\PODCASTUDIO, correr el humo (debe decir SMOKE
baldosas: OK y RESULTADO: PASA), compilar, instalar y juzgar en vivo.
