// Local mock health diary. It is deliberately not a production consent or data collection flow.
import { useState } from 'react'
import { useBack } from './back'
import { Icon } from './icons'
import { Chevron } from './ui'
import { Mascot } from './Mascot'
import './HealthPreview.css'

type Lab = { id: string; marker: string; day: string; value: number; unit: string; reference: string }
type Supplement = { id: string; name: string; dose: string; day: string; time: string }
type Diary = { consent: boolean; labs: Lab[]; supplements: Supplement[] }
type Part = 'labs' | 'supplements'
type PendingDeletion = { id: string; kind: Part } | 'all' | 'revoke'

const empty = (): Diary => ({ consent: false, labs: [], supplements: [] })
const today = () => new Date().toLocaleDateString('sv-SE')
const now = () => { const d = new Date(); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }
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
        supplements: stored.supplements.filter((x: Supplement) => typeof x?.id === 'string' && typeof x.name === 'string' && typeof x.dose === 'string' && typeof x.day === 'string' && typeof x.time === 'string'),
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
    <h2>Новая запись</h2>
    <label>Название показателя<input required maxLength={80} value={marker} onChange={e => setMarker(e.target.value)} placeholder="Показатель A (пример)" /></label>
    <label>Дата анализа<input required type="date" value={day} max={today()} min="1900-01-02" onChange={e => setDay(e.target.value)} /></label>
    <div className="health-form-grid"><label>Результат<input required inputMode="decimal" maxLength={24} value={value} onChange={e => setValue(e.target.value)} placeholder="0,0" /></label>
      <label>Единица измерения<input required maxLength={30} value={unit} onChange={e => setUnit(e.target.value)} placeholder="ед." /></label></div>
    <label>Референс из бланка <small>необязательно</small><input maxLength={100} value={reference} onChange={e => setReference(e.target.value)} placeholder="Как указано в бланке" /></label>
    <div className="health-form-actions"><button type="button" className="health-secondary" onClick={onCancel}>Отмена</button><button type="submit" className="btn" disabled={!valid}>Сохранить</button></div>
  </form>
}

