// Small SVG charts in the app's style: one series each (title names it, no legend), tap a mark to read its value.
import { useId, useState } from 'react'

const W = 340
const shortDate = (iso: string) => new Date(iso + 'T12:00').toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }).replace('.', '')

export function BarChart({ data, color, goal, unit, height = 140 }: {
  data: { date: string; value: number; label?: string; empty?: boolean }[]; color: string; goal?: number; unit: string; height?: number
}) {
  const [sel, setSel] = useState<number | null>(null)
  const max = Math.max(goal ?? 0, ...data.map((d) => d.value), 1) * 1.08
  const gap = data.length > 40 ? 1 : 2
  const bw = (W - gap * (data.length - 1)) / data.length
  const y = (v: number) => height - (v / max) * height
  const shown = sel !== null && sel < data.length ? sel : data.length - 1
  return (
    <figure className="chart">
      <figcaption className="chart-read">
        <b>{data[shown] && !data[shown].empty ? Math.round(data[shown].value).toLocaleString('ru-RU') : '—'}</b> {unit}
        <span>{data[shown] && (data[shown].label ?? shortDate(data[shown].date))}</span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${height + 18}`} role="img" aria-label={`График, ${unit}`} onMouseLeave={() => setSel(null)}>
        {data.map((d, i) => {
          const h = Math.max(d.value > 0 ? 3 : 0, height - y(d.value))
          const x = i * (bw + gap)
          return (
            <g key={d.date} onClick={() => setSel(i)} onMouseEnter={() => setSel(i)}>
              <rect x={x} y={0} width={bw + gap} height={height} fill="transparent" />
              {h > 0 && <path className="chart-bar" style={{ animationDelay: `${Math.min(i, 30) * 14}ms` }} d={roundedTop(x, height - h, bw, h, Math.min(4, bw / 2))} fill={color} opacity={sel === null || sel === i ? 1 : 0.45} />}
            </g>
          )
        })}
        {goal ? (
          <g>
            <line x1={0} x2={W} y1={y(goal)} y2={y(goal)} stroke="var(--muted)" strokeDasharray="4 4" strokeWidth={1} />
            <text x={W} y={y(goal) - 4} textAnchor="end" fontSize="10" fill="var(--muted)">норма</text>
          </g>
        ) : null}
        <text x={0} y={height + 14} fontSize="10" fill="var(--muted)">{data[0] && (data[0].label ?? shortDate(data[0].date))}</text>
        <text x={W} y={height + 14} fontSize="10" fill="var(--muted)" textAnchor="end">{data.length > 0 && (data[data.length - 1].label ?? shortDate(data[data.length - 1].date))}</text>
      </svg>
    </figure>
  )
}

/** A smooth line through the points (monotone cubic: it never overshoots, so a weight dip stays a dip). */
function smooth(pts: [number, number][]) {
  if (pts.length < 3) return pts.map(([a, b], i) => `${i ? 'L' : 'M'}${a.toFixed(1)},${b.toFixed(1)}`).join(' ')
  const n = pts.length, dx: number[] = [], m: number[] = [], t: number[] = []
  for (let i = 0; i < n - 1; i++) { dx[i] = pts[i + 1][0] - pts[i][0] || 1e-6; m[i] = (pts[i + 1][1] - pts[i][1]) / dx[i] }
  t[0] = m[0]; t[n - 1] = m[n - 2]
  for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) { t[i] = 0; t[i + 1] = 0; continue }
    const a = t[i] / m[i], b = t[i + 1] / m[i], h = Math.hypot(a, b)
    if (h > 3) { t[i] = (3 * a / h) * m[i]; t[i + 1] = (3 * b / h) * m[i] }
  }
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`
  for (let i = 0; i < n - 1; i++) {
    const w = dx[i] / 3
    d += ` C${(pts[i][0] + w).toFixed(1)},${(pts[i][1] + t[i] * w).toFixed(1)} ${(pts[i + 1][0] - w).toFixed(1)},${(pts[i + 1][1] - t[i + 1] * w).toFixed(1)} ${pts[i + 1][0].toFixed(1)},${pts[i + 1][1].toFixed(1)}`
  }
  return d
}

function roundedTop(x: number, y: number, w: number, h: number, r: number) {
  r = Math.min(r, h)
  return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`
}

export function LineChart({ points, color, unit, height = 140, digits = 1, goal }: {
  points: { date: string; value: number }[]; color: string; unit: string; height?: number; digits?: number
  goal?: number | null // a dashed target line («цель»), kept inside the scale
}) {
  const [sel, setSel] = useState<number | null>(null)
  const fade = useId()
  if (points.length === 0) return null
  const vals = points.map((p) => p.value)
  let lo = Math.min(...vals, goal ?? Infinity), hi = Math.max(...vals, goal ?? -Infinity)
  const pad = Math.max((hi - lo) * 0.15, 1)
  lo -= pad
  hi += pad
  const t0 = Date.parse(points[0].date), t1 = Date.parse(points[points.length - 1].date)
  const x = (iso: string) => (t1 === t0 ? W / 2 : 8 + ((Date.parse(iso) - t0) / (t1 - t0)) * (W - 16))
  const y = (v: number) => 8 + (1 - (v - lo) / (hi - lo)) * (height - 16)
  const xy = points.map((p): [number, number] => [x(p.date), y(p.value)])
  const path = smooth(xy)
  const area = `${path} L${xy[xy.length - 1][0].toFixed(1)},${height} L${xy[0][0].toFixed(1)},${height} Z`
  const shown = sel ?? points.length - 1
  const fmt = (v: number) => v.toLocaleString('ru-RU', { maximumFractionDigits: digits })
  return (
    <figure className="chart">
      <figcaption className="chart-read">
        <b>{fmt(points[shown].value)}</b> {unit}<span>{shortDate(points[shown].date)}</span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${height + 18}`} role="img" aria-label={`График, ${unit}`} onMouseLeave={() => setSel(null)}>
        {[0.25, 0.5, 0.75].map((f) => <line key={f} x1={0} x2={W} y1={height * f} y2={height * f} stroke="var(--line)" strokeWidth={1} />)}
        {goal ? (
          <g>
            <line x1={0} x2={W} y1={y(goal)} y2={y(goal)} stroke="var(--muted)" strokeDasharray="4 4" strokeWidth={1} />
            <text x={W} y={y(goal) - 4} textAnchor="end" fontSize="10" fill="var(--muted)">цель {fmt(goal)}</text>
          </g>
        ) : null}
        <defs>
          <linearGradient id={fade} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor={color} stopOpacity=".28" /><stop offset="1" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        {points.length > 1 && <path className="chart-area" d={area} fill={`url(#${fade})`} />}
        <path className="chart-line" pathLength={1} d={path} fill="none" stroke={color} strokeWidth={2.2} strokeLinejoin="round" strokeLinecap="round" />
        {sel !== null && <line x1={x(points[shown].date)} x2={x(points[shown].date)} y1={0} y2={height} stroke={color} strokeOpacity=".35" strokeDasharray="3 4" />}
        {points.map((p, i) => (
          <g key={p.date} onClick={() => setSel(i)} onMouseEnter={() => setSel(i)}>
            <circle cx={x(p.date)} cy={y(p.value)} r={14} fill="transparent" />
            <circle cx={x(p.date)} cy={y(p.value)} r={i === shown ? 5 : 3.5} fill={color} stroke="var(--card)" strokeWidth={2} />
          </g>
        ))}
        <text x={0} y={height + 14} fontSize="10" fill="var(--muted)">{shortDate(points[0].date)}</text>
        <text x={W} y={height + 14} fontSize="10" fill="var(--muted)" textAnchor="end">{shortDate(points[points.length - 1].date)}</text>
      </svg>
    </figure>
  )
}
