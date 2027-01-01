import { recordLabel, type WorkoutRecord } from './workoutRecord'
import './WorkoutSession.css'
import './programPassport.css'
import './workoutStarter.css'
import TrainingStarterHero from './TrainingStarterHero'
import TrainingFeedback, { trainingSafetyMessage, type Feedback } from './TrainingFeedback'
import { fillTrainingTargets } from './trainingTargets'
import CoachMenu, { CoachEntry } from './CoachMenu'
import TrainingGuidance, {TRAINING_GUIDANCE_FAQ_ID} from './TrainingGuidance'
import Faq from './Faq'
import type { TrainingIntake } from './TrainingFocusFields'
import TrainingIntentPreview from './TrainingIntentPreview'
import TrainingBlockReview from './TrainingBlockReview'
import ScheduleEditor from './ScheduleEditor'
import TrainingAssignment from './TrainingAssignment'
import ProgramPassport from './ProgramPassport'
import NextlyPro from './NextlyPro'
import {useProAccess} from './ProAccess'
import { ProgramCatalogCard, ProgramGroupPoster, GroupMark, PROGRAM_GROUPS, CatalogBack, type GroupKey, PosterPhoto, isProgramModule, programPhoto, programFrequency, matchesProgram } from './programCatalogPoster'
import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { repsLabel } from './reps'
import { exerciseLoad, explicitAddedLoad, usesWeight, weightLabel } from './exerciseLoad'
import WorkoutSummary from './WorkoutSummary'
import WorkoutSyncNotice from './WorkoutSyncNotice'
import ExerciseEffort, {type RatedExercise} from './ExerciseEffort'
import { resultFromHistory, type WorkoutResult } from './workoutShare'
import type { ProfileData, Recommendation } from './profile'
import Library from './Library'
import {ActivityJournal} from './ActivityJournal'
import BreathingPractices from './BreathingPractices'
import { api, postJson, publicGet, tg } from './telegram'
import { nextDay, formatTrainingDate, type Effort, type Last, type LastSet, type Program, type ProgramDay, type PlannedExercise, type WorkoutLog } from './types'
import { dayMuscles } from './exerciseMuscles'
import { ExercisePlan, ExerciseNote } from './ExercisePoster'
import exerciseCatalog from '../../content/exercises/exercises.json'
import KettlebellExercise, { getExerciseGuideImage, hasExerciseGuide } from './KettlebellExercise'
import ProgramArchivePanel from './ProgramArchivePanel'
import ProgramBuilder, { type ExerciseOption, type ProgramDraft, type VerifiedTrainingRequest } from './ProgramBuilder'
import { advice, legacyWeightCarry, warmup } from './progression'
import { trainingToday, type TrainingToday } from './trainingToday'
import MuscleReadiness from './MuscleReadiness'
import ProgramDays from './ProgramDays'
import { Chevron, Sheet } from './ui'
import { plural } from './plural'
import { Icon } from './icons'
import {accountOwner} from './accountCache'
import { loadActive, saveActive } from './activeWorkout'
import { canFullscreen, isFullscreen, setFullscreen } from './device'
import WorkoutOverview, {WorkoutPlanDetail} from './WorkoutOverview'
import {WorkoutHistoryPage, WorkoutHistoryDetail, historyGroups, type HistorySet} from './WorkoutJournalPages'
import PastWorkout from './PastWorkout'
import { haptic, primeSound, sound } from './haptics'
import { morph } from './motion'
import { cancel, localId, real, sendOrQueue } from './offline'

const draftNames = new Map<number, string>() // demo mode: names of library exercises put into a local program
const LEVEL: Record<string, string> = { beginner: 'Новичок', intermediate: 'Средний', advanced: 'Продвинутый' }
const PROGRAM_LABELS: Record<string, string> = {
  'Гиря · всё тело': 'Гиря',
  'Тренажёрный зал · всё тело': 'Тренажёрный зал',
  'Дом · без оборудования': 'Дома со своим телом',
}
const programLabel = (program: Program) => program.is_personal ? program.name : PROGRAM_LABELS[program.name] ?? program.name
const firstNumber = (s: string) => s.match(/\d+/)?.[0] ?? ''

/** Compact expandable previous results; keep one row for every recorded set. */
function PreviousWorkoutSets({ date, sets, weighted, loadLabel, assisted, support }: {
  date: string; sets: LastSet[]; weighted: boolean; loadLabel: string; assisted: boolean; support: boolean
}) {
  const [expanded,setExpanded]=useState(false)
  const hasAssistance = assisted || support || sets.some(s=>Boolean(s.assistance))
  const showLoad = weighted || hasAssistance
  const timeOnly = sets.every(s=>s.duration_seconds!=null)
  const repOnly = sets.every(s=>s.duration_seconds==null)
  const resultLabel = timeOnly?'Время':repOnly?'Повторы':'Результат'
  const fmt = (n: number) => n.toLocaleString('ru-RU',{maximumFractionDigits:2})
  return <section className="session-history" role="group" aria-label="Прошлый результат">
    <button type="button" className="session-history-head" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}><span className="session-history-title">Прошлый <em>результат</em></span><span className="session-history-side"><time dateTime={date}>{new Date(date+'T12:00').toLocaleDateString('ru-RU',{day:'numeric',month:'long'})}</time><Chevron/></span></button>
    {expanded&&<div className="session-history-content">
    <div className={`session-history-labels${showLoad?' has-load':''}`} aria-hidden="true"><span>Подход</span>{showLoad&&<span>{support?'Опора':hasAssistance&&weighted?'Вес / помощь':hasAssistance?'Помощь':loadLabel}</span>}<span>{resultLabel}</span></div>
    <ol className={`session-history-sets${showLoad?' has-load':''}`}>
      {sets.map((set,i)=><li key={i} aria-label={`Подход ${i+1}`}>
        <span className="session-history-index">{i+1}<small>.</small></span>
        {showLoad && <span className="session-history-load">{set.assistance ? <>{set.assistance}{support&&<small> см</small>}</> : weighted&&set.weight_kg>0?<>{fmt(set.weight_kg)}<small> кг</small></>:'—'}</span>}
        <span className="session-history-result">{set.duration_seconds!=null?<>{fmt(set.duration_seconds)}<small> с</small></>:set.reps!=null?<>{fmt(set.reps)}<small> повт.</small></>:'—'}</span>
      </li>)}
    </ol>
    </div>}
  </section>
}

function ExerciseThumbnail({ name, index }: { name: string; index: number }) {
  const image = getExerciseGuideImage(name)
  return <span className={image ? 'exercise-thumbnail' : 'exercise-thumbnail is-empty'} aria-hidden="true">
    {image && <img src={image} alt="" loading="lazy" onError={event => { event.currentTarget.style.display = 'none' }} />}
    <span>{index + 1}</span>
  </span>
}

