// A workout written in afterwards (no phone in the gym): a day of the program, today or yesterday, when and how long, and
// its sets prefilled from the plan. The server keeps it for progress and the coach; XP is half (backend past_workout).
import { useRef, useState } from 'react'
import WorkoutSummary from './WorkoutSummary'
import { resultFromHistory, type WorkoutResult } from './workoutShare'
import { explicitAddedLoad, usesWeight, weightLabel } from './exerciseLoad'
import { haptic } from './haptics'
import { plural } from './plural'
import { api, postJson } from './telegram'
import type { Program } from './types'

type Row = { number:number; reps: string; weight: string; assistance?: string }
type Result = { started_at?:string; completed_at?:string; xp_awarded: number; xp_note: string | null; tip: string | null }

const iso = (d: Date) => d.toLocaleDateString('sv-SE')
const firstNumber = (s: string) => s.match(/\d+/)?.[0] ?? ''
const num = (s: string) => Number(s.replace(',', '.')) || 0
const numericWeight = (weight:string) => /^\d+(?:[.,]\d+)?$/.test(weight.trim()) && Number.isFinite(Number(weight.replace(',', '.'))) && Number(weight.replace(',', '.'))<=500
const uuid=()=>globalThis.crypto?.randomUUID?.()??'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const n=Math.floor(Math.random()*16);return(c==='x'?n:(n&3)|8).toString(16)})

