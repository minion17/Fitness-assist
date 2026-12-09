import { useId, useState } from 'react'
import { useBack } from './back'

import { MASCOT_SKINS, readMascotSkin, saveMascotSkin } from './mascotSkins'

export function Mascot({ progress = 0, skin = readMascotSkin(), onTap }: { progress?: number; skin?: typeof MASCOT_SKINS[number]; onTap?: () => void }) {
  const [mascotPulse, setMascotPulse] = useState(0)
  const mascotEyeId = useId()
  return (
<button className={`day-mascot ${progress >= 80 ? 'is-celebrating' : progress >= 40 ? 'is-active' : 'is-starting'}`} aria-label="Персонаж SETLY: подмигнуть" onClick={() => { setMascotPulse(v => v + 1); onTap?.() }}>
          {mascotPulse > 0 && <span key={mascotPulse} className="mascot-tap-glow" aria-hidden="true" />}
          <span className="mascot-art"><span className="mascot-figure">
            <img src={skin.src} alt="Персонаж SETLY" width={1254} height={1254} fetchPriority="high" />
            {skin.wink && mascotPulse > 0 && <svg key={mascotPulse} className="mascot-wink" viewBox="0 0 1254 1254" aria-hidden="true">
              <defs>
                <radialGradient id={`${mascotEyeId}-shade`}><stop offset="0" stopColor="#151824" /><stop offset=".7" stopColor="#161823" /><stop offset="1" stopColor="#161823" stopOpacity="0" /></radialGradient>
                <filter id={`${mascotEyeId}-glow`} x="-35%" y="-100%" width="170%" height="300%"><feGaussianBlur stdDeviation="8" /><feColorMatrix type="matrix" values="0 0 0 0 0.25 0 0 0 0 0.55 0 0 0 0 1 0 0 0 .8 0" /><feMerge><feMergeNode /><feMergeNode in="SourceGraphic" /></feMerge></filter>
              </defs>
              <ellipse cx="750" cy="620" rx="119" ry="87" fill={`url(#${mascotEyeId}-shade)`} />
              <path className="mascot-wink-eye" d="M691 631 Q748 648 808 624" fill="none" stroke="#e4fbff" strokeWidth="18" strokeLinecap="round" filter={`url(#${mascotEyeId}-glow)`} />
            </svg>}
          </span></span>
        </button>
  )
}

export default function MascotSettings({ onClose }: { onClose: () => void }) {
  useBack(onClose)
  const [skin, setSkin] = useState(readMascotSkin)
  return <>
    <div className="card-head"><h1>Маскот</h1><button className="link" onClick={onClose}>← Профиль</button></div>
    <section className="card mascot-settings-preview" aria-label="Предпросмотр маскота">
      <Mascot skin={skin} />
      <h2>{skin.name}</h2>
      <p className="sub">Нажми — подмигну</p>
    </section>
    <section className="card mascot-skins">
      <h2>Образы</h2>
      <div className="mascot-skins-grid" role="group" aria-label="Образ маскота">
        {MASCOT_SKINS.map(item => <button key={item.id} className="mascot-skin" aria-label={`Образ: ${item.name}`} aria-pressed={item.id === skin.id} onClick={() => { setSkin(item); saveMascotSkin(item.id) }}>
          <img src={item.src} alt="" /><span>{item.name}</span><small>{item.id === skin.id ? 'Выбран' : 'Выбрать'}</small>
        </button>)}
      </div>
    </section>
  </>
}
