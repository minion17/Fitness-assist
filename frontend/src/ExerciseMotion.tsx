// The full cycle of an exercise: its photos cross-fade in the order of the movement. No GIF: the same light pictures, loaded on opening.
import { useEffect, useRef, useState } from 'react'
import PhotoViewer from './PhotoViewer'
import './ExerciseMotion.css'

const HOLD_MS = 950
const VIEW_KEY = 'exercise-view' // 'photo' | 'video': what the user picked last, for every exercise on this device
const savedView = () => { try { return localStorage.getItem(VIEW_KEY) } catch { return null } }
const calm = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

export default function ExerciseMotion({ name, frames, labels }: { name: string; frames: string[]; labels?: string[] }) {
  const photos = [...new Set(frames)] // the phases themselves; `frames` may pass one again on the way back
  const [step, setStep] = useState(0)
  const [playing, setPlaying] = useState(() => frames.length > 1 && (savedView() ?? (calm() ? 'photo' : 'video')) === 'video')
  const [viewer, setViewer] = useState<Pick<React.ComponentProps<typeof PhotoViewer>, 'photo' | 'card' | 'at'> | null>(null)
  const box = useRef<HTMLSpanElement>(null)
  const [loaded, setLoaded] = useState<string[]>([])
  const [failed, setFailed] = useState<string[]>([])
  const ready = photos.every((p) => loaded.includes(p) || failed.includes(p))
  useEffect(() => {
    if (!playing || !ready) return
    const t = setInterval(() => setStep((s) => (s + 1) % frames.length), HOLD_MS)
    return () => clearInterval(t)
  }, [playing, ready, frames.length])
  const usable = frames.filter((f) => !failed.includes(f))
  if (!usable.length) return null
  const shown = failed.includes(frames[step]) ? usable[0] : frames[step]
  const several = photos.filter((f) => !failed.includes(f)).length > 1
  const pictures = photos.filter((f) => !failed.includes(f)).map((f) => <img key={f} src={f} className={f === shown ? 'on' : ''} draggable={false}
    alt={f === shown ? `Пример выполнения: ${name}` : ''} aria-hidden={f === shown ? undefined : true}
    onLoad={() => setLoaded((l) => [...l, f])} onError={() => setFailed((l) => [...l, f])} />)
  const choose = (video: boolean) => {
    setPlaying(video)
    try { localStorage.setItem(VIEW_KEY, video ? 'video' : 'photo') } catch { /* private mode: this card only */ }
  }
  const positions = several && <div className="exercise-view">
    <div className="exercise-positions" role="group" aria-label="Фото или видео">
      <button aria-pressed={!playing} onClick={() => choose(false)}>Фото</button>
      <button aria-pressed={playing} onClick={() => choose(true)}>Видео</button>
    </div>
    <div className="exercise-positions" role="group" aria-label="Фаза движения">
      {photos.map((f, i) => <button key={f} aria-pressed={!playing && f === shown}
      onClick={() => { setPlaying(false); setStep(frames.indexOf(f)) }}>{labels ? `${i + 1} · ${labels[i]}` : `Фаза ${i + 1}`}</button>)}
    </div>
  </div>
  const open = (e: React.MouseEvent) => {
    const img = box.current?.querySelector<HTMLImageElement>('img.on'), r = box.current?.getBoundingClientRect()
    if (!img || !r) return
    setViewer({ photo: { w: img.naturalWidth || 3, h: img.naturalHeight || 2 }, card: { w: r.width || 3, h: r.height || 2 },
      at: e.detail && !(e.target as HTMLElement).closest('.exercise-zoom') ? { x: e.clientX - r.left - r.width / 2, y: e.clientY - r.top - r.height / 2 } : { x: 0, y: 0 } }) // the label and the keyboard: the middle
  }
  return <>
    <button className="exercise-image-button" onClick={open} aria-label="Увеличить изображение" aria-haspopup="dialog">
      <span className="exercise-motion" ref={box}>{pictures}</span>
      <span className="exercise-zoom">Увеличить</span>
    </button>
    {positions}
    {viewer && <PhotoViewer {...viewer} label={`Фото: ${name}`} onClose={() => setViewer(null)} controls={positions}><span className="exercise-motion">{pictures}</span></PhotoViewer>}
  </>
}
