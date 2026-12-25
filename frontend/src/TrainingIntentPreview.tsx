import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { api, postJson } from './telegram'
import { ProOffer, useProAccess } from './ProAccess'
import TrainingProIntro from './TrainingProIntro'
import { Icon } from './icons'
import { Mascot } from './Mascot'
import type { ProfileData } from './profile'
import type { EquipmentSteps, MachineAccess, ProgramDraft, VerifiedTrainingRequest } from './ProgramBuilder'
import {formatTrainingDate, type TrainingSchedule, type TrainingPhase} from './types'
import TrainingFocusFields, { EMPTY_FOCUS, PRIORITIES, LOAD_ACTIVITIES, checkTrainingFocus, trainingPayload, type TrainingIntake } from './TrainingFocusFields'
import { GOAL_POSTERS as GOALS, defaultTrainingGoal, trainingGoalPhoto, trainingGoalTitle } from './trainingGoals'
import { MACHINE_LEVELS, MACHINES, machineAccessLabel } from './trainingMachines'
import { getExerciseGuideImage } from './KettlebellExercise'

const ROLE_LABELS:Record<string,string> = {knee:"Колено / ноги",hip:"Разгибание бедра",press:"Горизонтальный жим",row:"Горизонтальная тяга",vertical_pull:"Вертикальная тяга",vertical_press:"Жим вверх",hamstrings:"Сгибание колена",core:"Корпус",biceps:"Бицепс",triceps:"Трицепс",calves:"Голень",glutes:"Ягодицы"}
const MUSCLE_LABELS:Record<string,string>={chest:'Грудь',triceps:'Трицепс',biceps:'Бицепс',shoulders:'Плечи',quadriceps:'Квадрицепс',hamstrings:'Задняя поверхность бедра',glutes:'Ягодицы',calves:'Голени',lats:'Широчайшие','middle back':'Средняя часть спины','lower back':'Разгибатели спины',traps:'Трапеции',abdominals:'Корпус',forearms:'Предплечья',adductors:'Приводящие',abductors:'Отводящие',neck:'Шея'}
type CalendarDose = {from:string;to:string;sessions:number;sets_by_role:Record<string,number>;total_working_sets?:number;primary_sets?:Record<string,number>;secondary_sets?:Record<string,number>;unclassified_sets?:number;phase_labels?:string[]}
function DoseList({values,labels}:{values:Record<string,number>;labels:Record<string,string>}) {
  return <ul>{Object.entries(values).map(([key,sets])=><li key={key}>{labels[key]??key}: {sets}</li>)}</ul>
}
function BlockCalendar({weeks}:{weeks:CalendarDose[]}) {
  return <details className="intent-plan-explanation"><summary>Нагрузка по неделям</summary>
    <p className="sub">Прогноз всего блока при выполнении по графику. Основные и вспомогательные мышцы отмечены по каталогу; эти подходы не суммируются в норму на мышцу.</p>
    {weeks.map(w=><details className="intent-session" key={w.from}>
      <summary>{formatTrainingDate(w.from)} – {formatTrainingDate(w.to)} · {w.sessions ? `${w.sessions} зан. · ${w.total_working_sets??Object.values(w.sets_by_role).reduce((a,b)=>a+b,0)} подх.` : 'Отдых'}</summary>
      {w.sessions ? <div>
        {!!w.phase_labels?.length&&<p className="sub">{w.phase_labels.join(' · ')}</p>}
        <DoseList values={w.sets_by_role} labels={ROLE_LABELS}/>
        {!!Object.keys(w.primary_sets??{}).length&&<><b>Основные мышцы</b><DoseList values={w.primary_sets!} labels={MUSCLE_LABELS}/></>}
        {!!Object.keys(w.secondary_sets??{}).length&&<><b>Вспомогательные мышцы</b><DoseList values={w.secondary_sets!} labels={MUSCLE_LABELS}/></>}
        {!!w.unclassified_sets&&<p className="sub">Без подтверждённой мышечной разметки: {w.unclassified_sets} подх.</p>}
      </div>:<p className="sub">По выбранному графику занятий нет.</p>}
    </details>)}
  </details>
}
const GEAR: [string, string[]][] = [
  ['Штанга', ['Штанга']], ['Стойки', ['Стойки']], ['Скамья', ['Скамья']], ['EZ-гриф', ['EZ-гриф']],
  ['Гантели', ['Гантели', 'Гантель']], ['Гиря', ['Гиря', 'Гири']],
  ['Турник', ['Турник']], ['Брусья', ['Брусья']], ['Резиновая петля', ['Резина']],
  ['Эспандер', ['Эспандер']], ['Устойчивая опора', ['Платформа']],
]

