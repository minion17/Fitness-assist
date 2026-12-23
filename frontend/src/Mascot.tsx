import { useEffect, useRef, useState } from 'react'
import { useBack } from './back'
import { nexArt, MASCOT_SKINS, MASCOT_EMOTIONS, AVATAR_CHOICES, readAvatarPick, saveAvatarPick, readMascotSkin, saveMascotSkin, mascotImage, type MascotEmotion } from './mascotSkins'
import './mascot-motion.css'

export function Mascot({ progress = 0, skin = readMascotSkin(), emotion, decorative, action }: {
  progress?: number; skin?: typeof MASCOT_SKINS[number]; emotion?: MascotEmotion; decorative?: boolean
  action?: { label: string; onClick: () => void }
}) {
  const [pulse, setPulse] = useState(0)
  const [loaded, setLoaded] = useState('')
  const [playing, setPlaying] = useState(-1)
  const [active, setActive] = useState(false)
  const [motion, setMotion] = useState({ kind: 'idle', serial: 0 })
  const node = useRef<HTMLSpanElement>(null)
  const play = useRef<(kind: 'blink' | 'wink') => void>(() => {})
  const finish = useRef<() => void>(() => {})
  const src = mascotImage(skin, emotion)
  const ready = loaded === src
  const motionKind = ready ? motion.kind : 'idle'
  const special = skin.emotions && (emotion === 'celebrate' || emotion === 'workout-done')
  const scene = (skin.id === 'athlete' ? 'athlete-' : '') + (emotion === 'celebrate' ? 'party' : 'gym')
  const clip = motionKind === 'blink' ? skin.id + '-blink'
    : motionKind === 'arrival' && special ? scene : skin.id + '-wave'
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
      if (available() && (src === skin.src || emotion === 'calm')) next = setTimeout(() => run('blink'), first ? 1000 + Math.random() * 1000 : 3000 + Math.random() * 2000)
    }
    const run = (kind: 'blink' | 'wink' | 'arrival') => {
      if (!available()) return
      clear()
      setMotion(m => ({ kind, serial: m.serial + 1 }))
      const duration = kind === 'blink' ? 155 : skin.waveMs ?? (
        kind === 'arrival' && special ? (emotion === 'celebrate' ? 2400 : 2600) : 1160
      )
      finish.current = () => {
        clearTimeout(end)
        end = setTimeout(() => { idle(); schedule(kind === 'arrival') }, duration)
      }
      // Keep the poster visible during a slow first download.
      if (skin.id === 'athlete' && kind !== 'blink') {
        end = setTimeout(() => { idle(); schedule() }, 15000)
      } else finish.current()
    }
    let greeted = false
    const restart = () => {
      clear(); idle(); setActive(available())
      if (available() && !greeted && (special || emotion !== 'rest' && emotion !== 'sad')) {
        greeted = true
        run('arrival')
      } else schedule(true)
    }
    play.current = run
    const observer = 'IntersectionObserver' in window ? new IntersectionObserver(entries => {
      visible = entries[0]?.isIntersecting ?? false
      restart()
    }, { threshold: .35 }) : null
    restart()
    if (node.current) observer?.observe(node.current)
    document.addEventListener('visibilitychange', restart)
    reduced?.addEventListener?.('change', restart)
    return () => {
      clear(); observer?.disconnect(); play.current = () => {}
      document.removeEventListener('visibilitychange', restart)
      reduced?.removeEventListener?.('change', restart)
    }
  }, [ready, src, skin.id, skin.src, skin.waveMs, emotion, special])
  const tap = () => { setPulse(v => v + 1); play.current('wink') }
  const Tag = decorative ? 'span' : 'button'
  const controls = decorative ? { 'aria-hidden': true } : { 'aria-label': action?.label ?? 'Некс: подмигнуть', onClick: action?.onClick ?? tap }
  return <Tag {...controls} data-eye-motion={motionKind} data-motion-active={ready && active} data-emotion={emotion ?? 'calm'} className={`day-mascot ${progress >= 80 ? 'is-celebrating' : progress >= 40 ? 'is-active' : 'is-starting'}`}>
    {pulse > 0 && <span key={pulse} className="mascot-tap-glow" aria-hidden="true" />}
    <span ref={node} className="mascot-art"><span className="mascot-figure">
      <img src={src} onLoad={() => setLoaded(src)} alt="Некс" width={384} height={384} fetchPriority="high"
        style={{ opacity: motionKind !== 'idle' && playing === motion.serial ? 0 : 1 }} />
      {motionKind !== 'idle' && <img key={motion.serial} className="nex-motion" src={nexArt(clip)} alt=""
        onError={() => setMotion(m => ({ ...m, kind: 'idle' }))}
        onLoad={() => { setPlaying(motion.serial); finish.current() }} />}
    </span></span>
  </Tag>
}

