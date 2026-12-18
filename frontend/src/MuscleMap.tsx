// Body map, front and back: main muscles bright, helpers pale; a tap on a zone picks that muscle (the library filter).
import { useId } from 'react'
import { figure } from './bodyShape'
import { MUSCLES, ZONES, type Muscle } from './muscles'

const BASE = figure('male', 0.15, 0.55)

export default function MuscleMap({ primary = [], secondary = [], heat, onPick, compact = false, mini = false, enhanced = false }: {
  primary?: string[]
  secondary?: string[]
  heat?: Partial<Record<string, number>> // 0..1 per muscle: the week's load
  onPick?: (m: Muscle) => void
  compact?: boolean
  mini?: boolean // the small card figure: only the worked muscles, accent colour, labels outside the picture
  enhanced?: boolean
}) {
  const id = useId()
  const fill = (m: Muscle) => {
    if (heat) {
      const v = heat[m] ?? 0
      return v > 0 ? (v < 0.4 ? '#4cc78a' : v < 0.8 ? '#e4b94d' : '#ed6354') : undefined
    }
    return primary.includes(m) ? (mini ? 'var(--accent)' : '#ed6354') : secondary.includes(m) ? (mini ? 'color-mix(in srgb, var(--accent) 45%, transparent)' : '#e4b94d') : undefined
  }
  const label = heat ? 'Нагрузка на мышцы за неделю'
    : `Мышцы: ${[...primary, ...secondary].map((m) => MUSCLES[m as Muscle] ?? m).join(', ') || 'не указаны'}`
  const view = (side: 'front' | 'back') => (
    <svg viewBox="0 0 200 400" className="muscle-view" aria-hidden={!onPick}>
      {enhanced&&<defs><linearGradient id={`${id}-${side}-body`} x1="0" x2="1"><stop offset="0" stopColor="var(--muted)" stopOpacity=".3"/><stop offset=".5" stopColor="var(--muted)" stopOpacity=".65"/><stop offset="1" stopColor="var(--muted)" stopOpacity=".3"/></linearGradient><linearGradient id={`${id}-${side}-muscle`} x1="0" x2="1" y1="0" y2="1"><stop stopColor="var(--accent-text)"/><stop offset="1" stopColor="var(--accent)"/></linearGradient></defs>}
      <g className="muscle-base" style={enhanced?{fill:`url(#${id}-${side}-body)`}:undefined}>
        {BASE.arms.map((d) => <path key={d} d={d} />)}
        {BASE.legs.map((d) => <path key={d} d={d} />)}
        <path d={BASE.body} />
        <ellipse {...BASE.head} />
      </g>
      {(Object.entries(ZONES[side]) as [Muscle, string[]][]).map(([m, paths]) => (
        <g key={m} className={`muscle-zone${onPick ? ' pick' : ''}${fill(m) ? ' on' : ''}`} style={{ fill: enhanced&&fill(m)?`url(#${id}-${side}-muscle)`:fill(m) }}
          onClick={onPick ? () => onPick(m) : undefined} role={onPick ? 'button' : undefined} aria-label={onPick ? MUSCLES[m] : undefined}>
          {paths.map((d) => <path key={d} d={d} />)}
        </g>
      ))}
      {!mini && <text x="100" y="398" textAnchor="middle" className="muscle-side">{side === 'front' ? 'спереди' : 'сзади'}</text>}
    </svg>
  )
  return (
    <div className={mini ? 'muscle-map-wrap compact mini' : compact ? 'muscle-map-wrap compact' : 'muscle-map-wrap'}>
      <div className={mini ? 'muscle-map compact mini' : compact ? 'muscle-map compact' : 'muscle-map'} role={onPick ? 'group' : 'img'} aria-label={label} id={id}>
        {view('front')}{view('back')}
      </div>
      {mini && <div className="muscle-sides"><span>спереди</span><span>сзади</span></div>}
      {heat && <div className="muscle-scale" aria-label="Относительное количество подходов за неделю">
        <div className="muscle-scale-bar"><i /><i /><i /></div>
        <div className="muscle-scale-labels"><span>Меньше</span><span>Больше</span></div>
      </div>}
      {!heat && !onPick && <div className="muscle-key"><span><i className="muscle-dot main" />Основные</span>{secondary.length > 0 && <span><i className="muscle-dot assist" />Дополнительные</span>}</div>}
    </div>
  )
}
