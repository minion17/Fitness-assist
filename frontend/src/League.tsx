// Weekly league: 20 people of one tier by XP this week; top 5 go up, bottom 5 go down.
import { useEffect, useState } from 'react'
import { api } from './telegram'
import { Icon } from './icons'
import { nameStyle } from './nameStyle'
import './socialPoster.css'

type Board = {
  tier: number; tier_name: string; next_tier: string | null; ends_at: string; promote: number; demote: number
  members: { rank: number; name: string; xp: number; me: boolean; style?: string | null }[]
}
const TIER_COLORS = ['#d58e61', '#bbcbdc', '#ecbf67', '#66d5db', '#a8adff']

function left(iso: string): string {
  const ms = new Date(iso).getTime() - Date.now()
  const d = Math.floor(ms / 864e5), h = Math.floor((ms % 864e5) / 36e5)
  return ms <= 0 ? 'подводим итоги' : d > 0 ? `ещё ${d} д ${h} ч` : `ещё ${h} ч`
}

export default function League() {
  const [b, setB] = useState<Board | null>(null)
  const [error, setError] = useState('')
  useEffect(() => { api<Board>('/api/league').then(setB).catch(() => setError('Нет связи. Лигу покажем, как только вернётся интернет')) }, [])
  if (error) return <p className="error">{error}</p>
  if (!b) return <p className="sub">Загружаем лигу…</p>
  const n = b.members.length
  const me = b.members.find(m => m.me)
  return (
    <section className="social-stack league" aria-label="Лига недели">
      <header className="social-hero league-hero">
        <div className="social-hero-copy"><span className="social-kicker">НЕДЕЛЬНАЯ ЛИГА</span>
          <h2>{b.tier_name}</h2><span className="social-time"><Icon name="clock" size={15}/>{left(b.ends_at)}</span>
        </div>
        <div className="social-league-emblem" style={{color:TIER_COLORS[b.tier] ?? 'var(--accent-text)'}} aria-hidden="true"><Icon name="trophy" size={74}/></div>
      </header>
      {me && <div className="social-panel social-metrics league-metrics">
        <div><small>Моё место</small><strong>{me.rank}<small> / {n}</small></strong></div>
        <div><small>XP за неделю</small><strong>{me.xp.toLocaleString('ru-RU')}</strong></div>
      </div>}
      <section className="social-section" aria-label="Рейтинг лиги">
        <div className="social-heading"><h2>Рейтинг <em>лиги</em></h2><span className="sub">XP за неделю</span></div>
        {n === 1 && <p className="sub">В группе пока только ты. Соперники появятся, когда зайдут другие.</p>}
        {(b.promote > 0 || b.demote > 0) && <div className="social-zones">
          {b.promote > 0 && <span className="zone-up">↑ Зона повышения</span>}
          {b.demote > 0 && <span className="zone-down">↓ Зона понижения</span>}
        </div>}
        <ol className="league-list">
          {b.members.map((m) => {
            const up = m.rank <= b.promote, down = b.demote > 0 && m.rank > n - b.demote
            return <li key={m.rank} className={[m.me ? 'me' : '', up ? 'up' : '', down ? 'down' : ''].join(' ')}>
              <span className="league-rank">{m.rank}.<small className={up ? 'zone-up' : 'zone-down'} aria-label={up ? 'Повышение' : down ? 'Понижение' : undefined}>{up ? '↑' : down ? '↓' : ''}</small></span>
              <span className="league-name"><span className={nameStyle(m.style)}>{m.me ? 'Ты' : m.name}</span></span>
              <span className="league-xp">{m.xp.toLocaleString('ru-RU')} <small>XP</small></span>
            </li>
          })}
        </ol>
        <details className="social-rules"><summary>Как работает лига</summary>
          <p>{b.promote ? `Первые ${b.promote} поднимутся в «${b.next_tier}»` : 'Высшая лига. Удержись'}{b.demote ? `, последние ${b.demote} опустятся.` : '.'} XP дают еда, вода, тренировки, задания.</p>
        </details>
      </section>
    </section>
  )
}