export default function Workouts({ programs, logs, programId, onSelectProgram, canEdit, onChanged, recommended = null, onProgramsChange, onRecord, profile = null, onMinimize, openAdaptiveOnEntry, openProgramsOnEntry, onAdaptiveEntryClose, onTrainingIntake, academy, academyRecovery, onAcademyFaq, onAcademyTraining }: {
  onAcademyFaq?: (topic:string,questionId?:number)=>void
  onAcademyTraining?:()=>void
  academy?: React.ReactNode
  academyRecovery?: React.ReactNode
  openAdaptiveOnEntry?: 'profile' | 'onboarding' | null
  openProgramsOnEntry?: boolean
  onAdaptiveEntryClose?: (returnToProfile:boolean) => void
  onTrainingIntake?: (intake: TrainingIntake) => void
  onMinimize?: () => void // leave a workout open and go to Home
  onRecord?: (text: string) => void // a personal record: confetti in the app
  profile?: ProfileData | null // equipment and level for "Собрать тренировку"
  recommended?: Recommendation | null
  programs: Program[] | null
  logs: WorkoutLog[]
  programId: number | null
  onSelectProgram: (id: number | null, sync?:boolean) => void
  canEdit: boolean
  onChanged: (xp: number) => void
  onProgramsChange?: (programs: Program[]) => void
}) {
  const [coachOpen, setCoachOpen] = useState(false)
  const [guidanceFaq,setGuidanceFaq]=useState(false)
  const guidanceScroll=useRef(0)
  const goalGate=useProAccess(canEdit)
  const [directGoal,setDirectGoal]=useState(false)
  const [goalProfileError,setGoalProfileError]=useState('')
  const [extraView, setExtraView] = useState<'readiness' | 'days' | 'history' | 'program-info' | 'schedule' | 'workout-info' | null>(() => new URLSearchParams(window.location.search).get('open') === 'readiness' ? 'readiness' : null)
  const [historyLog, setHistoryLog] = useState<WorkoutLog | null>(null)
  const [historySets, setHistorySets] = useState<HistorySet[] | null>(null)
  const historyScroll=useRef(0)
  const [historyAttempt,setHistoryAttempt]=useState(0)
  const [historyError, setHistoryError] = useState(false)
  const [historyResult, setHistoryResult] = useState<WorkoutResult | null>(null)
  const [personalList, setPersonalList] = useState(openAdaptiveOnEntry==='onboarding'||Boolean(openProgramsOnEntry))
  const [programSearch,setProgramSearch]=useState('')
  const [catalogGroup,setCatalogGroup]=useState<GroupKey|null>(null)
  const closeCatalog=()=>{setOpenAdaptive(false);setNextIntake(undefined);setProgramSearch('');setCatalogGroup(null);setPersonalList(false);window.scrollTo(0,0)}
  const [openAdaptive, setOpenAdaptive] = useState(Boolean(openAdaptiveOnEntry))
  const [nextIntake,setNextIntake]=useState<TrainingIntake|undefined>()
  const [adaptiveSource,setAdaptiveSource]=useState<Program|null>(null)
  function openPlan(source:Program|null, intake?:TrainingIntake, direct=false){setDirectGoal(direct);setAdaptiveSource(source);setNextIntake(intake);setOpenAdaptive(true);setExtraView(null)}
  function closePlan(saved=false){if(saved)setCoachOpen(false);setOpenAdaptive(false);setNextIntake(undefined);setAdaptiveSource(null);if(openAdaptiveOnEntry)onAdaptiveEntryClose?.(!saved && openAdaptiveOnEntry==='profile')}
  function newAdaptiveGoal(intake?:TrainingIntake){openPlan(program??null,intake)}
  const [past, setPast] = useState<number | null>(null) // a program day being written in afterwards
  useEffect(() => {
    if (!historyLog) return
    let active = true
    setHistorySets(null); setHistoryError(false)
    api<{ sets: HistorySet[] }>(`/api/workout-logs/${historyLog.id}`)
      .then(data => { if (active) { if (data) setHistorySets(data.sets); else setHistoryError(true) } })
      .catch(() => { if (active) setHistoryError(true) })
    return () => { active = false }
  }, [historyLog,historyAttempt])
  const [guideExercise, setGuideExercise] = useState<PlannedExercise | null>(null)
  const [previewProgramId, setPreviewProgramId] = useState<number | null>(null)
  useEffect(()=>{if(previewProgramId!==null)window.scrollTo(0,0)},[previewProgramId])
  // a workout left to log food comes back where it was (activeWorkout.ts)
  const [session, setSession] = useState<ProgramDay | null>(() => {
    const a = loadActive()
    return a ? programs?.find((p) => p.id === a.programId)?.days.find((d) => d.id === a.dayId) ?? null : null
  })
  const [editing, setEditing] = useState<Program | 'new' | null>(null)
  const [exercises, setExercises] = useState<ExerciseOption[]>([])
  const [builderError, setBuilderError] = useState('')
  const [activityOpen,setActivityOpen]=useState(false)
  const [breathingOpen,setBreathingOpen]=useState(false)
  const [library, setLibrary] = useState<'browse' | 'build' | null>(null)
  // A bootstrap may arrive after mounting. Resume the actual owner-scoped
  // active assignment independently of the currently selected program.
  useEffect(()=>{
    if(!canEdit||!programs||session)return
    const a=loadActive()
    const d=a&&programs.find(p=>p.id===a.programId)?.days.find(day=>day.id===a.dayId)
    if(d)setSession(d)
  },[canEdit,programs,session])
  const sessionProgram=session&&programs?.find(p=>p.days.some(d=>d.id===session.id))
  const program = programs?.find((p) => p.id === programId)
  // A legacy profile with only calorie data is not a completed training questionnaire.
  const questionnaireComplete = Boolean(profile?.experience && Array.isArray(profile.equipment)
    && profile.sessions_per_week && profile.session_minutes)
  const matchedProgramId = questionnaireComplete ? recommended?.program_id : undefined

  async function openBuilder(p: Program | 'new') {
    try {
      const list = canEdit
        ? await scopedExercisePicker(accountOwner())
        : await publicGet<ExerciseOption[]>('/api/exercises').catch(() => (programs ?? []).flatMap(program => program.days.flatMap(day => day.exercises.map(exercise => ({ id: exercise.exercise_id, name: exercise.name })))))

      const translatedCatalog = canEdit ? [] : (await import('../../content/exercises/translated_exercises.json')).default // demo only
      const localExercises = canEdit ? [] : [...exerciseCatalog, ...translatedCatalog].map((exercise, index) => ({
        id: -100000 - index, name: exercise.name, equipment: exercise.equipment, is_bodyweight: exercise.is_bodyweight,
      }))
      const existingNames = new Set((list ?? []).map(exercise => exercise.name.toLocaleLowerCase('ru-RU').replaceAll('ё', 'е')))
      const previousExercises = (programs ?? []).flatMap(program => program.days.flatMap(day => day.exercises.map(exercise => ({ id: exercise.exercise_id, name: exercise.name }))))
      setExercises([...new Map([...previousExercises, ...(list ?? []), ...localExercises.filter(exercise => !existingNames.has(exercise.name.toLocaleLowerCase('ru-RU').replaceAll('ё', 'е')))].map(exercise => [exercise.id, exercise])).values()])
      setEditing(p)
    } catch { setBuilderError('Нет связи. Упражнения загрузим, как только вернётся интернет') }
  }
  async function saveProgram(draft: ProgramDraft, target: Program | 'new' | null = editing) {
    if (!canEdit) {
      const id = target === 'new' ? -Date.now() : (target as Program).id
      const result: Program = {
        id, name: draft.name, goal: 'custom', level: 'beginner', days_per_week: draft.days.length, description: null, is_personal: true,
        days: draft.days.map((day, index) => ({
          id: day.id ?? -(index + 1), day_name: day.name, day_order: index,
          exercises: day.exercises.map(exercise => ({ ...exercise, name: exercises.find(item => item.id === exercise.exercise_id)?.name ?? draftNames.get(exercise.exercise_id) ?? 'Упражнение', notes: null }))
        }))
      }
      onProgramsChange?.([...(programs ?? []).filter(program => program.id !== id), result])
      onSelectProgram(id)
      setEditing(null)
      setCoachOpen(false)
      return
    }
    const path = target === 'new' ? '/api/programs' : `/api/programs/${(target as Program).id}`
    const result = await api<Program>(path, { ...postJson(target==='new' && draft.adaptive && (draft.training_request || draft.source_program_id) ? {...draft,activate:true} : draft), method: target === 'new' ? 'POST' : 'PUT' })
    if (!result) throw new Error('Не удалось сохранить программу')
    if (target === 'new' && draft.adaptive && draft.training_intake) onTrainingIntake?.(draft.training_intake)
    onProgramsChange?.([...(programs ?? []).filter(p => p.id !== result.id), result])
    onSelectProgram(result.id, !(target==='new' && draft.adaptive && (draft.training_request || draft.source_program_id)))
    setEditing(null)
    setCoachOpen(false)
  }

  async function archiveProgram(target:Program){
    if(!canEdit||target.goal!=='Своя программа'||!target.is_personal||session||loadActive())throw Error('Нельзя убрать активную тренировку.')
    const owner=accountOwner()
    const result=await api<{id:number;program_id:number|null}>(`/api/programs/${target.id}/archive`, {method:'POST'})
    if(!result||result.id!==target.id||accountOwner()!==owner)throw Error('Убрать программу не удалось.')
    onProgramsChange?.((programs??[]).filter(p=>p.id!==target.id))
    if(programId===target.id)onSelectProgram(result.program_id,false)
    setEditing(null);setPersonalList(true)
  }

  const makeButton = canEdit && profile && <button className="btn" onClick={()=>openPlan(null)}>Создать персональную программу</button>

  if (editing) return <ProgramBuilder exercises={exercises} initial={editing === 'new' ? undefined : editing} onSave={saveProgram} onCancel={() => setEditing(null)} activeProgram={editing!=='new'&&editing.id===programId} onArchive={canEdit&&editing!=='new'&&!session&&!loadActive()?()=>archiveProgram(editing):undefined} onCreateExercise={async name => {
    if (!canEdit) {
      const created = { id: -Date.now(), name }
      setExercises(prev => [...prev, created])
      return created
    }
    const created = await api<ExerciseOption>('/api/exercises', postJson({ name }))
    {const owner=accountOwner();if(owner!==null)exerciseCache.delete(owner)}
    if (!created) throw new Error('No account')
    setExercises(prev => [...prev.filter(e => e.id !== created.id), created])
    return created
  }} />

  if (activityOpen) return <ActivityJournal canEdit={canEdit} profile={profile} onBack={()=>setActivityOpen(false)}/>

  if (library) return <Library canEdit={canEdit} profile={profile} mode={library} onClose={() => setLibrary(null)}
    onSaveWorkout={async (draft, names) => { names?.forEach((n, id) => draftNames.set(id, n)); await saveProgram(draft, 'new'); setLibrary(null); setCoachOpen(false) }} />

  if (historyResult) {
    const isAdaptive=(programs??[]).some(p=>p.goal==='nextly_adaptive_v1'&&p.days.some(d=>d.id===historyLog?.program_day_id))
    const groups:RatedExercise[]=historyGroups((historySets??[]).filter(s=>s.duration_seconds==null)).map(g=>({name:g.name,sets:g.sets.map(s=>({id:s.id,number:s.set_number,effort:s.effort}))}))
    return <WorkoutSummary result={historyResult} records={[]} effort={historyLog&&isAdaptive?<ExerciseEffort logId={historyLog.id} exercises={groups}/>:undefined} onExit={() => { setHistoryResult(null); setHistoryAttempt(v=>v+1);onChanged(0) }} />
  }
  if (programs === null) return <><h1>Тренировки</h1><p className="sub">Загружаем программы…</p></>
  if(session&&sessionProgram){
    const currentDay=sessionProgram.days.find(d=>d.id===session.id)??session
    return <Session program={sessionProgram} day={currentDay} onExit={()=>morph(()=>{saveActive(null);setSession(null)})} onChanged={onChanged} onRecord={onRecord} onMinimize={onMinimize}/>
  }


  function beginContextGoal(){goalGate.close();if(!profile){setGoalProfileError('Сначала заполни анкету профиля.');return}openPlan(program??null,undefined,true)}
  function checkContextGoal(){setGoalProfileError('');void goalGate.check(beginContextGoal)}
  if(goalGate.offer)return <NextlyPro canEdit={canEdit} onBack={goalGate.close} backLabel="Назад к программе" onContinue={checkContextGoal}/>
  if (openAdaptive && profile) {
    const seed=adaptiveSource??(openAdaptiveOnEntry==='onboarding'?null:program)
    const request=seed?.training_context?.request
    const initialRequest:VerifiedTrainingRequest|undefined=request ? {...request,benchmarks:request.benchmarks??{},cycle_weeks:(seed?.cycle?.weeks??request.cycle_weeks??8) as 4|8|12,schedule:seed?.schedule??request.schedule,session_minutes:seed?.training_context?.session_minutes??request.session_minutes}:undefined
    return <div className="personal-programs intent-layout">
      <TrainingIntentPreview proGated initiallyOpen startEditing={Boolean(nextIntake)||directGoal} accessConfirmed={directGoal} canChange={canEdit && !session && !loadActive()} readOnlyReason={session || loadActive() ? 'Заверши текущую тренировку, чтобы изменить её программу.' : undefined} initialRequest={initialRequest} profileGoal={profile.goal} profileSex={profile.sex} initialIntake={nextIntake??(initialRequest?undefined:profile.training_intake)} profileEquipment={profile.equipment} profileMinutes={profile.session_minutes} profileTrainingDays={profile.training_days} profileSessions={profile.sessions_per_week} replacing={!!seed} sourceName={seed?programLabel(seed):undefined} onCancel={()=>closePlan()} onSave={async draft=>{await saveProgram(draft,'new');closePlan(true);setPersonalList(false)}}/>
    </div>
  }



  if (past !== null && program) return <PastWorkout program={program} dayId={past} onDone={onChanged} onClose={() => setPast(null)} />

  if(guidanceFaq)return <Faq initialTopic="gym" initialQuestionId={TRAINING_GUIDANCE_FAQ_ID} onBack={()=>{setGuidanceFaq(false);requestAnimationFrame(()=>window.scrollTo(0,guidanceScroll.current))}}/>
  if (personalList && previewProgramId !== null) {
    const preview = programs.find(item => item.id === previewProgramId)
    if (preview) return <div className="ready-program-page">
      <div className="catalog-page-top"><span>NEXTLY / ПРОГРАММЫ</span><CatalogBack onBack={()=>{setPreviewProgramId(null);window.scrollTo(0,0)}}/></div>
      <header className="catalog-preview-poster">
        <PosterPhoto src={programPhoto(preview,profile?.sex)}/>
        <div className="catalog-preview-copy"><span className="catalog-poster-kicker">{LEVEL[preview.level]??preview.level}</span><h1>{programLabel(preview)}</h1><p>{programFrequency(preview)}</p></div>
      </header>
      <div className="catalog-preview-metrics">
        <div><strong>{preview.days.length}</strong><span>{plural(preview.days.length,'тренировка','тренировки','тренировок')} в плане</span></div>
        <div><strong>{preview.days.reduce((total, day)=>total+day.exercises.length,0)}</strong><span>упражнений в плане</span></div>
        {preview.cycle?.weeks&&<div><strong>{preview.cycle.weeks}</strong><span>недель</span></div>}
      </div>
      {preview.description && <section className="catalog-preview-section"><h2>О программе</h2><p>{preview.description}</p></section>}
      <TrainingGuidance onOpen={()=>{if(onAcademyFaq){onAcademyFaq("gym",TRAINING_GUIDANCE_FAQ_ID);return}guidanceScroll.current=window.scrollY;setGuidanceFaq(true);window.scrollTo(0,0)}}/>
      <h2 className="catalog-preview-days-heading">Состав тренировок</h2>
      {preview.days.map(day => <details className="card ready-program-day catalog-preview-day" key={day.id}>
        <summary><strong>{day.day_name}</strong><span>{day.exercises.length} упр. <Chevron /></span></summary>
        <div>{day.exercises.map((exercise, index) => {
          const canOpen = hasExerciseGuide(exercise.name)
          const info = <><ExerciseThumbnail name={exercise.name} index={index} /><span className="ready-exercise-main"><strong>{exercise.name}</strong><small>{exercise.sets} × {repsLabel(exercise.reps)}{exercise.unit === 'seconds' ? ' с' : ' повт.'} · отдых {exercise.rest_seconds} с{explicitAddedLoad(exercise)?' · доп. вес вручную':''}</small></span>{canOpen && <span className="ready-exercise-arrow" aria-hidden="true"><Chevron dir="right" /></span>}</>
          return canOpen
            ? <button className="ready-exercise-row" key={index} onClick={() => setGuideExercise(exercise)} aria-label={`Открыть ${exercise.name}`}>{info}</button>
            : <div className="ready-exercise-row" key={index}>{info}</div>
        })}</div>
      </details>)}
      {guideExercise && <KettlebellExercise exercise={guideExercise} onClose={() => setGuideExercise(null)} />}
      <button className="btn" onClick={() => { onSelectProgram(preview.id); setPreviewProgramId(null); setCatalogGroup(null);setProgramSearch('');setPersonalList(false); setCoachOpen(false) }}>{preview.id === programId ? 'Открыть программу' : 'Выбрать программу'}</button>
    </div>
  }

  const query=programSearch.trim()
  const filtered=programs.filter(p=>matchesProgram(p,programLabel(p),query))
  const personal=filtered.filter(p=>p.is_personal)
  const ready=filtered.filter(p=>!p.is_personal)
  const sex=profile?.sex??'male'
  const myPrograms=<section className="catalog-personal-section">
      <div className="programs-section-title"><h2>Мои <em>программы</em></h2><span className="catalog-section-count">{personal.length}</span></div>
      {!personal.length && !query&&<div className="catalog-empty-personal"><span>Здесь будут твои планы</span><p>Создай программу под свои тренировки.</p></div>}
      {personal.map(p=><ProgramCatalogCard key={p.id} p={p} title={programLabel(p)} sex={sex} selected={p.id===programId} recommended={false}
        onOpen={()=>{onSelectProgram(p.id);setPersonalList(false);setCoachOpen(false)}}
        onEdit={canEdit||p.id<0?()=>p.goal==='nextly_adaptive_v1'?openPlan(p):void openBuilder(p):undefined}/>)}
  </section>

  const groups=PROGRAM_GROUPS.map(group=>({...group,items:ready.filter(p=>group.key==='module'?isProgramModule(p):!isProgramModule(p)&&(group.key==='other'?!['beginner','intermediate','advanced'].includes(p.level):p.level===group.key))
    .sort((a,b)=>Number(b.id===matchedProgramId)-Number(a.id===matchedProgramId))}))
  const activeGroup=groups.find(group=>group.key===catalogGroup)
  const readyCard=(p:Program)=><ProgramCatalogCard key={p.id} p={p} title={programLabel(p)} sex={sex} selected={p.id===programId} recommended={p.id===matchedProgramId}
    onOpen={()=>{if(p.id===programId){setCatalogGroup(null);setProgramSearch('');setPersonalList(false);setCoachOpen(false)}else setPreviewProgramId(p.id)}}/>

  if(personalList&&activeGroup)return <div className="personal-programs program-catalog-poster catalog-group-page">
    <div className="catalog-page-top"><span>NEXTLY / ПРОГРАММЫ</span><CatalogBack onBack={()=>{setCatalogGroup(null);window.scrollTo(0,0)}}/></div>
    <header className="catalog-category-heading">
      <GroupMark group={activeGroup.key}/>
      <div><span className="catalog-poster-kicker">{activeGroup.items.length} {plural(activeGroup.items.length,'вариант','варианта','вариантов')}</span><h1>{activeGroup.title}</h1></div>
    </header>
    <div className="personal-programs-list">{activeGroup.items.map(readyCard)}</div>
  </div>

  if (personalList) return <div className="personal-programs program-catalog-poster">
    <header className="catalog-page-head">
      <div className="catalog-page-top"><span>NEXTLY / ТРЕНИРОВКИ</span><CatalogBack onBack={closeCatalog}/></div>
      <h1>Программы</h1><p>Выбери свой формат тренировок</p>
      <label className="catalog-search"><Icon name="search" size={19}/><input aria-label="Поиск программ" type="search" placeholder="Например, гиря или турник" value={programSearch} onChange={e=>setProgramSearch(e.target.value)}/></label>
    </header>
    <div className="personal-programs-list">
      {!openProgramsOnEntry&&personal.length>0&&myPrograms}
      {ready.length>0 && <div className="programs-section-title"><h2>Готовые программы</h2><span className="catalog-section-count">{ready.length}</span></div>}
      {groups.filter(group=>group.items.length>0).map(group=>query
        ? <section key={group.key} className="catalog-search-results"><h3>{group.title}</h3>{group.items.map(readyCard)}</section>
        : <ProgramGroupPoster key={group.key} group={group.key} title={group.title} count={group.items.length} onOpen={()=>{setCatalogGroup(group.key);window.scrollTo(0,0)}}/>)}
      {(openProgramsOnEntry||!personal.length)&&(!query||personal.length>0)&&myPrograms}
      {canEdit&&!query&&<ProgramArchivePanel onRestore={p=>onProgramsChange?.([...(programs??[]).filter(x=>x.id!==p.id),p])}/>}
      {query&&!filtered.length&&<div className="catalog-empty-personal" role="status"><span>Ничего не найдено</span><p>Попробуй другое название или цель.</p><button className="link" onClick={()=>setProgramSearch('')}>Сбросить поиск</button></div>}
    </div>
    <div className="catalog-create"><span className="catalog-poster-kicker">Свой маршрут</span><h2>Создай <em>свою</em> программу</h2><p>{makeButton?'Подбери упражнения вручную или настрой персональный план.':'Подбери упражнения вручную.'}</p>{makeButton}<button className="btn btn-ghost" onClick={() => openBuilder('new')}>Создать программу</button></div>
    {!canEdit && <p className="sub">В деморежиме программа доступна до обновления страницы.</p>}
    {builderError && <p className="error" role="alert">{builderError}</p>}
  </div>

  if (breathingOpen) return <BreathingPractices onBack={()=>{setBreathingOpen(false);window.scrollTo(0,0)}}/>

  if (!program) {
    const available = (programs ?? []).filter(p => !p.is_personal)
    const picks = profile ? available.filter(p => p.id === matchedProgramId)
      : available.filter(p => p.name === 'Домашняя тренировка (без инвентаря)')
    return <section className="workout-starter" aria-label="Начало тренировок">
      <WorkoutSyncNotice />
      <header className="starter-heading"><span>NEXTLY / ТРЕНИРОВКИ</span><h1>Тренировки</h1></header>
      <TrainingStarterHero onPrograms={()=>{setPersonalList(true);window.scrollTo(0,0)}} onPro={canEdit&&profile?()=>openPlan(null):undefined} onAcademy={onAcademyTraining}/>
      {picks.length > 0 && <section className="starter-picks" aria-label={profile?'По твоей анкете':'С чего начать'}>
        <h2>{profile?<>По твоей <em>анкете</em></>:<>С чего <em>начать</em></>}</h2>
        {picks.map(p=><button type="button" className="starter-suggestion" key={p.id} onClick={()=>{setPersonalList(true);setPreviewProgramId(p.id)}}>
          <PosterPhoto src={programPhoto(p,sex)}/>
          <span className="starter-suggestion-copy"><small>{profile?'Рекомендация':'Готовый вариант'}</small><strong>{programLabel(p)}</strong><span>{LEVEL[p.level]??p.level} · {programFrequency(p)}</span></span>
          <Chevron dir="right"/>
        </button>)}
      </section>}
      <section className="starter-tools" aria-label="Самостоятельные тренировки">
        <h2>Тренируйся <em>по-своему</em></h2>
        <button className="starter-tool" type="button" onClick={()=>setLibrary('build')}><span className="starter-tool-icon"><Icon name="dumbbell" size={23}/></span><strong>Собрать тренировку</strong><Chevron dir="right"/></button>
        <button className="starter-tool" type="button" onClick={()=>setActivityOpen(true)}><span className="starter-tool-icon"><Icon name="heart" size={23}/></span><strong>Кардио и восстановление</strong><Chevron dir="right"/></button>
        <button className="starter-tool" type="button" onClick={()=>{setBreathingOpen(true);window.scrollTo(0,0)}}><span className="starter-tool-icon"><Icon name="leaf" size={23}/></span><strong>Дыхательные практики</strong><Chevron dir="right"/></button>
        <button className="starter-tool" type="button" onClick={()=>setLibrary('browse')}><span className="starter-tool-icon"><Icon name="book" size={23}/></span><strong>Библиотека упражнений</strong><Chevron dir="right"/></button>
      </section>
    </section>
  }
  const next = nextDay(program, logs)
  const finishedCycle = program.cycle?.next_day_id === null
  if(extraView==='readiness'&&canEdit)return <><MuscleReadiness upcoming={finishedCycle?[]:dayMuscles(next).primary} onBack={()=>{setExtraView(null);window.scrollTo(0,0)}}/>{academyRecovery}</>
  if(extraView==='history')return historyLog?<WorkoutHistoryDetail programs={programs} log={historyLog} sets={historySets} error={historyError}
    onBack={()=>setHistoryLog(null)} onRetry={()=>setHistoryAttempt(v=>v+1)}
    onPoster={historyLog.completed_at&&historySets?.length&&!historyError?()=>setHistoryResult(resultFromHistory(historyLog,historySets)):undefined}/>
    :<WorkoutHistoryPage programs={programs} logs={logs} scroll={historyScroll.current} onBack={()=>{setExtraView(null);window.scrollTo(0,0)}} onOpen={log=>{historyScroll.current=window.scrollY;setHistorySets(null);setHistoryLog(log)}} onAdd={canEdit&&!finishedCycle?()=>{historyScroll.current=window.scrollY;setPast(next.id)}:undefined} onChanged={canEdit?()=>onChanged(0):undefined}/>
  if(extraView==='workout-info')return <WorkoutPlanDetail day={next} {...dayMuscles(next)} onBack={()=>{setExtraView(null);window.scrollTo(0,0)}} onStart={canEdit?()=>morph(()=>{setExtraView(null);setSession(next)}):undefined} onRecord={canEdit?()=>setPast(next.id):undefined} schedule={canEdit&&program.schedule?.assignment?<TrainingAssignment key={program.id} program={program} onSaved={updated=>onProgramsChange?.((programs??[]).map(p=>p.id===updated.id?updated:p))}/>:undefined}/>
  if(extraView==='days'&&canEdit&&!finishedCycle&&program.days.length>1)return <ProgramDays title={programLabel(program).replace(/^Мой план · /,'')} days={program.days} nextId={next.id} onBack={()=>{setExtraView(null);window.scrollTo(0,0)}} onStart={day=>morph(()=>{setExtraView(null);setCoachOpen(false);setSession(day)})}/>
  return (
    <>
      <WorkoutSyncNotice />
      {coachOpen ? <CoachMenu
        onBack={()=>{setCoachOpen(false);window.scrollTo(0,0)}}
        goals={canEdit&&profile?{label:'Мои цели',icon:'target',onClick:()=>openPlan(program)}:undefined}
        days={canEdit&&!finishedCycle&&program.days.length>1?{label:'Дни программы',icon:'repeat',onClick:()=>setExtraView('days')}:undefined}
        builder={{label:'Собрать тренировку',icon:'dumbbell',onClick:()=>setLibrary('build')}}
        catalog={{label:'Другие программы',icon:'list',onClick:()=>setPersonalList(true)}}
        activity={{label:'Кардио и восстановление',icon:'heart',onClick:()=>setActivityOpen(true)}}
        breathing={{label:'Дыхательные практики',icon:'leaf',onClick:()=>{setBreathingOpen(true);window.scrollTo(0,0)}}}
        exercises={{label:'Упражнения',icon:'book',onClick:()=>setLibrary('browse')}}
        readiness={canEdit?{label:'Готовность мышц',icon:'heart',onClick:()=>setExtraView('readiness')}:undefined}
        history={{label:'История тренировок',icon:'clock',onClick:()=>{historyScroll.current=0;setExtraView('history')}}}
      /> : <>
      <section className="workout-program-navigation" aria-label="Текущая программа">
        <button type="button" className="workout-program-link" aria-label="О программе" onClick={()=>setExtraView('program-info')}><span><small>О ПРОГРАММЕ</small><strong>{programLabel(program).replace(/^Мой план · /,'')}</strong></span><Chevron dir="right"/></button>
        {canEdit&&program.is_personal&&program.cycle&&!finishedCycle&&<button type="button" className="workout-schedule-link" aria-label="Изменить график" onClick={()=>setExtraView('schedule')}><Icon name="clock" size={22}/><span>График{program.schedule?.next_date&&<small>{formatTrainingDate(program.schedule.next_date)}</small>}</span></button>}
      </section>
      {finishedCycle ? <section className="card">
        <h2>Цикл завершён</h2>
        <p className="sub">Все круги плана закрыты. История сохранена.</p>
        {canEdit && program.goal === 'nextly_adaptive_v1' && <TrainingBlockReview proGated key={program.id} programId={program.id}
          onSave={draft=>saveProgram(draft,'new')} onNewGoal={newAdaptiveGoal}/>}
        {canEdit && program.goal !== 'nextly_adaptive_v1' && <button className="btn" onClick={() => setPersonalList(true)}>К программам</button>}
      </section> : <section className="card workout-feature workout-feature-efficient">
        {program.strength_target?.reached && <div className="card">
          <p>Силовая цель отмечена в журнале. Можно продолжить этот цикл или выбрать следующую цель.</p>
          {canEdit && program.goal === 'nextly_adaptive_v1' && <TrainingBlockReview proGated key={program.id} programId={program.id}
            onSave={draft=>saveProgram(draft,'new')} onNewGoal={newAdaptiveGoal}/>}
        </div>}
        <WorkoutOverview day={next} {...dayMuscles(next)} onOpen={()=>setExtraView('workout-info')} />
        <div className="list">
          {next.exercises.map((e, i) => (
            <button type="button" className="row row-btn" key={i} aria-haspopup="dialog"
              aria-label={`Открыть ${e.name}`} onClick={() => setGuideExercise(e)}>
              <ExerciseThumbnail name={e.name} index={i} />
              <span className="row-main">
                <span className="row-title">{e.superset ? `Суперсет ${e.superset} · ` : ''}{e.name}</span>
                <span className="row-sub">{e.sets} × {repsLabel(e.reps)}{e.unit === 'seconds' ? ' сек' : ''}</span>
              </span>
              <Chevron dir="right" />
            </button>
          ))}
        </div>
        {canEdit && program.goal === 'nextly_adaptive_v1' && <TrainingFeedback
          programId={program.id} day={next} revision={logs.find(l => l.completed_at)?.id} />}
        {canEdit
          ? <button className="btn workout-start" onClick={() => morph(() => setSession(next))}>Начать тренировку</button>
          : <p className="sub">Демо-режим: чтобы записывать тренировки, открой приложение из Telegram.</p>}
      </section>}

      {program.goal!=='nextly_adaptive_v1'&&<><button type="button" className="starter-personal workout-personal-entry" aria-label="Моя персональная программа" disabled={goalGate.checking} aria-busy={goalGate.checking} onClick={checkContextGoal}>
        <span className="starter-personal-icon"><Icon name="target" size={25}/></span>
        <span className="starter-personal-copy"><span className="starter-pro">ПЕРСОНАЛЬНЫЙ ПЛАН <b>PRO</b></span><strong>Моя <em>персональная программа</em></strong><small>{goalGate.checking?'Проверяем доступ…':'Задать цель · план под тебя'}</small></span><span className="workout-personal-go" aria-hidden="true"><Chevron dir="right"/></span>
      </button>{(goalGate.error||goalProfileError)&&<p className="error" role="alert">{goalGate.error||goalProfileError}</p>}</>}
      {academy}
      <CoachEntry onOpen={()=>setCoachOpen(true)}/>
      </>}
      {builderError && <p className="error" role="alert">{builderError}</p>}
      {guideExercise && (hasExerciseGuide(guideExercise.name)
        ? <KettlebellExercise exercise={guideExercise} onClose={() => setGuideExercise(null)} />
        : <Sheet smooth className="exercise-poster" title={guideExercise.name} onClose={() => setGuideExercise(null)}>
            <ExercisePlan exercise={guideExercise} />
            <ExerciseNote text={guideExercise.notes} />
          </Sheet>)}
      {(extraView==='program-info'||extraView==='schedule') && <Sheet smooth title={extraView === 'program-info' ? 'О программе' : 'График тренировок'} onClose={() => {goalGate.close();setExtraView(null)}}>
      {extraView === 'program-info' && <ProgramPassport program={program} title={programLabel(program)} onGoal={checkContextGoal} goalBusy={goalGate.checking} goalError={goalGate.error||goalProfileError} onSchedule={canEdit&&program.is_personal&&program.cycle&&!finishedCycle?()=>setExtraView('schedule'):undefined}/>}
      {extraView === 'schedule' && <ScheduleEditor key={program.id} program={program} onSaved={updated=>onProgramsChange?.((programs??[]).map(p=>p.id===updated.id?updated:p))}/>}
      </Sheet>}
    </>
  )
}

