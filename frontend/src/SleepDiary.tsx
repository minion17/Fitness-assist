import { useEffect, useState } from 'react'
import { api, postJson, tgUser } from './telegram'
import { Skeletons } from './ui'
import { createPortal } from 'react-dom'
import { useBack } from './back'
import './SleepDiary.css'

export const isLocalSleepDev = () => ['localhost','127.0.0.1'].includes(location.hostname) && !!tgUser && tgUser.id >= -1000 && tgUser.id <= -1
const bands = ['','<6 ч','6–7 ч','7–8 ч','8+ ч']
const qualities = ['','Плохой','Нормальный','Крепкий']
const energies = ['','Мало','Нормально','Много']
export type SleepDetail = { attempt_at: string; wake_at: string; latency_min: number | null; wake_count: number | null; awake_min: number | null; nap_min: number | null; late_caffeine: boolean | null; alcohol: boolean | null; notes: string | null; duration_min: number | null }
export type SleepDay = { date: string; sleep: number | null; quality: number | null; energy: number | null; detail: SleepDetail | null }
type History = { detailed_enabled: boolean; days: SleepDay[] }
const mean = (xs: number[]) => xs.reduce((a,b)=>a+b,0)/xs.length
const duration = (n: number) => `${Math.floor(n/60)} ч ${n%60 ? `${n%60} мин` : ''}`.trim()
const localInput = (iso: string) => { const d = new Date(iso); return `${d.toLocaleDateString('sv-SE')}T${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}` }
const localDay = () => new Date().toLocaleDateString('sv-SE')
const dayLabel = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('ru-RU',{day:'numeric',month:'short'})
const clockMinutes = (iso:string) => { const d = new Date(iso); return d.getHours()*60+d.getMinutes() }
export function sleepStats(rows: SleepDay[]) {
  const recorded = rows.filter(d=>d.sleep != null || d.detail?.duration_min != null)
  const exact = rows.flatMap(d=>d.detail?.duration_min == null ? [] : [d.detail.duration_min])
  const enough = recorded.filter(d=>d.detail?.duration_min != null ? d.detail.duration_min>=420 : d.sleep!>=3)
  const quality = rows.filter(d=>d.quality != null), energy = rows.filter(d=>d.energy != null)
  const gaps: number[] = []
  rows.forEach((d,i)=>{const prev = rows[i-1]; if (!prev?.detail || !d.detail) return; const dist = Math.abs(clockMinutes(d.detail.wake_at)-clockMinutes(prev.detail.wake_at)); gaps.push(Math.min(dist,1440-dist))})
  const enoughEnergy = enough.filter(d=>d.energy!=null), shortEnergy = recorded.filter(d=>!enough.includes(d)&&d.energy!=null)
  return {recorded:recorded.length, enough:enough.length, exact:exact.length, average:exact.length?Math.round(mean(exact)):null, quality:quality.length, good:quality.filter(d=>d.quality===3).length, energy:energy.length, high:energy.filter(d=>d.energy===3).length, regularity:gaps.length?Math.round(mean(gaps)):null, pairs:gaps.length, enoughEnergy,shortEnergy}
}

type Form = { attempt: string; wake: string; latency: string; count: string; awake: string; nap: string; caffeine: string; alcohol: string; notes: string; quality: string; energy: string }
const blank = ():Form => ({attempt:'',wake:'',latency:'',count:'',awake:'',nap:'',caffeine:'',alcohol:'',notes:'',quality:'',energy:''})
const asStr = (x:unknown) => x==null?'':String(x)
const fromDay = (d:SleepDay|undefined):Form => d?.detail ? {attempt:localInput(d.detail.attempt_at).slice(11),wake:localInput(d.detail.wake_at).slice(11),latency:asStr(d.detail.latency_min),count:asStr(d.detail.wake_count),awake:asStr(d.detail.awake_min),nap:asStr(d.detail.nap_min),caffeine:asStr(d.detail.late_caffeine),alcohol:asStr(d.detail.alcohol),notes:d.detail.notes??'',quality:asStr(d.quality),energy:asStr(d.energy)} : {...blank(),quality:asStr(d?.quality),energy:asStr(d?.energy)}
const int = (v:string) => v===''?null:Number(v)
const bool = (v:string) => v===''?null:v==='true'
// The selected day is the day of final awakening. If the bedtime clock time is later,
// sleep began on the previous local calendar day. Date arithmetic honors DST.
export function sleepWindow(day:string, attempt:string, wake:string) {
  if(!day||!attempt||!wake||attempt===wake)return null
  const startDay=new Date(`${day}T12:00:00`)
  if(attempt>wake)startDay.setDate(startDay.getDate()-1)
  const start=new Date(`${startDay.toLocaleDateString('sv-SE')}T${attempt}`), end=new Date(`${day}T${wake}`)
  const minutes=Math.round((end.valueOf()-start.valueOf())/60000)
  return Number.isFinite(minutes)&&minutes>0&&minutes<=1440?{start,end,minutes}:null
}