export default function PastWorkout({ program, dayId, onDone, onClose }: { program: Program; dayId: number; onDone: (xp: number) => void; onClose: () => void }) {
  const [id, setId] = useState(dayId)
  const day = program.days.find((d) => d.id === id) ?? program.days[0]
  const plan = (d: typeof day) => d.exercises.map((e) => Array.from({ length: e.sets }, (_, i): Row => ({ number:i+1,reps: firstNumber(e.reps), weight: !usesWeight(e) || e.planned_weights?.[i] == null ? '' : String(e.planned_weights[i]) })))
  const [rows, setRows] = useState<Row[][]>(() => plan(day))
  const [yesterday, setYesterday] = useState(false)
  const [start, setStart] = useState('')
  const [minutes, setMinutes] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<WorkoutResult | null>(null)
  const request = useRef<{fingerprint:string,id:string}|null>(null)
  const inFlight = useRef(false)
  const timingValid=/^([01]\d|2[0-3]):[0-5]\d$/.test(start)&&Number.isInteger(Number(minutes))&&num(minutes)>=5&&num(minutes)<=300

  const pick = (newId: number) => { setId(newId); const d = program.days.find((x) => x.id === newId); if (d) setRows(plan(d)) }
  const edit = (ei: number, si: number, patch: Partial<Row>) => setRows(rows.map((r, i) => i !== ei ? r : r.map((x, j) => j === si ? { ...x, ...patch } : x)))
  const timed = (ei: number) => day.exercises[ei].unit === 'seconds' || /сек/i.test(day.exercises[ei].reps)
  const band = (ei: number) => day.exercises[ei].source_id === "Band_Assisted_Pull-Up"
  const skill = (ei:number) => ['NEXTLY_Wall_Pushup','Incline_Push-Up'].includes(day.exercises[ei].source_id ?? '')
  const setup = (ei:number) => band(ei)||skill(ei)
  const sets = rows.flatMap((r, ei) => r.flatMap((x) => num(x.reps)>0 ? [{
    exercise_id: day.exercises[ei].exercise_id, ...(day.exercises[ei].planned_item_id&&x.number<=day.exercises[ei].sets?{planned_item_id:day.exercises[ei].planned_item_id}:{}),set_number:x.number, weight_kg: !band(ei) && usesWeight(day.exercises[ei]) ? num(x.weight) : 0,
    ...(setup(ei) && x.assistance?.trim() ? {assistance:x.assistance.trim()} : {}),
    ...(timed(ei) ? { duration_seconds: Math.round(num(x.reps)) } : { reps: Math.round(num(x.reps)) }),
  }] : []))

  async function save() {
    if(busy||inFlight.current||!timingValid||!sets.length)return
    if(rows.some((r,ei)=>r.some(x=>num(x.reps)>0&&(!Number.isInteger(num(x.reps))||num(x.reps)>(timed(ei)?86400:500))))) {
      setError('Проверь реальное число повторов или длительность каждого подхода');return
    }
    if (rows.some((r,ei)=>explicitAddedLoad(day.exercises[ei]) && r.some(x=>num(x.reps)>0 && !numericWeight(x.weight)))) {
      setError('Укажи фактический дополнительный вес: 0 кг, если без груза');return
    }
    if (rows.some((r,ei)=>usesWeight(day.exercises[ei]) && !setup(ei) && r.some(x=>num(x.reps)>0 && !numericWeight(x.weight)))) {
      setError('Вес: укажи фактическое число от 0 до 500 кг или убери подход без записи');return
    }
    if(rows.some((r,ei)=>skill(ei)&&r.some(x=>x.assistance?.trim() && (!/^\d{1,3}$/.test(x.assistance.trim())||Number(x.assistance)<1||Number(x.assistance)>300)))) {
      setError('Высота или расстояние опоры: от 1 до 300 см');return
    }
    inFlight.current=true;setBusy(true); setError('')
    try {
      const date = new Date(); if (yesterday) date.setDate(date.getDate() - 1)
      const payload={ program_day_id: day.id, ...(day.planned_round?{planned_round:day.planned_round}:{}), title: `${day.day_name} · ${program.name}`,
        day: iso(date), start, minutes: Math.round(num(minutes)), sets }
      const fingerprint=JSON.stringify(payload)
      if(request.current?.fingerprint!==fingerprint)request.current={fingerprint,id:uuid()}
      const r = await api<Result>('/api/workout-logs/past',postJson({...payload,client_request_id:request.current.id}))
      if (r) {
        const startedAt=new Date(`${iso(date)}T${start}:00`),completedAt=new Date(startedAt.getTime()+num(minutes)*60_000)
        const detail=sets.map(s=>({name:day.exercises.find(e=>e.exercise_id===s.exercise_id)?.name??'Упражнение',reps:'reps' in s?s.reps??null:null,duration_seconds:'duration_seconds' in s?s.duration_seconds??null:null,weight_kg:s.weight_kg}))
        const actual=resultFromHistory({title:day.day_name,started_at:r.started_at??startedAt.toISOString(),completed_at:r.completed_at??completedAt.toISOString(),after:true},detail)
        try{haptic('success')}catch{/* optional device feedback */}
        setResult({...actual,xp:r.xp_awarded,note:['Время указано вручную.',r.xp_note].filter(Boolean).join(' '),tip:r.tip});onDone(r.xp_awarded)
      }
    } catch (e) { setError(e instanceof Error && e.message ? e.message : 'Не сохранилось. Попробуй ещё раз') }
    inFlight.current=false;setBusy(false)
  }

  if(result)return <WorkoutSummary result={result} records={[]} onExit={onClose}/>

  return (
    <section className="past-workout">
      <div className="card-head"><h1>Записать после</h1><button className="link" onClick={onClose}>Отмена</button></div>
      <p className="sub">Укажи реальное время начала и продолжительность (5–300 минут). Проверь подходы и убери те, которые не выполнял. Такая запись не входит в дуэли и рейтинг чатов.</p>
      {program.days.length > 1 && <label className="past-field"><span>Тренировка</span>
        <select value={day.id} onChange={(e) => pick(Number(e.target.value))}>{program.days.map((d) => <option key={d.id} value={d.id}>{d.day_name}</option>)}</select></label>}
      <div className="checkin-row" role="radiogroup" aria-label="Когда">
        <button className="chip" role="radio" aria-checked={!yesterday} onClick={() => setYesterday(false)}>Сегодня</button>
        <button className="chip" role="radio" aria-checked={yesterday} onClick={() => setYesterday(true)}>Вчера</button>
      </div>
      <div className="past-row">
        <label className="past-field"><span>Начало</span><input type="time" value={start} onChange={(e) => setStart(e.target.value)} /></label>
        <label className="past-field"><span>Минут</span><input inputMode="numeric" placeholder="5–300" value={minutes} onChange={(e) => setMinutes(e.target.value.replace(/\D/g, '').slice(0, 3))} /></label>
      </div>
      {day.exercises.map((e, ei) => (
        <div className="card past-exercise" key={ei}>
          <b>{e.name}</b>
          {rows[ei].map((x, si) => (
            <div className={(usesWeight(e) || setup(ei)) ? "past-set" : "past-set no-weight"} key={si}>
              <span className="sub">{x.number}{x.number>e.sets?' +':''}</span>
              <label><input inputMode="numeric" aria-label={`${e.name}, подход ${x.number}: ${timed(ei) ? 'секунды' : 'повторы'}`} value={x.reps} onChange={(ev) => edit(ei, si, { reps: ev.target.value.replace(/\D/g, '').slice(0, 4) })} /> {timed(ei) ? 'сек' : 'повт.'}</label>
              {band(ei) ? <label><input aria-label={`${e.name}, подход ${x.number}: помощь резинки`} value={x.assistance ?? ''} maxLength={80} placeholder="Цвет, опора" onChange={ev=>edit(ei,si,{assistance:ev.target.value})}/></label> : skill(ei) ? <label><input aria-label={`${e.name}, подход ${x.number}: опора, см`} inputMode="numeric" maxLength={3} placeholder={e.source_id==='NEXTLY_Wall_Pushup'?'От стены':'Высота'} value={x.assistance??''} onChange={ev=>edit(ei,si,{assistance:ev.target.value})}/> см</label> :
              usesWeight(e) && <label><span className="sr-only">{weightLabel(e)}</span><input inputMode="decimal" aria-label={`${e.name}, подход ${x.number}: вес`} value={x.weight} placeholder="—" onChange={(ev) => edit(ei, si, { weight: ev.target.value.replace(/[^\d.,]/g, '').slice(0, 5) })} /> кг</label>}
              <button className="link" aria-label="Убрать подход" onClick={() => setRows(rows.map((r, i) => i === ei ? r.filter((_, j) => j !== si) : r))}>✕</button>
            </div>
          ))}
          <button className="link" onClick={() => setRows(rows.map((r, i) => i === ei ? [...r,{...(r[r.length-1]??{reps:firstNumber(e.reps),weight:''}),number:Math.max(e.sets,...r.map(x=>x.number))+1}] : r))}>+ подход</button>
        </div>
      ))}
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn" disabled={busy || !sets.length || !timingValid} onClick={save}>Сохранить · {sets.length} {plural(sets.length, 'подход', 'подхода', 'подходов')}</button>
    </section>
  )
}
