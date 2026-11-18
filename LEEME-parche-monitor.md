Parche v3.4.10 — pierna del monitor PROBADA en la tuberia completa

Sondas A/B en la maquina de Luis (2026-11-18), tuberia entera
(fuente, compositor, tee, codificador, master):
  A (d3d11convert primero): la fuente murio not-negotiated a los
     0,7 s; a-master.mp4 = 0 bytes.
  B (d3d11download primero, sin filtros): b-master.mp4 = 222 MB y
     b-frame-*.jpg de ~206 KB rotando. FLUYE TODO A LA VEZ.

La pierna B es la que entra, exacta:
tee -> queue leaky -> d3d11download -> videoconvert -> jpegenc
-> multifilesink. Sin conversor de GPU y sin ni un filtro de caps
fijo: la descarga no impone formato a la negociacion compartida y
el compositor queda anclado por el codificador.

Aplicar sobre D:\PROGRAMAS IA\PODCASTUDIO y re-correr el humo.