export function SleepDiaryEditor({onClose,onSaved,initialDay}:{onClose:()=>void;onSaved:()=>void;initialDay?:string}) {
  useBack(onClose)
  useEffect(()=>{const before=document.body.style.overflow; const app=document.querySelector<HTMLElement>('.app'); const inert=app?.inert; document.body.style.overflow='hidden'; if(app)app.inert=true; return()=>{document.body.style.overflow=before;if(app)app.inert=Boolean(inert)}},[])
  const [history,setHistory]=useState<History|null>(null),[day,setDay]=useState(initialDay??localDay()),[f,setF]=useState<Form>(blank),[error,setError]=useState(''),[busy,setBusy]=useState(false),[extra,setExtra]=useState(false)
  useEffect(()=>{let live=true; api<History>('/api/sleep/history?days=90').then(r=>{if(!live)return;if(!r?.detailed_enabled){setError('Подробная запись пока в тестовом режиме');return};setHistory(r);setF(fromDay(r.days.find(d=>d.date===day)))}).catch(()=>live&&setError('Не удалось загрузить историю'));return()=>{live=false}},[day])
  const edit = (k:keyof Form,v:string) => setF(x=>({...x,[k]:v}))
  const interval=sleepWindow(day,f.attempt,f.wake), window=interval?.minutes??null
  const awake = f.count==='0'?0:int(f.awake), lat=int(f.latency)
  const calc=window!=null&&lat!=null&&awake!=null&&window>=lat+awake&&window>0?window-lat-awake:null
  const save=async(e:React.FormEvent)=>{ e.preventDefault();setError(''); if(!interval||window==null){setError('Проверь даты и время: пробуждение должно быть в выбранный день после попытки уснуть');return}; if((lat??0)+(awake??0)>window){setError('Время засыпания и пробуждений больше интервала сна');return};setBusy(true);try{const r=await api('/api/sleep/diary',postJson({attempt_at:interval.start.toISOString(),wake_at:interval.end.toISOString(),latency_min:lat,wake_count:int(f.count),awake_min:awake,nap_min:int(f.nap),late_caffeine:bool(f.caffeine),alcohol:bool(f.alcohol),notes:f.notes.trim()||null,quality:int(f.quality),energy:int(f.energy)}));if(!r)throw new Error('Не удалось сохранить');onSaved();onClose()}catch(e){setError(e instanceof Error?e.message:'Не удалось сохранить')}finally{setBusy(false)}}
  return createPortal(<div role="dialog" aria-modal="true" aria-label="Дневник сна" className="sleep-editor sleep-editor-page"><div className="sleep-editor-content"><header className="sleep-page-header"><span className="sleep-kicker">NEXTLY / СОН</span><button type="button" className="link" autoFocus onClick={onClose}>Назад</button></header><section className="sleep-poster"><h2>Твоя <em>ночь</em></h2><p className="sub">Тестовый режим. Только вымышленные данные.</p>{calc!=null&&<strong className="sleep-big">≈ {duration(calc)}</strong>}</section>
    <form onSubmit={save} className="sleep-form"><label>День пробуждения<input type="date" value={day} max={localDay()} onChange={e=>setDay(e.target.value)} /></label>
      <div className="sleep-input-grid"><label>Когда пытался уснуть<input type="time" required value={f.attempt} onChange={e=>edit('attempt',e.target.value)} /></label>
      <label>Когда проснулся<input type="time" required value={f.wake} onChange={e=>edit('wake',e.target.value)} /></label></div>
      {interval&&<p className="sub sleep-interval">{f.attempt>f.wake?'Через полночь · ':''}{duration(interval.minutes)} между попыткой уснуть и подъёмом</p>}
      <div className="sleep-input-grid"><label>Засыпание, мин<input type="number" min="0" max="960" step="1" placeholder="Не помню" value={f.latency} onChange={e=>edit('latency',e.target.value)}/></label>
      <label>Просыпался, раз<input type="number" min="0" max="100" step="1" placeholder="0 — нет" value={f.count} onChange={e=>edit('count',e.target.value)}/></label></div>
      {f.count!=='0'&&<label>Минут бодрствования суммарно<input type="number" min="0" max="960" step="1" placeholder="Не помню" value={f.awake} onChange={e=>edit('awake',e.target.value)}/></label>}
      <div className="sleep-form-choice"><span>Каким был сон?</span><div>{qualities.slice(1).map((q,i)=><button type="button" key={q} aria-pressed={f.quality===String(i+1)} onClick={()=>edit('quality',String(i+1))}>{q}</button>)}</div></div>
      <div className="sleep-form-choice"><span>Сколько сил?</span><div>{energies.slice(1).map((q,i)=><button type="button" key={q} aria-pressed={f.energy===String(i+1)} onClick={()=>edit('energy',String(i+1))}>{q}</button>)}</div></div>
      <button className="link sleep-extra" type="button" onClick={()=>setExtra(!extra)} aria-expanded={extra}>{extra?'−':'+'} Дополнительные детали</button>
      {extra&&<><label>Дневной сон, минуты<input type="number" min="0" max="720" step="1" placeholder="Не указано" value={f.nap} onChange={e=>edit('nap',e.target.value)}/></label>{([['caffeine','Кофеин вечером'],['alcohol','Алкоголь']] as const).map(([k,label])=><label key={k}>{label}<select value={f[k]} onChange={e=>edit(k,e.target.value)}><option value="">Не указано</option><option value="true">Да</option><option value="false">Нет</option></select></label>)}<label>Заметки<textarea maxLength={300} value={f.notes} onChange={e=>edit('notes',e.target.value)} placeholder="Необязательно"/></label></>}
      {error&&<p className="error" role="alert">{error}</p>}<button className="btn" disabled={busy||!history?.detailed_enabled} type="submit">{busy?'Сохраняем…':'Сохранить сон'}</button>
    </form></div></div>,document.body)
}