type SessionTimer =
  | { phase: 'work'; exercise: number; set: number; start: number; stoppedSeconds?: number }
  | { phase: 'rest'; end: number; result: string; ei: number; si: number }

const clockLabel = (seconds: number) =>
  `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`
const timedExercise = (exercise: PlannedExercise) => exercise.unit === 'seconds' || /сек/i.test(exercise.reps)

const bandAssisted = (e: PlannedExercise) => e.source_id === 'Band_Assisted_Pull-Up'
const supportSkill = (e: PlannedExercise) => e.source_id==='NEXTLY_Wall_Pushup'?'wall':e.source_id==='Incline_Push-Up'?'incline':null
const supportLabel = (e: PlannedExercise) => supportSkill(e)==='wall'?'Стопы от стены, см':'Высота опоры, см'
type SetState = { reps: string; weight: string; assistance?: string; saved: boolean; id?: number; requestId?:string }
const workoutRequestId = () => globalThis.crypto?.randomUUID?.() ?? 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{ const v=Math.floor(Math.random()*16);return (c==='x'?v:(v&3)|8).toString(16) })

type Rest = { until: number; total: number; next: string }

function Session({ program, day: incoming, onExit, onChanged, onRecord, onMinimize }: {
  program: Program
  day: ProgramDay
  onExit: () => void
  onMinimize?: () => void // to another tab; the workout stays open (activeWorkout.ts)
  onChanged: (xp: number) => void
  onRecord?: (text: string) => void
}) {
  const [owner]=useState(accountOwner)
  const [kept] = useState(() => { const a = loadActive(owner); return a && a.programId === program.id && a.dayId === incoming.id ? a : null })
  const [planned] = useState(()=>kept?.plannedDay??incoming)
  // exercises swapped for today only («стойка занята»): by their place in the day; the program stays as it is
  const [swapped, setSwapped] = useState<Record<number, PlannedExercise>>(kept?.swapped ?? {})
  const day = useMemo(() => ({ ...planned, exercises: planned.exercises.map((e, i) => swapped[i] ?? e) }), [planned, swapped])
  const [swapFor, setSwapFor] = useState<{ ei: number; options: { id: number; name: string; source_id?: string | null; is_bodyweight?: boolean; equipment: string[] }[] | null } | null>(null)
  async function openSwap(ei: number) {
    setSwapFor({ ei, options: null })
    const adaptive=program.goal==='nextly_adaptive_v1'
    const original=planned.exercises[ei]
    const path=adaptive ? `/api/exercises/${original.exercise_id}/alternatives?program_day_id=${planned.id}&planned_item_id=${original.planned_item_id??0}` : `/api/exercises/${day.exercises[ei].exercise_id}/alternatives`
    try { setSwapFor({ ei, options: await api<{ id: number; name: string; source_id?: string | null; is_bodyweight?: boolean; equipment: string[] }[]>(path) ?? [] }) }
    catch { setSwapFor({ ei, options: [] }) }
  }
  function swap(ei: number, to: { id: number; name: string; source_id?: string | null; is_bodyweight?: boolean } | null) {
    setSwapped((prev) => { const next = { ...prev }; if (to) next[ei] = { ...planned.exercises[ei], exercise_id: to.id, name: to.name, source_id: to.source_id, is_bodyweight: to.is_bodyweight, notes: null, planned_weights: null }; else delete next[ei]; return next })
    setSets((prev) => prev.map((row, i) => i !== ei ? row : (row.length !== planned.exercises[ei].sets || (bandAssisted(planned.exercises[ei]) && swapped[ei]?.source_id === "Pullups"))
      ? Array.from({length:planned.exercises[ei].sets},()=>({reps:firstNumber(planned.exercises[ei].reps),weight:'',saved:false}))
      : row.map((x) => x.saved ? x : { ...x, weight: '', assistance: undefined }))) // its own «в прошлый раз» fills them
    setSwapFor(null)
  }
  function tryFirstPullup(ei: number) {
    const target = program.strength_target
    if (!target || target.reached || sets[ei].some(s => s.saved) || !bandAssisted(day.exercises[ei])) return
    setSwapped(prev => ({...prev, [ei]: {...planned.exercises[ei], exercise_id:target.exercise_id, source_id:'Pullups', is_bodyweight:true,
      name:'Подтягивания', sets:1, reps:'1', notes:null, planned_weights:null}}))
    setSets(prev => prev.map((row,i) => i === ei ? [{reps:'1',weight:'',saved:false}] : row))
  }
  const [rest, setRest] = useState<Rest | null>(() => kept?.rest && kept.rest.until > Date.now() ? kept.rest : null)
  const [now, setNow] = useState(() => Date.now())
  const [startedAt] = useState(() => kept?.startedAt ?? Date.now())
  const [sessionRequestId] = useState(() => kept?.sessionRequestId ?? workoutRequestId())
  const savingSet = useRef(false)
  const [records, setRecords] = useState<string[]>(kept?.records ?? [])
  const [summary, setSummary] = useState<WorkoutResult | null>(null)
  const [completionConfirmed,setCompletionConfirmed]=useState(false)
  const finishing=useRef(false)
  const [confirmFinish,setConfirmFinish]=useState(false)
  useEffect(() => { // the clock in the header ticks every second
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  useEffect(() => { // the tab bar hides for the workout: more room, no stray taps
    document.body.classList.add('in-session')
    document.addEventListener('click', primeSound, true)
    return () => { document.body.classList.remove('in-session'); document.removeEventListener('click', primeSound, true) }
  }, [])
  useEffect(() => {
    if (!rest) return
    let ticked = 4
    const t = setInterval(() => {
      setNow(Date.now())
      const left = Math.ceil((rest.until - Date.now()) / 1000)
      if (left > 0) {
        if (left < ticked) { ticked = left; sound('tick') } // 3, 2, 1
        return
      }
      // over while the app is open: buzz here and drop the Telegram message queued for the background case
      haptic('success')
      sound('chime')
      if (document.visibilityState === 'visible') api('/api/rest-timer', { method: 'DELETE' }).catch(() => {})
      setRest(null)
    }, 250)
    return () => clearInterval(t)
  }, [rest])

  function startRest(seconds: number, next: string) {
    setRest({ until: Date.now() + seconds * 1000, total: seconds, next })
    setNow(Date.now())
    api('/api/rest-timer', postJson({ seconds, next })).catch(() => {}) // a message if they leave the app meanwhile
  }
  function skipRest() {
    setRest(null)
    api('/api/rest-timer', { method: 'DELETE' }).catch(() => {})
  }
  // shortcut: unsaved inputs live in component state and are lost on tab switch; saved sets are on the server
  const [logId, setLogId] = useState<number | null>(kept?.logId ?? null)
  const [sets, setSets] = useState<SetState[][]>(() => kept?.sets ??
    day.exercises.map((e) => Array.from({ length: e.sets }, (_, i) => ({ reps: firstNumber(e.reps), weight: !usesWeight(e) || e.planned_weights?.[i] == null ? '' : String(e.planned_weights[i]), saved: false, requestId: workoutRequestId() }))),
  )
  const changedSets = useRef(new Set<string>(kept?.changedSlots??(kept?kept.sets.flatMap((row,ei)=>row.map((_,si)=>`${ei}:${si}`)):[])))
  const [sessionFeedback,setSessionFeedback]=useState<Feedback[]>([])
  useEffect(() => {
    if (program.goal !== 'nextly_adaptive_v1') return
    let active = true
    api<Feedback[]>(`/api/programs/${program.id}/days/${day.id}/feedback`).then(rows => {
      if (rows && active) {
        setSessionFeedback(rows)
        // Refresh safety on resume, but never replace a legacy draft with
        // unknown provenance or manually edited/saved slots. The immutable
        // live phase can also differ from the current program assignment.
        if ((!kept||kept.changedSlots!==undefined)&&planned.planned_round===incoming.planned_round)
          setSets(prev => fillTrainingTargets(prev, day.exercises, rows, changedSets.current, true, true))
      }
    }).catch(() => {}) // manual entry and offline still work
    return () => { active = false }
  }, [day, kept, program.goal, program.id,planned.planned_round,incoming.planned_round])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [last, setLast] = useState<Last>({})
  const [cur, setCur] = useState(kept?.cur ?? 0) // the exercise on screen ("player": one at a time)
  const [confirmSwap, setConfirmSwap] = useState<number | null>(null)
  const [list, setList] = useState(kept?.list ?? false)  // or all of them as a list
  const [guideExercise, setGuideExercise] = useState<PlannedExercise | null>(null)
  const [timer, setTimer] = useState<SessionTimer | null>(() => kept?.workClock ? { phase: 'work', ...kept.workClock }
    : kept?.restClock ? { phase: 'rest', ...kept.restClock } : null)
  useEffect(() => {
    if (!timer || (timer.phase === 'work' && timer.stoppedSeconds !== undefined)) return
    const id = window.setInterval(() => {
      const time = Date.now()
      setNow(time)
      if (timer.phase === 'rest' && time >= timer.end) window.clearInterval(id)
    }, 200)
    return () => window.clearInterval(id)
  }, [timer])
  function startWork(exercise: number, set: number) {
    if (busy || timer?.phase === 'work' || set < 0) return
    const start = Date.now()
    setError('')
    setNow(start)
    setTimer({ phase: 'work', start, exercise, set })
  }

  const [diary, setDiary] = useState<TrainingToday | null>(null) // today's sleep and protein from the diary
  const currentLogId = logId === null ? null : real(logId)
  const excludeLogId = currentLogId !== null && currentLogId > 0 ? currentLogId : null
  useEffect(() => {
    let stale = false
    Promise.all([api<Last>(`/api/exercises/last?ids=${day.exercises.map((e) => e.exercise_id).join(',')}${excludeLogId ? `&exclude_log_id=${excludeLogId}` : ''}`), trainingToday()]).then(([r, today]) => {
      if (stale || !r) return
      setLast(r)
      setDiary(today)
      if (program.goal === 'nextly_adaptive_v1') return // don't apply legacy load guesses to the pilot
      // Legacy plans repeat only an exact, complete historical set layout, never invent a weight increment.
      setSets((prev) => prev.map((row, ei) => {
        const exercise=day.exercises[ei]
        if (bandAssisted(exercise) || explicitAddedLoad(exercise)) return row
        if (!usesWeight(exercise)) return row.map(x => x.saved ? x : { ...x, weight: '' })
        const carry=legacyWeightCarry(r[exercise.exercise_id], exercise.sets, today?.short_sleep)
        return !carry || row.length !== exercise.sets ? row : row.map((x, si) => x.saved || x.weight !== '' || changedSets.current.has(`${ei}:${si}`) ? x : { ...x, weight: String(carry[si]) })
      }))
    }).catch(() => {})  // hint only: the workout works without it
    return () => { stale = true }
  }, [day, program.goal, excludeLogId])

  const savedCount = sets.flat().filter((s) => s.saved).length

  const update = (ei: number, si: number, patch: Partial<SetState>) => {
    changedSets.current.add(`${ei}:${si}`)
    setSets((prev) => prev.map((row, i) => (i !== ei ? row : row.map((s, j) => (j === si ? { ...s, ...patch } : s)))))
  }

  // Without a connection the workout goes on: it gets a local id, and it and its sets wait on the phone (offline.ts)
  const [offline, setOffline] = useState(false)
  const send = <T,>(path: string, init: RequestInit) => api<T>(path, init)

  async function ensureLog(): Promise<number> {
    if (logId) return real(logId)
    const local = localId()
    const body = { program_day_id: day.id, title: `${day.day_name} · ${program.name}`, started_at: new Date(startedAt).toISOString(), client_request_id: sessionRequestId, ...(day.planned_round ? {planned_round:day.planned_round} : {}) }
    const r = await sendOrQueue<{ id: number }>({ path: '/api/workout-logs', body, local, kind: 'workout', name: day.day_name }, send)
    const id = r.queued ? local : r.value!.id
    if (r.queued) setOffline(true)
    setLogId(id)
    return id
  }

  async function saveSet(ei: number, si: number, measuredSeconds?: number) {
    if (busy || savingSet.current || sets[ei][si].saved || (timer?.phase === 'work' && measuredSeconds === undefined)) return
    const s = sets[ei][si]
    const reps = measuredSeconds ?? Number(s.reps)
    const timed = timedExercise(day.exercises[ei])
    const assisted = bandAssisted(day.exercises[ei])
    const skill = program.goal==='nextly_adaptive_v1' && supportSkill(day.exercises[ei])
    const setup = assisted || skill
    if (skill && (!/^\d{1,3}$/.test(s.assistance?.trim() ?? '') || Number(s.assistance)<1 || Number(s.assistance)>300)) return setError('Укажи расстояние до стены или высоту опоры в сантиметрах')
    if (program.goal === 'nextly_adaptive_v1' && assisted && !s.assistance?.trim()) return setError('Укажи резинку и положение опоры для сравнения нагрузки')
    const loadedHistory=last[day.exercises[ei].exercise_id]?.sets.some(x=>x.weight_kg>0)
    if ((program.goal === 'nextly_adaptive_v1' || loadedHistory) && !assisted && !timed && exerciseLoad(day.exercises[ei]) === 'external' && !s.weight.trim()) return setError('Укажи фактический рабочий вес в кг, прежде чем сохранять подход')
    if (explicitAddedLoad(day.exercises[ei]) && !s.weight.trim()) return setError('Укажи фактический дополнительный вес: 0 кг, если без груза')
    const weight = !assisted && usesWeight(day.exercises[ei]) && s.weight ? Number(s.weight.replace(',', '.')) : 0
    if (!Number.isInteger(reps) || reps <= 0 || reps > (timed ? 86400 : 500)) return setError(timed ? 'Время: укажи секунды' : 'Повторы: целое число от 1 до 500')
    if (!Number.isFinite(weight) || weight < 0 || weight > 500) return setError('Вес: от 0 до 500 кг')
    setError('')
    savingSet.current=true
    setBusy(true)
    const requestId=s.requestId??workoutRequestId()
    if(!s.requestId) update(ei,si,{requestId})
    try {
      const id = await ensureLog()
      const local = localId()
      const sent = await sendOrQueue<{ id: number; record: WorkoutRecord | null }>({ path: `/api/workout-logs/${id}/sets`, local, kind: 'workout',
        name: day.exercises[ei].name, body: { client_request_id:requestId, ...(planned.exercises[ei].planned_item_id ? {planned_item_id:planned.exercises[ei].planned_item_id} : {}), exercise_id: day.exercises[ei].exercise_id, set_number: si + 1, ...(timed ? { duration_seconds: reps } : { reps }), weight_kg: weight, ...(setup && s.assistance?.trim() ? {assistance: s.assistance.trim()} : {}) } }, send)
      const r = sent.queued ? null : sent.value
      setOffline(sent.queued)
      update(ei, si, { saved: true, reps: String(reps), id: sent.queued ? local : r?.id })
      const rest = day.exercises[ei].rest_seconds
      const time = Date.now()
      setNow(time)
      setTimer({ phase: 'rest', end: time + rest * 1000, result: `Подход ${si + 1} · ${reps} ${timed ? 'с' : 'повт.'}`, ei, si })
      if (setup && s.assistance?.trim()) setSets(prev => prev.map((row, i) => i !== ei ? row : row.map((x, j) => j > si && !x.saved && x.assistance === undefined ? { ...x, assistance: s.assistance } : x)))
      if (weight) setSets(prev => prev.map((row, i) => i !== ei ? row : row.map((x, j) => j > si && !x.saved && x.weight === '' ? { ...x, weight: s.weight } : x)))
      if (r?.record) { const label=recordLabel(day.exercises[ei].name,r.record); onRecord?.(`Личный рекорд: ${label}`); setRecords((x) => x.includes(label) ? x : [...x, label]) }
      const nextName = day.exercises[ei + 1]?.name ?? day.exercises[ei].name
      if (rest >= 10) startRest(rest, nextName)
      if (!sets.every((row,i)=>row.every((set,j)=>set.saved||(i===ei&&j===si)))) haptic('save')
      sound('click')
      const group = day.exercises[ei].superset
      if (group && !list && ei === cur) {
        const members = day.exercises.map((exercise, index) => exercise.superset === group ? index : -1).filter(index => index >= 0)
        const later = members.filter(index => index > ei && sets[index][si] && !sets[index][si].saved)
        const earlier = members.filter(index => index <= ei && sets[index][si + 1] && !sets[index][si + 1].saved)
        const next = later[0] ?? earlier[0] ?? (Math.max(...members) + 1 < day.exercises.length ? Math.max(...members) + 1 : undefined)
        if (next !== undefined) setCur(next)
      } else if (!list && ei === cur && cur < day.exercises.length - 1 && sets[ei].every((x, j) => j === si || x.saved)) {
        setCur(ei + 1)
      }
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : 'Подход не сохранился. Попробуй ещё раз')
    } finally {
      savingSet.current=false
      setBusy(false)
    }
  }

  /** A set saved by mistake: off the server, back to the inputs. */
  async function undoSet(ei: number, si: number) {
    const id = sets[ei][si].id
    if (!logId || !id || busy) return
    setBusy(true)
    try {
      // still on the phone: just taken out of the queue; otherwise deleted (or queued to be)
      const key=sets[ei][si].requestId
      if(key){
        // A request may have reached the server before timeout. Cancel by
        // stable UUID even if its local queue entry is taken out.
        if(id<0&&real(id)===id)cancel(id)
        await sendOrQueue({path:`/api/workout-logs/${logId}/sets/by-request/${key}`,method:'DELETE',kind:'workout'},send)
      }else if (!(id < 0 && real(id) === id && cancel(id))) await sendOrQueue({ path: `/api/workout-logs/${logId}/sets/${id}`, method: 'DELETE', kind: 'workout' }, send)
      update(ei, si, { saved: false, id: undefined, requestId: workoutRequestId() })
      if (rest) skipRest()
      setTimer(null)
      setCur(ei)
    } catch { setError('Не получилось отменить подход. Попробуй ещё раз') }
    setBusy(false)
  }

  function stopWork() {
    if (timer?.phase !== 'work' || busy) return
    const seconds = timer.stoppedSeconds ?? Math.max(1, Math.floor((Date.now() - timer.start) / 1000))
    setTimer({ ...timer, stoppedSeconds: seconds })
    void saveSet(timer.exercise, timer.set, seconds)
  }

  async function finish() {
    if(finishing.current||summary||logId===null||savingSet.current||timer?.phase==='work'||savedCount===0)return
    const completedAt=new Date(Date.now()).toISOString()
    setConfirmFinish(false)
    finishing.current=true
    if (rest) skipRest()
    setBusy(true)
    try {
      const sent = await sendOrQueue<{ xp_awarded: number; xp_note?: string | null; tip?: string | null; started_at?:string; completed_at?:string; plan_completion?: {status:string;planned_sets:number;matched_sets:number;substituted_sets:number}|null }>({ path: `/api/workout-logs/${logId}/complete`, kind: 'workout',
        name: day.day_name, body: { completed_at: completedAt } }, send)
      const r = sent.queued ? { xp_awarded: 0, xp_note: 'Нет связи. Тренировка сохранена на телефоне и отправится сама, XP придёт тогда же' } : sent.value
      if (!sent.queued) onChanged(r?.xp_awarded ?? 0)
      if(!sent.queued&&sent.value){
        setCompletionConfirmed(true)
        try{haptic('success')}catch{/* unsupported haptics must not hide a successful save */}
      }
      const done = sets.flat().filter((x) => x.saved)
      const tonnage = sets.reduce((n, row, ei) => n + ((!usesWeight(day.exercises[ei]) || timedExercise(day.exercises[ei])) ? 0
        : row.filter((x) => x.saved).reduce((m, x) => m + Number(x.reps) * (Number(x.weight.replace(',', '.')) || 0), 0)), 0)
      saveActive(null,owner)
      const confirmedAt=(!sent.queued?sent.value?.completed_at:null)??completedAt
      const confirmedStart=(!sent.queued?sent.value?.started_at:null)??new Date(startedAt).toISOString()
      setSummary({ title: day.day_name, completedAt: confirmedAt, plannedSets: sets.flat().length, exercises: day.exercises.map((exercise, ei) => {
        const done = sets[ei].filter(set => set.saved)
        const timed = timedExercise(exercise)
        return { name: exercise.name, sets: done.length, plannedSets: sets[ei].length, reps: timed ? 0 : done.reduce((n, set) => n + Number(set.reps), 0), seconds: timed ? done.reduce((n, set) => n + Number(set.reps), 0) : 0, maxWeight: timed || !usesWeight(exercise) ? 0 : Math.max(0, ...done.map(set => Number(set.weight.replace(',', '.')) || 0)) }
      }).filter(exercise => exercise.sets > 0), minutes: Math.max(0, Math.round((Date.parse(confirmedAt)-Date.parse(confirmedStart))/60000)), sets: done.length, tonnage: Math.round(tonnage), xp: r?.xp_awarded ?? 0, note: [r?.xp_note, !sent.queued && program.goal==='nextly_adaptive_v1' && sent.value?.plan_completion?.status !== 'complete' && sent.value?.plan_completion ? 'Тренировка сохранена, но не закрывает запланированное занятие.' : null].filter(Boolean).join(' · ') || null, tip: sent.queued ? null : sent.value?.tip ?? null })
      setBusy(false)
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : 'Тренировка не завершилась. Попробуй ещё раз')
      finishing.current=false
      setBusy(false)
    }
  }

  const allSetsDone = sets.length > 0 && sets.every(row => row.length > 0 && row.every(set => set.saved))
  const autoCompleted = useRef(false)
  const completeWorkout = useEffectEvent(() => { void finish() })
  useEffect(() => {
    if (!allSetsDone) { autoCompleted.current = false; return }
    if (busy || summary || list || logId === null || autoCompleted.current) return
    autoCompleted.current = true
    completeWorkout()
  }, [allSetsDone, busy, summary, logId,list])

  useEffect(() => { // kept on the phone as it goes; cleared on «Назад» and at the summary
    if (summary) {
      const active = loadActive(owner)
      if (active?.programId===program.id && active.dayId===day.id) saveActive(null,owner)
      return
    }
    const workClock = timer?.phase === 'work' ? { exercise: timer.exercise, set: timer.set, start: timer.start, stoppedSeconds: timer.stoppedSeconds } : null
    const restClock = timer?.phase === 'rest' ? { end: timer.end, result: timer.result, ei: timer.ei, si: timer.si } : null
    saveActive({ programId: program.id, dayId: day.id, title: day.day_name, logId, sessionRequestId, startedAt, cur, sets, records, rest, workClock, restClock, swapped, list,plannedDay:planned,changedSlots:[...changedSets.current] },owner)
  }, [program.id, day.id, day.day_name, logId, sessionRequestId, startedAt, cur, sets, records, rest, timer, summary, swapped,list])

  function requestFinish() {
    if(busy||timer?.phase==='work'||!savedCount)return
    if(!allSetsDone)setConfirmFinish(true);else void finish()
  }

  function exit() {
    if (rest) skipRest()
    if (savedCount > 0) onChanged(0) // refresh history: the unfinished workout is already on the server
    onExit()
  }

  const total = day.exercises.length
  const swipe = useRef<{ x: number; y: number } | null>(null)
  const timedOf = (ei: number) => day.exercises[ei].unit === 'seconds' || /сек/i.test(day.exercises[ei].reps)
  const shown = list ? day.exercises.map((e, ei) => [e, ei] as const) : total ? [[day.exercises[cur], cur] as const] : []
  const doneEx = (ei: number) => sets[ei].length > 0 && sets[ei].every((x) => x.saved)

  const currentSets = sets[cur] ?? []
  const currentSaved = currentSets.filter(set => set.saved).length
  if (summary) return <WorkoutSummary result={summary} records={records} celebrate={completionConfirmed} recovery={diary?.protein_target && diary.protein < diary.protein_target * 0.8 ? `Белка сегодня ${diary.protein} из ${diary.protein_target} г — добери ${Math.round(diary.protein_target - diary.protein)} г после тренировки: творог, яйца, курица.` : undefined} effort={logId ? <>{program.goal === 'nextly_adaptive_v1' && <ExerciseEffort logId={logId} exercises={day.exercises.map((exercise, ei) => ({ name: exercise.name, sets: timedExercise(exercise) ? [] : sets[ei].flatMap((s, si) => s.saved && s.id != null ? [{id: s.id, number: si + 1}] : []) }))} />}<EffortPick logId={logId} /></> : undefined} onExit={onExit} />

  const restActions=timer?.phase==='rest'&&<div className="session-rest-actions" role="group" aria-label="Управление отдыхом">
    {sets[timer.ei]?.[timer.si]?.id&&<button className="link" disabled={busy} onClick={()=>undoSet(timer.ei,timer.si)}>Отменить</button>}
    <button className="link" onClick={()=>{skipRest();setTimer(null)}}>{now<timer.end?'Пропустить':'Готово'}</button>
  </div>
  return (
    <>
      <div className="session-progress" role="group" aria-label={list?`Подходы всей тренировки: ${savedCount} из ${sets.flat().length}`:`Подходы текущего упражнения: ${currentSaved} из ${currentSets.length}`}>
        <div className="player-top session-control-row">
          <SessionMenu onMinimize={onMinimize} onFinish={() => savedCount > 0 ? requestFinish() : exit()} disabled={busy || timer?.phase === 'work'} minimizeDisabled={busy} hideFinish={list} empty={savedCount===0} />
          <div className="player-dots" role="tablist" aria-label="Упражнения">
            {day.exercises.map((e, ei) => (
              <button key={ei} role="tab" aria-selected={!list && ei === cur} aria-label={`${ei + 1}. ${e.name}`}
                className={doneEx(ei) ? 'done' : ''} onClick={() => { setList(false); setCur(ei) }} />
            ))}
          </div>
          <span className="sub session-elapsed"><span>{clockLabel(Math.floor((now - startedAt) / 1000))}</span></span>
          <span className="sub session-set-count">{list?savedCount:currentSaved} из {list?sets.flat().length:currentSets.length}</span>
          {total > 1 && <button className="link session-icon-action" onClick={() => setList(!list)} aria-label={list ? 'По одному' : 'Все упражнения'} title={list ? 'По одному упражнению' : 'Все упражнения'}><Icon name="list" /></button>}
        </div>
      </div>
      {planned.planned_round!==incoming.planned_round&&<p className="session-up" role="status">Сохраняем план, с которым ты начал занятие. Новый план применится в следующей тренировке.</p>}
      {timer?.phase === 'work' && <div className="session-clock">
        <div><small>{day.exercises[timer.exercise].name} · подход {timer.set + 1}</small>
          <strong role="timer">{clockLabel(timer.stoppedSeconds ?? Math.max(0, Math.floor((now - timer.start) / 1000)))}</strong></div>
        <button className="session-clock-action" onClick={stopWork} disabled={busy}>
          {busy ? 'Сохраняем…' : timer.stoppedSeconds !== undefined ? 'Сохранить подход' : 'Завершить подход'}</button>
        {timer.stoppedSeconds !== undefined && !busy && <button className="link" onClick={() => setTimer(null)}>Сбросить</button>}
      </div>}
      {shown.map(([e, ei]) => {
        const nextSet = sets[ei].findIndex(s => !s.saved)
        const timed = timedExercise(e)
        const weighted = usesWeight(e) && !bandAssisted(e)
        const skill = program.goal==='nextly_adaptive_v1' && supportSkill(e)
        const loadField = weighted || bandAssisted(e) || Boolean(skill)
        // The validation can require a real external load in any program, not just adaptive plans.
        const separateWeight=weighted&&!timed&&!skill
        const guideAvailable=hasExerciseGuide(e.name)
        // Ordinary technique/load notes belong to exercise information, while
        // current safety restrictions stay visible at point of action.
        const urgentNote=e.notes?.split(/(?<=[.!?])\s+|\n+/).filter(note=>/при (?:резкой |острой )?бол[ьи]|головокружен|не выполняй|остановись|прекрати упражнение|противопоказан/i.test(note)).join(' ')
        const safetyNotes=[...new Set([urgentNote, ...sessionFeedback.filter(row=>row.exercise_id===e.exercise_id).map(trainingSafetyMessage)].filter(Boolean))]
        const activeRest = timer?.phase === 'rest' && (!list || timer.ei===ei) ? timer : null
        const setTable = (
          <>
          <div className={loadField ? "session-set-labels" : "session-set-labels no-weight"} aria-hidden="true"><span>Подход</span><span>{timed ? 'Время' : 'Повторы'}</span>{loadField && <span>{bandAssisted(e) ? "Помощь" : skill ? "Опора, см" : weightLabel(e)}</span>}<span>Готово</span></div>
          {sets[ei].map((s, si) => (
            <div className={`set-row${si === nextSet ? ' current' : ''}${loadField ? '' : ' no-weight'}`} key={si}>
              <span className="sub">{si + 1}</span>
              <div className="input-wrap"><input inputMode="numeric" aria-label={`${e.name}, подход ${si + 1}, ${timed ? 'секунды' : 'повторы'}`} value={s.reps}
                disabled={s.saved} onChange={(ev) => update(ei, si, { reps: ev.target.value })} /><i>{timed ? 'сек' : 'повт.'}</i></div>
              {bandAssisted(e) ? <div className="input-wrap band-setup"><input aria-label={`${e.name}, подход ${si + 1}, помощь резинки`} value={s.assistance ?? ''}
                disabled={s.saved} maxLength={80} placeholder="Цвет, опора" onChange={ev => update(ei, si, {assistance:ev.target.value})} /></div> : skill ? <div className="input-wrap band-setup"><input aria-label={`${e.name}, подход ${si + 1}, ${supportLabel(e)}`} inputMode="numeric" maxLength={3} value={s.assistance??''} disabled={s.saved} onChange={ev=>update(ei,si,{assistance:ev.target.value})}/><i>см</i></div> :
              weighted && <div className="input-wrap"><input inputMode="decimal" aria-label={`${e.name}, подход ${si + 1}, вес`} value={s.weight}
                disabled={s.saved} placeholder="0" onChange={(ev) => update(ei, si, { weight: ev.target.value })} /><i>кг</i></div>}
              <button className="check" aria-label={`Сохранить подход ${si + 1}`} aria-pressed={s.saved}
                disabled={s.saved || busy || timer?.phase === 'work'} onClick={() => saveSet(ei, si)}>✓</button>
            </div>
          ))}
          </>
        )
        return <section className={list ? 'session-exercise compact-session' : 'session-exercise compact-session player'} key={ei}
          onPointerDown={(ev) => { swipe.current = list ? null : { x: ev.clientX, y: ev.clientY } }}
          onPointerUp={(ev) => {
            const start = swipe.current
            swipe.current = null
            if (!start) return
            const dx = ev.clientX - start.x
            if (Math.abs(dx) < 60 || Math.abs(dx) < 2 * Math.abs(ev.clientY - start.y)) return
            const next = cur + (dx < 0 ? 1 : -1)
            if (next >= 0 && next < total) { haptic('select'); setCur(next) }
          }}>
          {!list && total > 1 && <span className="sr-only">Упражнение {ei + 1} из {total}</span> /* the dots above show it */}
          <div className="session-exercise-title">
            <div className="session-heading-row">
            {(guideAvailable||e.notes?.trim())
              ? <button className="session-guide-trigger" onClick={() => setGuideExercise(e)} aria-label={`${guideAvailable?'Как выполнять':'Рекомендации'} ${e.name}`}>
                  <ExerciseThumbnail name={e.name} index={ei} />
                  <span className="session-heading-copy"><span className="row-title">{e.name}</span>
                    <small className="session-guide-caption">{guideAvailable?'Как выполнять?':'Рекомендации'}</small>
                  </span>
                </button>
              : <div className="session-guide-trigger session-heading-static">
                  <ExerciseThumbnail name={e.name} index={ei} /><span className="session-heading-copy"><span className="row-title">{e.name}</span>
                  </span>
                </div>}
            {!sets[ei].some(x => x.saved) && <button className="link session-swap-trigger" aria-label={`Заменить упражнение ${e.name}`} title="Заменить упражнение" disabled={busy || timer?.phase === 'work'} onClick={() => setConfirmSwap(ei)}><Icon name="shuffle" size={21} /></button>}
            </div>
            <div className={`session-prescription-below${activeRest?' with-rest':''}`}>
              <div className="session-prescription-copy">
                <b>{e.sets} {plural(e.sets, 'подход', 'подхода', 'подходов')}: {repsLabel(e.reps)} {timed ? /сек/i.test(e.reps) ? '' : 'секунд' : 'повторений'}</b>
                {e.rest_seconds > 0 && (!activeRest || activeRest.ei!==ei) && <span>Отдых <strong>{e.rest_seconds} с</strong></span>}
              </div>
              {activeRest && <div className="session-rest-time">
                <span>{now<activeRest.end?'Отдых':'Отдых завершён'}</span>
                <strong role="timer" aria-label="Оставшееся время отдыха">{clockLabel(Math.max(0,Math.ceil((activeRest.end-now)/1000)))}</strong>
              </div>}
              {activeRest && activeRest.ei!==ei && <small className="session-rest-source">Отдых после: {day.exercises[activeRest.ei]?.name??'предыдущего упражнения'}</small>}
            </div>
            {safetyNotes.map((message,i)=><p key={i} className="session-up" role="status">{message}</p>)}
            {e.superset && !timed && <small className="sub">{program.name.startsWith('Гиря ·') ? 'Круг' : 'Суперсет'} {e.superset}</small>}

            {swapped[ei] && <small className="sub">На сегодня вместо «{planned.exercises[ei].name}»</small>}
            {swapped[ei]?.source_id === 'Pullups' && bandAssisted(planned.exercises[ei]) && !sets[ei].some(s=>s.saved) &&
              <button className="link" onClick={()=>swap(ei,null)} disabled={busy}>Вернуться к резинке</button>}
            {bandAssisted(e) && <small className="sub">Укажи свою резинку и опору: стопа или колено. Сравниваем только одинаковые условия.</small>}
            {skill && <small className="sub">Запиши {supportSkill(e)==='wall'?'расстояние стоп от стены':'высоту устойчивой опоры'}; только одинаковые условия можно сравнивать.</small>}
            {bandAssisted(e) && program.strength_target && !program.strength_target.reached
              && program.strength_target.reps === 1 && program.strength_target.weight_kg === 0
              && !program.days.some(d=>d.exercises.some(x=>x.exercise_id === program.strength_target?.exercise_id))
              && !sets[ei].some(s=>s.saved) && <><button className="link" disabled={busy} onClick={()=>tryFirstPullup(ei)}>Попробовать одно подтягивание без резинки</button>
              <small className="sub">Только если уверен в чистом повторе после разминки. Не получилось — верни резинку.</small></>}
            {last[e.exercise_id]?.sets.length ? <PreviousWorkoutSets key={e.exercise_id+":"+ei} date={last[e.exercise_id].date} sets={last[e.exercise_id].sets}
              weighted={weighted} loadLabel={weightLabel(e)} assisted={bandAssisted(e)} support={Boolean(skill)}/> : null}
            {weighted && !bandAssisted(e) && !explicitAddedLoad(e) && program.goal !== 'nextly_adaptive_v1' && last[e.exercise_id]?.sets.length > 0 && (diary?.short_sleep
              ? <div className="session-up">Ты спал меньше 6 часов — вес не подставляем автоматически. Оцени готовность.</div>
              : advice(last[e.exercise_id], e.reps, e.sets) && <div className="session-up">{advice(last[e.exercise_id], e.reps, e.sets)}</div>)}
            {weighted && !bandAssisted(e) && !explicitAddedLoad(e) && !timed && !sets[ei].some((x) => x.saved) && warmup(Number(sets[ei][0]?.weight.replace(',', '.'))).length > 0 &&
              <div className="sub session-warmup">Разминка перед рабочим весом: {warmup(Number(sets[ei][0].weight.replace(',', '.'))).map((w) => `${String(w.weight).replace('.', ',')} кг × ${w.reps}`).join(', ')}</div>}
          </div>
          {timed ? <>
            {nextSet >= 0 && timer?.phase !== 'work' &&
              <div className="session-start"><span>{e.superset ? 'Круг' : 'Подход'} {nextSet + 1} из {e.sets}</span>
                <button className="session-clock-action" disabled={busy} onClick={() => startWork(ei, nextSet)}>Засечь время</button></div>}
            {sets[ei].some(s => s.saved) && <div className="session-splits">{sets[ei].map((s, i) => s.saved &&
              <span key={i}>✓ {i + 1} · {clockLabel(Number(s.reps))}</span>)}</div>}
            <details className="session-manual"><summary><Icon name="settings" size={17} /><span>{weighted ? 'Вес и подходы' : 'Все подходы'}</span><Chevron dir="right" /></summary>{setTable}</details>
          </> : list ? setTable : <>
            {sets[ei].some(s => s.saved) && <div className="session-splits">{sets[ei].map((s, i) => s.saved &&
              <span key={i}>✓ {i + 1} · {s.reps}{s.assistance ? ` · ${s.assistance}${skill ? " см" : ""}` : weighted && s.weight && s.weight !== '0' ? ` × ${s.weight}` : ''}</span>)}</div>}
            <details className="session-manual" open={bandAssisted(e) || undefined}><summary><Icon name="settings" size={17} /><span>Все подходы</span><Chevron dir="right" /></summary>{setTable}</details>
          </>}
          {!timed && !list && (() => {
            const si = sets[ei].findIndex((x) => !x.saved)
            if (si < 0) return null
            const s = sets[ei][si], timed = timedOf(ei)
            return (
              <div className="session-dock">
                {skill && <label className="sub session-load-field"><span>{supportLabel(e)}</span>
                    <span className="input-wrap"><input aria-label="Опора следующего подхода, см" inputMode="numeric" maxLength={3} placeholder="см" value={s.assistance??''}
                      onChange={event=>update(ei,si,{assistance:event.target.value})} /><i>см</i></span>
                  </label>}
                {separateWeight &&
                  <label className="sub session-load-field"><span>{exerciseLoad(e)==='additional'?'Дополнительный вес':'Рабочий вес'}</span>
                    <span className="input-wrap"><input aria-label="Вес следующего подхода, кг" inputMode="decimal" placeholder="кг" value={s.weight}
                      onChange={event=>update(ei,si,{weight:event.target.value})} />
                    <i>кг</i></span>
                  </label>}
                <button className="btn set-go" disabled={busy} onClick={() => saveSet(ei, si)} aria-label={`Отметить подход ${si + 1}: ${s.reps || '—'} ${timed ? 'с' : 'повт.'}`}>
                  <span>{s.reps || '—'} {timed ? 'секунд' : plural(Number(s.reps), 'повторение', 'повторения', 'повторений')}</span><span className="set-go-tick" aria-hidden="true">✓</span>
                </button>
              </div>
            )
          })()}
        </section>
      })}
      {list&&restActions}
      {list&&<section className="session-list-finish" aria-label="Завершение тренировки">
        <div><b>Выполнено</b><strong>{savedCount} / {sets.flat().length}</strong></div>
        <p>{allSetsDone?'Все подходы отмечены. Готово к сохранению.':savedCount?'Отметь остальные подходы или сохрани только выполненное.':'Отметь хотя бы один выполненный подход.'}</p>
        <button type="button" className="btn" disabled={!savedCount||busy||timer?.phase==='work'} onClick={requestFinish}>Завершить тренировку</button>
      </section>}
      {confirmFinish&&<Sheet title="Завершить тренировку?" onClose={()=>setConfirmFinish(false)}><div className="session-finish-confirm"><p><strong>{savedCount} из {sets.flat().length}</strong> подходов отмечены.</p><p>Сохраним только выполненные подходы; остальные не попадут в историю и прогресс.</p><button type="button" className="btn" disabled={busy} onClick={()=>void finish()}>Завершить</button><button type="button" className="btn btn-ghost" onClick={()=>setConfirmFinish(false)}>Продолжить тренировку</button></div></Sheet>}
      {!list && total > 1 && (
        <div className="player-nav">
          <button className="link" disabled={cur === 0} onClick={() => setCur(cur - 1)}>← Назад</button>
          {cur < total - 1 && <button className="link" onClick={() => setCur(cur + 1)}>{doneEx(cur) ? 'Следующее' : 'Дальше →'}</button>}
        </div>
      )}
      {/* the last exercise is done but an earlier one was skipped: no auto-finish, so the way out has to be in sight */}
      {!list && total > 1 && cur === total - 1 && doneEx(cur) && !allSetsDone && !summary && (() => {
        const skipped = sets.findIndex((_, ei) => !doneEx(ei))
        if(skipped<0)return null
        const pending=sets[skipped].filter(s=>!s.saved).length
        return <div className="session-finish">
          <button className="btn" disabled={busy} onClick={requestFinish}>Завершить тренировку</button>
          <button className="session-return" disabled={busy || timer?.phase==='work'} aria-label={`Вернуться к «${day.exercises[skipped].name}»`} onClick={() => setCur(skipped)}>
            <span className="session-return-icon"><Icon name="repeat" /></span><span className="session-return-copy"><b>Вернуться к упражнению</b><span>{day.exercises[skipped].name}</span></span><span className="session-return-count">{pending} {plural(pending,'подход','подхода','подходов')}</span>
          </button>
        </div>
      })()}
      {confirmSwap !== null && <Sheet smooth title="Заменить упражнение?" onClose={() => setConfirmSwap(null)}>
        <p>{day.exercises[confirmSwap].name}</p>
        <button className="btn" onClick={() => { const ei = confirmSwap; setConfirmSwap(null); void openSwap(ei) }}>Заменить упражнение</button>
        <button className="link" onClick={() => setConfirmSwap(null)}>Оставить упражнение</button>
      </Sheet>}
      {swapFor && <Sheet smooth title="Чем заменить" onClose={() => setSwapFor(null)}>
        <h2>Вместо «{day.exercises[swapFor.ei].name}»</h2>
        <p className="sub">{program.goal==='nextly_adaptive_v1'?'Доступное оборудование и подходящая роль. Замена не считается выполнением исходного движения, вес подбирается заново.':'Те же мышцы, другое оборудование. Только на сегодня — программа не изменится.'}</p>
        {swapFor.options === null ? <p className="sub">Подбираем…</p> : swapFor.options.length === 0 ? <p className="sub">{program.goal==='nextly_adaptive_v1'?'Нет подтверждённой совместимой замены. Можно пропустить подход или уточнить инвентарь.':'Замены не нашлось.'}</p> :
          <div className="list">{swapFor.options.map((o) => <button key={o.id} className="row row-btn" onClick={() => swap(swapFor.ei, o)}>
            <div className="row-main"><div className="row-title">{o.name}</div><div className="row-sub">{o.equipment.join(', ') || 'Без оборудования'}</div></div>
            <div className="row-end row-go">Выбрать</div></button>)}</div>}
        {swapped[swapFor.ei] && <button className="link" onClick={() => swap(swapFor.ei, null)}>Вернуть «{planned.exercises[swapFor.ei].name}»</button>}
      </Sheet>}
      {guideExercise && (hasExerciseGuide(guideExercise.name)
        ? <KettlebellExercise exercise={guideExercise} onClose={() => setGuideExercise(null)} />
        : <Sheet smooth className="exercise-poster" title={guideExercise.name} onClose={() => setGuideExercise(null)}>
            <ExercisePlan exercise={guideExercise}/><ExerciseNote text={guideExercise.notes}/>
          </Sheet>)}
      {error && <p className="error" role="alert">{error}</p>}
      {offline && <p className="queued" role="status">Нет связи. Подходы сохраняются на телефоне и отправятся сами</p>}
      {!list&&restActions}
    </>
  )
}

