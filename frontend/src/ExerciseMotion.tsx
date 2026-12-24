// The full cycle of an exercise: its photos cross-fade in the order of the movement. No GIF: the same light pictures, loaded on opening.
import { useEffect, useState } from 'react'
import './ExerciseMotion.css'

const HOLD_MS = 950
const calm = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

export default function ExerciseMotion({ name, frames, labels }: { name: string; frames: string[]; labels?: string[] }) {
  const photos = [...new Set(frames)] // the phases themselves; `frames` may pass one again on the way back
  const [step, setStep] = useState(0)
  const [playing, setPlaying] = useState(() => frames.length > 1 && !calm())
  const [zoomed, setZoomed] = useState(false)
  const [loaded, setLoaded] = useState<string[]>([])
  const [failed, setFailed] = useState<string[]>([])
  const ready = photos.every((p) => loaded.includes(p) || failed.includes(p))
  useEffect(() => {
    if (!playing || !ready || zoomed) return
    const t = setInterval(() => setStep((s) => (s + 1) % frames.length), HOLD_MS)
    return () => clearInterval(t)
  }, [playing, ready, zoomed, frames.length])
  const usable = frames.filter((f) => !failed.includes(f))
  if (!usable.length) return null
  const shown = failed.includes(frames[step]) ? usable[0] : frames[step]
  const several = photos.filter((f) => !failed.includes(f)).length > 1
  return <>
    <button className={zoomed ? 'exercise-image-button is-zoomed' : 'exercise-image-button'} onClick={() => setZoomed((z) => !z)}
      aria-label={zoomed ? 'Уменьшить изображение' : 'Увеличить изображение'} aria-pressed={zoomed}>
      <span className="exercise-motion">
        {photos.filter((f) => !failed.includes(f)).map((f) => <img key={f} src={f} className={f === shown ? 'on' : ''} alt={f === shown ? `Пример выполнения: ${name}` : ''}
          aria-hidden={f === shown ? undefined : true} onLoad={() => setLoaded((l) => [...l, f])} onError={() => setFailed((l) => [...l, f])} />)}
      </span>
      <span className="exercise-zoom">{zoomed ? 'Уменьшить' : 'Увеличить'}</span>
    </button>
    {several && <div className="exercise-positions" role="group" aria-label="Движение упражнения">
      <button className="exercise-play" aria-pressed={playing} aria-label={playing ? 'Остановить движение' : 'Показать движение'}
        onClick={() => { setPlaying((p) => !p); setZoomed(false) }}>{playing ? '❚❚' : '▶'}</button>
      {photos.map((f, i) => <button key={f} aria-pressed={!playing && f === shown}
        onClick={() => { setPlaying(false); setStep(frames.indexOf(f)); setZoomed(false) }}>{labels ? `${i + 1} · ${labels[i]}` : `Фаза ${i + 1}`}</button>)}
    </div>}
  </>
}
