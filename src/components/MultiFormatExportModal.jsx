import React, { useState, useEffect, useRef } from 'react'
import {
  SOCIAL_PRESETS_EXPORT,
  convertVideoToFormat,
  buildFormatFilename,
} from '../utils/multiFormatExporter.js'
import { fixWebmDuration, medirDuracionBlob } from '../utils/fixWebmDuration.js'
import {
  generateAllSocialThumbnails,
  SOCIAL_THUMBNAIL_PRESETS,
} from '../utils/thumbnailGenerator.js'
import {
  Share2,
  X,
  CheckSquare,
  Square,
  Crop,
  Layers,
  Loader2,
  Download,
  Image as ImageIcon,
  FolderOpen,
  Film,
  Video,
  Package,
  ShieldCheck,
  Check,
  FileVideo,
  Users,
  Zap,
  Scissors,
  Sparkles
} from 'lucide-react'
import styles from './MultiFormatExportModal.module.css'

function PlatformIcon({ id, size = 18, color }) {
  if (id === 'youtube') return <Video size={size} style={{ color: color || '#ef4444' }} />
  if (id === 'facebook') return <Share2 size={size} style={{ color: color || '#1877f2' }} />
  if (id === 'tiktok') return <Film size={size} style={{ color: color || '#00f2fe' }} />
  if (id === 'instagram') return <ImageIcon size={size} style={{ color: color || '#e1306c' }} />
  return <Video size={size} style={{ color: color || '#fff' }} />
}