/** The picker's exercise list, kept while the app is open: ~0,2 MB that doesn't change between openings. */
const exerciseCache=new Map<number,ExerciseOption[]>()
async function scopedExercisePicker(owner:number|null){
 const hit=owner===null?undefined:exerciseCache.get(owner)
 if(hit)return hit
 const rows=await api<ExerciseOption[]>('/api/exercises?brief=1')
 if(accountOwner()!==owner||!Array.isArray(rows))return null
 if(owner!==null)exerciseCache.set(owner,rows)
 return rows
}

/** "Как ощущения?" after a workout: next time an easy one goes up sooner, a hard one keeps the weight. */
function EffortPick({ logId }: { logId: number }) {
  const [picked,setPicked]=useState<Effort|null>(null)
  const [pending,setPending]=useState<Effort|null>(null)
  const [queued,setQueued]=useState(false)
  const [error,setError]=useState('')
  const busy=useRef(false)
  const options: {value:Effort; label:string; desc:string}[]=[
    {value:'easy',label:'Легко',desc:'Ещё был запас'}, {value:'ok',label:'Нормально',desc:'В меру тяжело'}, {value:'hard',label:'Тяжело',desc:'На пределе'}
  ]
  async function choose(e:Effort) {
    if(busy.current)return
    busy.current=true
    setPending(e);setError('')
    try{
      try{haptic('select')}catch{/* optional device feedback */}
      const result=await sendOrQueue({path:`/api/workout-logs/${logId}/effort`,body:{effort:e},kind:'workout'},(p,i)=>api(p,i))
      setPicked(e);setQueued(result.queued)
    }catch{setError('Оценка не сохранилась. Можно повторить.')}
    finally{busy.current=false;setPending(null)}
  }
  return <section className="effort workout-overall-effort">
    <h3>Оценка тренировки</h3>
    <p className="sub">Как сегодня ощущалась нагрузка?</p>
    <div className="effort-row" role="group" aria-label="Оцени тренировку">
      {options.map(o=><button type="button" className="chip" key={o.value} aria-label={o.label} aria-pressed={picked===o.value} disabled={pending!==null} onClick={()=>void choose(o.value)}><b>{o.label}</b><small>{o.desc}</small></button>)}
    </div>
    {picked&&<p className="sub effort-done" role="status"><Icon name="tick" size={16}/> {queued?'Оценка сохранена на телефоне':'Оценка сохранена'}</p>}
    {error&&<p className="sub" role="alert">{error}</p>}
  </section>
}

