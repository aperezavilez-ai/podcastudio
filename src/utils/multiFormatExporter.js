import { fixWebmDuration } from './fixWebmDuration.js'

export const SOCIAL_PRESETS_EXPORT = [
  { id: 'tiktok', key: '9:16', width: 1080, height: 1920, label: 'TikTok / Reels / Shorts (9:16)', network: 'TikTok · Instagram Reels · Shorts · Facebook Reels', filenameSuffix: 'TikTok_Reels_9x16', badge: 'Vertical (Prioridad Reels/Shorts)', icon: 'ti ti-brand-tiktok', color: '#00f2fe' },
  { id: 'instagram', key: '1:1', width: 1080, height: 1080, label: 'Instagram Feed (1:1)', network: 'Instagram Feed · Facebook Feed · LinkedIn', filenameSuffix: 'Instagram_Feed_1x1', badge: 'Cuadrado Feed', icon: 'ti ti-brand-instagram', color: '#e1306c' },
  { id: 'youtube', key: '16:9_yt', baseFormat: '16:9', width: 1920, height: 1080, label: 'YouTube (16:9)', network: 'YouTube · YouTube Live · Canal', filenameSuffix: 'YouTube_16x9', badge: 'Horizontal Full HD', icon: 'ti ti-brand-youtube', color: '#ef4444' },
  { id: 'facebook', key: '16:9', width: 1920, height: 1080, label: 'Facebook (16:9)', network: 'Facebook Watch · Páginas Facebook · FB Live', filenameSuffix: 'Facebook_16x9', badge: 'Horizontal Full HD', icon: 'ti ti-brand-facebook', color: '#1877f2' },
]

async function resolveVideoDuration(video, fallbackDuration = 0) {
  if (Number.isFinite(video.duration) && video.duration > 0) return video.duration
  return new Promise((resolve) => {
    let resolved = false
    const done = (d) => {
      if (resolved) return
      resolved = true
      video.removeEventListener('seeked', onSeeked)
      video.removeEventListener('durationchange', onDurationChange)
      try { video.currentTime = 0 } catch {}
      resolve(d > 0 ? d : (fallbackDuration || 60))
    }
    const onDurationChange = () => {
      if (Number.isFinite(video.duration) && video.duration > 0) done(video.duration)
    }
    const onSeeked = () => {
      const d = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : fallbackDuration
      done(d)
    }
    video.addEventListener('durationchange', onDurationChange)
    video.addEventListener('seeked', onSeeked, { once: true })
    try { video.currentTime = 1e101 } catch { done(fallbackDuration || 60) }
    setTimeout(() => done(fallbackDuration || 60), 800)
  })
}

