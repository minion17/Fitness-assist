// Estimate from the user's diary and weigh-ins; not a measured metabolic expenditure.
import { useEffect, useRef, useState } from 'react'
import { api, postJson } from './telegram'
import { Bar, Chevron } from './ui'
import { Icon } from './icons'
import { NexInsight } from './NexNote'

type Energy = {
  ready: boolean; formula: number; days_logged: number; weighins: number; need_days: number; need_weighins: number
  target_weight_kg: number | null; kcal_override: number | null; goal: string
  tdee?: number; intake?: number; kg_per_week?: number; suggest?: number; weight?: number; in_30_days?: number
  kcal_auto?: boolean; kcal_auto_at?: string | null
  eta?: string | null; plateau?: boolean; plateau_tips?: string[]; plateau_kcal?: number | null
  quality?: 'insufficient' | 'logged_only' | 'usable_for_review' | 'out_of_range' | null; note?: string | null; auto_ready?: boolean | null
}

const fmt = (n: number) => n.toLocaleString('ru-RU')
const kg = (n: number) => `${n > 0 ? '+' : ''}${String(n).replace('.', ',')} кг`
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const date = (iso: string) => new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })

export default function EnergyCard({ calories, onNormChanged, compact=false }: { calories?: number; onNormChanged: () => void;compact?:boolean }) {
  const [e, setE] = useState<Energy | null>(null)
  const [target, setTarget] = useState('')
  const [busy, setBusy] = useState(false)
  const [targetSaving, setTargetSaving] = useState(false)
  const [targetError, setTargetError] = useState('')
  const [actionError, setActionError] = useState('')
  const targetLock=useRef(false)

  const load = () => api<Energy>('/api/insights/energy').then((r) => { if (r) { setE(r); setTarget(r.target_weight_kg ? String(r.target_weight_kg) : '') } }).catch(() => {})
  useEffect(() => { load() }, [])
  if (!e) return null

  async function commitTarget(value: number | null) {
    if (targetLock.current || value === e!.target_weight_kg) return
    targetLock.current=true
    setTargetSaving(true);setTargetError('')
    try {
      await api('/api/profile/target-weight', postJson({target_weight_kg:value}))
      setE(previous=>previous ? {...previous,target_weight_kg:value} : previous)
      setTarget(value===null?'':String(value))
      onNormChanged()
      await load()
    } catch {
      setTargetError('Не удалось сохранить цель. Сохранённая цель не изменена.')
    } finally {
      targetLock.current=false;setTargetSaving(false)
    }
  }
  function saveTarget() {
    const raw=target.trim()
    if(!raw&&e!.target_weight_kg===null){setTargetError('');return}
    const v=Number(raw.replace(',', '.'))
    if(!/^\d+(?:[.,]\d+)?$/.test(raw)||!finite(v)||v<30||v>300){
      setTargetError('Укажи вес от 30 до 300 кг. Чтобы убрать цель, нажми «Убрать цель».')
      return
    }
    setTargetError('')
    void commitTarget(v)
  }
  async function setAuto(on: boolean) {
    setBusy(true);setActionError('')
    try { await api('/api/insights/energy/auto', postJson({ on })); await load() }
    catch { setActionError('Не удалось изменить автопересчёт. Попробуй ещё раз.') }
    finally { setBusy(false) }
  }
  // New backend explicitly distinguishes review suggestions from legacy auto-write.
  const proposalOnly=typeof e.auto_ready==='boolean'||e.quality!=null
  const autoRow = (
    <div className="energy-auto">
      <div>
        <b>{proposalOnly?'Предлагать пересчёт':'Автопересчёт нормы'}</b>
        <small>{proposalOnly?(!e.kcal_auto?'Выключено, предложения не появятся':e.auto_ready?'Предложение по полным записям. Норма изменится только после подтверждения.':'Предложение появится, когда хватит полных записей. Норма не меняется сама.') : !e.kcal_auto ? 'Выключено, норма не меняется'
          : e.kcal_auto_at ? `Раз в неделю по дневнику и весу · последний раз ${date(e.kcal_auto_at)}`
          : (e.auto_ready ?? e.ready) ? 'Раз в неделю по дневнику и весу · при достаточном качестве записей' : 'Начнёт, когда хватит достаточно полных записей'}</small>
      </div>
      <button role="switch" aria-checked={!!e.kcal_auto} aria-label={proposalOnly?'Предлагать пересчёт':'Пересчитывать норму автоматически'} className="switch" disabled={busy}
        onClick={() => setAuto(!e.kcal_auto)}><i /></button>
    </div>
  )

  async function applyNorm(kcal: number | null) {
    setBusy(true);setActionError('')
    try { await api('/api/insights/energy/apply', postJson({ kcal })); onNormChanged(); await load() }
    catch { setActionError('Не удалось изменить норму. Попробуй ещё раз.') }
    finally { setBusy(false) }
  }

  const goalRow = (
    <div className="energy-target-editor">
      <label className="energy-target">
        <span>Цель по весу</span>
        <div className="input-wrap"><input inputMode="decimal" placeholder="—" aria-label="Цель по весу, кг" value={target}
          disabled={targetSaving} aria-invalid={!!targetError} aria-describedby={targetError?'energy-target-error':undefined}
          onChange={(ev) => {setTarget(ev.target.value);setTargetError('')}} onBlur={saveTarget} /><i>кг</i></div>
      </label>
      {e.target_weight_kg!==null&&<button className="link energy-clear-target" type="button" disabled={targetSaving} onClick={()=>void commitTarget(null)}>Убрать цель</button>}
      {targetError&&<p className="error" role="alert" id="energy-target-error">{targetError}</p>}
    </div>
  )
  const estimateReady=e.ready&&finite(e.tdee)&&finite(e.intake)&&finite(e.kg_per_week)
  const usableSuggestion=proposalOnly?e.quality==='usable_for_review'&&e.auto_ready===true:true
  const note=e.note&&<p className="sub energy-quality-note">{e.note}</p>
  const actionWarning=actionError&&<p className="error" role="alert">{actionError}</p>

  // Suggestions are optional; a numerical estimate is not itself a reason to change the norm.
  const plateau = e.plateau && e.plateau_tips?.length ? (
    <NexInsight title="Вес стоит две недели" kind="РЕКОМЕНДАЦИЯ" items={e.plateau_tips} nested ordered>
      {usableSuggestion&&finite(e.plateau_kcal)&&e.plateau_kcal>0&&e.plateau_kcal!==calories&&(!proposalOnly||e.plateau_kcal===e.suggest) && (
        <button className="btn btn-ghost" disabled={busy} onClick={() => applyNorm(e.plateau_kcal!)}>Сделать норму {fmt(e.plateau_kcal)} ккал</button>
      )}
    </NexInsight>
  ) : null

  const detail=(children:React.ReactNode)=>compact?<details className="energy-details"><summary>Данные и настройки <Chevron/></summary><div>{children}</div></details>:children
  if (!estimateReady) {
    const done = Math.min(e.days_logged / e.need_days, 1) * 0.7 + Math.min(e.weighins / e.need_weighins, 1) * 0.3
    return (
      <section className="card energy">
        <div className="card-head"><h2>Оценка расхода</h2>{!compact&&<span className="sub">по формуле {fmt(e.formula)} ккал</span>}</div>
        {compact&&<><div className="energy-main"><div><b>{fmt(e.formula)}</b><span>ккал в день · по формуле</span></div><span className="energy-hero-icon"><Icon name="bolt" size={28}/></span></div><p className="sub">Пока недостаточно записей для оценки по дневнику.</p></>}
        {note}
        {detail(<><p className="sub">Оценим расход по записям питания и динамике веса. Для оценки нужны {e.need_days} дней с полным дневником
          (есть {e.days_logged}) и {e.need_weighins} взвешивания за 10+ дней (есть {e.weighins}).</p>
        <Bar value={done * 100} goal={100} />
        {plateau}
        {autoRow}
        {goalRow}</>)}
        {actionWarning}
      </section>
    )
  }

  const tdee = e.tdee!, suggest = e.suggest, perWeek = e.kg_per_week!
  const differs = usableSuggestion&&finite(suggest)&&suggest>0&&finite(calories)&&Math.abs(suggest-calories)>=50
  const forecastVisible=Boolean(e.eta&&e.target_weight_kg)||finite(e.in_30_days)
  return (
    <section className="card energy">
      <div className="card-head"><h2>Оценка расхода</h2><span className="sub">по записям за 4 недели</span></div>
      <div className="energy-main"><div><b>{fmt(tdee)}</b><span>ккал в день</span></div><span className="energy-hero-icon"><Icon name="bolt" size={28}/></span></div>
      {note}
      {plateau}
      {detail(<><div className="energy-metrics" role="group" aria-label="Данные за 4 недели">
        <div><span>По формуле</span><strong>{fmt(e.formula)}<small>ккал</small></strong></div>
        <div><span>Питание</span><strong>{fmt(e.intake!)}<small>ккал</small></strong></div>
        <div><span>Вес / нед.</span><strong>{perWeek === 0 ? '0 кг' : kg(perWeek)}</strong></div>
      </div>
      {forecastVisible&&<div className="energy-forecast"><Icon name="target" size={21}/><div><span>Прогноз при текущем темпе</span><p>{e.eta ? <>Цель {String(e.target_weight_kg).replace('.', ',')} кг — примерно <b>к {date(e.eta)}</b></>
        : <>Через 30 дней — около <b>{String(e.in_30_days).replace('.', ',')} кг</b></>}</p></div></div>}
      <div className="energy-settings">{autoRow}{goalRow}</div></>)}
      {differs && (
        <button className="btn" disabled={busy} onClick={() => applyNorm(suggest!)}>
          Сделать норму {fmt(suggest!)} ккал
        </button>
      )}
      {e.kcal_override && <button className="link" disabled={busy} onClick={() => applyNorm(null)}>Вернуть расчёт по формуле</button>}
      {actionWarning}
    </section>
  )
}
