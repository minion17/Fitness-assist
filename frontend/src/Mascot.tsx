import { useEffect, useId, useRef, useState } from 'react'
import { useBack } from './back'
import { MASCOT_SKINS, MASCOT_EMOTIONS, readMascotSkin, saveMascotSkin, mascotImage, type MascotEmotion } from './mascotSkins'

export function Mascot({ progress = 0, skin = readMascotSkin(), emotion, onTap }: {
  progress?: number; skin?: typeof MASCOT_SKINS[number]; emotion?: MascotEmotion; onTap?: () => void
}) {
  const [pulse, setPulse] = useState(0)
  const [loaded, setLoaded] = useState('')
  const [faceLoaded, setFaceLoaded] = useState('')
  const [motion, setMotion] = useState({ kind: 'idle', serial: 0 })
  const node = useRef<HTMLButtonElement>(null)
  const play = useRef<(kind: 'blink' | 'wink') => void>(() => {})
  const faceId = useId()
  const src = mascotImage(skin, emotion)
  // A clean face plate lets the LED eyes move without swapping the body or its outfit.
  const ready = loaded === src && faceLoaded === skin.faceBase
  const motionKind = ready ? motion.kind : 'idle'
  const eyeY = skin.id === 'black' ? 640 : 620
  const rightX = skin.id === 'black' ? 760 : 740
  const eyeRadius = skin.id === 'black' ? 110 : 94
  useEffect(() => {
    if (!ready) return
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    let visible = !('IntersectionObserver' in window)
    let next: ReturnType<typeof setTimeout> | undefined
    let end: ReturnType<typeof setTimeout> | undefined
    const available = () => visible && !document.hidden && !reduced?.matches
    const clear = () => { clearTimeout(next); clearTimeout(end) }
    const idle = () => setMotion(m => ({ ...m, kind: 'idle' }))
    const schedule = (first = false) => {
      clearTimeout(next)
      if (available()) next = setTimeout(() => run('blink'), first ? 1000 + Math.random() * 1000 : 3000 + Math.random() * 2000)
    }
    const run = (kind: 'blink' | 'wink') => {
      if (!available()) return
      clear()
      setMotion(m => ({ kind, serial: m.serial + 1 }))
      end = setTimeout(() => { idle(); schedule() }, kind === 'wink' ? 680 : 400)
    }
    const restart = () => { clear(); idle(); schedule(true) }
    play.current = run
    const observer = 'IntersectionObserver' in window ? new IntersectionObserver(entries => {
      visible = entries[0]?.isIntersecting ?? false
      restart()
    }, { threshold: .35 }) : null
    if (node.current) observer?.observe(node.current)
    document.addEventListener('visibilitychange', restart)
    reduced?.addEventListener?.('change', restart)
    restart()
    return () => {
      clear(); observer?.disconnect(); play.current = () => {}
      document.removeEventListener('visibilitychange', restart)
      reduced?.removeEventListener?.('change', restart)
    }
  }, [ready, src, skin.faceBase])
  const tap = () => { setPulse(v => v + 1); play.current('wink'); onTap?.() }
  // Animate the approved artwork's eye pixels, without redrawing the character's face.
  const eyeSource = emotion === 'sad' || emotion === 'rest' || emotion === 'celebrate'
    ? mascotImage(skin, emotion) : skin.src
  const eye = (side: 'left' | 'right') => <g clipPath={`url(#${faceId}-${side})`}>
    <image href={eyeSource} width="1254" height="1254" />
  </g>
  return <button ref={node} data-eye-motion={motionKind} className={`day-mascot ${progress >= 80 ? 'is-celebrating' : progress >= 40 ? 'is-active' : 'is-starting'}`}
    aria-label="Некс: подмигнуть" onClick={tap}>
    {pulse > 0 && <span key={pulse} className="mascot-tap-glow" aria-hidden="true" />}
    <span className="mascot-art"><span className="mascot-figure">
      <img src={src} onLoad={() => setLoaded(src)} alt="Некс" width={1254} height={1254} fetchPriority="high" />
      <svg className="mascot-led" viewBox="0 0 1254 1254" aria-hidden="true" style={{ visibility: ready ? 'visible' : 'hidden' }}>
        <defs>
          <clipPath id={`${faceId}-left`}><ellipse cx="500" cy={eyeY} rx={eyeRadius} ry="91" /></clipPath>
          <clipPath id={`${faceId}-right`}><ellipse cx={rightX} cy={eyeY} rx={eyeRadius} ry="91" /></clipPath>
          <clipPath id={`${faceId}-plate`}><ellipse cx="625" cy={eyeY} rx={skin.id === 'black' ? 260 : 250} ry="115" /></clipPath>
        </defs>
        <image className="mascot-face-plate" href={skin.faceBase} width="1254" height="1254" clipPath={`url(#${faceId}-plate)`} onLoad={() => setFaceLoaded(skin.faceBase)} />
        <g key={motion.serial} className={`mascot-led-motion is-${motionKind}`} fill="currentColor">
          <g className="mascot-led-eye left" style={{ transformOrigin: `500px ${eyeY}px` }}>{eye('left')}</g><g className="mascot-led-eye right" style={{ transformOrigin: `${rightX}px ${eyeY}px` }}>{eye('right')}</g>
        </g>
      </svg>
    </span></span>
  </button>
}

export default function MascotSettings({ onClose }: { onClose: () => void }) {
  useBack(onClose)
  const [skin, setSkin] = useState(readMascotSkin)
  const [emotion, setEmotion] = useState<MascotEmotion | undefined>()
  return <>
    <div className="card-head"><h1>Маскот</h1><button className="link" onClick={onClose}>← Профиль</button></div>
    <section className="card mascot-settings-preview" aria-label="Предпросмотр маскота">
      <Mascot skin={skin} emotion={emotion} />
      <h2>{skin.name}</h2>
      <p className="sub">Моргаю сам. Нажми — подмигну</p>
    </section>
    <section className="card mascot-skins">
      <h2>Образы</h2>
      <div className="mascot-skins-grid" role="group" aria-label="Образ маскота">
        {MASCOT_SKINS.map(item => <button key={item.id} className="mascot-skin" aria-label={`Образ: ${item.name}`} aria-pressed={item.id === skin.id} onClick={() => { setSkin(item); setEmotion(undefined); saveMascotSkin(item.id) }}>
          <img src={item.src} alt="" /><span>{item.name}</span><small>{item.id === skin.id ? 'Выбран' : 'Выбрать'}</small>
        </button>)}
      </div>
    </section>
    {skin.emotions && <section className="card mascot-emotions">
      <h2>Эмоции</h2>
      <div className="mascot-emotion-options" role="group" aria-label="Предпросмотр эмоций">
        {MASCOT_EMOTIONS.map(item => <button key={item.id} aria-pressed={emotion === item.id} onClick={() => setEmotion(item.id)}>{item.name}</button>)}
      </div>
      <p className="sub">На главной настроение меняется по прогрессу дня.</p>
    </section>}
  </>
}
