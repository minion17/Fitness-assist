// Live barcode scanning from the camera inside the Mini App. Falls back to a gallery photo or typed digits
// when the camera isn't available (permission denied, old WebView).
import { useEffect, useRef, useState } from 'react'
import { readBarcode } from './barcode'
import { useBack } from './back'
import { haptic } from './haptics'

export default function Scanner({ onCode, onPhoto, onManual, onClose, note }: {
  note?: string // scanning in a row: what's been added so far
  onCode: (code: string) => void
  onPhoto: (file: File) => void
  onManual: () => void
  onClose: () => void
}) {
  useBack(onClose)
  const video = useRef<HTMLVideoElement>(null)
  const [error, setError] = useState('')
  const onCodeRef = useRef(onCode) // the camera must not restart when the parent re-renders
  useEffect(() => { onCodeRef.current = onCode })

  useEffect(() => {
    let stream: MediaStream | null = null
    let mounted = true, terminal = false, starting = false
    let generation = 0
    let timer: ReturnType<typeof setTimeout> | null = null
    const canvas = document.createElement('canvas')
    const stopTracks = (source: MediaStream | null) => source?.getTracks().forEach(t => t.stop())
    function stop() {
      generation++
      if (timer !== null) clearTimeout(timer)
      timer = null
      stopTracks(stream); stream = null
      if (video.current) video.current.srcObject = null
    }
    function fail(message: string) { terminal = true; stop(); if (mounted) setError(message) }
    const fallback = 'Камера недоступна в этой версии Telegram. Выбери фото штрихкода или введи цифры.'
    const pageVisible = () => document.visibilityState !== 'hidden'
    const valid = (g: number) => mounted && !terminal && g === generation && pageVisible()
    async function loop(g: number, readyDeadline: number) {
      const v = video.current
      if (!valid(g) || !v) return
      try {
        if (v.readyState >= 2 && v.videoWidth && v.videoHeight) {
          const w = Math.round(v.videoWidth * 0.8), h = Math.round(v.videoHeight * 0.5)
          canvas.width = w; canvas.height = h
          const ctx = canvas.getContext('2d', { willReadFrequently: true })
          if (!ctx) { fail(fallback); return }
          ctx.drawImage(v, (v.videoWidth - w) / 2, (v.videoHeight - h) / 2, w, h, 0, 0, w, h)
          const code = await readBarcode(ctx.getImageData(0, 0, w, h))
          if (!valid(g)) return
          if (code) { terminal = true; stop(); haptic('success'); onCodeRef.current(code); return }
        } else if (Date.now() >= readyDeadline) { fail(fallback); return }
      } catch { if (valid(g)) fail(fallback); return }
      if (valid(g)) timer = setTimeout(() => { void loop(g, readyDeadline) }, 150)
    }
    async function start() {
      if (!mounted || terminal || starting || stream || !pageVisible()) return
      starting = true
      const g = ++generation
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('unsupported')
        const source = await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720}},audio:false})
        // Permission can arrive after this screen closed or entered background.
        if (!valid(g) || !video.current) { stopTracks(source); return }
        stream = source; video.current.srcObject = source; await video.current.play()
        if (valid(g)) void loop(g, Date.now() + 8000)
      } catch (e) {
        if (!valid(g)) return
        const denied = e instanceof DOMException && e.name === 'NotAllowedError'
        fail(denied ? 'Нет доступа к камере. Разреши его Telegram в настройках телефона или выбери фото.' : fallback)
      } finally {
        starting = false
        if (mounted && !terminal && g !== generation && pageVisible()) void start()
      }
    }
    const visibility = () => pageVisible() ? void start() : stop()
    document.addEventListener('visibilitychange', visibility); void start()
    return () => { mounted = false; stop(); document.removeEventListener('visibilitychange', visibility) }
  }, [])

  return (
    <div className="scanner" role="dialog" aria-label="Сканер штрихкода">
      <video ref={video} playsInline muted autoPlay />
      {!error && <div className="scan-frame" aria-hidden="true"><i /></div>}
      <div className="scan-top">
        <button className="link" onClick={onClose}>Закрыть</button>
      </div>
      <div className="scan-bottom">
        {note && !error && <p className="scan-note">{note}</p>}
        <p className={error ? 'error' : 'sub'}>{error || 'Наведи камеру на штрихкод или квадратный код «Честного знака»'}</p>
        <div className="meal-actions">
          <label className="link">
            Фото из галереи
            <input type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onPhoto(f) }} />
          </label>
          <button className="link" onClick={onManual}>Ввести цифры</button>
        </div>
      </div>
    </div>
  )
}
