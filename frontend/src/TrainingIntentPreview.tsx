import { useEffect, useId, useRef, useState, type FormEvent, type CSSProperties } from 'react'
import { api, postJson } from './telegram'
import { ProOffer, useProAccess } from './ProAccess'
import TrainingProIntro from './TrainingProIntro'
import NextlyPro from './NextlyPro'
import { Icon } from './icons'
import { Mascot } from './Mascot'
import type { ProfileData } from './profile'
import type { EquipmentSteps, MachineAccess, ProgramDraft, VerifiedTrainingRequest } from './ProgramBuilder'
import {formatTrainingDate, type TrainingSchedule, type TrainingPhase} from './types'
import TrainingFocusFields, { EMPTY_FOCUS, checkTrainingFocus, trainingPayload, type TrainingIntake } from './TrainingFocusFields'
import { GOAL_POSTERS as GOALS, defaultTrainingGoal, trainingGoalPhoto, trainingGoalTitle } from './trainingGoals'
import { MACHINE_LEVELS, MACHINES } from './trainingMachines'
import { getExerciseGuideImage } from './KettlebellExercise'

import { BlockCalendar, ROLE_LABELS, type CalendarDose } from './TrainingCalendarVolume'
import {PlanSchedule,estimatedCalendarWeeks,plannedMinutesRange,plannedSessionPhrase,describeTrainingPhase,phaseWorkoutRange} from './TrainingPlanVisual'
import {plural} from './plural'
import {storedAccent,ACCENTS} from './theme'
import './personalPlanVisual.css'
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
const PROFILE_GEAR_LABELS: Record<string,string> = {
  kettlebell:'Гиря',dumbbells:'Гантели',barbell:'Штанга',bench:'Скамья',band:'Резина / эспандер',
  bodyweight:'Собственный вес',pullup_bar:'Турник / брусья',cable_machine:'Блочный тренажёр',
  machine:'Силовые тренажёры',treadmill:'Беговая дорожка',exercise_bike:'Велотренажёр'
}
const PATH_BENEFITS = [
  {icon:'target',title:'План под твою цель',label:'01 / ТВОЯ ЦЕЛЬ',copy:'Выберем силовой акцент и составим программу под твой уровень, инвентарь и время.'},
  {icon:'progress',title:'Прогрессия нагрузки',label:'02 / ТВОЙ ПРОГРЕСС',copy:'По записанным подходам предложу, когда увеличить вес или повторы, а когда дать себе паузу.'},
  {icon:'repeat',title:'Адаптация программы',label:'03 / ТВОЙ ПУТЬ',copy:'Учту реальный ритм тренировок. После блока сверим результаты и подберём следующий шаг.'},
] as const

function GoalPathCarousel({index,onSelect}:{index:number;onSelect:(index:number)=>void}) {
  const start = useRef<{x:number;y:number}|null>(null)
  const item=PATH_BENEFITS[index]
  return <section className="intent-path" aria-label="Персональный путь" aria-roledescription="карусель">
    <div className="intent-path-heading"><div><span className="intent-path-kicker">СЛЕДУЮЩИЙ ШАГ</span><h2>Твой <em>персональный путь</em></h2></div><b className="intent-path-pro">PRO</b></div>
    <p>Я уже знаю твою базовую цель. Давай превратим её в индивидуальный план тренировок.</p>
    <div className="intent-path-slide" aria-live="polite" onPointerDown={e=>{if(e.isPrimary)start.current={x:e.clientX,y:e.clientY}}} onPointerCancel={()=>{start.current=null}} onPointerUp={e=>{
      const from=start.current;start.current=null;if(!from)return
      const dx=e.clientX-from.x,dy=e.clientY-from.y
      if(Math.abs(dx)>40&&Math.abs(dx)>Math.abs(dy)*1.25)onSelect(Math.max(0,Math.min(PATH_BENEFITS.length-1,index+(dx<0?1:-1))))
    }}>
      <div className="intent-path-slide-copy"><small>{item.label}</small><h3>{item.title}</h3><p>{item.copy}</p></div>
      <div className="intent-path-art" aria-hidden="true"><Icon name={item.icon} size={38}/></div>
    </div>
    <div className="intent-path-pagination" role="group" aria-label="Преимущества персонального пути">{PATH_BENEFITS.map((benefit,i)=><button type="button" key={benefit.title} aria-label={benefit.title} aria-pressed={i===index} onClick={()=>onSelect(i)}><span/></button>)}</div>
  </section>
}

