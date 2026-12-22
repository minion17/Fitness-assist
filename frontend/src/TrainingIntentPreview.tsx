import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { api, postJson } from './telegram'
import { Icon } from './icons'
import { Mascot } from './Mascot'
import type { ProfileData } from './profile'
import type { ProgramDraft, VerifiedTrainingRequest } from './ProgramBuilder'
import {formatTrainingDate, type TrainingSchedule} from './types'
import TrainingFocusFields, { EMPTY_FOCUS, checkTrainingFocus, trainingPayload, type TrainingIntake } from './TrainingFocusFields'

const GOALS = [
  ['lose_fat', 'Снизить долю жира', 'fat-loss', 'female'],
  ['gain_muscle', 'Набрать мышцы', 'muscle-gain', 'male'],
  ['maintain', 'Поддерживать форму', 'maintain', 'female'],
  ['recompose', 'Снизить долю жира и набрать мышцы', 'recomposition', 'female'],
] as const
const ROLE_LABELS:Record<string,string> = {knee:"Колено / ноги",hip:"Разгибание бедра",press:"Горизонтальный жим",row:"Горизонтальная тяга",vertical_pull:"Вертикальная тяга",vertical_press:"Жим вверх",hamstrings:"Сгибание колена",core:"Корпус",biceps:"Бицепс",triceps:"Трицепс",calves:"Голень",glutes:"Ягодицы"}
const GEAR: [string, string[]][] = [
  ['Штанга', ['Штанга']], ['Стойки', ['Стойки']], ['Скамья', ['Скамья']], ['EZ-гриф', ['EZ-гриф']],
  ['Гантели', ['Гантели', 'Гантель']], ['Гиря', ['Гиря', 'Гири']],
  ['Турник', ['Турник']], ['Брусья', ['Брусья']], ['Резиновая петля', ['Резина']],
  ['Эспандер', ['Эспандер']], ['Блочный тренажёр', ['Блок']], ['Другие тренажёры', ['Тренажёр']],
  ['Устойчивая опора', ['Платформа']],
]

