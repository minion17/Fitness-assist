// «Уровень силы»: the main barbell lifts against strength standards for the same sex and bodyweight (see
// backend/core/strength.py). Shown in Progress → Тренировки once one of them has been done.
import { useEffect, useState } from 'react'
import { api } from './telegram'

type Lift = { lift: string; title: string; one_rm: number; label: string; level: number; percentile: number; next: { label: string; kg: number } | null }

export default function StrengthLevels() {
  const [lifts, setLifts] = useState<Lift[]>([])
  useEffect(() => { api<Lift[]>('/api/strength').then(r => setLifts(Array.isArray(r) ? r : [])).catch(() => {}) }, [])
  if (!lifts.length) return null
  return <section className="card strength-levels">
    <h2>Уровень силы</h2>
    {lifts.map(l => <div className="strength-row" key={l.lift}>
      <div className="strength-head"><b>{l.title}</b><span className={`strength-badge lvl-${l.level}`}>{l.label}</span></div>
      <div className="strength-scale" role="img" aria-label={`${l.title}: сильнее примерно ${l.percentile}% атлетов`}>
        <i style={{ width: `${l.percentile}%` }} />
      </div>
      <small className="sub">1ПМ ≈ {l.one_rm.toLocaleString('ru-RU')} кг · сильнее ~{l.percentile}% атлетов твоего пола и веса
        {l.next ? ` · до уровня «${l.next.label}» ${l.next.kg} кг (+${Math.max(1, Math.round(l.next.kg - l.one_rm))})` : ' · это уровень элиты 🏆'}</small>
    </div>)}
    <p className="sub strength-note">1ПМ — расчётный, по лучшему подходу до 10 повторов за полгода. Нормативы StrengthLog по журналам 24 тыс. атлетов.</p>
  </section>
}