const EQUIPMENT_LABELS: Record<string,string> = {
  kettlebell:'Гиря', dumbbells:'Гантели', barbell:'Штанга', bench:'Скамья',
}
export default function TrainingIntentPreview({ profileGoal, profileSex, initialIntake, profileEquipment, initiallyOpen, initialRequest, profileMinutes, profileTrainingDays, profileSessions, replacing, onCancel, onSave, startEditing = false, canChange = true, readOnlyReason, proGated = false, accessConfirmed = false }: {
  profileGoal: string; profileSex?: ProfileData['sex']; initiallyOpen?: boolean; initialIntake?: TrainingIntake | null; profileEquipment?: string[] | null; initialRequest?:VerifiedTrainingRequest; profileMinutes?:number|null; profileTrainingDays?:number[]|null; profileSessions?:number|null; replacing?:boolean; sourceName?:string; startEditing?:boolean; canChange?:boolean; readOnlyReason?:string; proGated?:boolean; accessConfirmed?:boolean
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
  const [view,setView] = useState<'summary'|'intro'|'edit'|'preview'>(startEditing && canChange ? proGated && !accessConfirmed ? 'intro' : 'edit' : 'summary')
  const [question,setQuestion] = useState(0)
  const [inventoryStep,setInventoryStep] = useState<'weights'|'accessories'|'machines'|'machineTypes'|'increments'>('weights')
  const [pathSlide,setPathSlide] = useState(0)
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
  const increments=([['dumbbell','Гантели',gear.includes('Гантели')],['kettlebell','Гири',gear.includes('Гиря')],['machine','Тренажёры',machineAccess.types.length>0],['added_weight','Дополнительное отягощение',gear.includes('Турник')||gear.includes('Брусья')]] as const).filter(x=>x[2])
  const inventorySteps: (typeof inventoryStep)[] = ['weights','accessories','machines',...(machineAccess.level!=='none'?['machineTypes' as const]:[]),...(gear.includes('Штанга')||increments.length?['increments' as const]:[])]
  const inventoryIndex=inventorySteps.indexOf(inventoryStep)
  const selectedRotation=mode==='2_2'?2:mode==='weekly'?weekdays.length:mode==='profile'?(profileTrainingDays?.length||profileSessions||3):sessions
  const durationWeeks=estimatedCalendarWeeks(weeks,schedule,selectedRotation)
  const savedAnswers = useRef({goal:originalGoal,intake:originalIntake,mode:originalMode as TrainingSchedule['kind']|'profile',anchor:originalAnchor,
    sessions:originalSessions,weekdays:originalWeekdays,step:originalStep,weeks:initialRequest?.cycle_weeks??8,equipmentSteps:initialRequest?.equipment_steps??{},minutes:originalMinutes,gear:originalGear,machineAccess:originalMachine})
  const [result, setResult] = useState<Preview | null>(null)
  const pageRef = useRef<HTMLDivElement>(null)
  const navigated = useRef(false)
  useEffect(() => {
    if (!navigated.current) { navigated.current = true; return }
    pageRef.current?.scrollIntoView?.({block:'start', behavior:'auto'})
    pageRef.current?.querySelector<HTMLElement>('[data-view-heading]')?.focus({preventScroll:true})
  }, [view,question,inventoryStep])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const clear = () => { setResult(null); setError('') }
  const begin = () => { clear();setQuestion(0);setInventoryStep('weights');setView('edit') }
  const edit = () => { if(!canChange)return; clear();setQuestion(0);setInventoryStep('weights');if(proGated)void gate.check(begin);else begin() }
  function discard() {
    const saved=savedAnswers.current
    setGoal(saved.goal);setIntake(saved.intake);setMode(saved.mode);setAnchor(saved.anchor);
    setSessions(saved.sessions);setWeekdays(saved.weekdays);setStep(saved.step);setWeeks(saved.weeks);setEquipmentSteps(saved.equipmentSteps);setMinutes(saved.minutes);setGear(saved.gear);setMachineAccess(saved.machineAccess)
    clear();setQuestion(0);setInventoryStep('weights');setView('summary')
  }
  const previous = () => {
    clear()
    if(question===2&&inventoryIndex>0){setInventoryStep(inventorySteps[inventoryIndex-1]);return}
    if(question===3)setInventoryStep(inventorySteps[inventorySteps.length-1])
    setQuestion(q=>Math.max(0,q-1))
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (loading || saving || !canChange) return
    clear()
    const problem = question===1 || question===3 ? checkTrainingFocus(intake) : null
    if (problem) { setError(problem); return }
    if(question===2&&inventoryIndex<inventorySteps.length-1){setInventoryStep(inventorySteps[inventoryIndex+1]);return}
    if (question<3) { if(question===1)setInventoryStep('weights');setQuestion(q=>q+1); return }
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
  const workload=intake.athlete_load
  const hasWorkload=!!workload&&(Object.values(workload.hard_sessions??{}).some(v=>v!=null)||workload.recent_strength_days!=null||workload.recent_working_sets!=null)
  const summaryRows=[
    {label:'Силовой акцент',icon:'target' as const,known:priority!=='none'},
    ...(hasWorkload?[{label:'Текущая нагрузка',icon:'list' as const,known:true}]:[]),
    {label:'Инвентарь',icon:'dumbbell' as const,known:!!initialRequest||committed||Array.isArray(profileEquipment)},
    {label:'График',icon:'list' as const,known:mode!=='profile'||!!profileTrainingDays?.length||!!profileSessions},
    {label:'Длительность',icon:'clock' as const,known:!!(minutes||profileMinutes)},
  ]
  const ambiguousGear = initialRequest ? [] : (profileEquipment ?? []).filter(k=>k==='band'||k==='pullup_bar').map(k=>PROFILE_GEAR_LABELS[k])

  if(view==='summary'&&gate.offer)return <><NextlyPro canEdit={canChange} onBack={gate.close} backLabel="Назад к цели" onContinue={edit}/>{gate.error&&<p className="error" role="alert">{gate.error}</p>}</>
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
        <p className="intent-summary-nex">Я уже учёл твои данные:</p>
        <dl className="intent-answer-list intent-checklist">
          {summaryRows.map(row=><div key={row.label}><dt><Icon name={row.icon} size={21}/>{row.label}</dt><dd>{row.known?<span className="intent-summary-check" aria-label="Учтено" role="img"><Icon name="tick" size={20}/></span>:<span aria-label="Не указано" role="img" className="intent-summary-dash">—</span>}</dd></div>)}
        </dl>
        <p className="intent-summary-source">{initialRequest||committed?'Данные взяты из сохранённого плана.':'Данные взяты из анкеты.'}</p>
      </section>
      {proGated&&canChange&&!initialRequest&&!committed&&<GoalPathCarousel index={pathSlide} onSelect={setPathSlide}/>}
      {canChange ? <button type="button" className="btn intent-cta intent-edit-cta" onClick={edit} disabled={gate.checking}><span>{gate.checking?'Проверяем доступ…':proGated&&!initialRequest&&!committed?'Выбрать персональный путь':'Уточнить цели'}</span><span aria-hidden="true">→</span></button> : <p className="sub">{readOnlyReason ?? "Изменение ответов доступно после подключения к аккаунту."}</p>}
      <p className="intent-hint">Текущая программа и история сохранятся, пока ты не подтвердишь новый план. Цель тренировок не меняет питание автоматически.</p>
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
        {question===2 && <section className="intent-section intent-inventory" aria-label="Уточнение инвентаря">
          <div className="inventory-step-progress" aria-label={`Инвентарь: часть ${inventoryIndex+1} из ${inventorySteps.length}`}><span>Часть {inventoryIndex+1} из {inventorySteps.length}</span><div aria-hidden="true">{inventorySteps.map((id,i)=><i key={id} className={i<=inventoryIndex?'is-active':''}/>)}</div></div>
          {ambiguousGear.length>0 && inventoryStep==='accessories' && <p className="intent-hint">В анкете было указано: {ambiguousGear.join(", ")}. Уточни, что именно доступно.</p>}
          {(inventoryStep==='weights'||inventoryStep==='accessories')&&<div className="intent-equipment">
            {GEAR_GROUPS.filter((_,i)=>i===(inventoryStep==='weights'?0:1)).map(group=><div key={group.name} className="intent-gear-group" role="group" aria-label={group.name}>
              <h3><Icon name={group.icon} size={23}/>{group.name}</h3>
              <p className="intent-inventory-note">{inventoryStep==='weights'?'Что есть там, где ты тренируешься?':'Отметь доступные опоры и аксессуары.'} Можно ничего не выбирать.</p>
              <div className="intent-gear-options">{group.items.map(([label])=><label key={label} className="intent-choice intent-gear-option">
                <input type="checkbox" aria-label={label} checked={gear.includes(label)} onChange={e=>{
                  const checked=e.target.checked
                  setGear(prev=>checked?[...prev,label]:prev.filter(item=>item!==label))
                  clear()
                }}/><span>{label}</span><i aria-hidden="true">{gear.includes(label)&&<Icon name="tick" size={13}/>}</i>
              </label>)}</div>
            </div>)}
          </div>}
          {inventoryStep==='machines'&&<div className="intent-gear-group intent-machine-group" role="group" aria-label="Тренажёры">
              <h3><Icon name="settings" size={23}/>Тренажёры</h3>
              <p className="intent-inventory-note">Сколько тренажёров доступно? На следующем экране уточнишь виды, если они есть.</p>
              {legacyMachine && !committed && <p className="intent-hint">Ранее были указаны тренажёры. Уточни доступные типы.</p>}
              <div className="intent-machine-levels" role="radiogroup" aria-label="Количество тренажёров">{MACHINE_LEVELS.map(([id,label])=><label key={id} className="intent-choice intent-gear-option">
                <input type="radio" aria-label={label} name={uid+'-machine-level'} checked={machineAccess.level===id} onChange={()=>{setMachineAccess(prev=>({level:id,types:id==='none'?[]:prev.types}));clear()}}/><span>{label}</span><i aria-hidden="true">{machineAccess.level===id&&<Icon name="tick" size={13}/>}</i>
              </label>)}</div>
          </div>}
          {inventoryStep==='machineTypes'&&<div className="intent-gear-group intent-machine-types"><h3><Icon name="settings" size={23}/>Какие есть в зале?</h3><p className="intent-inventory-note">Отметь только доступные типы. Не знаешь — пропусти, неподтверждённые тренажёры не попадут в план.</p><div className="intent-gear-options">{MACHINES.map(([id,label])=><label key={id} className="intent-choice intent-gear-option">
              <input type="checkbox" aria-label={label} checked={machineAccess.types.includes(id)} onChange={e=>{const checked=e.target.checked;setMachineAccess(prev=>({...prev,types:checked?[...prev.types,id]:prev.types.filter(t=>t!==id)}));clear()}}/><span>{label}</span><i aria-hidden="true">{machineAccess.types.includes(id)&&<Icon name="tick" size={13}/>}</i>
          </label>)}</div></div>}
          {inventoryStep==='increments'&&<div className="intent-gear-group inventory-increments"><h3><Icon name="progress" size={23}/>Шаг увеличения веса</h3><p className="intent-inventory-note">Необязательно. Укажи только реально доступную прибавку. Для разных тренажёров оставь пустым, если шаг отличается.</p>
            {gear.includes('Штанга') && <label className="intent-field">Минимальный шаг общего веса штанги
              <select value={step} onChange={e => { setStep(e.target.value); clear() }}>
                <option value="">Не знаю / без автоматического подбора веса</option>
                {[0.5, 1, 2, 2.5, 5].map(n => <option key={n} value={n}>{n} кг</option>)}
              </select>
            </label>}
            {increments.map(([key,label])=><label className="intent-field" key={key}>{label}<select value={equipmentSteps[key]??''} onChange={e=>{setEquipmentSteps(prev=>({...prev,[key]:e.target.value?Number(e.target.value):undefined}));clear()}}><option value="">Не знаю</option>{[0.5,1,1.25,2,2.5,5].map(n=><option key={n} value={n}>{n} кг</option>)}</select></label>)}
          </div>}
        </section>}
        {question===3 && <section className="intent-section intent-rhythm-step">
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
          {(mode==='7_7'||free) && <div className="intent-field intent-meter"><div className="intent-meter-head"><span>{free?'Тренировок в неделю':'Тренировок за неделю отдыха'}</span><strong><span className="intent-value">{sessions}</span></strong></div>
            <div className="intent-scale intent-scale-three" role="radiogroup" aria-label={free?'Тренировок в неделю':'Тренировок за неделю отдыха'}>
              {[2,3,4].map(n=><label key={n} className="intent-choice intent-tick"><input type="radio" aria-label={String(n)} name={uid+'-sessions'} checked={sessions===n} onChange={()=>{setSessions(n);clear()}}/><span className="intent-value">{n}</span></label>)}
            </div>
          </div>}
          {mode==='weekly' && <div className="intent-week"><div className="intent-week-head"><span>Дни тренировок</span><strong><span className="intent-value">{weekdays.length}</span><small> в неделю</small></strong></div>
            <div className="intent-weekdays" role="group" aria-label="Дни недели">{WEEKDAYS.map((day,i)=><label className="intent-choice intent-day" key={day}>
              <input type="checkbox" aria-label={day} checked={weekdays.includes(i)} onChange={e=>{setWeekdays(prev=>e.target.checked?[...prev,i].sort((a,b)=>a-b):prev.filter(x=>x!==i));clear()}}/><span>{day}</span><i aria-hidden="true"><Icon name="tick" size={15}/></i></label>)}</div>
            <p className="intent-hint">2–4 дня, с временем на восстановление.</p>
          </div>}
          <div className="intent-field intent-meter"><div className="intent-meter-head"><span>Повторить программу</span><strong><span className="intent-value">{weeks}</span><small> раз</small></strong></div>
            <div className="intent-scale intent-scale-three" role="radiogroup" aria-label="Сколько раз пройти программу">{([4,8,12] as const).map(n=><label className="intent-choice intent-tick" key={n}><input type="radio" name={uid+'-rounds'} aria-label={`${n} ${plural(n,"повторение","повторения","повторений")} плана`} checked={weeks===n} onChange={()=>{setWeeks(n);clear()}}/><span className="intent-value">{n}</span></label>)}</div><div className="intent-rotation-note">{selectedRotation>=2&&selectedRotation<=4?<><strong>{plannedSessionPhrase(weeks*selectedRotation)}</strong><p>Один полный проход — все {selectedRotation} {plural(selectedRotation,"тренировка","тренировки","тренировок")} программы. Пропущенные занятия не засчитываются.</p>{durationWeeks&&<p>По выбранному графику — около {durationWeeks} календарных недель. Это ориентир до пересмотра программы, не срок достижения цели.</p>}</>:<p>Сначала выбери 2–4 тренировочных дня, чтобы рассчитать число занятий.</p>}</div></div>
          <div className="intent-field intent-meter">
            <div className="intent-meter-head"><span>Время на тренировку</span><strong><span className="intent-value">{minutes||profileMinutes||45}</span><small> мин</small></strong></div>
            <div className="intent-scale intent-time" role="radiogroup" aria-label="Время на тренировку">
              {[20,30,45,60,90].map(n=><label className="intent-choice intent-tick" key={n}><input type="radio" name={uid+'-minutes'} value={n} aria-label={n+' мин'} checked={minutes===String(n)} onChange={()=>{setMinutes(String(n));clear()}}/><span className="intent-value">{n}</span></label>)}
              <label className="intent-choice intent-profile-time"><input type="radio" name={uid+'-minutes'} value="" aria-label={'По анкете · '+(profileMinutes??45)+' мин'} checked={minutes===''} onChange={()=>{setMinutes('');clear()}}/><span><Icon name={minutes===''?'tick':'repeat'} size={15}/> По анкете · <b className="intent-value">{profileMinutes??45}</b> мин</span></label>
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
      <section className="intent-plan-poster" aria-label="Постер программы"><div className="intent-plan-intro" style={{"--plan-photo-accent":ACCENTS.includes(storedAccent())?storedAccent():ACCENTS[0]} as CSSProperties}><div className="intent-plan-art" aria-hidden="true"><img src={trainingGoalPhoto(goal,profileSex)} alt=""/></div><div className="intent-result-head"><div className="intent-result-copy"><small>ПЕРСОНАЛЬНАЯ ПРОГРАММА</small><h3>{result.goal_label}</h3><p>{result.days.length} {result.days.length===1?"тренировка":result.days.length<5?"тренировки":"тренировок"} в программе</p></div></div>
      <div className="intent-result-metrics">
        <div><b>{result.days.length}</b><small>разных тренировок</small></div><div><b>{result.cycle_weeks * result.days.length}</b><small>занятий до пересмотра</small></div>
        <div><b>{plannedMinutesRange(result.days)}</b><small>мин на занятие<br/>плановая оценка</small></div>
      </div>
      </div>
      <PlanSchedule schedule={result.schedule} dates={result.schedule_dates}/>
      {result.schedule&&<p className="plan-estimate-note">График — ориентир, не срок достижения цели. Пропуск не закрывает тренировку.</p>}
      {result.quality && <div className="training-intent-quality plan-quality-block">
        <h3 className="plan-visual-title">Что учтено <em>в программе</em></h3><div className="plan-quality-check"><Icon name="tick" size={20}/><span>Цель, инвентарь и время проверены при расчёте.{!!result.quality.repairs && ` Убрано дублирующих позиций: ${result.quality.repairs}.`}</span></div>
        {result.quality.limitations.length > 0 && <><b>Ограничения плана</b><ul>
          {result.quality.limitations.map((issue,index)=><li key={issue.code+index}>{issue.message}</li>)}
        </ul></>}
        {result.quality.calibration_exercises > 0 && <p className="plan-quality-check"><Icon name="dumbbell" size={20}/><span>Подбери стартовый вес в {result.quality.calibration_exercises} {plural(result.quality.calibration_exercises,"упражнении","упражнениях","упражнениях")}.</span></p>}
        <details className="intent-plan-explanation"><summary>Как построен план</summary>
          <p className="sub">{result.explanation} Всего занятий по плану: {result.cycle_weeks * result.days.length}. После них можно пересмотреть цель и нагрузку. Пропуск не закрывает тренировку.</p>
          {result.quality.calibration_exercises > 0 && <p className="sub">На первом занятии подбери комфортный вес или помощь, запиши выполненные повторы и усилие.</p>}
          <details><summary>Сколько подходов в программе</summary><p className="sub">Число подходов по видам движений за все тренировки программы, не обязательно за неделю.</p><ul>
          {Object.entries(result.quality.sets_per_rotation).map(([role,sets])=><li key={role}>{ROLE_LABELS[role] ?? role}: {sets}</li>)}
        </ul></details>
          {!!result.quality.calendar_volume?.length&&<BlockCalendar weeks={result.quality.calendar_volume}/>}
        </details>
      </div>}
      {!result.quality && <details className="training-intent-quality intent-plan-explanation"><summary>Как построен план</summary><p className="sub">{result.explanation} Всего занятий по плану: {result.cycle_weeks * result.days.length}. После них можно пересмотреть цель и нагрузку. Пропуск не закрывает тренировку.</p></details>}
      {!result.schedule&&result.schedule_dates?.length ? <p className="sub">Ближайшие занятия: {result.schedule_dates.map(formatTrainingDate).join(' · ')}.</p> : null}
      {!!result.phase_plan?.length&&<details className="intent-plan-explanation plan-phase-explanation"><summary>Как будет меняться нагрузка</summary><p className="sub">Вместо одинаковых тренировок весь срок программа чередует разные этапы. Считаются завершённые занятия, не календарные даты.</p><div className="plan-phase-list">{result.phase_plan.map(x=>{const copy=describeTrainingPhase(x);return <section key={x.from_round} className="plan-phase-row"><span className="plan-phase-icon"><Icon name={x.kind==='review'?'moon':x.kind==='calibrate'?'dumbbell':'progress'} size={21}/></span><div><span className="plan-phase-range">{phaseWorkoutRange(x,result.days.length)}</span><h4>{copy.title}</h4><p>{copy.text}</p></div></section>})}</div><p className="sub">Ниже показаны упражнения и обычное число подходов. На первых и лёгких занятиях подходов будет меньше. Вес зависит от твоих записей.</p></details>}
      <h3 className="plan-visual-title plan-days-heading">Тренировки <em>программы</em></h3>
      {result.days.map((d, index) => <details className="intent-session" key={index}>
        <summary><span className="plan-session-name">{d.name} · ~{d.estimated_minutes} мин</span><span className="plan-session-meta">{d.exercises.length} {plural(d.exercises.length,"упражнение","упражнения","упражнений")}</span><i aria-hidden="true">⌄</i></summary>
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
