import { useId, useLayoutEffect, useRef, type ReactNode } from 'react'
import { Mascot } from './Mascot'
import type { MascotEmotion } from './mascotSkins'
import { Chevron } from './ui'

export default function NexAssistant({ role, title, detail, open, onToggle, emotion, children }: {
  emotion?: MascotEmotion; role: string; title: string; detail: string; open: boolean; onToggle: () => void; children: ReactNode
}) {
  const panelId = useId()
  const panel = useRef<HTMLDivElement>(null)
  const returnY = useRef<number | null>(null)
  // Measure once. Height and scroll share one timeline, including mid-motion reversals.
  useLayoutEffect(() => {
    const body = panel.current
    const card = body?.parentElement
    if (!body || !card) return
    const from = body.getBoundingClientRect().height
    const to = open ? body.scrollHeight : 0
    const finish = () => {
      body.style.height = open ? 'auto' : '0px'
      card.style.marginBottom = ''
    }
    const startY = window.scrollY
    const { top, bottom } = card.getBoundingClientRect()
    const limit = document.querySelector('.nav')?.getBoundingClientRect().top ?? window.innerHeight
    if (open) returnY.current ??= startY
    const shift = open
      ? Math.max(0, Math.min(top - 12, bottom + to - from - limit + 12))
      : Math.min(0, (returnY.current ?? startY) - startY)
    if (!open) returnY.current = null
    if (from === to || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      finish()
      if (shift) window.scrollTo(0, startY + shift)
      return
    }

    // Provide scroll room from frame one, trading it for actual panel height.
    const reserve = open ? Math.max(0, startY + shift + window.innerHeight - document.documentElement.scrollHeight) : 0
    let follow = shift !== 0
    const stop = () => { follow = false; returnY.current = null }
    window.addEventListener('touchstart', stop, { passive: true })
    window.addEventListener('wheel', stop, { passive: true })
    const duration = (open ? 480 : 380) * Math.sqrt(Math.abs(to - from) / body.scrollHeight)
    let start: number | undefined
    let frame: number
    const step = (now: number) => {
      start ??= now
      const t = Math.min(1, (now - start) / duration)
      const progress = t * t * (3 - 2 * t)
      body.style.height = `${from + (to - from) * progress}px`
      if (reserve) card.style.marginBottom = `${reserve * (1 - progress)}px`
      if (follow) window.scrollTo({ top: startY + shift * progress, behavior: 'instant' })
      if (t < 1) frame = requestAnimationFrame(step)
      else finish()
    }
    frame = requestAnimationFrame(step)
    return () => {
      cancelAnimationFrame(frame)
      card.style.marginBottom = ''
      window.removeEventListener('touchstart', stop)
      window.removeEventListener('wheel', stop)
    }
  }, [open])
  return (
    <div className="nex-options">
      <button type="button" className="nex-assistant" onClick={onToggle} aria-expanded={open} aria-controls={panelId} aria-label={title}>
        <Mascot decorative emotion={emotion} />
        <span className="nex-assistant-copy">
          <small>NEX · {role}</small>
          <strong>{title}</strong>
          <span>{detail}</span>
        </span>
        <Chevron />
      </button>
      <div ref={panel} id={panelId} className="nex-reveal" inert={!open} aria-hidden={!open}>
        <div className="nex-content">{children}</div>
      </div>
    </div>
  )
}