const GEAR_GROUPS = [
  {name:'Веса и оборудование',icon:'dumbbell',items:GEAR.slice(0,6)},
  {name:'Свой вес и аксессуары',icon:'home',items:GEAR.slice(6)},
] as const
const RHYTHMS = [
  {id:'profile',label:'По анкете',name:'Обычная неделя по анкете',description:'Используем твой привычный график из анкеты'},
  {id:'weekly',label:'По дням недели',name:'Свои дни недели',description:'Укажи дни, в которые удобно тренироваться'},
  {id:'flexible',label:'Свободный',name:'Свободный график',description:'Выбери, сколько раз в неделю хочешь заниматься. Дни можно менять'},
  {id:'2_2',label:'2/2',name:'2/2 · два рабочих, два выходных',description:'Одна тренировка на первом выходном каждого цикла'},
  {id:'7_7',label:'7/7',name:'Вахта 7/7 · тренировки на межвахте',description:'Тренировки в неделю отдыха'},
] as const
type Preview = {
  goal_label: string
  training_request?: VerifiedTrainingRequest
  schedule?: TrainingSchedule
  schedule_dates?: string[]
  cycle_weeks: number
  phase_plan?:TrainingPhase[]
  strength_target?: ProgramDraft["strength_target"]
  explanation: string
  quality?: { status: "limited" | "calibration" | "ready_to_review"; calibration_exercises: number; repairs?:number; sets_per_rotation: Record<string,number>; limitations: {code:string;message:string}[]; calendar_volume?: CalendarDose[] }
  days: { name: string; estimated_minutes: number; exercises: {
    exercise_id: number; name: string; sets: number; reps: string; rest_seconds: number; priority: boolean; planned_weights?: (number|null)[] | null; emphasis?: "work" | "light" | "volume"; role?: string; notes?: string; unit?: "reps" | "seconds"; load_step_kg?: number | null
  }[] }[]
}

function ExercisePreviewThumb({name,index}:{name:string;index:number}) {
  const image = getExerciseGuideImage(name)
  const [loaded,setLoaded] = useState(false)
  return <span className={'intent-exercise-thumb'+(loaded ? ' has-image' : '')} aria-hidden="true">
    <Icon name="dumbbell" size={22}/>
    {image && <img src={image} alt="" loading="lazy" onLoad={()=>setLoaded(true)} onError={()=>setLoaded(false)}/>}
    <b>{index+1}</b>
  </span>
}