export default function MascotSettings({ onClose }: { onClose: () => void }) {
  useBack(onClose)
  const [skin, setSkin] = useState(readMascotSkin)
  const [emotion, setEmotion] = useState<MascotEmotion | undefined>()
  const previewPanel = useRef<HTMLElement>(null)
  const [replay, setReplay] = useState(0)
  const preview = (next?: MascotEmotion) => {
    setEmotion(next)
    setReplay(n => n + 1)
    previewPanel.current?.scrollIntoView?.({ block: 'nearest' })
  }
  const [pick, setPick] = useState(readAvatarPick)
  const choose = (id: string | null) => { saveAvatarPick(id); setPick(id) }
  return <>
    <div className="card-head"><h1>NEX</h1><button className="link" onClick={onClose}>← Настройки</button></div>
    <section ref={previewPanel} className="card mascot-settings-preview" aria-label="Предпросмотр маскота">
      <Mascot key={replay} skin={skin} emotion={emotion} />
      <h2>{skin.name}</h2>
      {skin.id === 'athlete' ? (
        <div className="mascot-emotion-options athlete-scenes" role="group" aria-label="Анимации спортсмена">
          <button onClick={() => preview()} aria-pressed={!emotion}>Приветствие</button>
          <button onClick={() => preview('workout-done')} aria-pressed={emotion === 'workout-done'}>Гантели</button>
          <button onClick={() => preview('celebrate')} aria-pressed={emotion === 'celebrate'}>Кубок</button>
        </div>
      ) : <p className="sub">Нажми — помашу и подмигну</p>}
    </section>
    <section className="card mascot-skins">
      <h2>Образы</h2>
      <div className="mascot-skins-grid" role="group" aria-label="Образ маскота">
        {MASCOT_SKINS.map(item => <button key={item.id} className="mascot-skin" aria-label={`Образ: ${item.name}`} aria-pressed={item.id === skin.id} onClick={() => { setSkin(item); preview(); saveMascotSkin(item.id) }}>
          <img src={item.src} alt="" /><span>{item.name}</span><small>{item.id === skin.id ? 'Выбран' : 'Выбрать'}</small>
        </button>)}
      </div>
    </section>
    {skin.emotions && <section className="card mascot-emotions">
      <h2>Эмоции</h2>
      <div className="mascot-emotion-options" role="group" aria-label="Предпросмотр эмоций">
        {MASCOT_EMOTIONS.map(item => <button key={item.id} aria-pressed={emotion === item.id} onClick={() => preview(item.id)}>{item.name}</button>)}
      </div>
      <p className="sub">На главной настроение меняется по прогрессу дня.</p>
    </section>}
    <section className="card avatar-picker">
      <h2>Аватарка</h2>
      <div className="avatar-picker-grid" role="group" aria-label="Аватарка профиля">
        <button aria-pressed={pick === null} aria-label="Фото из Telegram" onClick={() => choose(null)}><span className="avatar-picker-photo">Фото</span><small>Telegram</small></button>
        {AVATAR_CHOICES.map(c => <button key={c.id} aria-pressed={pick === c.id} aria-label={`Аватарка: ${c.name}`} onClick={() => choose(c.id)}>
          <img src={c.src} alt="" /><small>{c.name}</small></button>)}
      </div>
    </section>
  </>
}
