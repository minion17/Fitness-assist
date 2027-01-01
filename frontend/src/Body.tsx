import { Chevron } from './ui'
import { forecast, forecastText } from './pace'
import { useState } from 'react'
import { latestValues, MEASURES, weightTrend, type MeasureKey, type Measurement } from './types'
import { Sheet } from './ui'
import { Icon } from './icons'

const ru = (n: number) => n.toLocaleString('ru-RU', { maximumFractionDigits: 1 }) // 70,2, not 70.2

const dateRu = (iso: string) => new Date(iso + 'T00:00').toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })
const LIMITS: Record<MeasureKey, [number, number]> = {
  weight_kg: [30, 300], waist_cm: [30, 250], chest_cm: [40, 250], hips_cm: [40, 250], body_fat_pct: [2, 70],
}

export type MeasurementInput = Partial<Record<MeasureKey, number | null>>

function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return null
  const w = 300, h = 60, min = Math.min(...values), max = Math.max(...values), span = max - min || 1
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * w},${h - 4 - ((v - min) / span) * (h - 8)}`).join(' ')
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" height={h} preserveAspectRatio="none" role="img"
      aria-label={`График веса: от ${values[0]} до ${values[values.length - 1]} кг`}>
      <polyline points={pts} fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

export default function Body({ measurements, canEdit, onSave, onDelete, hideWeight = false }: {
  measurements: Measurement[]
  hideWeight?: boolean // the Progress screen draws the weight chart itself
  canEdit: boolean
  onSave: (m: MeasurementInput) => Promise<void>
  onDelete: (id: number) => Promise<void>
}) {
  const [adding, setAdding] = useState(false)
  const [confirm, setConfirm] = useState<number | null>(null)
  const [historyLimit, setHistoryLimit] = useState(10)
  const trend = weightTrend(measurements)
  const latest = latestValues(measurements)
  const weights = measurements.filter((m) => m.weight_kg !== null).slice(0, 30).reverse().map((m) => m.weight_kg!)

  return (
    <>
      {!hideWeight && <section className="card">
        <div className="card-head">
          <h2>Вес</h2>
          {trend?.delta != null && <span className={trend.delta <= 0 ? 'sub pos' : 'sub'}>{trend.delta > 0 ? '+' : ''}{trend.delta} кг за 30 дней</span>}
        </div>
        {trend ? <div className="stat">{trend.latest}<small>кг</small></div> : <span className="sub">Пока нет замеров</span>}
        <Sparkline values={weights} />
      </section>}

      <section className="card body-measures">
        <div className="card-head"><h2>Параметры тела</h2><Icon name="scale" size={22}/></div>
        <div className="body-measure-schematic" role="group" aria-label="Схема замеров тела">
          <div className="body-measure-map">
            <svg viewBox="0 0 138 228" aria-hidden="true" className="body-measure-figure">
              <g className="body-measure-grid-lines" fill="none"><path d="M12 20H126M12 65H126M12 110H126M12 155H126M12 200H126M43 10V216M69 10V216M95 10V216"/><circle cx="69" cy="96" r="51"/><path d="M16 96h106M69 12v206"/></g>
              <g className="body-measure-outline">
                <ellipse cx="69" cy="22" rx="12" ry="15"/>
                <path d="M62 36v8L45 49Q34 53 30 65L24 104 19 132Q20 139 27 136L39 104 46 79 49 101 45 128Q44 143 49 160L53 199 53 212Q54 217 62 216L68 172 69 158 71 172 77 216Q85 217 86 212L85 199 90 160Q95 143 93 128L89 101 92 79 99 104 111 136Q118 139 119 132L114 104 108 65Q104 53 93 49L76 44V36Z"/>
              </g>
              <g className="body-measure-detail" fill="none"><path d="M48 58Q69 47 90 58M46 81Q69 88 92 81M54 100Q69 105 84 100M50 127Q69 139 88 127M69 87V120M58 150 60 189M80 150 78 189"/></g>
              <g className="body-measure-guides" fill="none"><path d="M44 70H95L111 60H136"/><path d="M48 105H90L112 114H136"/><path d="M45 135H93L111 166H136"/></g>
              <g className="body-measure-dots"><circle cx="95" cy="70" r="3"/><circle cx="90" cy="105" r="3"/><circle cx="93" cy="135" r="3"/></g>
            </svg>
            <span>Схема замеров</span>
          </div>
          <div className="body-measure-values">
            {(['chest_cm','waist_cm','hips_cm'] as const).map(key => {
              const m=MEASURES.find(x=>x.key===key)!,last=latest[key]
              return <div className="body-schematic-metric" key={key}>
                <span>{m.label}</span>
                {last?<strong>{ru(last.value)}<small>{m.unit}</small></strong>:<strong className="body-metric-empty">—</strong>}
                {last&&last.on!==measurements[0]?.measured_on&&<small className="body-metric-date">{dateRu(last.on)}</small>}
              </div>
            })}
          </div>
          <div className="body-composition-metric body-schematic-metric">
            <span><Icon name="scale" size={22}/>% жира</span>
            {latest.body_fat_pct?<strong>{ru(latest.body_fat_pct.value)}<small>%</small></strong>:<strong className="body-metric-empty">—</strong>}
            {latest.body_fat_pct&&latest.body_fat_pct.on!==measurements[0]?.measured_on&&<small className="body-metric-date">{dateRu(latest.body_fat_pct.on)}</small>}
          </div>
        </div>
        {canEdit
          ? <button className="btn btn-ghost body-add-measure" onClick={() => setAdding(true)}>+ Добавить замер</button>
          : <span className="sub">Демо-режим: замеры сохраняются, только если открыть приложение из Telegram.</span>}
      </section>

      {measurements.length > 0 && (
        <section className="card body-history">
          <div className="card-head"><h2>История замеров</h2><span className="body-history-count">{measurements.length}</span></div>
          <div className="body-history-list">
            {measurements.slice(0, historyLimit).map((m) => (
              <article className="body-history-entry" role="group" aria-label={`Замер за ${dateRu(m.measured_on)}`} key={m.id}>
                <div className="body-history-head">
                  <time dateTime={m.measured_on}>{dateRu(m.measured_on)}</time>
                  {m.weight_kg != null && <span className="body-history-weight">{ru(m.weight_kg)}<small>кг</small></span>}
                  {canEdit && confirm !== m.id && <button className="icon-btn body-history-delete" aria-label={`Удалить замер за ${dateRu(m.measured_on)}`} onClick={() => setConfirm(m.id)}><Icon name="close" size={18}/></button>}
                </div>
                {MEASURES.some(x=>x.key!=='weight_kg'&&m[x.key]!=null) && <div className="body-history-metrics">
                  {MEASURES.filter(x=>x.key!=='weight_kg'&&m[x.key]!=null).map(x=><div key={x.key}><span>{x.label}</span><b>{ru(m[x.key]!)}<small>{x.unit}</small></b></div>)}
                </div>}
                {canEdit && confirm === m.id && <div className="body-history-confirm">
                  <span>Удалить этот замер?</span><button className="link" onClick={() => setConfirm(null)}>Отмена</button>
                  <button className="link danger" onClick={() => onDelete(m.id).finally(() => setConfirm(null))}>Удалить</button>
                </div>}
              </article>
            ))}
          </div>
          {measurements.length>historyLimit && <button className="link body-history-more" onClick={()=>setHistoryLimit(n=>n+10)}>Показать ещё {Math.min(10,measurements.length-historyLimit)} <Icon name="more" size={19}/></button>}
        </section>
      )}

      {adding && <AddMeasurement measurements={measurements} onClose={() => setAdding(false)} onSave={onSave} />}
    </>
  )
}

function AddMeasurement({ measurements, onClose, onSave }: {
  measurements: Measurement[]
  onClose: () => void
  onSave: (m: MeasurementInput) => Promise<void>
}) {
  const [today] = useState(() => new Date().toLocaleDateString('sv-SE')) // YYYY-MM-DD in local time
  // Saving replaces today's entry, so start from it; otherwise from the latest known values.
  const base = measurements.find((m) => m.measured_on === today)
  const prev = latestValues(measurements)
  const [values, setValues] = useState<Record<MeasureKey, string>>(() =>
    Object.fromEntries(MEASURES.map(({ key }) => [key, String(base ? base[key] ?? '' : prev[key]?.value ?? '')])) as Record<MeasureKey, string>,
  )
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function save() {
    const out: MeasurementInput = {}
    for (const { key, label } of MEASURES) {
      const raw = values[key].trim().replace(',', '.')
      if (!raw) { out[key] = null; continue }
      const n = Number(raw)
      const [min, max] = LIMITS[key]
      if (!Number.isFinite(n) || n < min || n > max) return setError(`${label}: от ${min} до ${max}`)
      out[key] = n
    }
    if (Object.values(out).every((v) => v === null)) return setError('Заполни хотя бы одно поле')
    setError('')
    setBusy(true)
    try {
      await onSave(out)
      onClose()
    } catch {
      setError('Не сохранилось: нет связи. Попробуй ещё раз')
      setBusy(false)
    }
  }

  return (
    <Sheet title="Замер на сегодня" onClose={onClose}>
      <span className="sub">{base ? 'Сегодняшний замер будет обновлён.' : 'Подставили прошлые значения. Поменяй то, что изменилось.'}</span>
      <div className="grid2">
        {MEASURES.map(({ key, label, unit }) => (
          <label className="field" key={key}>
            <span>{label}</span>
            <div className="input-wrap">
              <input inputMode="decimal" value={values[key]} onChange={(e) => setValues((v) => ({ ...v, [key]: e.target.value }))} />
              <i>{unit}</i>
            </div>
          </label>
        ))}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn" disabled={busy} onClick={save}>{busy ? 'Сохраняем…' : 'Сохранить'}</button>
    </Sheet>
  )
}

/** Home: today's weight in two taps — the last value prefilled, ± 0.1 kg steps. Keeps the rest of today's measurement. */
export function QuickWeight({ measurements, onSave, goal }: { measurements: Measurement[]; onSave: (m: MeasurementInput) => Promise<void>; goal?: number | null }) {
  const [today] = useState(() => new Date().toLocaleDateString('sv-SE'))
  const last = latestValues(measurements).weight_kg
  const todays = measurements.find((m) => m.measured_on === today)
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const kg = Number(value.replace(',', '.'))
  const ok = Number.isFinite(kg) && kg >= LIMITS.weight_kg[0] && kg <= LIMITS.weight_kg[1]
  const step = (d: number) => setValue(String(Math.round(((ok ? kg : last?.value ?? 70) + d) * 10) / 10))

  async function save() {
    if (!ok) return setError(`Вес: от ${LIMITS.weight_kg[0]} до ${LIMITS.weight_kg[1]} кг`)
    setBusy(true); setError('')
    try {
      const keep = Object.fromEntries(MEASURES.map(({ key }) => [key, todays?.[key] ?? null])) as MeasurementInput
      await onSave({ ...keep, weight_kg: kg })
      setOpen(false)
    } catch { setError('Не сохранилось: нет связи. Попробуй ещё раз') }
    setBusy(false)
  }

  if (!open) return (
    <button className="home-row quick-weight" onClick={() => { setValue(String(todays?.weight_kg ?? last?.value ?? '')); setOpen(true) }}>
      <span className="home-row-icon" aria-hidden="true"><Icon name="scale" /></span>
      <span className="step-text"><b>{todays?.weight_kg ? `Вес сегодня: ${ru(todays.weight_kg)} кг` : 'Взвеситься'}</b>
</span>
      <Chevron dir="right"/>
    </button>
  )
  return (
    <section className="card quick-weight open">
      <div className="card-head"><h2>Вес сегодня</h2><button className="link" onClick={() => setOpen(false)}>Отмена</button></div>
      {last && <span className="sub">Последний: {ru(last.value)} кг · {dateRu(last.on)}</span>}
      {(() => {
        const f = forecast(measurements.filter((m) => m.weight_kg != null).map((m) => ({ date: m.measured_on, kg: m.weight_kg! })).sort((a, b) => a.date.localeCompare(b.date)), goal)
        return f && goal ? <span className="sub forecast">{forecastText(f, goal)}</span> : null
      })()}
      <div className="weight-stepper">
        <button className="icon-btn" aria-label="Минус 0,1 кг" onClick={() => step(-0.1)}>−</button>
        <div className="input-wrap"><input autoFocus inputMode="decimal" aria-label="Вес, кг" value={value}
          onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') save() }} /><i>кг</i></div>
        <button className="icon-btn" aria-label="Плюс 0,1 кг" onClick={() => step(0.1)}>+</button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn" disabled={busy || !value} onClick={save}>{busy ? 'Сохраняем…' : 'Сохранить'}</button>
    </section>
  )
}
