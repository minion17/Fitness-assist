import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { api, postJson } from './telegram'
import type { ProgramDraft, VerifiedTrainingRequest } from './ProgramBuilder'
import {formatTrainingDate, type TrainingSchedule} from './types'
import TrainingFocusFields, { EMPTY_FOCUS, checkTrainingFocus, trainingPayload, type TrainingIntake } from './TrainingFocusFields'

const GOALS = [
  ['lose_fat', 'Снизить долю жира', 'bodyweight_lunge.jpg'],
  ['gain_muscle', 'Набрать мышцы', 'dumbbell_row.webp'],
  ['maintain', 'Поддерживать форму', 'pushup_floor.webp'],
  ['recompose', 'Снизить долю жира и набрать мышцы', 'barbell_squat.webp'],
] as const
const ROLE_LABELS:Record<string,string> = {knee:"Колено / ноги",hip:"Разгибание бедра",press:"Горизонтальный жим",row:"Горизонтальная тяга",vertical_pull:"Вертикальная тяга",vertical_press:"Жим вверх",hamstrings:"Сгибание колена",core:"Корпус",biceps:"Бицепс",triceps:"Трицепс",calves:"Голень",glutes:"Ягодицы"}
const GEAR: [string, string[]][] = [
  ['Штанга', ['Штанга']], ['Стойки', ['Стойки']], ['Скамья', ['Скамья']], ['EZ-гриф', ['EZ-гриф']],
  ['Гантели', ['Гантели', 'Гантель']], ['Гиря', ['Гиря', 'Гири']],
  ['Турник', ['Турник']], ['Брусья', ['Брусья']], ['Резиновая петля', ['Резина']],
  ['Эспандер', ['Эспандер']], ['Блочный тренажёр', ['Блок']], ['Другие тренажёры', ['Тренажёр']],
  ['Устойчивая опора', ['Платформа']],
]

type Preview = {
  goal_label: string
  training_request?: VerifiedTrainingRequest
  schedule?: TrainingSchedule
  schedule_dates?: string[]
  cycle_weeks: number
  strength_target?: ProgramDraft["strength_target"]
  explanation: string
  quality?: { status: "limited" | "calibration" | "ready_to_review"; calibration_exercises: number; repairs?:number; sets_per_rotation: Record<string,number>; limitations: {code:string;message:string}[]; calendar_volume?: {from:string;to:string;sessions:number;sets_by_role:Record<string,number>}[] }
  days: { name: string; estimated_minutes: number; exercises: {
    exercise_id: number; name: string; sets: number; reps: string; rest_seconds: number; priority: boolean; planned_weights?: (number|null)[] | null; emphasis?: "work" | "light" | "volume"; role?: string; notes?: string; unit?: "reps" | "seconds"; load_step_kg?: number | null
  }[] }[]
}

function gearConfirmed(priority: string) { return ['bench', 'squat', 'deadlift', 'powerlifting'].includes(priority) }

function defaultGoal(goal: string) {
  if (goal === 'fat_loss' || goal === 'weight_loss') return 'lose_fat'
  if (goal === 'muscle_gain' || goal === 'mass_gain') return 'gain_muscle'
  return 'maintain'
}

