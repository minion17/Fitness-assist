// Body map, front and back: main muscles bright, helpers pale; a tap on a zone picks that muscle (the library filter).
import { useContext, useId } from 'react'
import { BodySex } from './bodyShape'
import { FIGURE, type Side } from './muscleFigure'
import { MUSCLES, type Muscle } from './muscles'
import './MuscleMap.css'

export default function MuscleMap({ primary = [], secondary = [], heat, heatLabel, onPick, compact = false, mini = false, showSides = true }: {
  primary?: string[]
  secondary?: string[]
  heatLabel?: string // custom meaning for non-weekly heat maps
  heat?: Partial<Record<string, number>> // 0..1 per muscle: the week's load
  onPick?: (m: Muscle) => void
  compact?: boolean
  showSides?: boolean
  mini?: boolean // the small card figure: accent colour
}) {
  const id = useId()
  const figure = FIGURE[useContext(BodySex)]
  const fill = (m: Muscle) => {
    if (heat) {
      const v = heat[m] ?? 0
      return v > 0 ? (v < 0.4 ? '#4cc78a' : v < 0.8 ? '#e4b94d' : '#ed6354') : undefined
    }
    return primary.includes(m) ? (mini ? 'var(--accent)' : '#ed6354') : secondary.includes(m) ? (mini ? 'color-mix(in srgb, var(--accent) 42%, var(--card))' : '#e4b94d') : undefined
  }
  const label = heat ? heatLabel ?? 'Нагрузка на мышцы за неделю'
    : `Мышцы: ${[...primary, ...secondary].map((m) => MUSCLES[m as Muscle] ?? m).join(', ') || 'не указаны'}`
  const view = (side: Side) => (
    <svg viewBox={figure[side].box} className="muscle-view" aria-hidden={!onPick}>
      <g className="muscle-base">{[figure[side].outline, ...figure[side].head].map((d) => <path key={d} d={d} />)}</g>
      <g className="muscle-rest">{figure[side].rest.map((d) => <path key={d} d={d} />)}</g>
      {(Object.entries(figure[side].zones) as [Muscle, string[]][]).map(([m, paths]) => (
        <g key={m} className={`muscle-zone${onPick ? ' pick' : ''}${fill(m) ? ' on' : ''}`} style={{ fill: fill(m) }}
          onClick={onPick ? () => onPick(m) : undefined} role={onPick ? 'button' : undefined} aria-label={onPick ? MUSCLES[m] : undefined}>
          {paths.map((d) => <path key={d} d={d} />)}
        </g>
      ))}
    </svg>
  )
  return (
    <div className={mini ? 'muscle-map-wrap compact mini' : compact ? 'muscle-map-wrap compact' : 'muscle-map-wrap'}>
      <div className={mini ? 'muscle-map compact mini' : compact ? 'muscle-map compact' : 'muscle-map'} role={onPick ? 'group' : 'img'} aria-label={label} id={id}>
        {view('front')}{view('back')}
      </div>
      {showSides && <div className="muscle-sides"><span>спереди</span><span>сзади</span></div>}
      {heat && <div className="muscle-scale" aria-label={heatLabel ?? "Относительное количество подходов за неделю"}>
        <div className="muscle-scale-bar"><i /><i /><i /></div>
        <div className="muscle-scale-labels"><span>Меньше</span><span>Больше</span></div>
      </div>}
      {!heat && !onPick && <div className="muscle-key"><span><i className="muscle-dot main" />Основные</span>{secondary.length > 0 && <span><i className="muscle-dot assist" />Дополнительные</span>}</div>}
    </div>
  )
}