/** Closing the menu keeps fullscreen mounted and active. */
function SessionMenu({ onMinimize, onFinish, disabled,hideFinish=false,minimizeDisabled=false,empty=false }: { onMinimize?: () => void; onFinish: () => void; disabled: boolean;hideFinish?:boolean;minimizeDisabled?:boolean;empty?:boolean }) {
  const menu = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    const outside = (event: PointerEvent) => {
      if (!menu.current?.contains(event.target as Node)) menu.current?.removeAttribute('open')
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && menu.current?.open) {
        menu.current.removeAttribute('open')
        menu.current.querySelector('summary')?.focus()
      }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape) }
  }, [])
  return <details className="session-actions" ref={menu}>
    <summary aria-label="Меню тренировки" title="Свернуть или завершить тренировку"><Icon name="close" /></summary>
    <div onClick={event => { if ((event.target as Element).closest('button')) menu.current?.removeAttribute('open') }}>
      {canFullscreen() && <FullscreenToggle />}
      {onMinimize && <button className="link" disabled={minimizeDisabled} onClick={onMinimize}><Chevron dir="down" />Свернуть</button>}
      <button className="link" disabled={disabled} onClick={onFinish}><Icon name="flag" size={18} />{empty?'Выйти без записи':hideFinish?'Завершить из меню':'Завершить тренировку'}</button>
    </div>
  </details>
}

/** Full screen for the workout: no Telegram header, the timer and buttons get the whole phone. */
function FullscreenToggle() {
  const [on, setOn] = useState(isFullscreen)
  useEffect(() => {
    const sync = () => { setOn(isFullscreen()); document.documentElement.classList.toggle('tg-fullscreen', isFullscreen()) }
    tg?.onEvent?.('fullscreenChanged', sync)
    // leaving the workout screen (done, minimized, another tab) ends full screen too
    return () => { tg?.offEvent?.('fullscreenChanged', sync); if (isFullscreen()) setFullscreen(false) }
  }, [])
  return <button className="link" aria-pressed={on} onClick={() => setFullscreen(!on)}><Icon name="fullscreen" size={18} />{on ? 'Обычный экран' : 'На весь экран'}</button>
}