function SupplementForm({ onAdd, onCancel }: { onAdd: (supplement: Supplement) => void; onCancel: () => void }) {
  const [name, setName] = useState('')
  const [dose, setDose] = useState('')
  const [day, setDay] = useState(today)
  const [time, setTime] = useState(now)
  const valid = !!name.trim() && !!dose.trim() && day > '1900-01-01' && day <= today() && /^([01]\d|2[0-3]):[0-5]\d$/.test(time) && (day < today() || time <= now())
  return <form className="health-form" onSubmit={e => { e.preventDefault(); if (valid) onAdd({ id: id(), name: name.trim(), dose: dose.trim(), day, time }) }}>
    <h2>Запись о приёме</h2>
    <label>Название БАД<input required maxLength={80} value={name} onChange={e => setName(e.target.value)} placeholder="Добавка (пример)" /></label>
    <label>Количество / дозировка<input required maxLength={80} value={dose} onChange={e => setDose(e.target.value)} placeholder="Внеси вручную" /></label>
    <div className="health-form-grid"><label>Дата<input required type="date" value={day} max={today()} min="1900-01-02" onChange={e => setDay(e.target.value)} /></label>
      <label>Время<input required type="time" value={time} max={day === today() ? now() : undefined} onChange={e => setTime(e.target.value)} /></label></div>
    <div className="health-form-actions"><button type="button" className="health-secondary" onClick={onCancel}>Отмена</button><button className="btn" type="submit" disabled={!valid}>Сохранить</button></div>
  </form>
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
    <p className="sub">Сравнение только записей с одинаковым названием и единицей измерения. Без медицинской оценки.</p>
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
  useBack(() => pending ? setPending(null) : adding ? setAdding(false) : onBack())
  const deleteSelected = () => {
    if (!pending) return
    if (pending === 'revoke') { save(empty()); setAccepted(false); setAdding(false) }
    else if (pending === 'all') save({ ...data, labs: [], supplements: [] })
    else if (pending.kind === 'labs') save({ ...data, labs: data.labs.filter(x => x.id !== pending.id) })
    else save({ ...data, supplements: data.supplements.filter(x => x.id !== pending.id) })
    setPending(null)
  }
  return <div className="health-preview">
    <div className="health-top"><span>NEXTLY / ЛИЧНОЕ</span><button className="link" onClick={onBack}><Chevron dir="left"/> Профиль</button></div>
    <section className="card health-poster"><div className="health-poster-copy"><span className="health-kicker">ЛИЧНЫЙ ДНЕВНИК</span><h1>Моё <em>здоровье</em></h1><p>Анализы и записи о приёме БАДов. История и динамика в одном месте.</p></div><Mascot emotion="happy" decorative /></section>
    <p className="health-preview-note"><Icon name="lock" size={17}/><span><b>Демо для разработчиков.</b> Только вымышленные данные. Записи остаются в этой вкладке браузера, на сервер не отправляются.</span></p>
    {storageError && <p role="alert" className="health-preview-note">Хранилище браузера недоступно. Изменения действуют на экране, сохранение после закрытия не гарантировано.</p>}
    {!data.consent ? <section className="card health-consent">
      <span className="health-kicker">КОНФИДЕНЦИАЛЬНОСТЬ</span><h2>Твой личный <em>дневник</em></h2>
      <p>В этой демоверсии можно проверить ручной ввод, график и историю. Это не юридическое согласие на обработку медицинских данных.</p>
      <p>Не вводи настоящие анализы и другие сведения о здоровье. Доступ тренеру, загрузка документов и передача данных отключены.</p>
      <label className="health-checkbox"><input type="checkbox" checked={accepted} onChange={e => setAccepted(e.target.checked)}/><span>Понимаю, что это тест, и внесу только вымышленные записи.</span></label>
      <button className="btn" disabled={!accepted} onClick={() => save({ ...empty(), consent: true })}>Открыть демо</button>
    </section> : <>
      <div className="health-tabs" role="group" aria-label="Раздел здоровья">
        <button type="button" aria-pressed={part === 'labs'} onClick={() => { setPart('labs'); setAdding(false); setPending(null) }}><Icon name="progress"/> Анализы</button>
        <button type="button" aria-pressed={part === 'supplements'} onClick={() => { setPart('supplements'); setAdding(false); setPending(null) }}><Icon name="list"/> БАДы</button>
      </div>
      <div className="health-overview"><span>Сохранено записей</span><strong>{part === 'labs' ? data.labs.length : data.supplements.length}</strong></div>
      {!adding && <button className="btn health-add" onClick={() => setAdding(true)}><Icon name="plus"/>{part === 'labs' ? 'Добавить анализ' : 'Записать приём'}</button>}
      {adding && (part === 'labs' ? <LabForm onCancel={() => setAdding(false)} onAdd={lab => { save({ ...data, labs: [...data.labs, lab] }); setAdding(false) }}/>
        : <SupplementForm onCancel={() => setAdding(false)} onAdd={supplement => { save({ ...data, supplements: [...data.supplements, supplement] }); setAdding(false) }}/>)}
      {part === 'labs' && <HistoryGraph rows={data.labs}/>}
      <section className="health-history" aria-label="История записей"><h2>История <em>записей</em></h2>
        {part === 'labs' ? (data.labs.length ? [...data.labs].reverse().sort((a, b) => b.day.localeCompare(a.day)).map(lab => <article className="card health-record" key={lab.id}>
          <div className="health-record-top"><span>{formatDay(lab.day)}</span><button className="link" onClick={() => setPending({ kind: 'labs', id: lab.id })} aria-label={`Удалить анализ ${lab.marker}`}>Удалить</button></div>
          <h3>{lab.marker}</h3><div className="health-value"><b>{formatNum(lab.value)}</b><span>{lab.unit}</span></div>
          {lab.reference && <p className="sub">Референс из бланка: {lab.reference}</p>}
        </article>) : <div className="card health-empty"><Icon name="progress" size={30}/><h3>Пока нет анализов</h3><p>Добавь первый вымышленный показатель и дату, чтобы проверить историю.</p></div>)
          : (data.supplements.length ? [...data.supplements].reverse().sort((a, b) => (b.day + b.time).localeCompare(a.day + a.time)).map(s => <article className="card health-record" key={s.id}>
            <div className="health-record-top"><span>{formatDay(s.day)} · {s.time}</span><button className="link" onClick={() => setPending({ kind: 'supplements', id: s.id })} aria-label={`Удалить запись ${s.name}`}>Удалить</button></div>
            <h3>{s.name}</h3><p>{s.dose}</p>
          </article>) : <div className="card health-empty"><Icon name="list" size={30}/><h3>Пока нет записей приёма</h3><p>Запиши вымышленное название, количество и время. Дневник не предлагает дозировки.</p></div>)}
      </section>
      <section className="health-privacy" aria-label="Управление демо-данными"><span className="health-kicker"><Icon name="lock" size={15}/> ПРИВАТНО</span>
        <p>Доступ другим людям не предоставляется. Демо не ставит диагнозы и не рекомендует лечение или дозировки.</p>
        <div className="health-privacy-buttons"><button className="link" disabled={!data.labs.length && !data.supplements.length} onClick={() => setPending('all')}>Очистить записи</button><button className="link" onClick={() => setPending('revoke')}>Отозвать тестовое согласие</button></div>
      </section>
      {pending && <Confirm description={pending === 'revoke' ? 'Отозвать тестовое согласие и удалить все демо-записи в этой вкладке?' : pending === 'all' ? 'Удалить все демо-записи анализов и приёмов БАДов?' : 'Удалить выбранную демо-запись?'} onConfirm={deleteSelected} onCancel={() => setPending(null)}/>}
    </>}
  </div>
}

export default function HealthPreview({ onBack, devId }: { onBack: () => void; devId: number }) {
  if (!canPreview(devId)) return <section className="card"><h1>Моё здоровье</h1><p>Демо доступно только в локальном тестовом аккаунте.</p><button className="btn" onClick={onBack}>Назад</button></section>
  return <HealthDiary key={devId} devId={devId} onBack={onBack}/>
}
