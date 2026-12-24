import { nutritionPercent } from './nutritionProgress'
import { useState } from 'react'
import type { WeekDay } from './Home'

const WEEKDAY = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб']
const fmt = (n: number) => Math.round(n).toLocaleString('ru-RU')
const liters = (ml: number) => (ml / 1000).toLocaleString('ru-RU', { maximumFractionDigits: 2 })

export function MiniRing({ frac, today }: { frac: number; today: boolean }) {
  const r = 13
  const c = 2 * Math.PI * r
  return (
    <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true">
      <circle cx="17" cy="17" r={r} fill="none" stroke="var(--ring-track)" strokeWidth="5" />
      {frac > 0 && <circle cx="17" cy="17" r={r} fill="none" stroke={today ? 'var(--accent)' : 'color-mix(in srgb, var(--accent) 70%, transparent)'}
        strokeWidth="5" strokeLinecap="round" strokeDasharray={`${c * Math.min(1, frac)} ${c}`} transform="rotate(-90 17 17)" />}
    </svg>
  )
}

const cap = (t: string) => t[0].toUpperCase() + t.slice(1)

export default function WeekCard({ week, goal, norm, onRecap }: { week: WeekDay[]; goal: number; norm: number; onRecap?: () => void }) {
  const empty = week.every((w) => !w.kcal)
  const [picked, setPicked] = useState<number | null>(null)
  const d = picked === null ? null : week[picked]
  return (
    <section className="card week-card" onClick={(event) => { if (onRecap && !(event.target as HTMLElement).closest('button')) onRecap() }}>
      {onRecap ? <button className="week-recap-trigger" onClick={onRecap} aria-label="Открыть итоги недели">
        <h2>Неделя</h2><span className="sub">{empty ? 'пока без записей' : `${norm} из 7 дней в норме`}</span><span aria-hidden="true">›</span>
      </button> : <div className="card-head"><h2>Неделя</h2><span className="sub">{empty ? 'пока без записей' : `${norm} из 7 дней в норме`}</span></div>}
      <div className="week">
        {week.map((w, i) => {
          const target = w.goal ?? goal
          const percent = nutritionPercent(w.kcal, target)
          const label = percent === null ? '—' : percent + '%'
          return (
          <button key={w.date} className={`week-day${i === 6 ? ' today' : ''}${(picked ?? 6) === i ? ' picked' : ''}`} aria-pressed={picked === i}
            aria-label={`${new Date(w.date + 'T12:00').toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' })}: ${label} от нормы`}
            onClick={() => setPicked(picked === i ? null : i)}>
            <MiniRing frac={target > 0 ? w.kcal / target : 0} today={i === 6} />
            <span>{WEEKDAY[new Date(w.date + 'T12:00').getDay()]}</span>
            <span className="week-kcal">{label}</span>
          </button>
          )
        })}
      </div>
      {d && (
        <p className="week-detail" role="status">
          <b>{cap(new Date(d.date + 'T12:00').toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' }))}</b>
          {': '}{fmt(d.kcal)} ккал, вода {liters(d.water_ml)} л{d.workouts ? `, тренировок: ${d.workouts}` : ''}
        </p>
      )}
    </section>
  )
}