const GEAR_GROUPS = [
  {name:'Веса и оборудование',icon:'dumbbell',items:[GEAR[0],GEAR[1],GEAR[3],GEAR[5],GEAR[2],GEAR[4]]},
  {name:'Свой вес и аксессуары',icon:'home',items:[GEAR[6],GEAR[7],GEAR[8],GEAR[12],GEAR[9]]},
  {name:'Тренажёры',icon:'settings',items:GEAR.slice(10,12)},
] as const
const RHYTHMS = [
  {id:'profile',label:'По анкете',name:'Обычная неделя по анкете',description:'Используем твой привычный график из анкеты'},
  {id:'weekly',label:'По дням',name:'Свои дни недели',description:'Укажи дни, в которые удобно тренироваться'},
  {id:'flexible',label:'Свободный',name:'Свободный график',description:'Занимайся в удобные дни, следуя порядку тренировок'},
  {id:'2_2',label:'2/2',name:'2/2 · два рабочих, два выходных',description:'Одна тренировка на первом выходном каждого цикла'},
  {id:'7_7',label:'7/7',name:'Вахта 7/7 · тренировки на межвахте',description:'Тренировки в неделю отдыха'},
] as const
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
export default function TrainingIntentPreview({ profileGoal, profileSex, initialIntake, profileEquipment, initiallyOpen, initialRequest, profileMinutes, replacing, sourceName, onCancel, onSave }: {
  profileGoal: string; profileSex?: ProfileData['sex']; initiallyOpen?: boolean; initialIntake?: TrainingIntake | null; profileEquipment?: string[] | null; initialRequest?:VerifiedTrainingRequest; profileMinutes?:number|null; replacing?:boolean; sourceName?:string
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
      <div className="intent-hero-copy"><h1>Мои цели</h1>
        <p>{replacing ? "Новый план. Твоя история сохранится." : "План под твою цель, инвентарь и ритм жизни."}</p>
        {sourceName && <small className="intent-source">Сейчас · {sourceName}</small>}
      </div>
      <div className="intent-hero-next"><Mascot decorative emotion="encouraging"/></div>
    </header>
    <form onSubmit={submit}>
      <fieldset disabled={loading || saving} className="intent-form">
        <section className="intent-section intent-goals">
          <div className="intent-section-head"><span aria-hidden="true">1.</span><h2>Цель</h2></div>
          <div className="intent-goal-grid" role="radiogroup" aria-label="Цель по форме">
            {GOALS.map(([id, label, photo, fallbackSex]) => <label className="intent-goal" key={id}>
              <input type="radio" name={uid+'-goal'} value={id} checked={goal===id} onChange={()=>{setGoal(id);clear()}} />
              <span className="intent-goal-art" aria-hidden="true"><img src={'/images/training-goals/'+photo+'-'+(profileSex==='male'||profileSex==='female'?profileSex:fallbackSex)+'.jpg'} alt="" /></span>
              <span className="intent-goal-mark" aria-hidden="true"><Icon name="tick" size={17}/></span>
              <span className="intent-goal-name">{label}</span>
            </label>)}
          </div>
        </section>
        <section className="intent-section intent-focus">
          <div className="intent-section-head"><span aria-hidden="true">2.</span><h2>Силовой акцент</h2><small>необязательно</small></div>
          <TrainingFocusFields value={intake} onChange={next => { setIntake(next); clear() }} />
        </section>
        <section className="intent-section">
          <div className="intent-section-head"><span aria-hidden="true">3.</span><h2>Инвентарь</h2><span className="intent-gear-count" aria-live="polite"><b>{gear.length}</b><small>выбрано</small></span></div>
          <div className="intent-gear-head"><p className="intent-hint">Что есть под рукой?</p><button type="button" className="intent-clear" aria-pressed={!gear.length} onClick={()=>{setGear([]);clear()}}>{!gear.length&&<Icon name="tick" size={15}/>}Без инвентаря</button></div>
          <div className="intent-equipment">
            {GEAR_GROUPS.map(group=><div key={group.name} className="intent-gear-group" role="group" aria-label={group.name}>
              <h3><Icon name={group.icon} size={19}/>{group.name}</h3>
              <div className="intent-gear-options">{group.items.map(([label])=><label key={label} className="intent-choice intent-gear-option">
                <input type="checkbox" aria-label={label} checked={gear.includes(label)} onChange={e=>{
                  const checked=e.target.checked
                  setGear(prev=>checked?[...prev,label]:prev.filter(item=>item!==label))
                  clear()
                }}/><span>{label}</span><i aria-hidden="true">{gear.includes(label)&&<Icon name="tick" size={13}/>}</i>
              </label>)}</div>
            </div>)}
          </div>
          {barbell && gear.includes('Штанга') && <label className="intent-field">Минимальный шаг общего веса штанги
            <select value={step} onChange={e => { setStep(e.target.value); clear() }}>
              <option value="">Не знаю / без автоматического подбора веса</option>
              {[0.5, 1, 2, 2.5, 5].map(n => <option key={n} value={n}>{n} кг</option>)}
            </select>
          </label>}
        </section>
        <section className="intent-section">
          <div className="intent-section-head"><span aria-hidden="true">4.</span><h2>Твой ритм</h2></div>
          <div className="intent-rhythm">
            <p className="intent-field-caption">График тренировок</p>
            <div className="intent-rhythm-options" role="radiogroup" aria-label="График тренировок">
              {RHYTHMS.map(item=><label key={item.id} className={'intent-choice intent-rhythm-option'+(item.id==='2_2'||item.id==='7_7'?' is-shift':'')}>
                <input type="radio" name={uid+'-rhythm'} aria-label={item.name} value={item.id} checked={mode===item.id} onChange={()=>{setMode(item.id);clear()}}/>
                <span>{item.label}</span>
              </label>)}
            </div>
            <p className="intent-hint intent-rhythm-note">{RHYTHMS.find(item=>item.id===mode)?.description}.</p>
          </div>
          {rotating && <label className="intent-field">Первый выходной<input type="date" value={anchor} onChange={e=>{setAnchor(e.target.value);clear()}} required/></label>}
          {(mode==='7_7'||free) && <div className="intent-field intent-meter"><div className="intent-meter-head"><span>{free?'Тренировок в круге':'Тренировок за неделю отдыха'}</span><strong>{sessions}</strong></div>
            <div className="intent-scale intent-scale-three" role="radiogroup" aria-label={free?'Тренировок в круге':'Тренировок за неделю отдыха'}>
              {[2,3,4].map(n=><label key={n} className="intent-choice intent-tick"><input type="radio" aria-label={String(n)} name={uid+'-sessions'} checked={sessions===n} onChange={()=>{setSessions(n);clear()}}/><span>{n}</span></label>)}
            </div>
          </div>}
          {mode==='weekly' && <div className="intent-week"><div className="intent-week-head"><span>Дни тренировок</span><strong>{weekdays.length}<small> в неделю</small></strong></div>
            <div className="intent-weekdays" role="group" aria-label="Дни недели">{['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].map((day,i)=><label className="intent-choice intent-day" key={day}>
              <input type="checkbox" aria-label={day} checked={weekdays.includes(i)} onChange={e=>{setWeekdays(prev=>e.target.checked?[...prev,i].sort((a,b)=>a-b):prev.filter(x=>x!==i));clear()}}/><span>{day}</span><i aria-hidden="true"><Icon name="tick" size={15}/></i></label>)}</div>
            <p className="intent-hint">2–4 дня, с временем на восстановление.</p>
          </div>}
          <div className="intent-field intent-meter">
            <div className="intent-meter-head"><span>Время на тренировку</span><strong>{minutes||profileMinutes||45}<small> мин</small></strong></div>
            <div className="intent-scale intent-time" role="radiogroup" aria-label="Время на тренировку">
              {[20,30,45,60,90].map(n=><label className="intent-choice intent-tick" key={n}><input type="radio" name={uid+'-minutes'} value={n} aria-label={n+' мин'} checked={minutes===String(n)} onChange={()=>{setMinutes(String(n));clear()}}/><span>{n}</span></label>)}
              <label className="intent-choice intent-profile-time"><input type="radio" name={uid+'-minutes'} value="" aria-label={'По анкете · '+(profileMinutes??45)+' мин'} checked={minutes===''} onChange={()=>{setMinutes('');clear()}}/><span><Icon name={minutes===''?'tick':'repeat'} size={15}/> По анкете · {profileMinutes??45} мин</span></label>
            </div>
          </div>
          <div className="intent-field intent-meter">
            <div className="intent-meter-head"><span>Длительность блока</span><strong>{weeks}<small> {rotating||free?(weeks===4?"круга":"кругов"):weeks===4?"недели":"недель"}</small></strong></div>
            <div className="intent-scale intent-scale-three intent-blocks" role="radiogroup" aria-label="Длительность блока">
              {[4,8,12].map(n=><label className="intent-choice intent-tick" key={n}><input type="radio" name={uid+'-weeks'} value={n} checked={weeks===n} aria-label={n+' '+(rotating||free?(n===4?'круга':'кругов'):n===4?'недели':'недель')+' по плану'} onChange={()=>{setWeeks(n);clear()}}/><span>{n}</span></label>)}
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
      <p className="sub">{result.cycle_weeks} {result.schedule && result.schedule.kind !== "weekly" ? (result.cycle_weeks===4?"круга":"кругов") : result.cycle_weeks === 4 ? "недели" : "недель"} по плану. {result.explanation}</p>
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