const WEEKDAYS = ['Пн','Вт','Ср','Чт','Пт','Сб','Вс']
const STEP_NAMES = ['Цель','Силовой акцент','Инвентарь','Твой ритм']
const BENCHMARK_NAMES: Record<string,string> = {bench:'Жим лёжа',squat:'Присед',deadlift:'Становая тяга',pullups:'Подтягивания',pushups:'Отжимания',dips:'Брусья'}
const BENCHMARK_MODES: Record<string,string> = {bodyweight:'с собственным весом',weighted:'с доп. весом',band:'с резиной',wall:'от стены',incline:'от опоры'}
const PROFILE_GEAR_LABELS: Record<string,string> = {
  kettlebell:'Гиря',dumbbells:'Гантели',barbell:'Штанга',bench:'Скамья',band:'Резина / эспандер',
  bodyweight:'Собственный вес',pullup_bar:'Турник / брусья',cable_machine:'Блочный тренажёр',
  machine:'Силовые тренажёры',treadmill:'Беговая дорожка',exercise_bike:'Велотренажёр'
}
const EQUIPMENT_LABELS: Record<string,string> = {
  kettlebell:'Гиря', dumbbells:'Гантели', barbell:'Штанга', bench:'Скамья',
}
export default function TrainingIntentPreview({ profileGoal, profileSex, initialIntake, profileEquipment, initiallyOpen, initialRequest, profileMinutes, profileTrainingDays, profileSessions, replacing, onCancel, onSave, startEditing = false, canChange = true, readOnlyReason, proGated = false }: {
  profileGoal: string; profileSex?: ProfileData['sex']; initiallyOpen?: boolean; initialIntake?: TrainingIntake | null; profileEquipment?: string[] | null; initialRequest?:VerifiedTrainingRequest; profileMinutes?:number|null; profileTrainingDays?:number[]|null; profileSessions?:number|null; replacing?:boolean; sourceName?:string; startEditing?:boolean; canChange?:boolean; readOnlyReason?:string; proGated?:boolean
  onCancel?:()=>void; onSave: (draft: ProgramDraft) => Promise<void>
}) {
  const uid = useId()
  const originalGoal = initialRequest?.goal ?? defaultTrainingGoal(profileGoal)
  const originalIntake = initialIntake ? {...initialIntake,athlete_load:initialIntake.athlete_load===undefined?initialRequest?.athlete_load:initialIntake.athlete_load} : (initialRequest ? {priority:initialRequest.priority,benchmarks:initialRequest.benchmarks??{},target_reps:initialRequest.target_reps,target_weight_kg:initialRequest.target_weight_kg,athlete_load:initialRequest.athlete_load}:EMPTY_FOCUS)
  const originalMode = initialRequest?.schedule?.kind ?? 'profile'
  const originalAnchor = initialRequest?.schedule && 'anchor' in initialRequest.schedule && initialRequest.schedule.anchor || new Date().toLocaleDateString('sv-SE')
  const originalSessions = initialRequest?.schedule && 'sessions' in initialRequest.schedule ? initialRequest.schedule.sessions : profileSessions && profileSessions>=2 && profileSessions<=4 ? profileSessions : 3
  const originalWeekdays = initialRequest?.schedule?.kind==='weekly' ? initialRequest.schedule.weekdays : profileTrainingDays?.length ? profileTrainingDays : [0,2,4]
  const originalStep = initialRequest?.barbell_step_kg != null ? String(initialRequest.barbell_step_kg) : ''
  const originalMinutes = initialRequest?.session_minutes ? String(initialRequest.session_minutes) : ''
  const originalMachine: MachineAccess = initialRequest?.machine_access ?? {level:'none',types:[]}
  const legacyMachine = !initialRequest?.machine_access && (initialRequest?.equipment.some(x=>x==='Блок'||x==='Тренажёр') || (profileEquipment ?? []).some(x=>x==='machine'||x==='cable_machine'))
  const originalGear = initialRequest ? GEAR.filter(([,names])=>names.some(name=>initialRequest.equipment.includes(name))).map(([label])=>label) : (profileEquipment ?? []).flatMap(k=>EQUIPMENT_LABELS[k] ? [EQUIPMENT_LABELS[k]] : [])
  const gate=useProAccess(canChange)
  const [view,setView] = useState<'summary'|'intro'|'edit'|'preview'>(startEditing && canChange ? proGated ? 'intro' : 'edit' : 'summary')
  const [question,setQuestion] = useState(0)
  const [committed,setCommitted] = useState(false)
  const [goal, setGoal] = useState(originalGoal)
  const [intake, setIntake] = useState(originalIntake)
  const {priority} = intake
  const [weeks,setWeeks]=useState<4|8|12>(initialRequest?.cycle_weeks??8)
  const [equipmentSteps,setEquipmentSteps]=useState<EquipmentSteps>(initialRequest?.equipment_steps??{})
  const [mode, setMode] = useState<TrainingSchedule['kind'] | 'profile'>(originalMode)
  const [anchor, setAnchor] = useState(originalAnchor)
  const [sessions,setSessions] = useState(originalSessions)
  const [weekdays,setWeekdays] = useState(originalWeekdays)
  const rotating = mode === '2_2' || mode === '7_7'
  const free = mode === 'flexible'
  const schedule: TrainingSchedule | undefined = mode === 'weekly' ? {kind:mode,weekdays}
    : mode === '2_2' ? {kind:mode,anchor}
    : mode === '7_7' ? {kind:mode,anchor,sessions}
    : free ? {kind:'flexible',sessions} : undefined
  const [step, setStep] = useState(originalStep)
  const [minutes,setMinutes]=useState(originalMinutes)
  const [gear, setGear] = useState<string[]>(originalGear)
  const [machineAccess,setMachineAccess] = useState<MachineAccess>(originalMachine)
  const savedAnswers = useRef({goal:originalGoal,intake:originalIntake,mode:originalMode as TrainingSchedule['kind']|'profile',anchor:originalAnchor,
    sessions:originalSessions,weekdays:originalWeekdays,step:originalStep,weeks:initialRequest?.cycle_weeks??8,equipmentSteps:initialRequest?.equipment_steps??{},minutes:originalMinutes,gear:originalGear,machineAccess:originalMachine})
  const [result, setResult] = useState<Preview | null>(null)
  const pageRef = useRef<HTMLDivElement>(null)
  const navigated = useRef(false)
  useEffect(() => {
    if (!navigated.current) { navigated.current = true; return }
    pageRef.current?.scrollIntoView?.({block:'start', behavior:'auto'})
    pageRef.current?.querySelector<HTMLElement>('[data-view-heading]')?.focus({preventScroll:true})
  }, [view,question])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const clear = () => { setResult(null); setError('') }
  const begin = () => { clear();setQuestion(0);setView('edit') }
  const edit = () => { clear();setQuestion(0);if(proGated)setView('intro');else begin() }
  function discard() {
    const saved=savedAnswers.current
    setGoal(saved.goal);setIntake(saved.intake);setMode(saved.mode);setAnchor(saved.anchor);
    setSessions(saved.sessions);setWeekdays(saved.weekdays);setStep(saved.step);setWeeks(saved.weeks);setEquipmentSteps(saved.equipmentSteps);setMinutes(saved.minutes);setGear(saved.gear);setMachineAccess(saved.machineAccess)
    clear();setQuestion(0);setView('summary')
  }
  const previous = () => { clear();setQuestion(q=>Math.max(0,q-1)) }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (loading || saving || !canChange) return
    clear()
    const problem = question===1 || question===3 ? checkTrainingFocus(intake) : null
    if (problem) { setError(problem); return }
    if (question<3) { setQuestion(q=>q+1); return }
    if ((rotating && !anchor) || (mode === 'weekly' && (weekdays.length < 2 || weekdays.length > 4))) {
      setError('Укажи первый выходной или от 2 до 4 дней недели'); return
    }
    const build = async () => {
    setLoading(true)
    try {
      const equipment = GEAR.flatMap(([label, names]) => gear.includes(label) ? names : [])
      const confirmedSteps=Object.fromEntries(Object.entries(equipmentSteps).filter(([key,val])=>val!=null&&(key==='dumbbell'?gear.includes('Гантели'):key==='kettlebell'?gear.includes('Гиря'):key==='machine'?machineAccess.types.length>0:gear.includes('Турник')||gear.includes('Брусья'))))
      const preview = await api<Preview>('/api/programs/generate/preview', postJson({ goal, priority, equipment, machine_access:machineAccess, cycle_weeks: weeks,
        barbell_step_kg: gear.includes("Штанга") && step ? Number(step) : null,
        ...(Object.keys(confirmedSteps).length?{equipment_steps:confirmedSteps}:{}),
        target_reps:intake.target_reps, target_weight_kg:intake.target_weight_kg ?? (intake.target_reps ? null : undefined),
        ...(schedule ? {schedule} : {}),
        ...(minutes ? {session_minutes:Number(minutes)} : {}),
        ...(Object.keys(trainingPayload(intake).benchmarks).length ? {benchmarks:trainingPayload(intake).benchmarks} : {}),
        ...(trainingPayload(intake).athlete_load ? {athlete_load:trainingPayload(intake).athlete_load} : {}),
 }))
      if (!preview) throw new Error('Войди, чтобы посмотреть план')
      setResult(preview);setView('preview')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не получилось собрать план')
    } finally { setLoading(false) }
    }
    if(proGated)void gate.check(()=>void build());else await build()
  }

  async function saveConfirmed() {
    if (!result || saving || !canChange) return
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
      savedAnswers.current={goal,intake,mode,anchor,sessions,weekdays,step,weeks,equipmentSteps,minutes,gear,machineAccess}
      setCommitted(true);setResult(null);setView('summary')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не получилось сохранить')
    } finally { setSaving(false) }
  }

  const save = () => proGated ? void gate.check(()=>void saveConfirmed()) : void saveConfirmed()

  const savedTitle = trainingGoalTitle(profileGoal, (initialRequest || committed) ? goal : null)
  const posterTitle = goal==='maintain' ? 'Поддержать форму' : savedTitle
  const [goalAction, ...goalRest] = posterTitle.split(' ')
  const savedGear = initialRequest || committed
    ? (gear.length ? gear.join(', ') : 'Без инвентаря')
    : profileEquipment?.length ? profileEquipment.map(k=>PROFILE_GEAR_LABELS[k]).filter(Boolean).join(', ') || 'Не указано'
      : 'Не указано'
  const machineSummary = legacyMachine && !committed ? 'Тренажёры: уточнить' : machineAccessLabel(machineAccess)
  const scheduleTitle = mode==='weekly' ? weekdays.map(d=>WEEKDAYS[d]).join(', ')+' · '+weekdays.length+' в неделю'
    : free ? sessions+' в неделю · свободный график'
    : rotating ? RHYTHMS.find(x=>x.id===mode)?.name+' · с '+formatTrainingDate(anchor)
    : profileTrainingDays?.length ? profileTrainingDays.map(d=>WEEKDAYS[d]).join(', ')+' · по анкете'
      : profileSessions ? profileSessions+' в неделю · по анкете' : 'По анкете'
  const benchmarkLines = Object.entries(trainingPayload(intake).benchmarks).map(([id,b]) => {
    if (!b || b.reps == null) return null
    return (BENCHMARK_NAMES[id] ?? id)+': '+(b.weight_kg != null ? b.weight_kg.toLocaleString('ru-RU')+' кг × ' : '')+b.reps+' повт.'+(b.mode && BENCHMARK_MODES[b.mode] ? ' · '+BENCHMARK_MODES[b.mode] : '')
  }).filter(Boolean)
  const workload=intake.athlete_load
  const workloadLines=LOAD_ACTIVITIES.flatMap(([id,,label])=>workload?.hard_sessions?.[id]!=null?[label+': '+workload.hard_sessions[id]+' / нед.']:[])
  if(workload?.recent_strength_days!=null)workloadLines.push('Силовые: '+workload.recent_strength_days+' / нед.')
  if(workload?.recent_working_sets!=null)workloadLines.push('Рабочие подходы: '+workload.recent_working_sets+' / нед.')
  const targetLine = intake.target_reps ? 'Цель: '+(intake.target_weight_kg ? intake.target_weight_kg.toLocaleString('ru-RU')+' кг × ' : '')+intake.target_reps+' повт.' : null
  const ambiguousGear = !initialRequest && (profileEquipment ?? []).filter(k=>k==='band'||k==='pullup_bar').map(k=>PROFILE_GEAR_LABELS[k])

  if(view==='intro')return <><TrainingProIntro onBack={()=>setView('summary')} onStart={()=>void gate.check(begin)} checking={gate.checking} error={gate.error}/><ProOffer gate={gate} canEdit={canChange} feature="training"/></>
  const content = <div ref={pageRef} className="intent-flow">
    {view==='summary' && <>
      <section className="intent-overview" aria-label="Текущие ответы">
        <header className="intent-hero intent-goal-hero">
          <img className="intent-hero-art" src={trainingGoalPhoto(goal,profileSex)} alt="" />
          <div className="intent-hero-top"><span>NEXTLY / ТРЕНИРОВКИ</span>{onCancel && <button type="button" className="intent-back" onClick={onCancel} aria-label="Отмена">← Назад</button>}</div>
          <div className="intent-hero-copy"><h1 tabIndex={-1} data-view-heading>Основная цель</h1>
            <div className="intent-hero-goal"><h2 aria-label={posterTitle} className={posterTitle.length>25?'is-long':''}><span className="intent-goal-action">{goalAction}</span>{' '}<em className="intent-goal-subject">{goalRest.join(' ')}</em></h2></div>
          </div>
          <div className="intent-hero-next"><Mascot decorative emotion="encouraging"/></div>
        </header>
        <dl className="intent-answer-list">
          <div><dt><Icon name="target" size={21}/> Силовой акцент</dt><dd>{PRIORITIES.find(([id])=>id===priority)?.[1] ?? 'Без дополнительной цели'}
            {benchmarkLines.map(line=><small key={String(line)}>{line}</small>)}{targetLine && <small>{targetLine}</small>}</dd></div>
          {workloadLines.length>0&&<div><dt><Icon name="list" size={21}/> Текущая нагрузка</dt><dd>{workloadLines.map(line=><small key={line}>{line}</small>)}</dd></div>}
          <div><dt><Icon name="dumbbell" size={21}/> Инвентарь</dt><dd>{savedGear==='Без инвентаря' && machineSummary ? '' : savedGear}{machineSummary && <small>{machineSummary}</small>}{step && gear.includes('Штанга') && <small>Шаг веса штанги: {step} кг</small>}</dd></div>
          <div><dt><Icon name="list" size={21}/> График</dt><dd>{scheduleTitle}</dd></div>
          <div><dt><Icon name="clock" size={21}/> Длительность</dt><dd>{minutes || profileMinutes ? <span className="intent-duration"><b>{minutes || profileMinutes}</b>{' мин'}</span> : 'Не указана · по умолчанию 45 мин'}</dd></div>
        </dl>
      </section>
      <p className="intent-hint">Цель тренировок не меняет питание автоматически. Текущая программа и история тренировок сохранятся, пока ты не подтвердишь новый план.</p>
      {canChange ? <button type="button" className="btn intent-cta intent-edit-cta" onClick={edit}><span>Уточнить цели</span><span aria-hidden="true">→</span></button> : <p className="sub">{readOnlyReason ?? "Изменение ответов доступно после подключения к аккаунту."}</p>}
    </>}
    {view==='edit' && <>
      <header className="intent-wizard-head">
        <div className="intent-wizard-top"><small>NEXTLY / АНКЕТА</small><button type="button" className="link" disabled={loading} onClick={discard}>Отменить изменения</button></div>
        <h1 tabIndex={-1} data-view-heading><span className="intent-step-number" aria-hidden="true">{question+1}.</span> {STEP_NAMES[question]}</h1>
        <div className="intent-wizard-meta"><span>Шаг {question+1} из {STEP_NAMES.length}</span>{question===1 && <small>необязательно</small>}{question===2 && <span className="intent-gear-count" aria-live="polite"><b>{gear.length+machineAccess.types.length}</b><small>выбрано</small></span>}</div>
        <div className="intent-wizard-progress" role="progressbar" aria-label="Шаг анкеты" aria-valuemin={0} aria-valuemax={STEP_NAMES.length} aria-valuenow={question+1}>
          {STEP_NAMES.map((name,i)=><span key={name} className={i<=question?'is-on':''}/>)}
        </div>
      </header>
    <form onSubmit={submit}>
      <fieldset disabled={loading || saving || gate.checking} className="intent-form">
        {question===0 && <section className="intent-section intent-goals">
          <div className="intent-goal-grid" role="radiogroup" aria-label="Цель по форме">
            {GOALS.map(([id, label]) => <label className="intent-goal" key={id}>
              <input type="radio" name={uid+'-goal'} value={id} checked={goal===id} onChange={()=>{setGoal(id);clear()}} />
              <span className="intent-goal-art" aria-hidden="true"><img src={trainingGoalPhoto(id,profileSex)} alt="" /></span>
              <span className="intent-goal-mark" aria-hidden="true"><Icon name="tick" size={17}/></span>
              <span className="intent-goal-name">{label}</span>
            </label>)}
          </div>
        </section>}
        {question===1 && <section className="intent-section intent-focus">
          <TrainingFocusFields value={intake} onChange={next => { setIntake(next); clear() }} />
        </section>}
        {question===2 && <section className="intent-section">
          {ambiguousGear && ambiguousGear.length>0 && <p className="intent-hint">В анкете было указано: {ambiguousGear.join(", ")}. Уточни, что именно доступно.</p>}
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
            <div className="intent-gear-group intent-machine-group" role="group" aria-label="Тренажёры">
              <h3><Icon name="settings" size={19}/>Тренажёры</h3>
              {legacyMachine && !committed && <p className="intent-hint">Ранее были указаны тренажёры. Уточни доступные типы.</p>}
              <div className="intent-machine-levels" role="radiogroup" aria-label="Количество тренажёров">{MACHINE_LEVELS.map(([id,label])=><label key={id} className="intent-choice intent-gear-option">
                <input type="radio" aria-label={label} name={uid+'-machine-level'} checked={machineAccess.level===id} onChange={()=>{setMachineAccess(prev=>({level:id,types:id==='none'?[]:prev.types}));clear()}}/><span>{label}</span><i aria-hidden="true">{machineAccess.level===id&&<Icon name="tick" size={13}/>}</i>
              </label>)}</div>
              {machineAccess.level!=='none' && <div className="intent-machine-types"><p className="intent-field-caption">Какие есть в зале?</p><div className="intent-gear-options">{MACHINES.map(([id,label])=><label key={id} className="intent-choice intent-gear-option">
                <input type="checkbox" aria-label={label} checked={machineAccess.types.includes(id)} onChange={e=>{const checked=e.target.checked;setMachineAccess(prev=>({...prev,types:checked?[...prev.types,id]:prev.types.filter(t=>t!==id)}));clear()}}/><span>{label}</span><i aria-hidden="true">{machineAccess.types.includes(id)&&<Icon name="tick" size={13}/>}</i>
              </label>)}</div><p className="intent-hint">Отметь только доступные. Не знаешь — пропусти, упражнения на неподтверждённых тренажёрах не попадут в план.</p></div>}
            </div>
          </div>
          {gear.includes('Штанга') && <label className="intent-field">Минимальный шаг общего веса штанги
            <select value={step} onChange={e => { setStep(e.target.value); clear() }}>
              <option value="">Не знаю / без автоматического подбора веса</option>
              {[0.5, 1, 2, 2.5, 5].map(n => <option key={n} value={n}>{n} кг</option>)}
            </select>
          </label>}
          {(gear.includes('Гантели')||gear.includes('Гиря')||gear.includes('Турник')||gear.includes('Брусья')||machineAccess.types.length>0)&&<details className="intent-field"><summary>Шаг увеличения нагрузки (необязательно)</summary><p className="sub">Укажи только реально доступный шаг веса. Для разных тренажёров оставь пустым, если шаг отличается.</p>{([['dumbbell','Гантели',gear.includes('Гантели')],['kettlebell','Гири',gear.includes('Гиря')],['machine','Тренажёры',machineAccess.types.length>0],['added_weight','Дополнительное отягощение',gear.includes('Турник')||gear.includes('Брусья')]] as const).filter(x=>x[2]).map(([key,label])=><label className="intent-field" key={key}>{label}<select value={equipmentSteps[key]??''} onChange={e=>{setEquipmentSteps(prev=>({...prev,[key]:e.target.value?Number(e.target.value):undefined}));clear()}}><option value="">Не знаю</option>{[0.5,1,1.25,2,2.5,5].map(n=><option key={n} value={n}>{n} кг</option>)}</select></label>)}</details>}
        </section>}
        {question===3 && <section className="intent-section">
          <div className="intent-rhythm">
            <p className="intent-field-caption">График тренировок</p>
            <div className="intent-rhythm-options" role="radiogroup" aria-label="График тренировок">
              {RHYTHMS.filter(item=>item.id!=='2_2'&&item.id!=='7_7'||item.id===initialRequest?.schedule?.kind).map(item=><label key={item.id} className={'intent-choice intent-rhythm-option'+(item.id==='2_2'||item.id==='7_7'?' is-shift':'')}>
                <input type="radio" name={uid+'-rhythm'} aria-label={item.name} value={item.id} checked={mode===item.id} onChange={()=>{setMode(item.id);clear()}}/>
                <span>{item.label}</span>
              </label>)}
            </div>
            <p className="intent-hint intent-rhythm-note">{RHYTHMS.find(item=>item.id===mode)?.description}.</p>
          </div>
          {rotating && <label className="intent-field">Первый выходной<input type="date" value={anchor} onChange={e=>{setAnchor(e.target.value);clear()}} required/></label>}
          {(mode==='7_7'||free) && <div className="intent-field intent-meter"><div className="intent-meter-head"><span>{free?'Тренировок в неделю':'Тренировок за неделю отдыха'}</span><strong>{sessions}</strong></div>
            <div className="intent-scale intent-scale-three" role="radiogroup" aria-label={free?'Тренировок в неделю':'Тренировок за неделю отдыха'}>
              {[2,3,4].map(n=><label key={n} className="intent-choice intent-tick"><input type="radio" aria-label={String(n)} name={uid+'-sessions'} checked={sessions===n} onChange={()=>{setSessions(n);clear()}}/><span>{n}</span></label>)}
            </div>
          </div>}
          {mode==='weekly' && <div className="intent-week"><div className="intent-week-head"><span>Дни тренировок</span><strong>{weekdays.length}<small> в неделю</small></strong></div>
            <div className="intent-weekdays" role="group" aria-label="Дни недели">{WEEKDAYS.map((day,i)=><label className="intent-choice intent-day" key={day}>
              <input type="checkbox" aria-label={day} checked={weekdays.includes(i)} onChange={e=>{setWeekdays(prev=>e.target.checked?[...prev,i].sort((a,b)=>a-b):prev.filter(x=>x!==i));clear()}}/><span>{day}</span><i aria-hidden="true"><Icon name="tick" size={15}/></i></label>)}</div>
            <p className="intent-hint">2–4 дня, с временем на восстановление.</p>
          </div>}
          <div className="intent-field intent-meter"><div className="intent-meter-head"><span>Длина блока</span><strong>{weeks}<small> кругов</small></strong></div>
            <div className="intent-scale intent-scale-three" role="radiogroup" aria-label="Длина тренировочного блока">{([4,8,12] as const).map(n=><label className="intent-choice intent-tick" key={n}><input type="radio" name={uid+'-rounds'} aria-label={`${n} кругов`} checked={weeks===n} onChange={()=>{setWeeks(n);clear()}}/><span>{n}</span></label>)}</div><p className="intent-hint">Круг — все занятия по плану. Это не обязательно одна календарная неделя.</p></div>
          <div className="intent-field intent-meter">
            <div className="intent-meter-head"><span>Время на тренировку</span><strong>{minutes||profileMinutes||45}<small> мин</small></strong></div>
            <div className="intent-scale intent-time" role="radiogroup" aria-label="Время на тренировку">
              {[20,30,45,60,90].map(n=><label className="intent-choice intent-tick" key={n}><input type="radio" name={uid+'-minutes'} value={n} aria-label={n+' мин'} checked={minutes===String(n)} onChange={()=>{setMinutes(String(n));clear()}}/><span>{n}</span></label>)}
              <label className="intent-choice intent-profile-time"><input type="radio" name={uid+'-minutes'} value="" aria-label={'По анкете · '+(profileMinutes??45)+' мин'} checked={minutes===''} onChange={()=>{setMinutes('');clear()}}/><span><Icon name={minutes===''?'tick':'repeat'} size={15}/> По анкете · {profileMinutes??45} мин</span></label>
            </div>
          </div>
        </section>}
        {error && <p role="alert" className="error">{error}</p>}
        <div className="intent-wizard-actions">
          {question>0 && <button className="btn btn-ghost" type="button" onClick={previous}>Назад</button>}
          <button className="btn intent-cta" type="submit">{loading ? 'Собираю…' : question===3 ? 'Показать план' : 'Далее'}</button>
        </div>
      </fieldset>
    </form>
    </>}
    {view==='preview' && result && <section className="intent-result" aria-label="Предпросмотр программы">
      <header className="intent-wizard-head intent-preview-top">
        <div className="intent-wizard-top"><small>NEXTLY / ПЛАН</small><button type="button" className="link" disabled={saving || gate.checking} onClick={begin}>Изменить</button></div>
        <h1 tabIndex={-1} data-view-heading>Твой план</h1>
        <p className="sub">План начнёт действовать после подтверждения.</p>
      </header>
      <section className="intent-plan-poster" aria-label="Постер программы"><div className="intent-plan-art" aria-hidden="true"><img src={trainingGoalPhoto(goal,profileSex)} alt=""/></div><div className="intent-result-head"><div className="intent-result-copy"><small>ПЕРСОНАЛЬНАЯ ПРОГРАММА</small><h3>{result.goal_label}</h3><p>{result.days.length} {result.days.length===1?"тренировка":result.days.length<5?"тренировки":"тренировок"} в программе</p></div></div>
      <div className="intent-result-metrics">
        <div><b>{result.days.length}</b><small>разных тренировок</small></div><div><b>{result.cycle_weeks * result.days.length}</b><small>занятий до пересмотра</small></div>
        <div><b>{result.days.length ? Math.round(result.days.reduce((n,d)=>n+d.estimated_minutes,0)/result.days.length) : '—'}</b><small>мин в среднем</small></div>
      </div>
      {result.quality && <div className="training-intent-quality">
        <p className="sub">Состав, инвентарь и время проверены.{!!result.quality.repairs && ` Убрано дублирующих позиций: ${result.quality.repairs}.`}</p>
        {result.quality.limitations.length > 0 && <><b>Ограничения плана</b><ul>
          {result.quality.limitations.map((issue,index)=><li key={issue.code+index}>{issue.message}</li>)}
        </ul></>}
        {result.quality.calibration_exercises > 0 && <p className="sub">Калибровка нагрузки: {result.quality.calibration_exercises} упражнений.</p>}
        <details className="intent-plan-explanation"><summary>Как построен план</summary>
          <p className="sub">{result.explanation} Всего занятий по плану: {result.cycle_weeks * result.days.length}. После них можно пересмотреть цель и нагрузку. Пропуск не закрывает тренировку.</p>
          {result.quality.calibration_exercises > 0 && <p className="sub">На первом занятии подбери комфортный вес или помощь, запиши выполненные повторы и усилие.</p>}
          <details><summary>Объём по двигательным задачам</summary><p className="sub">Рабочие подходы за все тренировки программы, не обязательно за календарную неделю.</p><ul>
          {Object.entries(result.quality.sets_per_rotation).map(([role,sets])=><li key={role}>{ROLE_LABELS[role] ?? role}: {sets}</li>)}
        </ul></details>
          {!!result.quality.calendar_volume?.length&&<BlockCalendar weeks={result.quality.calendar_volume}/>}
        </details>
      </div>}
      {!result.quality && <details className="training-intent-quality intent-plan-explanation"><summary>Как построен план</summary><p className="sub">{result.explanation} Всего занятий по плану: {result.cycle_weeks * result.days.length}. После них можно пересмотреть цель и нагрузку. Пропуск не закрывает тренировку.</p></details>}
      {result.schedule_dates?.length ? <p className="sub">Ближайшие занятия: {result.schedule_dates.map(formatTrainingDate).join(' · ')}.</p> : null}
      {!!result.phase_plan?.length&&<details className="intent-plan-explanation"><summary>Фазы тренировочного блока</summary>{result.phase_plan.map(x=><div key={x.from_round} className="row"><div className="row-main"><b>{x.label} · круг {x.from_round}{x.to_round!==x.from_round?`–${x.to_round}`:''}</b><p className="sub">{x.description}</p></div></div>)}<p className="sub">Рабочая фаза показана ниже. Вход и облегчённые круги уменьшают число подходов; силовая практика может изменить диапазон повторов. Веса зависят от фактических результатов.</p></details>}
      {result.days.map((d, index) => <details className="intent-session" key={index}>
        <summary>{d.name} · ~{d.estimated_minutes} мин</summary>
        <ul className="intent-exercise-list">{d.exercises.map((i,index) =>
          <li key={i.exercise_id}>
            <ExercisePreviewThumb name={i.name} index={index}/>
            <div>{i.priority ? <strong>{i.name}</strong> : <span className="intent-exercise-name">{i.name}</span>}<p className="sub">{i.sets} × {i.reps}{i.unit === "seconds" && !i.reps.includes("сек") && " сек"}{i.planned_weights?.[0] != null && ` · старт ${i.planned_weights[0].toLocaleString("ru-RU")} кг`} · отдых {i.rest_seconds} с{i.emphasis === "light" && " · лёгкий день"}{i.emphasis === "volume" && " · объёмный день"}</p>{(i.notes || i.role) && <details className="intent-exercise-advice"><summary>Зачем и как выполнять</summary><div className="sub">{i.notes || i.role}</div></details>}</div>
          </li>
        )}</ul>
      </details>)}
      </section>
      {error && <p role="alert" className="error">{error}</p>}
      <p className="intent-hint">{replacing ? 'Предыдущий план и история сохранятся.' : 'История тренировок сохранится.'}</p>
      <button type="button" className="btn intent-cta" disabled={saving || gate.checking} onClick={save}>{saving ? 'Сохраняю…' : 'Готово'}</button>
    </section>}
  </div>
  return <>{onCancel ? <div className="training-intent intent-page">{content}</div>
    : <details className="training-intent" open={initiallyOpen || undefined}><summary>Собрать адаптивную программу</summary>{content}</details>}
    {gate.error&&!gate.offer&&<p className="error" role="alert">{gate.error}</p>}
    <ProOffer gate={gate} canEdit={canChange} feature="training"/>
  </>
}
