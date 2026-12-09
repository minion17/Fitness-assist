import { useEffect, useRef, useState } from 'react'
import { useBack } from './back'
import { MASCOT_SKINS, MASCOT_EMOTIONS, readMascotSkin, saveMascotSkin, mascotImage, type MascotEmotion } from './mascotSkins'

export function Mascot({ progress = 0, skin = readMascotSkin(), emotion, onTap }: {
  progress?: number; skin?: typeof MASCOT_SKINS[number]; emotion?: MascotEmotion; onTap?: () => void
}) {
  const [pulse, setPulse] = useState(0)
  const [reacting, setReacting] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])
  const tap = () => {
    setPulse(v => v + 1)
    setReacting(true)
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => setReacting(false), 850)
    onTap?.()
  }
  return <button className={`day-mascot ${progress >= 80 ? 'is-celebrating' : progress >= 40 ? 'is-active' : 'is-starting'}`}
    aria-label={skin.emotions ? 'Персонаж SETLY: подмигнуть' : 'Персонаж SETLY: подсветить'} onClick={tap}>
    {pulse > 0 && <span key={pulse} className="mascot-tap-glow" aria-hidden="true" />}
    <span className="mascot-art"><span className="mascot-figure">
      <img src={mascotImage(skin, reacting ? 'encouraging' : emotion)} alt="Персонаж SETLY" width={1254} height={1254} fetchPriority="high" />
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
      <p className="sub">{skin.emotions ? 'Нажми — подмигну' : 'Нажми — засвечусь'}</p>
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
