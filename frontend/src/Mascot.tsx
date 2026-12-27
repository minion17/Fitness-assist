import { useEffect, useState } from 'react'
import { useBack } from './back'
import { MASCOT_SKINS, MASCOT_EMOTIONS, AVATAR_CHOICES, readAvatarPick, saveAvatarPick, readMascotSkin, saveMascotSkin, mascotImage, mascotLoop, nexFile, type MascotEmotion } from './mascotSkins'

const HELLO_MS = 2600 // one wave
// Browser-gated motion only; preserve the exact existing artwork.
const saveData = () => Boolean((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData)
const useStillWhenHidden = () => {
  const [still, setStill] = useState(() => document.visibilityState === 'hidden' || saveData())
  useEffect(() => {
    const update = () => setStill(document.visibilityState === 'hidden' || saveData())
    const connection = (navigator as Navigator & { connection?: EventTarget }).connection
    document.addEventListener('visibilitychange', update); connection?.addEventListener?.('change', update)
    return () => { document.removeEventListener('visibilitychange', update); connection?.removeEventListener?.('change', update) }
  }, [])
  return still
}

/** Asleep he moves so slowly that the frames of a picture show: here the screen itself moves the layers, at its own rate. */
function SleepingNex({ skin, still, onError }: { skin: typeof MASCOT_SKINS[number]; still: string; onError: () => void }) {
  const [ready, setReady] = useState(0)
  const layer = (src: string, className: string) => <img key={src + className} src={nexFile(src)} className={className} alt="" onLoad={() => setReady(n => n + 1)} onError={onError} />
  return <span className="nex-nap" role="img" aria-label="Некс" style={ready < 6 ? { backgroundImage: `url(${still})` } : undefined} data-ready={ready >= 6 || undefined}>
    {layer('nap-pillow', '')}
    <span className="nex-nap-breath">{layer(`${skin.dir}/nap-body`, '')}{layer(`${skin.dir}/nap-crest`, 'nex-nap-crest')}</span>
    {[1, 2, 3].map(n => layer('nap-z', `nex-nap-z nex-nap-z${n}`))}
  </span>
}

export function Mascot({ progress = 0, skin = readMascotSkin(), emotion, decorative, action }: {
  progress?: number; skin?: typeof MASCOT_SKINS[number]; emotion?: MascotEmotion; decorative?: boolean
  action?: { label: string; onClick: () => void }
}) {
  const [taps, setTaps] = useState(0)
  const [hello, setHello] = useState(false)
  const [loaded, setLoaded] = useState('')
  const [failedLoop, setFailedLoop] = useState('')
  const preferStill = useStillWhenHidden()
  useEffect(() => {
    const retry = () => setFailedLoop('')
    window.addEventListener('online', retry)
    return () => window.removeEventListener('online', retry)
  }, [])
  useEffect(() => {
    if (!hello) return
    const t = setTimeout(() => setHello(false), HELLO_MS)
    return () => clearTimeout(t)
  }, [hello, taps])
  const sleeping = emotion === 'rest'
  const mood = hello && !sleeping ? 'happy' : emotion
  const loop = sleeping && skin.id !== 'athlete' ? 'nap' : mascotLoop(skin, mood)
  const still = mascotImage(skin, mood)
  const src = preferStill || failedLoop === loop ? still : loop
  const tap = () => { if (sleeping) return; setTaps(v => v + 1); setHello(true) }
  const Tag = decorative ? 'span' : 'button'
  const controls = decorative ? { 'aria-hidden': true } : { 'aria-label': action?.label ?? 'Некс: помахать', onClick: action?.onClick ?? tap }
  return <Tag {...controls} data-emotion={mood ?? 'idle'} className={`day-mascot ${progress >= 80 ? 'is-celebrating' : progress >= 40 ? 'is-active' : 'is-starting'}`}>
    {taps > 0 && <span key={taps} className="mascot-tap-glow" aria-hidden="true" />}
    <span className="mascot-art"><picture key={taps} className="mascot-figure">
      <source media="(prefers-reduced-motion: reduce)" srcSet={still} />
      {/* the light picture stands in while the loop loads */}
      {src === 'nap' ? <SleepingNex skin={skin} still={still} onError={() => setFailedLoop(loop)} /> : <img src={src} onLoad={() => setLoaded(src)} onError={() => { if (src === loop) setFailedLoop(loop) }} alt="Некс" width={448} height={448} style={loaded === src ? undefined : { backgroundImage: `url(${still})` }} />}
    </picture></span>
  </Tag>
}

export default function MascotSettings({ onClose }: { onClose: () => void }) {
  useBack(onClose)
  const [skin, setSkin] = useState(readMascotSkin)
  const [emotion, setEmotion] = useState<MascotEmotion | undefined>()
  const [pick, setPick] = useState(readAvatarPick)
  const choose = (id: string | null) => { saveAvatarPick(id); setPick(id) }
  return <>
    <div className="card-head"><h1>NEX</h1><button className="link" onClick={onClose}>← Настройки</button></div>
    <section className="card mascot-settings-preview" aria-label="Предпросмотр маскота">
      <Mascot skin={skin} emotion={emotion} />
      <h2>{skin.name}</h2>
      {skin.id === 'athlete' && <div className="mascot-emotion-options athlete-scenes">
        {(['happy', 'workout-done', 'celebrate'] as const).map((scene, i) =>
          <button key={scene} onClick={() => setEmotion(scene)}>{['Приветствие', 'Гантели', 'Кубок'][i]}</button>)}
      </div>}
      <p className="sub">Нажми — помашу</p>
    </section>
    <section className="card mascot-skins">
      <h2>Образы</h2>
      <div className="mascot-skins-grid" role="group" aria-label="Образ маскота">
        {MASCOT_SKINS.map(item => <button key={item.id} className="mascot-skin" aria-label={`Образ: ${item.name}`} aria-pressed={item.id === skin.id} onClick={() => { setSkin(item); saveMascotSkin(item.id) }}>
          <img src={item.src} alt="" /><span>{item.name}</span><small>{item.id === skin.id ? 'Выбран' : 'Выбрать'}</small>
        </button>)}
      </div>
    </section>
    <section className="card mascot-emotions">
      <h2>Эмоции</h2>
      <div className="mascot-emotion-options" role="group" aria-label="Предпросмотр эмоций">
        {MASCOT_EMOTIONS.map(item => <button key={item.id} aria-pressed={emotion === item.id} onClick={() => setEmotion(item.id)}>{item.name}</button>)}
      </div>
      <p className="sub">На главной настроение меняется по прогрессу дня.</p>
    </section>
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