export default function SleepProgress(_props:{days:number}) {
  const [history,setHistory] = useState<History|null>(null),[error,setError]=useState(false),[selected,setSelected]=useState<string|null>(null),[edit,setEdit]=useState(false),[editDay,setEditDay]=useState<string|undefined>(undefined),[reload,setReload]=useState(0)
  useEffect(()=>{let live=true;setHistory(null);setError(false);api<History>('/api/sleep/history?days=90').then(r=>{if(live)r?setHistory(r):setError(true)}).catch(()=>live&&setError(true));return()=>{live=false}},[reload])
  if(error)return <section className="card"><p role="alert">Не удалось загрузить сон.</p><button className="link" onClick={()=>setReload(x=>x+1)}>Повторить</button></section>
  if(!history)return <Skeletons rows={2} tall/>
  const month=localDay().slice(0,7), today=localDay(), elapsed=Number(today.slice(-2))
  const rows=history.days.filter(d=>d.date.startsWith(month)&&d.date<=today),st=sleepStats(rows),chosen=rows.find(d=>d.date===selected)??([...rows].reverse().find(d=>d.sleep!=null||d.quality!=null||d.energy!=null||d.detail)??null)
  const monthStart=new Date(`${month}-01T12:00:00`), offset=(monthStart.getDay()+6)%7
  return <><section className="card sleep-poster"><span className="sleep-kicker">NEXTLY / ВОССТАНОВЛЕНИЕ</span><h2>Мой <em>сон</em></h2><div className="sleep-summary"><div><strong>{st.recorded}<small> / {elapsed}</small></strong><span>записано ночей</span></div><div><strong>{st.enough}{st.recorded>0&&<small> / {st.recorded}</small>}</strong><span>от 7 часов</span></div><div><strong>{st.average==null?'—':duration(st.average)}</strong><span>{st.exact?'среднее по подробным':'точных записей нет'}</span></div></div><div className="sleep-summary sleep-quality-summary"><div><strong>{st.good}{st.quality>0&&<small> / {st.quality}</small>}</strong><span>крепкий сон</span></div><div><strong>{st.high}{st.energy>0&&<small> / {st.energy}</small>}</strong><span>много сил</span></div><div><strong>{st.regularity==null?'—':`${st.regularity} мин`}</strong><span>изменение подъёма</span></div></div>{st.pairs>0&&<p className="sub">Средняя разница времени подъёма между соседними записанными днями ({st.pairs} пар).</p>}{st.enoughEnergy.length>=5&&st.shortEnergy.length>=5&&<p className="sub">Высокая энергия: {st.enoughEnergy.filter(d=>d.energy===3).length} из {st.enoughEnergy.length} после 7+ часов; {st.shortEnergy.filter(d=>d.energy===3).length} из {st.shortEnergy.length} после более короткого сна. Это наблюдение, не причина.</p>}{history.detailed_enabled&&<button className="link sleep-edit-link" onClick={()=>{setEditDay(localDay());setEdit(true)}}>+ Записать сон</button>}</section>
    {!st.recorded&&<p className="sub sleep-note">Отвечай на утренний вопрос на главной, чтобы здесь появилась история.</p>}
    <section className="card sleep-history"><h2>Сон <em>по дням</em></h2><p className="sub">Цвет показывает качество, а не количество часов.</p><div className="sleep-months"><div><h3>{monthStart.toLocaleDateString('ru-RU',{month:'long'})} {monthStart.getFullYear()}</h3><div className="sleep-grid">{['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].map(d=><span className="sleep-weekday" key={d}>{d}</span>)}{Array.from({length:offset},(_,i)=><span key={'offset'+i} aria-hidden="true"/>)}{rows.map(d=><button key={d.date} type="button" data-quality={d.quality??0} data-logged={d.sleep!=null||d.detail!=null||d.energy!=null||d.quality!=null} aria-label={`${dayLabel(d.date)}: ${d.detail?.duration_min!=null?duration(d.detail.duration_min):bands[d.sleep??0]||'нет времени'}, ${qualities[d.quality??0]||'качество не указано'}`} aria-pressed={chosen?.date===d.date} onClick={()=>setSelected(d.date)}>{Number(d.date.slice(-2))}</button>)}</div></div></div><div className="sleep-legend"><span data-quality="1">Плохой</span><span data-quality="2">Нормальный</span><span data-quality="3">Крепкий</span><span>Нет оценки</span></div>{chosen&&<div className="sleep-night"><h3>{dayLabel(chosen.date)}</h3><strong>{chosen.detail?.duration_min!=null?`≈ ${duration(chosen.detail.duration_min)}`:bands[chosen.sleep??0]||'Длительность не указана'}</strong><p>{qualities[chosen.quality??0]||'Качество не указано'} · Сил: {energies[chosen.energy??0]||'нет записи'}</p>{chosen.detail&&<p className="sub">Ночных пробуждений: {chosen.detail.wake_count??'не указано'} · Засыпание: {chosen.detail.latency_min==null?'не указано':`${chosen.detail.latency_min} мин`}</p>}{history.detailed_enabled&&<button className="link" onClick={()=>{setEditDay(chosen.date);setEdit(true)}}>Уточнить запись</button>}</div>}</section>
    {st.exact>0&&<section className="card sleep-history"><h2>Длительность <em>сна</em></h2><div className="sleep-bars" role="img" aria-label={`Оценочная длительность ${st.exact} ночей; дни без подробной записи оставлены пустыми`} style={{gridTemplateColumns:`repeat(${rows.length},minmax(0,1fr))`}}>
      <div className="sleep-seven-line" style={{bottom:`${420/Math.max(720,...rows.map(d=>d.detail?.duration_min??0))*100}%`}}><span>7 ч</span></div>
      {rows.map(d=><div key={d.date} className="sleep-bar-col" title={`${dayLabel(d.date)}: ${d.detail?.duration_min==null?'нет точной записи':duration(d.detail.duration_min)}`}><i style={{height:d.detail?.duration_min==null?'0':`${d.detail.duration_min/Math.max(720,...rows.map(d=>d.detail?.duration_min??0))*100}%`}}/></div>)}
      </div><div className="sleep-bars-ends"><span>{dayLabel(rows[0].date)}</span><span>{dayLabel(rows[rows.length-1].date)}</span></div><p className="sub">Оценка по введённому времени, без предположений для быстрых ответов.</p></section>}

    {edit&&<SleepDiaryEditor initialDay={editDay} onClose={()=>setEdit(false)} onSaved={()=>setReload(x=>x+1)}/>}</>
}
