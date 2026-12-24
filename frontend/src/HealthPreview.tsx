// Local mock health diary. It is deliberately not a production consent or data collection flow.
import { useState } from 'react'
import { useBack } from './back'
import { Icon, type IconName } from './icons'
import { Chevron, Sheet } from './ui'
import { Mascot } from './Mascot'
import './HealthPreview.css'

type Lab = { id: string; marker: string; day: string; value: number; unit: string; reference: string }
const SLOTS = [ ['morning','Утро','sunrise'], ['day','День','sun'], ['evening','Вечер','moon'], ['night','Ночь','star'] ] as const
type Slot = typeof SLOTS[number][0]
type SupplementPlan = { id: string; name: string; dose: string; slots: Slot[] }
type LegacySupplement = { id: string; name: string; dose: string; day: string; time: string }
type Supplement = SupplementPlan | LegacySupplement
function isPlan(s: Supplement): s is SupplementPlan { return 'slots' in s && Array.isArray(s.slots) }
function validSupplement(x: Supplement): boolean {
  return typeof x?.id === 'string' && typeof x.name === 'string' && typeof x.dose === 'string' && (isPlan(x) ? x.slots.length>0 && x.slots.every(slot=>SLOTS.some(([key])=>key===slot)) : typeof x.day==='string'&&typeof x.time==='string')
}
type Diary = { consent: boolean; labs: Lab[]; supplements: Supplement[] }
type Part = 'labs' | 'supplements'
type PendingDeletion = { id: string; kind: Part } | 'all' | 'revoke'

