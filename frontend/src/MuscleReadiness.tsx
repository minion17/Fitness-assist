// Which muscles are still recovering after the last workouts (48–72 h), and whether the next workout hits them.
import { useEffect, useState } from 'react'
import MuscleMap from './MuscleMap'
import { MUSCLES, type Muscle } from './muscles'
import { api } from './telegram'

type State = Record<string, { ready: number; hours_left: number; sets: number }>

export default function MuscleReadiness({ upcoming = [] }: { upcoming?: string[] }) {
  const [muscles, setMuscles] = useState<State | null>(null)
  useEffect(() => { api<{ muscles: State }>('/api/muscles/readiness').then((r) => setMuscles(r?.muscles ?? {})).catch(() => setMuscles(null)) }, [])
  if (!muscles) return null
  const tired = Object.entries(muscles)
  const name = (m: string) => (MUSCLES[m as Muscle] ?? m).toLowerCase()
  const clash = tired.filter(([m, s]) => upcoming.includes(m) && s.ready < 0.75)
  return (
    <section className="card muscle-week" aria-label="Готовность мышц">
      <div className="card-head"><h2>Готовность мышц</h2><span className="sub">по последним тренировкам</span></div>
      {tired.length ? <>
        <MuscleMap heat={Object.fromEntries(tired.map(([m, s]) => [m, 1 - s.ready]))} compact />
        <ul className="readiness-list">{tired.map(([m, s]) => <li key={m}>
          <span>{MUSCLES[m as Muscle] ?? m}</span>
          <span className="sub">{Math.round(s.ready * 100)}% · готова через {s.hours_left} ч</span></li>)}</ul>
        {clash.length > 0
          ? <p className="readiness-warn">В следующей тренировке {clash.map(([m]) => name(m)).join(', ')} — ещё не восстановились. Начни с лёгкого веса или поменяй день.</p>
          : <p className="sub">Остальные мышцы отдохнули — можно нагружать.</p>}
      </> : <p className="sub">Все мышцы отдохнули — можно нагружать любые.</p>}
    </section>
  )
}
