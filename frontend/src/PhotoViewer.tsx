// A photo on the whole screen, as in a phone's gallery: pinch or double tap to zoom, drag to look around, pull down to close.
// A native dialog: the exercise card may be one too, and only a dialog opens above a dialog.
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { useBack } from './back'
import { fit, settle, zoomAt, type Zoom } from './photoZoom'
import './PhotoViewer.css'

const LARGER = 1.8 // a wide photo fits a phone's screen no larger than the card did: open it this much larger
type Size = { w: number; h: number }
const screenSize = (): Size => ({ w: window.innerWidth, h: window.innerHeight })

export default function PhotoViewer({ photo, card, at, label, onClose, children, controls }: {
  photo: Size; card: Size // the picture's own size and its box on the card
  at: { x: number; y: number } // where the card's picture was tapped, from its centre
  label: string; onClose: () => void; children: ReactNode; controls?: ReactNode
}) {
  useBack(onClose)
  const dialog = useRef<HTMLDialogElement>(null)
  const settled = (z: Zoom) => settle(z, photo, screenSize())
  const [z, setZ] = useState<Zoom>(() => {
    const larger = fit(photo, card) * LARGER / fit(photo, screenSize())
    return settled({ s: larger, x: -at.x * LARGER, y: -at.y * LARGER })
  })
  const [pull, setPull] = useState(0)
  const [held, setHeld] = useState(false)
  const fingers = useRef(new Map<number, { x: number; y: number }>())
  const tap = useRef({ t: 0, x: 0, y: 0, moved: false })
  useEffect(() => {
    const d = dialog.current
    if (d?.showModal) d.showModal(); else d?.setAttribute('open', '')
    const resize = () => setZ((v) => settle(v, photo, screenSize()))
    window.addEventListener('resize', resize)
    return () => { window.removeEventListener('resize', resize); d?.close?.() }
  }, [photo])
  const fromCentre = (p: { x: number; y: number }) => [p.x - window.innerWidth / 2, p.y - window.innerHeight / 2] as const

  const down = (e: PointerEvent) => {
    e.currentTarget.setPointerCapture?.(e.pointerId)
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    setHeld(true)
    if (fingers.current.size === 1) tap.current.moved = false
    else tap.current.moved = true
  }
  const move = (e: PointerEvent) => {
    const old = fingers.current.get(e.pointerId)
    if (!old) return
    const now = { x: e.clientX, y: e.clientY }, dx = now.x - old.x, dy = now.y - old.y
    const other = [...fingers.current].find(([id]) => id !== e.pointerId)?.[1]
    if (!other && !tap.current.moved && Math.hypot(dx, dy) < 6) return // a tap trembles
    tap.current.moved = true
    fingers.current.set(e.pointerId, now)
    if (other) {
      const k = Math.hypot(now.x - other.x, now.y - other.y) / Math.max(1, Math.hypot(old.x - other.x, old.y - other.y))
      const [mx, my] = fromCentre({ x: (now.x + other.x) / 2, y: (now.y + other.y) / 2 })
      setZ((v) => settled(zoomAt({ ...v, x: v.x + dx / 2, y: v.y + dy / 2 }, v.s * k, mx, my)))
    } else if (z.s > 1.01) setZ((v) => settled({ ...v, x: v.x + dx, y: v.y + dy }))
    else setPull((p) => Math.max(0, p + dy))
  }
  const up = (e: PointerEvent) => {
    if (!fingers.current.delete(e.pointerId) || fingers.current.size) return
    setHeld(false)
    if (pull > 90 && e.type === 'pointerup') { onClose(); return }
    setPull(0)
    const last = tap.current
    if (last.moved || e.type !== 'pointerup') return
    if (e.timeStamp - last.t < 320 && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 40) {
      const [px, py] = fromCentre({ x: e.clientX, y: e.clientY })
      setZ((v) => settled(v.s > 1.05 ? { s: 1, x: 0, y: 0 } : zoomAt(v, 2.5, px, py)))
      tap.current = { ...last, t: 0 }
    } else tap.current = { t: e.timeStamp, x: e.clientX, y: e.clientY, moved: false }
  }

  return <dialog className="photo-viewer" ref={dialog} aria-label={label} onCancel={(e) => { e.preventDefault(); e.stopPropagation(); onClose() }}
    onKeyDown={(e) => { if (e.key === 'Escape') e.preventDefault() }} // useBack closes this layer; the browser would close the card's dialog too
    onClick={(e) => e.stopPropagation()} style={pull ? { backgroundColor: `rgb(8 9 11 / ${Math.max(.3, 1 - pull / 400)})` } : undefined}>
    <div className={held ? 'photo-viewer-stage held' : 'photo-viewer-stage'} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      onWheel={(e) => { const [px, py] = fromCentre({ x: e.clientX, y: e.clientY }), k = Math.exp(-e.deltaY / 400); setZ((v) => settled(zoomAt(v, v.s * k, px, py))) }}>
      <div className="photo-viewer-photo" style={{ transform: `translate(${z.x}px, ${z.y + pull}px) scale(${z.s})` }}>{children}</div>
    </div>
    <button autoFocus className="photo-viewer-close" aria-label="Закрыть фото" onClick={onClose}>×</button>
    {controls && <div className="photo-viewer-controls">{controls}</div>}
  </dialog>
}
