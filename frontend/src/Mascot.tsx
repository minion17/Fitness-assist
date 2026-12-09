import { useEffect, useId, useRef, useState } from 'react'
import { useBack } from './back'
import { MASCOT_SKINS, MASCOT_EMOTIONS, readMascotSkin, saveMascotSkin, mascotImage, type MascotEmotion } from './mascotSkins'

export function Mascot({ progress = 0, skin = readMascotSkin(), emotion, onTap }: {
  progress?: number; skin?: typeof MASCOT_SKINS[number]; emotion?: MascotEmotion; onTap?: () => void
}) {
  const [pulse, setPulse] = useState(0)
  const [loaded, setLoaded] = useState('')
  const [motion, setMotion] = useState({ kind: 'idle', serial: 0 })
  const node = useRef<HTMLButtonElement>(null)
  const play = useRef<(kind: 'blink' | 'wink') => void>(() => {})
  const faceId = useId()
  const src = mascotImage(skin, emotion)
  // A clean face plate lets the LED eyes move without swapping the body or its outfit.
  const animated = skin.id === 'original'
  useEffect(() => {
    if (!animated || loaded !== src) return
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
  }, [animated, loaded, src])
  const tap = () => { setPulse(v => v + 1); play.current('wink'); onTap?.() }
  const eyes = emotion ?? 'happy'
  const eye = (x: number) => {
    if (eyes === 'calm' || (eyes === 'encouraging' && x === 500)) return <ellipse cx={x} cy="620" rx="32" ry="47" />
    if (eyes === 'celebrate') return <path d={`M${x} 562 Q${x + 14} 604 ${x + 53} 620 Q${x + 14} 634 ${x} 676 Q${x - 14} 634 ${x - 53} 620 Q${x - 14} 604 ${x} 562Z`} />
    const d = eyes === 'rest' ? `M${x - 46} 617 Q${x} 655 ${x + 46} 617`
      : eyes === 'sad' ? `M${x - 45} ${x === 500 ? 642 : 617} Q${x} 663 ${x + 45} ${x === 500 ? 617 : 642}`
      : `M${x - 46} 635 Q${x} 552 ${x + 46} 635`
    return <path d={d} fill="none" stroke="currentColor" strokeWidth="32" strokeLinecap="round" />
  }
  return <button ref={node} data-eye-motion={motion.kind} className={`day-mascot ${progress >= 80 ? 'is-celebrating' : progress >= 40 ? 'is-active' : 'is-starting'}`}
    aria-label={animated ? 'Персонаж SETLY: подмигнуть' : 'Персонаж SETLY: подсветить'} onClick={tap}>
    {pulse > 0 && <span key={pulse} className="mascot-tap-glow" aria-hidden="true" />}
    <span className="mascot-art"><span className="mascot-figure">
      <img src={src} onLoad={() => setLoaded(src)} alt="Персонаж SETLY" width={1254} height={1254} fetchPriority="high" />
      {animated && <svg className="mascot-led" viewBox="0 0 1254 1254" aria-hidden="true">
        <defs>
          <clipPath id={`${faceId}-plate`}><ellipse cx="625" cy="620" rx="250" ry="115" /></clipPath>
          <filter id={`${faceId}-glow`} x="-60%" y="-120%" width="220%" height="340%"><feGaussianBlur stdDeviation="7" /><feMerge><feMergeNode /><feMergeNode in="SourceGraphic" /></feMerge></filter>
        </defs>
        <image href="/images/mascot/nex-face-base.png" width="1254" height="1254" clipPath={`url(#${faceId}-plate)`} />
        <g key={motion.serial} className={`mascot-led-motion is-${motion.kind}`} fill="currentColor" filter={`url(#${faceId}-glow)`}>
          <g className="mascot-led-eye left">{eye(500)}</g><g className="mascot-led-eye right">{eye(740)}</g>
        </g>
      </svg>}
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
      <p className="sub">{skin.id === 'original' ? 'Моргаю сам. Нажми — подмигну' : 'Нажми — засвечусь'}</p>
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