const EQUIPMENT_LABELS: Record<string,string> = {
  kettlebell:'Гиря', dumbbells:'Гантели', barbell:'Штанга', bench:'Скамья',
  cable_machine:'Блочный тренажёр', machine:'Другие тренажёры',
}
export default function TrainingIntentPreview({ profileGoal, initialIntake, profileEquipment, initiallyOpen, initialRequest, profileMinutes, replacing, sourceName, onCancel, onSave }: {
  profileGoal: string; initiallyOpen?: boolean; initialIntake?: TrainingIntake | null; profileEquipment?: string[] | null; initialRequest?:VerifiedTrainingRequest; profileMinutes?:number|null; replacing?:boolean; sourceName?:string
  onCancel?:()=>void; onSave: (draft: ProgramDraft) => Promise<void>
}) {
  const uid = useId()
  const [goal, setGoal] = useState(initialRequest?.goal ?? defaultGoal(profileGoal))
  const [intake, setIntake] = useState(initialIntake ?? (initialRequest ? {priority:initialRequest.priority,benchmarks:initialRequest.benchmarks??{},target_reps:initialRequest.target_reps,target_weight_kg:initialRequest.target_weight_kg}:EMPTY_FOCUS))
  const {priority} = intake
  const [weeks, setWeeks] = useState<number>(initialRequest?.cycle_weeks ?? 8)
  const [mode, setMode] = useState<TrainingSchedule['kind'] | 'profile'>(initialRequest?.schedule?.kind ?? 'profile')
  const [anchor, setAnchor] = useState(()=>initialRequest?.schedule && 'anchor' in initialRequest.schedule && initialRequest.schedule.anchor || new Date().toLocaleDateString('sv-SE'))
  const [sessions,setSessions] = useState(initialRequest?.schedule && 'sessions' in initialRequest.schedule ? initialRequest.schedule.sessions : 3)
  const [weekdays,setWeekdays] = useState(initialRequest?.schedule?.kind==='weekly' ? initialRequest.schedule.weekdays : [0,2,4])
  const rotating = mode === '2_2' || mode === '7_7'
  const free = mode === 'flexible'
  const schedule: TrainingSchedule | undefined = mode === 'weekly' ? {kind:mode,weekdays}
    : mode === '2_2' ? {kind:mode,anchor}
    : mode === '7_7' ? {kind:mode,anchor,sessions}
    : free ? {kind:'flexible',sessions} : undefined
  const [step, setStep] = useState(initialRequest?.barbell_step_kg != null ? String(initialRequest.barbell_step_kg) : '')
  const [minutes,setMinutes]=useState(initialRequest?.session_minutes ? String(initialRequest.session_minutes) : '')
  const barbell = gearConfirmed(priority)
  const [gear, setGear] = useState<string[]>(() => initialRequest ? GEAR.filter(([,names])=>names.some(name=>initialRequest.equipment.includes(name))).map(([label])=>label) : (profileEquipment ?? []).flatMap(k=>EQUIPMENT_LABELS[k] ? [EQUIPMENT_LABELS[k]] : []))
  const [result, setResult] = useState<Preview | null>(null)
  const resultRef = useRef<HTMLElement>(null)
  useEffect(() => {
    if (result) resultRef.current?.scrollIntoView?.({block:'start', behavior:'auto'})
  }, [result])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const clear = () => { setResult(null); setError('') }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (loading) return
    clear()
    const problem = checkTrainingFocus(intake)
    if (problem) { setError(problem); return }
    if ((rotating && !anchor) || (mode === 'weekly' && (weekdays.length < 2 || weekdays.length > 4))) {
      setError('Укажи первый выходной или от 2 до 4 дней недели'); return
    }
    setLoading(true)
    try {
      const equipment = GEAR.flatMap(([label, names]) => gear.includes(label) ? names : [])
      const preview = await api<Preview>('/api/programs/generate/preview', postJson({ goal, priority, equipment, cycle_weeks: weeks,
        barbell_step_kg: barbell && gear.includes("Штанга") && step ? Number(step) : null,
        target_reps:intake.target_reps, target_weight_kg:intake.target_weight_kg ?? (intake.target_reps ? null : undefined),
        ...(schedule ? {schedule} : {}),
        ...(minutes ? {session_minutes:Number(minutes)} : {}),
        ...(Object.keys(trainingPayload(intake).benchmarks).length ? {benchmarks:trainingPayload(intake).benchmarks} : {}),
 }))
      if (!preview) throw new Error('Войди, чтобы посмотреть план')
      setResult(preview)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не получилось собрать план')
    } finally { setLoading(false) }
  }

  async function save() {
    if (!result || saving) return
    if (!result.training_request) { setError("Сервер не подтвердил расчёт. Обнови версию приложения и сформируй план заново."); return }
    setSaving(true); setError('')
    try {
      await onSave({
        adaptive: true,
        ...(result.training_request ? {training_request:result.training_request} : {}),
        training_intake: trainingPayload(intake),
        cycle_weeks: result.cycle_weeks,
        ...(result.schedule ? {schedule:result.schedule} : {}),
        ...(result.strength_target ? { strength_target: result.strength_target } : {}),
        name: `Мой план · ${result.goal_label}`,
        days: result.days.map(d => ({ name: d.name, exercises: d.exercises.map(i => ({
          exercise_id: i.exercise_id, sets: i.sets, reps: i.reps, rest_seconds: i.rest_seconds, load_step_kg: i.load_step_kg, notes:i.notes, unit:i.unit,
          ...(i.planned_weights ? {planned_weights:i.planned_weights} : {}),
        })) })),
      })
      setResult(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не получилось сохранить')
    } finally { setSaving(false) }
  }

  const content = <>
    <header className="intent-hero">
      <div className="intent-hero-top"><span>NEXTLY / ТРЕНИРОВКИ</span>{onCancel && <button type="button" className="intent-back" disabled={saving} onClick={onCancel} aria-label="Отмена">← Назад</button>}</div>
      <h1>{replacing ? "Изменить цель и условия" : "Персональная программа"}</h1>
      <p>{replacing ? "Новый план. Твоя история сохранится." : "План под твою цель, инвентарь и ритм жизни."}</p>
      {sourceName && <small className="intent-source">Сейчас · {sourceName}</small>}
    </header>
    <form onSubmit={submit}>
      <fieldset disabled={loading || saving} className="intent-form">
        <section className="intent-section intent-goals">
          <div className="intent-section-head"><span aria-hidden="true">01</span><h2>Цель</h2></div>
          <div className="intent-goal-grid" role="radiogroup" aria-label="Цель по форме">
            {GOALS.map(([id, label, photo]) => <label className="intent-goal" key={id}>
              <input type="radio" name={uid+'-goal'} value={id} checked={goal===id} onChange={()=>{setGoal(id);clear()}} />
              <span className="intent-goal-art" aria-hidden="true"><img src={'/images/workout-guide/'+photo} alt="" /></span>
              <span className="intent-goal-mark" aria-hidden="true">✓</span>
              <span className="intent-goal-name">{label}</span>
            </label>)}
          </div>
        </section>
        <section className="intent-section intent-focus">
          <div className="intent-section-head"><span aria-hidden="true">02</span><h2>Силовой акцент</h2><small>необязательно</small></div>
          <TrainingFocusFields value={intake} onChange={next => { setIntake(next); clear() }} />
        </section>
        <section className="intent-section">
          <div className="intent-section-head"><span aria-hidden="true">03</span><h2>Инвентарь</h2><small>{gear.length ? 'Выбрано: '+gear.length : 'Свой вес'}</small></div>
          <p className="intent-hint">Отметь только то, что есть в твоём зале или дома.</p>
          <button type="button" className="intent-clear" aria-pressed={!gear.length} onClick={()=>{setGear([]);clear()}}>Без инвентаря</button>
          <div className="training-intent-gear intent-equipment">{GEAR.map(([label]) => <label key={label} className="intent-choice">
            <input type="checkbox" aria-label={label} checked={gear.includes(label)} onChange={e => {
              const checked = e.target.checked
              setGear(prev => checked ? [...prev, label] : prev.filter(item => item !== label))
              clear()
            }} /><span>{label}</span><i aria-hidden="true">✓</i>
          </label>)}</div>
          {barbell && gear.includes('Штанга') && <label className="intent-field">Минимальный шаг общего веса штанги
            <select value={step} onChange={e => { setStep(e.target.value); clear() }}>
              <option value="">Не знаю / без автоматического подбора веса</option>
              {[0.5, 1, 2, 2.5, 5].map(n => <option key={n} value={n}>{n} кг</option>)}
            </select>
          </label>}
        </section>
        <section className="intent-section">
          <div className="intent-section-head"><span aria-hidden="true">04</span><h2>Твой ритм</h2></div>
          <label className="intent-field">График тренировок<select value={mode} onChange={e=>{setMode(e.target.value as typeof mode);clear()}}>
            <option value="profile">Обычная неделя по анкете</option>
            <option value="weekly">Свои дни недели</option>
            <option value="flexible">Свободный график</option>
            <option value="2_2">2/2 · два рабочих, два выходных</option>
            <option value="7_7">Вахта 7/7 · тренировки на межвахте</option>
          </select></label>
          {rotating && <label className="intent-field">Первый выходной<input type="date" value={anchor} onChange={e=>{setAnchor(e.target.value);clear()}} required/></label>}
          {mode==='2_2' && <p className="intent-hint">Одна тренировка A или B на первом выходном каждого цикла 2/2.</p>}
          {(mode==='7_7'||free) && <label className="intent-field">{free?'Тренировок в круге':'Тренировок за неделю отдыха'}<select value={sessions} onChange={e=>{setSessions(Number(e.target.value));clear()}}>
            {[2,3,4].map(n=><option key={n} value={n}>{n}</option>)}</select></label>}
          {mode==='weekly' && <><p className="intent-hint">Выбери 2–4 дня, оставляя время на восстановление.</p>
            <div className="intent-weekdays" role="group" aria-label="Дни недели">{['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].map((day,i)=><label className="intent-choice" key={day}>
              <input type="checkbox" checked={weekdays.includes(i)} onChange={e=>{setWeekdays(prev=>e.target.checked?[...prev,i].sort((a,b)=>a-b):prev.filter(x=>x!==i));clear()}}/><span>{day}</span></label>)}</div></>}
          <div className="intent-field">
            <span>Время на тренировку</span>
            <div className="intent-segments intent-time" role="radiogroup" aria-label="Время на тренировку">
              <label className="intent-choice intent-profile-time"><input type="radio" name={uid+'-minutes'} value="" checked={minutes===''} onChange={()=>{setMinutes('');clear()}}/><span>По анкете · {profileMinutes??45} мин</span></label>
              {[20,30,45,60,90].map(n=><label className="intent-choice" key={n}><input type="radio" name={uid+'-minutes'} value={n} checked={minutes===String(n)} onChange={()=>{setMinutes(String(n));clear()}}/><span>{n} мин</span></label>)}
            </div>
          </div>
          <div className="intent-field"><span>Длительность блока</span>
            <div className="intent-segments intent-blocks" role="radiogroup" aria-label="Длительность блока">
              {[4,8,12].map(n=><label className="intent-choice" key={n}><input type="radio" name={uid+'-weeks'} value={n} checked={weeks===n} aria-label={n+' '+(rotating||free?'кругов':n===4?'недели':'недель')+' по плану'} onChange={()=>{setWeeks(n);clear()}}/><span><b>{n}</b> {rotating||free?"кругов":n===4?"недели":"недель"}</span></label>)}
            </div>
          </div>
        </section>
        <button className="btn intent-cta" type="submit">{loading ? 'Собираю…' : 'Показать план'}</button>
      </fieldset>
    </form>
    {error && <p role="alert" className="error">{error}</p>}
    {result && <section className="intent-result" aria-live="polite" ref={resultRef}>
      <div className="intent-result-head"><small>ТВОЙ ПЛАН</small><h3>{result.goal_label}</h3><p>{result.days.length} {result.days.length===1?"тренировка":result.days.length<5?"тренировки":"тренировок"} в круге</p></div>
      {result.quality && <div className="training-intent-quality">
        <p className="sub">Проверены состав, доступный инвентарь и время занятия.{!!result.quality.repairs && ` Убрано дублирующих позиций: ${result.quality.repairs}.`}</p>
        {result.quality.limitations.length > 0 && <><b>Ограничения плана</b><ul>
          {result.quality.limitations.map((issue,index)=><li key={issue.code+index}>{issue.message}</li>)}
        </ul></>}
        {result.quality.calibration_exercises > 0 && <p className="sub">Калибровка нагрузки: {result.quality.calibration_exercises} упражнений. На первом занятии подбери комфортный вес или помощь, запиши выполненные повторы и усилие.</p>}
        <details><summary>Объём по двигательным задачам</summary><p className="sub">Рабочие подходы за один круг программы, не за календарную неделю.</p><ul>
          {Object.entries(result.quality.sets_per_rotation).map(([role,sets])=><li key={role}>{ROLE_LABELS[role] ?? role}: {sets}</li>)}
        </ul>{result.quality.calendar_volume?.map(w=><div key={w.from}><b>{formatTrainingDate(w.from)} – {formatTrainingDate(w.to)} · занятий: {w.sessions}</b>
          {w.sessions ? <ul>{Object.entries(w.sets_by_role).map(([role,sets])=><li key={role}>{ROLE_LABELS[role] ?? role}: {sets}</li>)}</ul> : <p className="sub">По выбранному графику занятий нет.</p>}</div>)}</details>
      </div>}
      <p className="sub">{result.cycle_weeks} {result.schedule && result.schedule.kind !== "weekly" ? "кругов" : result.cycle_weeks === 4 ? "недели" : "недель"} по плану. {result.explanation}</p>
      {result.schedule_dates?.length ? <p className="sub">Ближайшие занятия: {result.schedule_dates.map(formatTrainingDate).join(' · ')}. Пропуск не закрывает тренировку.</p> : null}
      {result.days.map((d, index) => <details className="intent-session" key={index}>
        <summary>{d.name} · ~{d.estimated_minutes} мин</summary>
        <ul>{d.exercises.map(i => <li key={i.exercise_id}>
          {i.priority ? <strong>{i.name}</strong> : i.name} · {i.sets} × {i.reps}{i.unit === "seconds" && !i.reps.includes("сек") && " сек"} {i.planned_weights?.[0] != null && ` · старт ${i.planned_weights[0].toLocaleString("ru-RU")} кг`} · отдых {i.rest_seconds} с{i.emphasis === "light" && " · лёгкий день"}{i.emphasis === "volume" && " · объёмный день"}{(i.notes || i.role) && <div className="sub">{i.notes || i.role}</div>}
        </li>)}</ul>
      </details>)}
      <button type="button" className="btn" disabled={saving} onClick={save}>{saving ? 'Сохраняю…' : replacing ? 'Сохранить и выбрать новый план' : 'Сохранить новой программой'}</button>
    </section>}
  </>
  return onCancel ? <div className="training-intent intent-page">{content}</div>
    : <details className="training-intent" open={initiallyOpen || undefined}><summary>Собрать адаптивную программу</summary>{content}</details>
}