export default function MultiFormatExportModal({
  open,
  onClose,
  recording,
  highlights = [],
  selectedNetworks = ['tiktok', 'instagram', 'youtube', 'facebook'],
  onDownloadOriginal,
  onDownloadMp4,
  onDownloadCleanVoice,
  onOpenPublish,
  onCleanNewProject,
}) {
  const [cropMode, setCropMode] = useState('smart-crop') // 'smart-crop' | 'blur-fill'
  const [convertingKey, setConvertingKey] = useState(null)
  const [exportingClipId, setExportingClipId] = useState(null)
  const [clipNotice, setClipNotice] = useState(null)
  const [progress, setProgress] = useState(0)
  const [packProgress, setPackProgress] = useState(null)
  const [thumbnails, setThumbnails] = useState([])
  const [generatingThumbs, setGeneratingThumbs] = useState(false)
  const [thumbError, setThumbError] = useState(null)

  const [selectedKeys, setSelectedKeys] = useState(() => {
    return SOCIAL_PRESETS_EXPORT
      .filter(p => !p.id || selectedNetworks.includes(p.id))
      .map(p => p.key)
  })

  useEffect(() => {
    if (selectedNetworks && selectedNetworks.length > 0) {
      const matchingKeys = SOCIAL_PRESETS_EXPORT
        .filter(p => !p.id || selectedNetworks.includes(p.id))
        .map(p => p.key)
      if (matchingKeys.length > 0) {
        setSelectedKeys(matchingKeys)
      }
    }
  }, [selectedNetworks])

  useEffect(() => {
    if (!open || !recording) return
    let isMounted = true
    setGeneratingThumbs(true)
    setThumbError(null)

    const mediaSource = recording.snapshotCanvas || recording.thumbnailDataUrl || recording.blob || recording.url
    if (!mediaSource) {
      setGeneratingThumbs(false)
      return
    }

    generateAllSocialThumbnails(mediaSource, recording.name || 'episodio')
      .then((thumbs) => {
        if (isMounted) {
          setThumbnails(thumbs)
          setGeneratingThumbs(false)
        }
      })
      .catch((err) => {
        if (isMounted) {
          console.warn('[MultiFormatExportModal] No se pudieron extraer miniaturas:', err)
          setThumbError('No se pudo extraer la miniatura del video')
          setGeneratingThumbs(false)
        }
      })

    return () => {
      isMounted = false
    }
  }, [open, recording])

  useEffect(() => {
    if (!window.api?.onExportProgress) return;
    const unsub = window.api.onExportProgress(({ formatKey, percent }) => {
      setProgress(percent);
    });
    return unsub;
  }, []);

  // Etapa/% real de la finalización del master (v1.5.1, Frente B): el
  // proceso principal emite 'finalize-progress' vía onFinalizeProgress
  // mientras cierra la grabación; percent puede ser null (indeterminado).
  const [finalizeProgress, setFinalizeProgress] = useState(null)
  useEffect(() => {
    if (!window.api?.onFinalizeProgress) return;
    const unsub = window.api.onFinalizeProgress(({ stage, percent }) => {
      setFinalizeProgress({ stage: stage || 'procesando', percent: typeof percent === 'number' ? percent : null });
      if (percent === 100) {
        // La finalización terminó: la etapa se muestra un momento y se limpia.
        setTimeout(() => setFinalizeProgress(null), 4000);
      }
    });
    return unsub;
  }, []);

  const cancelRef = useRef(false)
  const abortControllerRef = useRef(null)

  const toggleKey = (key) => {
    setSelectedKeys(prev => {
      if (prev.includes(key)) {
        return prev.filter(k => k !== key)
      } else {
        return [...prev, key]
      }
    })
  }

  const toggleAllKeys = () => {
    setSelectedKeys(prev => {
      if (prev.length === SOCIAL_PRESETS_EXPORT.length) {
        return []
      }
      return SOCIAL_PRESETS_EXPORT.map(p => p.key)
    })
  }

  const handleCancelExport = () => {
    cancelRef.current = true
    try { abortControllerRef.current?.abort() } catch {}
    abortControllerRef.current = null
    setConvertingKey(null)
    setPackProgress(null)
    setProgress(0)
  }

  const handleDownloadSingle = async (preset) => {
    cancelRef.current = false
    abortControllerRef.current = new AbortController()
    setConvertingKey(preset.key)
    setProgress(0)
    try {
      // 1. SI ESTAMOS EN LA APP DE ESCRITORIO (ELECTRON) Y EXISTE EL MASTER ORIGINAL
      const masterPath = recording?.filePath || recording?.diskPath || recording?.masterPath || (recording?.path && !recording.path.startsWith('blob:') ? recording.path : null);
      if (window.api?.exportSocialFormat && masterPath) {
        setProgress(15)
        const res = await window.api.exportSocialFormat({
          sourcePath: masterPath,
          formatKey: preset.key,
          projectName: recording.projectName || 'Proyecto_General',
          cropMode,
          // v3.4.6: la miniatura de este formato viaja como portada
          // (attached_pic) del video exportado, no como JPG suelto.
          coverDataUrl: (thumbnails || []).find(t => t.id === preset.id)?.dataUrl || null,
        })
        setProgress(100)
        if (res.success) {
          setClipNotice({ 
            type: 'success', 
            text: `¡Formato ${preset.label} guardado en tu carpeta de proyecto con éxito!` 
          })
          setConvertingKey(null)
          setTimeout(() => {
            if (typeof onClose === 'function') onClose()
          }, 3500)
          return
        }
        throw new Error(res?.error || 'No se pudo guardar el formato.');
      }

      // 2. EN NAVEGADOR WEB O FALLBACK
      let outputBlob = null
      if (preset.baseFormat === '16:9' || preset.key === '16:9' || preset.key === '16:9_yt') {
        outputBlob = recording.blob
        if (outputBlob && !outputBlob.type?.includes('mp4')) {
          // v3.4.10: la duración que se estampa es la MEDIDA del
          // medio, no la declarada por el temporizador de pantalla
          // (la declarada queda solo como respaldo si medir falla).
          const medida = await medirDuracionBlob(outputBlob).catch(() => null)
          const durBase = (medida && medida > 0) ? medida : (recording.duration || 1)
          const durMs = Math.max(1000, Math.round(durBase * 1000))
          try {
            outputBlob = await fixWebmDuration(outputBlob, durMs)
          } catch {}
        }
      } else {
        outputBlob = await convertVideoToFormat(recording.blob, preset.key, {
          mode: cropMode,
          duration: recording.duration,
          onProgress: (pct) => setProgress(pct),
          abortSignal: abortControllerRef.current?.signal,
        })
      }

      if (cancelRef.current) return
      if (!outputBlob) throw new Error('No se generó el video')

      const actualExt = (outputBlob.type && outputBlob.type.includes('mp4')) ? 'mp4' : 'webm'
      const filename = buildFormatFilename(recording.name, preset.key, actualExt)
      const url = URL.createObjectURL(outputBlob)
      const a = document.createElement('a')
      a.href = url
      a.download = filename
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 60000)
      setClipNotice({ 
        type: 'success', 
        text: `¡Formato ${preset.label} descargado con éxito!` 
      })
      setTimeout(() => {
        if (typeof onClose === 'function') onClose()
      }, 3500)
    } catch (err) {
      if (!cancelRef.current) {
        console.error('Error al exportar formato:', err)
        setClipNotice({ type: 'error', text: err?.message ? `Error al exportar ${preset.label}: ${err.message}` : ('Hubo un error al reencuadrar el video para ' + preset.label) })
      }
    } finally {
      abortControllerRef.current = null
      setConvertingKey(null)
      setProgress(0)
    }
  }

  const handleDownloadFullPack = async () => {
    const presetsToExport = SOCIAL_PRESETS_EXPORT.filter(p => selectedKeys.includes(p.key))
    if (presetsToExport.length === 0) return

    cancelRef.current = false
    abortControllerRef.current = new AbortController()
    const packResults = []
    const total = presetsToExport.length
    for (let i = 0; i < total; i++) {
      if (cancelRef.current) break
      const preset = presetsToExport[i]
      setPackProgress({ current: i + 1, total, label: `${preset.label} (${preset.key})...` })
      setProgress(0)

      try {
        const masterPath = recording?.filePath || recording?.diskPath || recording?.masterPath || (recording?.path && !recording.path.startsWith('blob:') ? recording.path : null);
        if (window.api?.exportSocialFormat && masterPath) {
          setProgress(15)
          const exportResult = await window.api.exportSocialFormat({
            sourcePath: masterPath,
            formatKey: preset.key,
            projectName: recording.projectName || 'Proyecto_General',
            cropMode,
            // v3.4.6: portada (attached_pic) del preset de esta iteración.
            coverDataUrl: (thumbnails || []).find(t => t.id === preset.id)?.dataUrl || null,
          })
          if (!exportResult?.success) throw new Error(exportResult?.error || `No se pudo exportar ${preset.label}.`);
          setProgress(100)
        } else {
          let outputBlob = null
          if (preset.baseFormat === '16:9' || preset.key === '16:9' || preset.key === '16:9_yt') {
            outputBlob = recording.blob
            if (outputBlob && !outputBlob.type?.includes('mp4')) {
              // v3.4.10: duración MEDIDA del medio (ver la otra rama).
              const medida = await medirDuracionBlob(outputBlob).catch(() => null)
              const durBase = (medida && medida > 0) ? medida : (recording.duration || 1)
              const durMs = Math.max(1000, Math.round(durBase * 1000))
              try {
                outputBlob = await fixWebmDuration(outputBlob, durMs)
              } catch {}
            }
          } else {
            outputBlob = await convertVideoToFormat(recording.blob, preset.key, {
              mode: cropMode,
              duration: recording.duration,
              onProgress: (pct) => setProgress(pct),
              abortSignal: abortControllerRef.current?.signal,
            })
          }

          if (cancelRef.current) break

          if (outputBlob) {
            const actualExt = (outputBlob.type && outputBlob.type.includes('mp4')) ? 'mp4' : 'webm'
            const fn = buildFormatFilename(recording.name, preset.key, actualExt)
            const u = URL.createObjectURL(outputBlob)
            const a = document.createElement('a')
            a.href = u
            a.download = fn
            a.click()
            setTimeout(() => URL.revokeObjectURL(u), 60000)
          }
        }
        packResults.push({ label: preset.label, ok: true })
        await new Promise(r => setTimeout(r, 800))
      } catch (err) {
        if (cancelRef.current) break
        console.error(`Error procesando ${preset.label}:`, err)
        packResults.push({ label: preset.label, ok: false, error: err?.message || String(err) })
      }
    }

    abortControllerRef.current = null

    if (cancelRef.current) {
      setPackProgress(null)
      setProgress(0)
      return
    }

    // El aviso final dice la verdad: antes se anunciaba éxito total aunque
    // hubieran fallado formatos en silencio. Ahora se nombran los que faltan.
    const failedFormats = packResults.filter(r => !r.ok)
    if (failedFormats.length === 0) {
      setClipNotice({ type: 'success', text: `¡Pack de formatos para redes exportado con éxito en tu proyecto!` })
      setTimeout(() => {
        if (typeof onClose === 'function') onClose()
      }, 1500)
    } else if (failedFormats.length === packResults.length) {
      setClipNotice({ type: 'error', text: `No se pudo exportar ningún formato. Revisa el Master e inténtalo de nuevo.` })
    } else {
      setClipNotice({ type: 'error', text: `Pack incompleto: se exportaron ${packResults.length - failedFormats.length} de ${packResults.length}. Fallaron: ${failedFormats.map(f => f.label).join(', ')}. Verifica la carpeta del proyecto.` })
    }

    setPackProgress(null)
    setProgress(0)
  }

  const allHighlights = (highlights && highlights.length > 0) ? highlights : (recording?.highlights || [])

  const handleExportHighlight = async (hl, formatKey = '9:16') => {
    const sourcePath = recording.diskPath || recording.masterPath || (recording.path && !recording.path.startsWith('blob:') ? recording.path : null)
    if (window.api?.exportHighlightClip && sourcePath) {
      setExportingClipId(`${hl.id}_${formatKey}`)
      setClipNotice({ type: 'info', text: `Recortando clip "${hl.title}" en formato ${formatKey}...` })
      try {
        const res = await window.api.exportHighlightClip({
          sourcePath,
          startTime: hl.startSeconds || Math.max(0, (hl.timeSeconds || 0) - 6),
          duration: hl.duration || 30,
          formatKey,
          title: hl.title,
          projectName: recording.projectName || 'Proyecto_General'
        })
        if (res.success) {
          setClipNotice({ type: 'success', text: `¡Clip guardado en tu carpeta de proyecto!` })
        } else {
          setClipNotice({ type: 'error', text: `Error exportando clip: ${res.error}` })
        }
      } catch (err) {
        setClipNotice({ type: 'error', text: err.message })
      } finally {
        setExportingClipId(null)
      }
    } else {
      setClipNotice({
        type: 'info',
        text: `Clip marcado en ${hl.formattedStart || hl.formattedTime} (${hl.title}). En la versión nativa PodcastStudio.exe se genera con FFmpeg a 1080p real.`
      })
    }
  }

  const isBusy = convertingKey !== null || packProgress !== null || exportingClipId !== null
  const selectedCount = selectedKeys.length

  const handleModalClose = () => {
    if (isBusy) handleCancelExport()
    onClose()
  }

  if (!open || !recording) return null

  return (
    <div className={styles.overlay}>
      <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
        <div className={styles.header}>
          <div>
            <div className={styles.titleRow}>
              <div className="p-2 bg-orange-600/20 text-orange-500 rounded-lg flex items-center justify-center">
                <Share2 size={20} />
              </div>
              <h2 className={styles.title}>Exportación Multi-Redes con Auto-Reencuadre</h2>
            </div>
            <p className={styles.subtitle}>
              Tu sesión Master se adapta automáticamente para YouTube, Facebook, TikTok e Instagram con calidad óptima.
            </p>
          </div>
          <button type="button" className={styles.closeBtn} onClick={handleModalClose} title="Cerrar">
            <X size={18} />
          </button>
        </div>

        <div className={styles.scrollBody}>

        {finalizeProgress && (
          <div style={{ margin: '0 0 12px', padding: '10px 12px', borderRadius: 10, border: '1px solid rgba(56,189,248,0.45)', background: 'rgba(56,189,248,0.10)', color: '#bae6fd', fontSize: 12, fontWeight: 700 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <span>Finalizando grabación: {finalizeProgress.stage}…</span>
              <span>{finalizeProgress.percent != null ? `${finalizeProgress.percent}%` : '…'}</span>
            </div>
            <div style={{ width: '100%', height: 7, background: 'rgba(255,255,255,0.10)', borderRadius: 3.5, overflow: 'hidden' }}>
              <div style={{ width: `${finalizeProgress.percent != null ? Math.max(5, finalizeProgress.percent) : 35}%`, height: '100%', background: 'linear-gradient(90deg, #0284c7, #38bdf8)', transition: 'width 0.2s ease' }} />
            </div>
          </div>
        )}

        {recording?.blackWarning && (
          <div style={{ margin: '0 0 12px', padding: '10px 12px', borderRadius: 10, border: '1px solid #f59e0b', background: 'rgba(245,158,11,0.12)', color: '#fbbf24', fontSize: 12, fontWeight: 700 }}>
            ADVERTENCIA: la verificación automática detectó que esta grabación salió en negro (90% o más de fotogramas negros). Revísala antes de exportarla o publicarla.
          </div>
        )}

        <div className={styles.targetNetworksBar}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: '#fff' }}>Redes destino:</span>
            {SOCIAL_PRESETS_EXPORT.map(p => {
              const isTarget = selectedKeys.includes(p.key)
              return (
                <span
                  key={p.key}
                  className={styles.networkBadgeChip}
                  style={{
                    background: isTarget ? `${p.color}22` : 'rgba(255,255,255,0.05)',
                    color: isTarget ? p.color : 'var(--text-muted)',
                    borderColor: isTarget ? `${p.color}55` : 'transparent',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5
                  }}
                >
                  <PlatformIcon id={p.id} size={14} color={p.color} /> {p.label}
                </span>
              )
            })}
          </div>

          <button
            type="button"
            className={styles.selectAllFormatsBtn}
            onClick={toggleAllKeys}
            disabled={isBusy}
            style={{ display: 'flex', alignItems: 'center', gap: 6 }}
          >
            {selectedCount === SOCIAL_PRESETS_EXPORT.length ? <CheckSquare size={14} /> : <Square size={14} />}
            <span>{selectedCount === SOCIAL_PRESETS_EXPORT.length ? 'Deseleccionar' : 'Seleccionar Todos (4)'}</span>
          </button>
        </div>

        {/* Modo de Reencuadre */}
        <div className={styles.modeSection}>
          <span className={styles.modeLabel}>Modo de Adaptación Vertical (9:16 / 1:1):</span>
          <div className={styles.modePills}>
            <button
              type="button"
              className={`${styles.modePill} ${cropMode === 'smart-crop' ? styles.modePillActive : ''}`}
              onClick={() => setCropMode('smart-crop')}
              disabled={isBusy}
            >
              <Crop size={15} style={{ marginRight: 6 }} />
              <strong>Smart Auto-Framing</strong>
              <span>(Centrado en el orador)</span>
            </button>
            <button
              type="button"
              className={`${styles.modePill} ${cropMode === 'blur-fill' ? styles.modePillActive : ''}`}
              onClick={() => setCropMode('blur-fill')}
              disabled={isBusy}
            >
              <Layers size={15} style={{ marginRight: 6 }} />
              <strong>Fondo Desenfoque Broadcast</strong>
              <span>(Efecto TV sin cortes)</span>
            </button>
            <button
              type="button"
              className={`${styles.modePill} ${cropMode === 'split-stack' ? styles.modePillActive : ''}`}
              onClick={() => setCropMode('split-stack')}
              disabled={isBusy}
            >
              <Users size={15} style={{ marginRight: 6 }} />
              <strong>Split-Stack Vertical</strong>
              <span>(Orador arriba + Invitado abajo)</span>
            </button>
          </div>
        </div>

        {/* Notificación de recorte de clips */}
        {clipNotice && (
          <div
            style={{
              margin: '0 0 16px 0',
              padding: '10px 16px',
              borderRadius: 8,
              fontSize: 12,
              fontWeight: 600,
              background: clipNotice.type === 'error' ? 'rgba(239, 68, 68, 0.15)' : (clipNotice.type === 'success' ? 'rgba(34, 197, 94, 0.15)' : 'rgba(249, 115, 22, 0.15)'),
              border: `1px solid ${clipNotice.type === 'error' ? '#ef4444' : (clipNotice.type === 'success' ? '#22c55e' : '#f97316')}`,
              color: clipNotice.type === 'error' ? '#fca5a5' : (clipNotice.type === 'success' ? '#86efac' : '#fed7aa'),
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              flexWrap: 'wrap'
            }}
          >
            <span>{clipNotice.text}</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {clipNotice.type === 'success' && onCleanNewProject && (
                <button
                  type="button"
                  onClick={onCleanNewProject}
                  style={{
                    background: '#16a34a',
                    color: '#fff',
                    border: 'none',
                    borderRadius: 6,
                    padding: '4px 10px',
                    fontSize: 11,
                    fontWeight: 800,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                  }}
                  title="Limpiar estudio e iniciar nuevo proyecto"
                >
                  <Sparkles size={12} />
                  <span>Nuevo Proyecto</span>
                </button>
              )}
              <button
                onClick={() => setClipNotice(null)}
                style={{ background: 'transparent', border: 'none', color: 'inherit', cursor: 'pointer', padding: 2 }}
              >
                <X size={14} />
              </button>
            </div>
          </div>
        )}

        {/* SECCIÓN AI HIGHLIGHTS & CLIPS AUTOMÁTICOS (P3.1) */}
        {allHighlights && allHighlights.length > 0 && (
          <div
            style={{
              marginBottom: 20,
              padding: 14,
              borderRadius: 12,
              background: 'linear-gradient(135deg, rgba(255,107,0,0.12), rgba(15,15,20,0.8))',
              border: '1px solid rgba(255,107,0,0.3)',
              boxShadow: '0 4px 20px rgba(0,0,0,0.4)'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Zap size={18} color="#ff6b00" />
                <span style={{ fontSize: 14, fontWeight: 800, color: '#ffedd5' }}>
                  Momentos Destacados Marcados en Vivo ({allHighlights.length})
                </span>
              </div>
              <span style={{ fontSize: 11, color: '#fed7aa', background: 'rgba(255,107,0,0.25)', padding: '2px 10px', borderRadius: 999, fontWeight: 700 }}>
                Recorte Automático con 1 Clic
              </span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 220, overflowY: 'auto' }}>
              {allHighlights.map((hl) => (
                <div
                  key={hl.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '8px 12px',
                    background: 'rgba(10, 10, 14, 0.85)',
                    borderRadius: 8,
                    border: '1px solid rgba(255,255,255,0.08)'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 800,
                        color: '#ff6b00',
                        background: 'rgba(255,107,0,0.15)',
                        border: '1px solid rgba(255,107,0,0.3)',
                        padding: '3px 8px',
                        borderRadius: 6
                      }}
                    >
                      {hl.formattedStart || hl.formattedTime}
                    </span>
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 700, color: '#f8fafc' }}>
                        {hl.title}
                      </div>
                      <div style={{ fontSize: 11, color: '#94a3b8' }}>
                        {hl.label} &bull; Duración: {hl.duration || 30}s
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      onClick={() => handleExportHighlight(hl, '9:16')}
                      disabled={isBusy}
                      style={{
                        background: '#ea580c',
                        color: '#fff',
                        border: 'none',
                        borderRadius: 6,
                        padding: '6px 12px',
                        fontSize: 11,
                        fontWeight: 800,
                        cursor: isBusy ? 'not-allowed' : 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 5,
                        boxShadow: '0 2px 8px rgba(234,88,12,0.4)'
                      }}
                      title="Exportar clip vertical 9:16 para TikTok y Reels"
                    >
                      {exportingClipId === `${hl.id}_9:16` ? (
                        <Loader2 size={12} className="animate-spin" />
                      ) : (
                        <Film size={12} />
                      )}
                      <span>Clip 9:16</span>
                    </button>
                    <button
                      onClick={() => handleExportHighlight(hl, '16:9')}
                      disabled={isBusy}
                      style={{
                        background: 'rgba(255,255,255,0.08)',
                        color: '#cbd5e1',
                        border: '1px solid rgba(255,255,255,0.15)',
                        borderRadius: 6,
                        padding: '6px 10px',
                        fontSize: 11,
                        fontWeight: 700,
                        cursor: isBusy ? 'not-allowed' : 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 4
                      }}
                      title="Exportar clip horizontal 16:9 para YouTube"
                    >
                      {exportingClipId === `${hl.id}_16:9` ? (
                        <Loader2 size={12} className="animate-spin" />
                      ) : (
                        <Scissors size={12} />
                      )}
                      <span>16:9</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Formatos Cards */}
        <div className={styles.cardsGrid}>
          {SOCIAL_PRESETS_EXPORT.map((preset) => {
            const isThisConverting = convertingKey === preset.key
            const isSelected = selectedKeys.includes(preset.key)
            return (
              <div
                key={preset.key}
                className={`${styles.card} ${isSelected ? styles.cardSelected : ''}`}
                style={{ cursor: 'pointer' }}
                onClick={() => !isBusy && toggleKey(preset.key)}
              >
                <div className={styles.cardHead}>
                  <div className={styles.iconCircle} style={{ background: `${preset.color}20`, color: preset.color, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <PlatformIcon id={preset.id} size={20} color={preset.color} />
                  </div>
                  <div>
                    <strong className={styles.cardTitle}>{preset.label}</strong>
                    <span className={styles.cardBadge}>{preset.badge}</span>
                  </div>
                  <div className={styles.cardCheckboxWrap} title={isSelected ? 'Incluido en el pack' : 'No incluido'}>
                    {isSelected ? <CheckSquare size={18} style={{ color: preset.color }} /> : <Square size={18} style={{ color: 'rgba(255,255,255,0.2)' }} />}
                  </div>
                </div>

                <div className={styles.cardNetworks}>
                  {preset.network}
                </div>

                {(() => {
                  const matchingThumb = thumbnails.find(t => t.id === preset.id)
                  return (
                    <div className={styles.ratioPreviewWrap}>
                      <div
                        className={styles.ratioBox}
                        style={{
                          aspectRatio: (preset.baseFormat || preset.key).replace(':', ' / '),
                          maxHeight: 70,
                          position: 'relative',
                          overflow: 'hidden',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          background: '#090d16',
                          borderRadius: 6,
                          border: isSelected ? `1px solid ${preset.color}60` : '1px solid rgba(255,255,255,0.1)'
                        }}
                      >
                        {matchingThumb?.dataUrl ? (
                          <img
                            src={matchingThumb.dataUrl}
                            alt={preset.label}
                            style={{
                              width: '100%',
                              height: '100%',
                              objectFit: 'cover',
                              display: 'block'
                            }}
                          />
                        ) : (
                          <span>{preset.baseFormat || preset.key}</span>
                        )}
                      </div>
                      <span className={styles.resLabel}>{preset.width}x{preset.height}</span>
                    </div>
                  )
                })()}

                {/* BARRA DE PORCENTAJE (0% AL 100%) INLINE EN CADA CUADRO */}
                {isThisConverting && (
                  <div
                    style={{
                      width: '100%',
                      background: 'rgba(0, 0, 0, 0.6)',
                      borderRadius: 6,
                      padding: '6px 8px',
                      border: '1px solid rgba(249, 115, 22, 0.5)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                      marginTop: 4,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 10, fontWeight: 700, color: '#fb923c' }}>
                      <span>Reencuadrando:</span>
                      <span style={{ fontSize: 11, color: '#fff', fontWeight: 800 }}>{progress}%</span>
                    </div>
                    <div style={{ width: '100%', height: 7, background: 'rgba(255, 255, 255, 0.1)', borderRadius: 3.5, overflow: 'hidden' }}>
                      <div
                        style={{
                          width: `${Math.max(5, progress)}%`,
                          height: '100%',
                          background: 'linear-gradient(90deg, #ea580c, #f97316)',
                          boxShadow: '0 0 8px rgba(249, 115, 22, 0.6)',
                          transition: 'width 0.2s ease',
                        }}
                      />
                    </div>
                  </div>
                )}

                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 'auto', width: '100%' }}>
                  {/* BOTÓN DESCARGAR VIDEO */}
                  <button
                    type="button"
                    className={styles.cardDownloadBtn}
                    onClick={(e) => {
                      e.stopPropagation()
                      handleDownloadSingle(preset)
                    }}
                    disabled={isBusy}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                      background: isThisConverting ? '#ea580c' : undefined,
                    }}
                    title={`Descargar archivo de video para ${preset.label}`}
                  >
                    {isThisConverting ? (
                      <>
                        <Loader2 size={13} className="animate-spin" />
                        <span>Generando Video ({progress}%)...</span>
                      </>
                    ) : (
                      <>
                        <Film size={13} />
                        <span>Descargar Video {preset.key.replace('_yt', '')}</span>
                      </>
                    )}
                  </button>

                  {/* v3.4.6 (orden de producto): SIN botón de miniatura.
                      La miniatura ya no se descarga como JPG suelto: viaja
                      como PORTADA (attached_pic) dentro del video
                      exportado (coverDataUrl en exportSocialFormat). */}
                </div>
              </div>
            )
          })}
        </div>

        {packProgress && (
          <div className={styles.packProgressWrap} style={{ margin: '14px 0', border: '1px solid rgba(56, 189, 248, 0.4)', background: 'rgba(15, 23, 42, 0.85)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13, marginBottom: 8 }}>
              <span>
                <strong style={{ color: '#38bdf8' }}>Generando Pack ({packProgress.current}/{packProgress.total}):</strong> {packProgress.label}
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <span style={{ fontWeight: 800, color: '#38bdf8', fontSize: 14 }}>{progress}%</span>
                <button
                  type="button"
                  onClick={handleCancelExport}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    background: 'rgba(239, 68, 68, 0.2)',
                    border: '1px solid #ef4444',
                    color: '#f87171',
                    padding: '4px 10px',
                    borderRadius: 6,
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                  title="Detener y cancelar la descarga de inmediato"
                >
                  <X size={12} /> Cancelar proceso
                </button>
              </div>
            </div>
            <div className={styles.progressBar} style={{ height: 10, background: '#1e293b' }}>
              <div
                className={styles.progressFill}
                style={{
                  width: `${Math.max(5, ((packProgress.current - 1) / packProgress.total) * 100 + (progress / packProgress.total))}%`,
                  background: 'linear-gradient(90deg, #0284c7, #38bdf8)',
                  boxShadow: '0 0 12px rgba(56, 189, 248, 0.5)'
                }}
              />
            </div>
          </div>
        )}

        {convertingKey && !packProgress && (
          <div className={styles.packProgressWrap} style={{ margin: '14px 0', border: '1px solid rgba(249, 115, 22, 0.4)', background: 'rgba(24, 18, 12, 0.85)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13, marginBottom: 8 }}>
              <span>
                <strong style={{ color: '#fb923c' }}>Procesando descarga de video:</strong> {convertingKey}
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <span style={{ fontWeight: 800, color: '#fb923c', fontSize: 14 }}>{progress}%</span>
                <button
                  type="button"
                  onClick={handleCancelExport}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    background: 'rgba(239, 68, 68, 0.2)',
                    border: '1px solid #ef4444',
                    color: '#f87171',
                    padding: '4px 10px',
                    borderRadius: 6,
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                  title="Detener y cancelar la descarga de inmediato"
                >
                  <X size={12} /> Cancelar proceso
                </button>
              </div>
            </div>
            <div className={styles.progressBar} style={{ height: 10, background: '#27272a' }}>
              <div
                className={styles.progressFill}
                style={{ 
                  width: `${Math.max(5, progress)}%`,
                  background: 'linear-gradient(90deg, #ea580c, #f97316)',
                  boxShadow: '0 0 12px rgba(249, 115, 22, 0.5)'
                }}
              />
            </div>
          </div>
        )}

        </div>

        {/* Footer */}
        <div className={styles.footer}>
          <div className={styles.infoMeta} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <ShieldCheck size={16} style={{ color: '#10b981' }} />
            <span>Grabación master lista: {selectedCount} formato(s) listos</span>
          </div>

          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            {onCleanNewProject && (
              <button
                type="button"
                onClick={onCleanNewProject}
                disabled={isBusy}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  background: 'rgba(16, 185, 129, 0.15)',
                  border: '1px solid rgba(16, 185, 129, 0.45)',
                  color: '#34d399',
                  padding: '7px 13px',
                  borderRadius: 8,
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: isBusy ? 'not-allowed' : 'pointer',
                  transition: 'all 0.18s ease',
                }}
                title="Limpiar sesión actual y dejar el estudio listo para un nuevo proyecto"
              >
                <Sparkles size={14} />
                <span>Nuevo Proyecto (Limpiar)</span>
              </button>
            )}

            {window.api?.openRecordingsFolder && (
              <button
                type="button"
                className={styles.mp4Btn}
                onClick={() => window.api.openRecordingsFolder(recording.projectName || 'Proyecto_General')}
                style={{ borderColor: 'rgba(249, 115, 22, 0.5)', background: 'rgba(249, 115, 22, 0.15)', color: '#fb923c', display: 'flex', alignItems: 'center', gap: 6 }}
                title="Abrir carpeta raíz del proyecto en Windows Explorer"
              >
                <FolderOpen size={14} />
                <span>Abrir Carpeta de Proyecto</span>
              </button>
            )}

            {onDownloadMp4 && (
              <button
                type="button"
                className={styles.mp4Btn}
                onClick={() => onDownloadMp4(recording)}
                disabled={isBusy}
                title="Descargar Master original"
                style={{ display: 'flex', alignItems: 'center', gap: 6 }}
              >
                <FileVideo size={14} />
                <span>Descargar Master</span>
              </button>
            )}

            <button
              type="button"
              className={styles.packBtn}
              onClick={handleDownloadFullPack}
              disabled={isBusy || selectedCount === 0}
              title="Descargar todos los formatos seleccionados a la vez"
              style={{ display: 'flex', alignItems: 'center', gap: 6 }}
            >
              <Package size={15} />
              <strong>
                {selectedCount === SOCIAL_PRESETS_EXPORT.length
                  ? 'Descargar Pack Completo (4 Redes)'
                  : `Descargar Pack (${selectedCount} Formatos)`}
              </strong>
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