const empty = (): Diary => ({ consent: false, labs: [], supplements: [] })
const today = () => new Date().toLocaleDateString('sv-SE')
const formatDay = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' })
const formatNum = (n: number) => n.toLocaleString('ru-RU', { maximumFractionDigits: 8 })
const id = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`
const key = (devId: number) => `nextly-health-preview-v1:${devId}`
const labKey = (lab: Pick<Lab, 'marker' | 'unit'>) => JSON.stringify([lab.marker.trim().toLocaleLowerCase('ru-RU'), lab.unit.trim()])
const canPreview = (devId: number) => Number.isInteger(devId) && devId >= -1000 && devId <= -1 && ['127.0.0.1', 'localhost', '[::1]'].includes(window.location.hostname)
const read = (devId: number): Diary => {
  try {
    const stored = JSON.parse(sessionStorage.getItem(key(devId)) ?? 'null')
    if (stored?.consent === true && Array.isArray(stored.labs) && Array.isArray(stored.supplements)) {
      return {
        consent: true,
        labs: stored.labs.filter((x: Lab) => typeof x?.id === 'string' && typeof x.marker === 'string' && typeof x.unit === 'string' && typeof x.reference === 'string' && typeof x.day === 'string' && Number.isFinite(x.value)),
        supplements: stored.supplements.filter(validSupplement),
      }
    }
  } catch { /* preview also works in private mode */ }
  return empty()
}

function LabForm({ onAdd, onCancel }: { onAdd: (lab: Lab) => void; onCancel: () => void }) {
  const [marker, setMarker] = useState('')
  const [day, setDay] = useState(today)
  const [value, setValue] = useState('')
  const [unit, setUnit] = useState('')
  const [reference, setReference] = useState('')
  const parsed = Number(value.trim().replace(',', '.'))
  const valid = !!marker.trim() && !!value.trim() && /^[-+]?\d+(?:[.,]\d+)?$/.test(value.trim()) && Number.isFinite(parsed) && Math.abs(parsed) < 1e12 && !!unit.trim() && day > '1900-01-01' && day <= today()
  return <form className="health-form" onSubmit={e => { e.preventDefault(); if (valid) onAdd({ id: id(), marker: marker.trim(), day, value: parsed, unit: unit.trim(), reference: reference.trim() }) }}>
    <label>Название показателя<input required maxLength={80} value={marker} onChange={e => setMarker(e.target.value)} placeholder="Показатель A (пример)" /></label>
    <label>Дата анализа<input required type="date" value={day} max={today()} min="1900-01-02" onChange={e => setDay(e.target.value)} /></label>
    <div className="health-form-grid"><label>Результат<input required inputMode="decimal" maxLength={24} value={value} onChange={e => setValue(e.target.value)} placeholder="0,0" /></label>
      <label>Единица измерения<input required maxLength={30} value={unit} onChange={e => setUnit(e.target.value)} placeholder="ед." /></label></div>
    <label>Референс из бланка <small>необязательно</small><input maxLength={100} value={reference} onChange={e => setReference(e.target.value)} placeholder="Как указано в бланке" /></label>
    <div className="health-form-actions"><button type="button" className="health-secondary" onClick={onCancel}>Отмена</button><button type="submit" className="btn" disabled={!valid}>Сохранить</button></div>
  </form>
}

function SupplementForm({ initial, onAdd, onCancel, onRemove }: { initial?: SupplementPlan; onAdd: (supplement: SupplementPlan) => void; onCancel: () => void; onRemove?: () => void }) {
  const [name, setName] = useState(initial?.name ?? '')
  const [dose, setDose] = useState(initial?.dose ?? '')
  const [slots, setSlots] = useState<Slot[]>(initial?.slots ?? [])
  const valid = !!name.trim() && !!dose.trim() && slots.length > 0
  const toggle = (slot: Slot) => setSlots(s=>s.includes(slot)?s.filter(k=>k!==slot):[...s,slot])
  return <form className="health-form supplement-form" onSubmit={e => { e.preventDefault(); if (valid) onAdd({ id: initial?.id ?? id(), name: name.trim(), dose: dose.trim(), slots: SLOTS.map(([k])=>k).filter(k=>slots.includes(k)) }) }}>
    <div className="supplement-form-identity"><span className="supplement-form-mark" aria-hidden="true"><svg viewBox="0 0 48 48" fill="none"><rect x="10" y="17" width="28" height="16" rx="8" transform="rotate(-38 24 25)" stroke="currentColor" strokeWidth="2.6"/><path d="m20 16 8 12" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"/><circle cx="8" cy="10" r="2" fill="currentColor"/><path d="M37 5v8M33 9h8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/></svg></span><div><span className="health-kicker">МОЙ РЕЖИМ</span><h3>{name.trim()||'Новый БАД'}</h3></div></div>
    <div className="supplement-fields"><label>Название БАД<input required maxLength={80} value={name} onChange={e => setName(e.target.value)} placeholder="Название" /></label>
    <label>Дозировка за один приём<input className="supplement-dose-input" required maxLength={80} value={dose} onChange={e => setDose(e.target.value)} placeholder="Введи своё количество" /></label></div>
    <div className="supplement-slots" role="group" aria-label="Время приёма"><div className="supplement-slot-heading"><h3>Время <em>приёма</em></h3>{slots.length>0&&<span>{slots.length} из 4</span>}</div><div className="supplement-slots-grid">{SLOTS.map(([key,label,icon])=><button type="button" key={key} data-slot={key} aria-pressed={slots.includes(key)} onClick={()=>toggle(key)}><span className="slot-icon"><Icon name={icon as IconName} size={22}/></span><span>{label}</span><i className="slot-tick" aria-hidden="true">{slots.includes(key)&&<Icon name="tick" size={13}/>}</i></button>)}</div><small className="sub">Можно выбрать несколько вариантов</small></div>
    <div className="health-form-actions"><button type="button" className="health-secondary" onClick={onCancel}>Отмена</button><button className="btn" type="submit" disabled={!valid}>Сохранить</button></div>
    {onRemove&&<button type="button" className="link supplement-remove" onClick={onRemove}>Убрать из списка</button>}
  </form>
}

function SupplementSchedule({ plans }: { plans: SupplementPlan[] }) {
  const count=plans.length
  return <section className="card supplement-schedule" aria-label="Схема приёма БАДов">
    <div className="supplement-schedule-head"><div><span className="health-kicker">В ТЕЧЕНИЕ ДНЯ</span><h2>Мой <em>режим</em></h2></div><div className="supplement-schedule-total"><b>{count}</b><small>в списке</small></div></div>
    <div className="supplement-schedule-grid">{SLOTS.map(([key,label,icon])=>{const n=plans.filter(s=>s.slots.includes(key)).length;return <div key={key} data-slot={key} data-active={n>0} aria-label={`${label}: ${n}`}><span className="schedule-orb"><Icon name={icon as IconName} size={25}/></span><b>{count?n:'—'}</b><span>{label}</span></div>})}</div>
    {!count&&<p className="sub supplement-schedule-empty">Добавь БАД и выбери время приёма</p>}
  </section>
}

function HistoryGraph({ rows }: { rows: Lab[] }) {
  const groups = new Map<string, Lab[]>()
  for (const row of rows) {
    const k = labKey(row)
    groups.set(k, [...(groups.get(k) ?? []), row])
  }
  const [selected, setSelected] = useState<string | null>(null)
  const current = selected && groups.has(selected) ? selected : groups.keys().next().value
  const points = [...(current ? groups.get(current) ?? [] : [])].sort((a, b) => a.day.localeCompare(b.day))
  if (!points.length) return null
  const latest = points[points.length - 1]
  const min = Math.min(...points.map(p => p.value)), max = Math.max(...points.map(p => p.value))
  const pad = max === min ? Math.max(Math.abs(max) * .1, 1) : (max - min) * .15
  const first = Date.parse(points[0].day), last = Date.parse(latest.day)
  const coords = points.map(p => ({ x: first === last ? 170 : 15 + (Date.parse(p.day) - first) / (last - first) * 310, y: 15 + (max + pad - p.value) / (max - min + pad * 2) * 96 }))
  return <section className="card health-dynamics" aria-label="Динамика показателя">
    <h2>Динамика <em>показателей</em></h2>
    <label>Показатель<select value={current ?? ''} onChange={e => setSelected(e.target.value)}>{[...groups].map(([k, v]) => <option key={k} value={k}>{v[0].marker} · {v[0].unit}</option>)}</select></label>
    <div className="health-value"><b>{formatNum(latest.value)}</b><span>{latest.unit}</span><small>{formatDay(latest.day)}</small></div>
    {points.length > 1 ? <>
      <svg viewBox="0 0 340 125" role="img" aria-label={`График: ${latest.marker}, ${latest.unit}, ${points.length} записей`}>
        {[27, 63, 99].map(y => <line key={y} x1="15" x2="325" y1={y} y2={y} stroke="currentColor" opacity=".13" strokeDasharray="3 5"/>)}
        <polyline points={coords.map(p => `${p.x},${p.y}`).join(' ')} fill="none" stroke="var(--accent)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"/>
        {coords.map((p, i) => <circle key={points[i].id} cx={p.x} cy={p.y} r="4" fill="var(--accent)" stroke="var(--bg)" strokeWidth="1.5"><title>{formatDay(points[i].day)}: {formatNum(points[i].value)} {latest.unit}</title></circle>)}
      </svg>
      <div className="health-chart-dates"><span>{formatDay(points[0].day)}</span><span>{formatDay(latest.day)}</span></div>
    </> : <p className="sub">Добавь ещё одну запись с тем же показателем и единицей измерения, чтобы увидеть динамику.</p>}
    <p className="sub">Только одинаковые единицы измерения.</p>
  </section>
}

function Confirm({ description, onConfirm, onCancel }: { description: string; onConfirm: () => void; onCancel: () => void }) {
  useBack(onCancel)
  return <div className="health-confirm-backdrop"><section className="card health-confirm" role="alertdialog" aria-modal="true" aria-label="Подтверждение удаления">
    <h2>Подтверди действие</h2><p>{description}</p>
    <div className="health-form-actions"><button className="health-secondary" autoFocus onClick={onCancel}>Отмена</button><button className="health-delete" onClick={onConfirm}>Удалить</button></div>
  </section></div>
}

function HealthDiary({ onBack, devId }: { onBack: () => void; devId: number }) {
  const [data, setData] = useState(() => read(devId))
  const [accepted, setAccepted] = useState(false)
  const [part, setPart] = useState<Part>('labs')
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<SupplementPlan | null>(null)
  const [legacyOpen, setLegacyOpen] = useState(false)
  const [privacyOpen, setPrivacyOpen] = useState(false)
  const [pending, setPending] = useState<PendingDeletion | null>(null)
  const [storageError, setStorageError] = useState(false)
  const save = (next: Diary) => {
    try {
      if (next.consent) sessionStorage.setItem(key(devId), JSON.stringify(next))
      else sessionStorage.removeItem(key(devId))
      setStorageError(false)
    } catch { setStorageError(true) }
    setData(next)
  }
  const closeForm = () => { setAdding(false); setEditing(null) }
  useBack(() => pending ? setPending(null) : adding ? closeForm() : privacyOpen ? setPrivacyOpen(false) : onBack())
  const deleteSelected = () => {
    if (!pending) return
    if (pending === 'revoke') { save(empty()); setAccepted(false); closeForm(); setPrivacyOpen(false) }
    else if (pending === 'all') save({ ...data, labs: [], supplements: [] })
    else if (pending.kind === 'labs') save({ ...data, labs: data.labs.filter(x => x.id !== pending.id) })
    else save({ ...data, supplements: data.supplements.filter(x => x.id !== pending.id) })
    setPending(null)
  }
  const plans=data.supplements.filter(isPlan)
  const legacy=data.supplements.filter((x): x is LegacySupplement=>!isPlan(x))
  return <div className="health-preview">
    <div className="health-top"><span>NEXTLY / ЛИЧНОЕ</span><button className="link" onClick={onBack}><Chevron dir="left"/> Профиль</button></div>
    <section className="card health-poster"><div className="health-poster-copy"><h1>Моё <em>здоровье</em></h1><p>Анализы и мои БАДы</p></div><Mascot emotion="happy" decorative /></section>
    {data.consent && <p className="health-preview-note"><Icon name="lock" size={15}/><span>Демо · только вымышленные данные</span></p>}
    {storageError && <p role="alert" className="health-preview-note">Хранилище браузера недоступно. Изменения действуют на экране, сохранение после закрытия не гарантировано.</p>}
    {!data.consent ? <section className="card health-consent">
      <h2>Личный <em>дневник</em> <Icon name="lock" size={20}/></h2>
      <p>Тестовый режим: записи остаются в этой вкладке. Передача тренеру и на сервер отключена. Это не юридическое согласие.</p>
      <label className="health-checkbox"><input type="checkbox" checked={accepted} onChange={e => setAccepted(e.target.checked)}/><span>Внесу только вымышленные данные.</span></label>
      <button className="btn" disabled={!accepted} onClick={() => save({ ...empty(), consent: true })}>Открыть демо</button>
    </section> : <>
      <div className="health-tabs" role="group" aria-label="Раздел здоровья">
        <button type="button" aria-pressed={part === 'labs'} onClick={() => { setPart('labs'); closeForm(); setPending(null) }}><Icon name="progress"/> Анализы</button>
        <button type="button" aria-pressed={part === 'supplements'} onClick={() => { setPart('supplements'); closeForm(); setPending(null) }}><Icon name="list"/> БАДы</button>
      </div>
      {part==='supplements'&&<SupplementSchedule plans={plans}/>}
      <button className="btn health-add" onClick={() => {setEditing(null);setAdding(true)}}><Icon name="plus"/>{part === 'labs' ? 'Добавить анализ' : 'Добавить БАД'}</button>
      {adding && <Sheet title={part === 'labs' ? 'Добавить анализ' : editing ? 'Изменить БАД' : 'Добавить БАД'} onClose={closeForm} className={`health-editor${part==='supplements'?' supplement-editor':''}`}>
        {part === 'labs' ? <LabForm onCancel={() => setAdding(false)} onAdd={lab => { save({ ...data, labs: [...data.labs, lab] }); setAdding(false) }}/>
        : <SupplementForm initial={editing??undefined} onCancel={closeForm} onAdd={supplement => { save({ ...data, supplements: editing ? data.supplements.map(s=>s.id===editing.id?supplement:s) : [...data.supplements, supplement] }); closeForm() }} onRemove={editing?()=>{setPending({kind:'supplements',id:editing.id});closeForm()}:undefined}/>}
      </Sheet>}
      {part === 'labs' && <HistoryGraph rows={data.labs}/>}
      <section className="health-history" aria-label={part==='labs'?'История записей':'Текущие БАДы'}><div className="health-history-head"><h2>{part==='labs'?<>История <em>записей</em></>:<>Мои <em>БАДы</em></>}</h2>{part==='labs'&&<strong>{data.labs.length}</strong>}</div>
        {part === 'labs' ? (data.labs.length ? [...data.labs].reverse().sort((a, b) => b.day.localeCompare(a.day)).map(lab => <article className="card health-record" key={lab.id}>
          <div className="health-record-top"><span>{formatDay(lab.day)}</span><button className="link" onClick={() => setPending({ kind: 'labs', id: lab.id })} aria-label={`Удалить анализ ${lab.marker}`}>Удалить</button></div>
          <h3>{lab.marker}</h3><div className="health-value"><b>{formatNum(lab.value)}</b><span>{lab.unit}</span></div>
          {lab.reference && <p className="sub">Референс из бланка: {lab.reference}</p>}
        </article>) : <div className="card health-empty"><Icon name="progress" size={30}/><h3>Пока нет анализов</h3></div>)
          : (plans.length ? plans.map(s=><button type="button" className="card health-record supplement-plan" key={s.id} aria-label={`Изменить БАД ${s.name}`} onClick={()=>{setEditing(s);setAdding(true)}}><span className="supplement-plan-glyph" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><rect x="4" y="8" width="16" height="8" rx="4" transform="rotate(-38 12 12)" stroke="currentColor" strokeWidth="1.8"/><path d="m10 8 5 6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg></span><div className="supplement-plan-copy"><h3>{s.name}</h3><p>{s.dose} <small>за приём</small></p><div className="supplement-timing">{SLOTS.filter(([key])=>s.slots.includes(key)).map(([key,label,icon])=><span key={key} data-slot={key}><Icon name={icon as IconName} size={15}/>{label}</span>)}</div></div><Chevron dir="right"/></button>) : <p className="supplement-list-empty sub">Пока нет добавленных БАДов</p>)}
        {part==='supplements' && legacy.length>0 && <><button className="health-privacy-toggle" aria-expanded={legacyOpen} onClick={()=>setLegacyOpen(!legacyOpen)}>Ранее записанные приёмы · {legacy.length}<Chevron dir="right"/></button>{legacyOpen&&legacy.map(s=><article key={s.id} className="card health-record"><div className="health-record-top"><span>{formatDay(s.day)} · {s.time}</span><button className="link" onClick={()=>setPending({kind:'supplements',id:s.id})} aria-label={`Удалить запись ${s.name}`}>Удалить</button></div><h3>{s.name}</h3><p>{s.dose}</p></article>)}</>}

      </section>
      <button className="health-privacy-toggle" onClick={()=>setPrivacyOpen(!privacyOpen)} aria-expanded={privacyOpen}><Icon name="lock" size={17}/> Данные и конфиденциальность <Chevron dir="right"/></button>
      {privacyOpen && <section className="health-privacy" aria-label="Управление демо-данными"><p>Записи только в этой вкладке. Передача отключена; диагнозы и рекомендации не предоставляются.</p>
        <div className="health-privacy-buttons"><button className="link" disabled={!data.labs.length && !data.supplements.length} onClick={() => setPending('all')}>Очистить записи</button><button className="link" onClick={() => setPending('revoke')}>Отозвать тестовое согласие</button></div>
      </section>}
      {pending && <Confirm description={pending === 'revoke' ? 'Отозвать тестовое согласие и удалить все демо-записи в этой вкладке?' : pending === 'all' ? 'Удалить все демо-записи анализов и БАДов?' : 'Удалить выбранную демо-запись?'} onConfirm={deleteSelected} onCancel={() => setPending(null)}/>}
    </>}
  </div>
}

export default function HealthPreview({ onBack, devId }: { onBack: () => void; devId: number }) {
  if (!canPreview(devId)) return <section className="card"><h1>Моё здоровье</h1><p>Демо доступно только в локальном тестовом аккаунте.</p><button className="btn" onClick={onBack}>Назад</button></section>
  return <HealthDiary key={devId} devId={devId} onBack={onBack}/>
}