export async function convertVideoToFormat(sourceMedia, targetFormat = '9:16', options = {}) {
  const preset = SOCIAL_PRESETS_EXPORT.find(p => p.key === targetFormat) || SOCIAL_PRESETS_EXPORT[0]
  const targetW = preset.width || (targetFormat === '9:16' ? 1080 : targetFormat === '1:1' ? 1080 : 1920)
  const targetH = preset.height || (targetFormat === '9:16' ? 1920 : targetFormat === '1:1' ? 1080 : 1080)
  const mode = options.mode || 'smart-crop'
  const onProgress = options.onProgress || (() => {})
  const hintDuration = options.duration || 0

  return new Promise((resolve, reject) => {
    const video = document.createElement('video')
    video.crossOrigin = 'anonymous'
    video.playsInline = true
    video.preload = 'auto'
    video.style.cssText = 'position:fixed;bottom:0;right:0;width:320px;height:180px;opacity:0.05;pointer-events:none;z-index:-10;'
    document.body.appendChild(video)
    const blobUrl = sourceMedia instanceof Blob ? URL.createObjectURL(sourceMedia) : sourceMedia
    video.src = blobUrl

    let recorder = null
    let animId = null
    let isTerminated = false
    let isAborted = false
    let isSettled = false
    let audioCtx = null
    let endGraceStartMs = null
    let endGraceTimer = null
    let stallInterval = null
    let stopWatchdog = null
    const END_GRACE_MS = 350

    const cleanup = () => {
      isTerminated = true
      if (endGraceTimer) { clearTimeout(endGraceTimer); endGraceTimer = null }
      if (stallInterval) { clearInterval(stallInterval); stallInterval = null }
      if (stopWatchdog) { clearTimeout(stopWatchdog); stopWatchdog = null }
      if (animId) {
        if ('cancelVideoFrameCallback' in video) { try { video.cancelVideoFrameCallback(animId) } catch {} }
        cancelAnimationFrame(animId)
        animId = null
      }
      try { video.pause() } catch {}
      video.src = ''
      video.remove()
      if (audioCtx) { try { audioCtx.close() } catch {} audioCtx = null }
      if (blobUrl.startsWith('blob:') && sourceMedia instanceof Blob) URL.revokeObjectURL(blobUrl)
    }

    video.onloadedmetadata = async () => {
      try {
        const duration = await resolveVideoDuration(video, hintDuration)
        const is4K = (options.quality === '4k') || (video.videoWidth >= 2500)
        const finalW = is4K ? (targetFormat === '9:16' ? 2160 : targetFormat === '1:1' ? 2160 : 3840) : targetW
        const finalH = is4K ? (targetFormat === '9:16' ? 3840 : targetFormat === '1:1' ? 2160 : 2160) : targetH
        const exportBitrate = is4K ? 35000000 : 12000000

        const canvas = document.createElement('canvas')
        canvas.width = finalW
        canvas.height = finalH
        const ctx = canvas.getContext('2d', { alpha: false })

        let combinedStream = canvas.captureStream(30) // CORREGIDO A 30 FPS
        try { combinedStream.getVideoTracks()[0].contentHint = 'motion' } catch {}
        let audioAdded = false

        try {
          const cap = video.captureStream ? video.captureStream() : video.mozCaptureStream ? video.mozCaptureStream() : null
          if (cap && cap.getAudioTracks().length > 0) {
            cap.getAudioTracks().forEach(t => combinedStream.addTrack(t))
            audioAdded = true
          }
        } catch {}

        if (!audioAdded) {
          try {
            const AudioCtx = window.AudioContext || window.webkitAudioContext
            audioCtx = new AudioCtx({ sampleRate: 48000 })
            if (audioCtx.state === 'suspended') await audioCtx.resume()
            video.muted = false
            video.volume = 1.0
            const src = audioCtx.createMediaElementSource(video)
            const dest = audioCtx.createMediaStreamDestination()
            src.connect(dest)
            dest.stream.getAudioTracks().forEach(t => combinedStream.addTrack(t))
          } catch (e) {}
        }

        const mimeType = [
          'video/mp4;codecs=avc1.640028,mp4a.40.2',
          'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
          'video/mp4',
          'video/webm;codecs=vp9,opus',
          'video/webm;codecs=vp8,opus',
          'video/webm',
        ].find(t => MediaRecorder.isTypeSupported(t)) || 'video/webm'

        recorder = new MediaRecorder(combinedStream, { mimeType, videoBitsPerSecond: exportBitrate, audioBitsPerSecond: 320000 })

        const chunks = []
        recorder.ondataavailable = (e) => { if (e.data && e.data.size > 0) chunks.push(e.data) }

        const finalizeBlob = async () => {
          if (isSettled || isAborted) return
          isSettled = true
          if (stopWatchdog) { clearTimeout(stopWatchdog); stopWatchdog = null }
          let rawBlob = new Blob(chunks, { type: mimeType })
          if (!mimeType.includes('mp4') && rawBlob.size > 0) {
            const actualDur = (Number.isFinite(video.duration) && video.duration > 0) ? video.duration : (duration || hintDuration || 1)
            const durMs = Math.max(1000, Math.round(actualDur * 1000))
            try {
              rawBlob = await Promise.race([
                fixWebmDuration(rawBlob, durMs),
                new Promise((res) => setTimeout(() => res(rawBlob), 5000)),
              ])
            } catch (e) {}
          }
          onProgress(100)
          cleanup()
          resolve(rawBlob)
        }

        if (options.abortSignal) {
          if (options.abortSignal.aborted) {
            isAborted = true
            cleanup()
            reject(new Error('Exportación cancelada'))
            return
          }
          options.abortSignal.addEventListener('abort', () => {
            isAborted = true
            try { if (recorder && recorder.state === 'recording') recorder.stop() } catch {}
            cleanup()
            reject(new Error('Exportación cancelada'))
          }, { once: true })
        }

        recorder.onstop = finalizeBlob

        const finishRecording = () => {
          if (isTerminated || isAborted) return
          isTerminated = true
          if (endGraceTimer) { clearTimeout(endGraceTimer); endGraceTimer = null }
          if (stallInterval) { clearInterval(stallInterval); stallInterval = null }
          onProgress(100)
          if (recorder && recorder.state === 'recording') {
            stopWatchdog = setTimeout(finalizeBlob, 5000)
            try {
              recorder.stop()
            } catch {
              finalizeBlob()
            }
          } else {
            finalizeBlob()
          }
        }

        video.onended = () => {
          if (endGraceStartMs === null) endGraceStartMs = performance.now()
          if (!endGraceTimer && !isTerminated) {
            endGraceTimer = setTimeout(finishRecording, END_GRACE_MS)
          }
        }

        let recorderStarted = false
        const ensureRecorderStarted = () => {
          if (!recorderStarted && recorder && recorder.state === 'inactive') {
            recorderStarted = true
            try { recorder.start(100) } catch {}
          }
        }

        try { 
          await video.play() 
          ensureRecorderStarted()
        } catch { 
          video.muted = true
          await video.play().catch(() => {}) 
          ensureRecorderStarted()
        }

        let lastTime = -1
        let lastTimeMovedAt = performance.now()
        stallInterval = setInterval(() => {
          if (isTerminated || isAborted) return
          if (video.ended || (duration > 1 && video.currentTime >= duration - 0.05)) {
            if (!endGraceTimer) {
              endGraceTimer = setTimeout(finishRecording, END_GRACE_MS)
            }
            return
          }
          // Si el navegador pausa el video en segundo plano, forzar reanudación:
          if (video.paused && !video.ended && !isTerminated && !isAborted) {
            video.play().catch(() => {})
          }
          if (Math.abs(video.currentTime - lastTime) > 0.01) {
            lastTime = video.currentTime
            lastTimeMovedAt = performance.now()
          } else if (lastTime > 0 && performance.now() - lastTimeMovedAt > 4000) {
            // El reproductor se quedó atascado antes de llegar al final: cerrar limpiamente
            finishRecording()
          }
        }, 500)

        const drawFrame = () => {
          if (isTerminated || isAborted) return
          const reachedEnd = video.ended || (duration > 1 && video.currentTime >= duration)
          if (reachedEnd) {
            if (endGraceStartMs === null) endGraceStartMs = performance.now()
            if (!endGraceTimer) endGraceTimer = setTimeout(finishRecording, END_GRACE_MS)
            if (performance.now() - endGraceStartMs >= END_GRACE_MS) { finishRecording(); return }
          }

          const vw = video.videoWidth || 1920
          const vh = video.videoHeight || 1080
          const currentPct = duration > 0 ? Math.min(99, Math.round((video.currentTime / duration) * 100)) : 50
          onProgress(currentPct)

          ctx.fillStyle = '#0a0a0f'
          ctx.fillRect(0, 0, finalW, finalH)

          if (mode === 'blur-fill') {
            ctx.save()
            ctx.filter = 'blur(30px) brightness(0.6)'
            ctx.drawImage(video, -40, -40, finalW + 80, finalH + 80)
            ctx.restore()

            const scale = Math.min(finalW / vw, finalH / vh)
            const dw = vw * scale
            const dh = vh * scale
            const dx = (finalW - dw) / 2
            const dy = (finalH - dh) / 2

            ctx.save()
            ctx.shadowColor = 'rgba(0,0,0,0.65)'
            ctx.shadowBlur = 28
            ctx.drawImage(video, dx, dy, dw, dh)
            ctx.restore()
          } else if (mode === 'split-stack' && targetFormat === '9:16') {
            // Modo Vertical Split-Stack (Fase P2.2):
            // Mitad superior: Lado izquierdo (Conductor / Orador)
            // Mitad inferior: Lado derecho (Invitado / Presentación)
            const halfH = finalH / 2
            const quadW = vw / 2

            // Orador arriba centrado
            ctx.drawImage(video, 0, 0, quadW, vh, 0, 0, finalW, halfH)
            // Invitado abajo centrado
            ctx.drawImage(video, quadW, 0, quadW, vh, 0, halfH, finalW, halfH)

            // Línea divisoria estética con acento naranja
            ctx.fillStyle = '#ff6b00'
            ctx.fillRect(0, halfH - 2, finalW, 4)
          } else {
            // CORREGIDO: Smart-crop y 16:9 respetan el ratio sin estirar la imagen
            const targetRatio = finalW / finalH
            const srcRatio = vw / vh

            let sx = 0, sy = 0, sWidth = vw, sHeight = vh

            if (srcRatio > targetRatio) {
              sWidth = vh * targetRatio
              sx = (vw - sWidth) / 2
            } else {
              sHeight = vw / targetRatio
              sy = (vh - sHeight) / 2
            }

            ctx.drawImage(video, sx, sy, sWidth, sHeight, 0, 0, finalW, finalH)
          }
        }

        drawFrame()
        ensureRecorderStarted()

        const renderLoop = () => {
          if (isTerminated) return
          drawFrame()
          if ('requestVideoFrameCallback' in video) { animId = video.requestVideoFrameCallback(renderLoop) } 
          else { animId = requestAnimationFrame(renderLoop) }
        }

        if ('requestVideoFrameCallback' in video) { animId = video.requestVideoFrameCallback(renderLoop) } 
        else { animId = requestAnimationFrame(renderLoop) }

      } catch (err) { cleanup(); reject(err) }
    }
    video.onerror = () => { cleanup(); reject(new Error('Error al decodificar video')) }
  })
}

export function buildFormatFilename(baseName, formatKey, ext = 'mp4') {
  const cleanBase = (baseName || 'Episodio').replace(/\.[^/.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '_')
  const preset = SOCIAL_PRESETS_EXPORT.find(p => p.key === formatKey)
  const suffix = preset ? preset.filenameSuffix : formatKey.replace(':', 'x')
  return `${cleanBase}_${suffix}.${ext}`
}