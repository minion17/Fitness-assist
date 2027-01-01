import {useEffect,useState} from 'react'
import {plural} from './plural'
import { Icon } from './icons'
import { repsLabel } from './reps'
import { type Program, type ProgramDay } from './types'
import { GOAL_POSTERS } from './trainingGoals'
import { GOALS as PROFILE_GOALS, type Goal } from './profile'
import { PRIORITIES } from './TrainingFocusFields'
import { machineAccessLabel } from './trainingMachines'
import { getExerciseGuideImage } from './KettlebellExercise'
import {api} from './telegram'
import {BlockCalendar,type CalendarDose} from './TrainingCalendarVolume'
import {PlanSchedule,plannedMinutesRange,describeTrainingPhase} from './TrainingPlanVisual'
import './personalPlanVisual.css'

function DayDetails({day,status,showStart}:{day:ProgramDay;status?:string;showStart:boolean}) {
  const [expanded,setExpanded]=useState(false)
  const history=day.duration_history
  return <details className="passport-day" onToggle={e=>setExpanded(e.currentTarget.open)}><summary><div><strong>{day.day_name}</strong><small>{day.exercises.length} упр.</small>{day.estimated_minutes!=null&&<small>Плановая оценка: ≈ {day.estimated_minutes} мин</small>}{history&&<><small>Последнее занятие: {history.last_minutes} мин (сопоставимое)</small>{history.median_minutes!=null&&history.min_minutes!=null&&history.max_minutes!=null?<small>По журналу: {history.median_minutes} мин · {history.min_minutes}–{history.max_minutes} мин</small>:<small>Для диапазона нужно не менее 3 сопоставимых занятий</small>}</>}</div>{status&&<span className={'passport-day-status'+(status==='Выполнено'?' is-done':status==='Следующая'?' is-next':'')}>{status}</span>}<span className="passport-chevron" aria-hidden="true">⌄</span></summary>
    {expanded&&<><p className="sub">{history? `Время от старта до завершения в журнале, включая паузы. Сопоставимых занятий за 90 дней: ${history.sample_count} (медиана и наблюдаемый диапазон при трёх и более). ` : 'Плановое время приблизительно; сопоставимой истории пока нет. '}Не сокращай отдых ради расчётного времени.</p><ol className="passport-exercises">{day.exercises.map((e,i)=>{const image=getExerciseGuideImage(e.name);return <li key={e.exercise_id+'-'+i}>{image?<img src={image} alt="" loading="lazy"/>:<span className="passport-exercise-fallback"><Icon name="dumbbell"/></span>}<div><b>{e.name}</b><small>{e.sets} × {repsLabel(e.reps)}{e.unit==='seconds'?' сек':''} · отдых {e.rest_seconds} с</small>{showStart&&e.planned_weights?.some(x=>x!=null)&&<small>Старт: {e.planned_weights.map(w=>w==null?'—':w+' кг').join(' / ')}</small>}{e.notes&&<small>{e.notes}</small>}</div></li>})}</ol></>}
  </details>
}

function SavedCalendar({program}:{program:Program}) {
  const [ready,setReady]=useState<{key:string;weeks:CalendarDose[]}|null>(null)
  const key=JSON.stringify([program.id,program.cycle?.completed_by_day,program.schedule?.next_date])
  const enabled=!!program.is_personal&&!!program.schedule&&!!program.cycle
  useEffect(()=>{
    if(!enabled)return
    let active=true
    api<{weeks:CalendarDose[]}>(`/api/programs/${program.id}/calendar`).then(r=>{
      if(active&&Array.isArray(r?.weeks))setReady({key,weeks:r.weeks})
    }).catch(()=>{})
    return ()=>{active=false}
  },[key,enabled,program.id])
  return enabled&&ready?.key===key&&ready.weeks.length>0?<BlockCalendar weeks={ready.weeks} remaining/>:null
}

export default function ProgramPassport({program,title,onSchedule,onGoal,goalBusy,goalError}:{program:Program;title:string;onSchedule?:()=>void;onGoal?:()=>void;goalBusy?:boolean;goalError?:string}) {
  const request=program.training_context?.request
  const goal=request ? GOAL_POSTERS.find(([id])=>id===request.goal)?.[1] ?? PROFILE_GOALS[request.goal as Goal] : PROFILE_GOALS[program.goal as Goal] ?? GOAL_POSTERS.find(([id])=>id===program.goal)?.[1]
  const priority=PRIORITIES.find(([id])=>id===request?.priority && id!=='none')?.[1]
  const target=program.strength_target
  const targetExercise=target&&program.days.flatMap(d=>d.exercises).find(e=>e.exercise_id===target.exercise_id)?.name
  const cycle=program.cycle
  const completed=cycle?.completed_rounds??0
  const numberRounds=cycle?.weeks??request?.cycle_weeks??0
  const count=program.days.length
  const prescribedTotal=count*numberRounds
  const doneSessions=cycle?Math.min(prescribedTotal,cycle.completed_by_day?Object.values(cycle.completed_by_day).reduce((a,b)=>a+b,0):completed*count):0
  const equipment=request ? [...request.equipment.filter(x=>!(x==='Гири'&&request.equipment.includes('Гиря')||x==='Гантель'&&request.equipment.includes('Гантели'))),machineAccessLabel(request.machine_access)].filter(Boolean).join(', ') : ''
  const volume=Object.entries(program.training_context?.quality?.sets_per_rotation??{}).filter(([,sets])=>sets>0)
  const roles:Record<string,string>={knee:'Ноги · колено',hip:'Задняя цепь',press:'Горизонтальный жим',row:'Горизонтальная тяга',vertical_pull:'Вертикальная тяга',vertical_press:'Жим вверх',hamstrings:'Задняя поверхность бедра',core:'Корпус',glutes:'Ягодицы',biceps:'Бицепс',triceps:'Трицепс',calves:'Голень'}
  return <div className="program-passport" aria-label="Паспорт программы">
    <section className="passport-hero"><span className="program-kicker">NEXTLY / ТВОЯ ПРОГРАММА</span><h2>{title.replace(/^Мой план · /,'')}</h2>
      <div className="passport-metrics"><div><strong>{count}</strong><small>разных тренировок</small></div>{numberRounds>0&&<div><strong>{prescribedTotal}</strong><small>занятий до пересмотра</small></div>}<div><strong>{plannedMinutesRange(program.days)}</strong><small>мин на занятие<br/>плановая оценка</small></div></div>
      {cycle&&numberRounds>0&&prescribedTotal>0&&<div className="passport-progress plan-session-progress"><p>По плану выполнено: <b>{doneSessions} из {prescribedTotal} · {Math.round(doneSessions/prescribedTotal*100)}%</b></p><div role="progressbar" aria-label="Выполненные занятия программы" aria-valuemin={0} aria-valuemax={prescribedTotal} aria-valuenow={doneSessions}><i style={{width:`${Math.min(100,doneSessions/prescribedTotal*100)}%`}}/></div><span>{completed} из {numberRounds} полных проходов программы</span></div>}
    </section>
    <section className="passport-section"><h3 className="program-section-title">1. <em>Цель</em></h3>{goal?<p className="passport-goal">{goal}</p>:onGoal?<div className="passport-goal-entry"><p>Поставь личную цель, и NEX подберёт программу под тебя.</p><button className="btn passport-goal-cta" disabled={goalBusy} onClick={onGoal}><Icon name="target" size={19}/><span>Задать цель</span><small>PRO</small><span aria-hidden="true">→</span></button>{goalError&&<p role="alert" className="error">{goalError}</p>}</div>:<p className="sub">Для этой программы отдельная цель не указана.</p>}{priority&&<p className="passport-focus"><Icon name="target"/>{priority}</p>}{target&&<p className="passport-focus">{targetExercise??'Целевое упражнение'}: {target.weight_kg>0?`${target.weight_kg} кг × `:''}{target.reps} повт.{target.reached?' · цель достигнута':''}</p>}
      {request&&<div className="passport-equipment"><Icon name="dumbbell" size={21}/><span><b>Инвентарь</b><small>{equipment||'Без инвентаря'}{program.training_context?.session_minutes?` · до ${program.training_context.session_minutes} мин на занятие`:''}</small></span></div>}
    </section>
    <section className="passport-section"><h3 className="program-section-title">2. <em>Как программа работает</em></h3>{program.description?<details className="passport-volume passport-explanation"><summary>Почему такая программа <span aria-hidden="true">⌄</span></summary><p>{program.description}</p></details>:<p className="sub">Обоснование для этой программы не сохранено.</p>}
      {program.training_context?.origin==='verified_preview'&&<p className="sub">Состав проверен при сохранении по цели, инвентарю и времени. Рабочие веса уточняются по журналу; результат не гарантирован к определённому сроку.</p>}
      {program.training_context?.origin==='verified_review'&&<p className="sub">Блок сформирован на основе записанных подходов предыдущего блока.</p>}
      {program.training_context?.origin==='legacy_unverified'&&<p className="sub">План прежней версии. Пересобери его для новой проверки.</p>}
      {volume.length>0&&<details className="passport-volume"><summary>{program.phase_prescriptions?.length?'Подходы в обычных тренировках':'Подходы за все тренировки программы'} <span aria-hidden="true">⌄</span></summary><dl>{volume.map(([role,sets])=><div key={role}><dt>{roles[role]??role}</dt><dd>{sets} {plural(sets,'подход','подхода','подходов')}</dd></div>)}</dl></details>}
      <SavedCalendar program={program}/>
      {!!program.training_context?.quality?.limitations.length&&<div className="passport-limits"><b>Ограничения</b><ul>{program.training_context.quality.limitations.map((x,i)=><li key={x.code+i}>{x.message}</li>)}</ul></div>}
    </section>
    <section className="passport-section"><h3 className="program-section-title">3. <em>{numberRounds?'Этапы и тренировки':'Тренировки программы'}</em></h3>
      {program.schedule&&<><PlanSchedule schedule={program.schedule} dates={program.schedule.next_date?[program.schedule.next_date]:undefined} remaining/>{onSchedule&&<button type="button" className="link passport-schedule-edit" onClick={onSchedule}>Изменить график</button>}</>}
      {numberRounds>0 ? <><p className="sub">Один полный проход программы — все {count} {plural(count,"тренировка","тренировки","тренировок")} по порядку. Повтори программу {numberRounds} раз, затем пересмотрим план. При сменном графике это может занять больше недель. Вес уточняется по журналу.</p>
        {!!(cycle?.partial_sessions||cycle?.substituted_sessions)&&<p className="sub">{cycle?.partial_sessions?`Частично выполненных тренировок: ${cycle.partial_sessions}. `:''}{cycle?.substituted_sessions?`Тренировок с заменой: ${cycle.substituted_sessions}. `:''}Они сохранены в дневнике, но не засчитаны как полное выполнение исходного плана.</p>}
        <div className="passport-rounds">{Array.from({length:numberRounds},(_,i)=>{const n=i+1;const done=n<=completed;const current=!!cycle&&n===completed+1;const phase=program.phase_prescriptions?.find(x=>x.from_round<=n&&x.to_round>=n);return <details key={n} className={'passport-round'+(current?' is-current':'')} open={current || !cycle&&n===1}>
          <summary aria-label={`Проход программы ${n}`}><b aria-hidden="true">{`${n}.`}</b><div><strong>{phase?describeTrainingPhase(phase).title:'Повтор программы'}</strong><small>{done?'Завершён':current?'Текущий':`${count} ${plural(count,'тренировка','тренировки','тренировок')} · впереди`}</small></div><span className="passport-chevron" aria-hidden="true">⌄</span></summary>
          {phase&&<p className="sub">{describeTrainingPhase(phase).text}</p>}
          {(phase?.days??program.days).map(day=>{const dayDone=done||(cycle?.completed_by_day?.[day.id]??0)>=n;const next=current&&cycle?.next_day_id===day.id;return <DayDetails key={day.id} day={day} status={dayDone?'Выполнено':next?'Следующая':'В плане'} showStart={n===1&&!dayDone}/>})}
        </details>})}</div></> : <div className="passport-rounds">{program.days.map(day=><DayDetails key={day.id} day={day} showStart/>)}</div>}
    </section>
  </div>
}
