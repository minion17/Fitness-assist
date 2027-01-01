import {Icon} from './icons'
import {plural} from './plural'
import {formatTrainingDate,type TrainingSchedule,type TrainingPhase} from './types'
import './personalPlanVisual.css'

const DAY_NAMES = ['Пн','Вт','Ср','Чт','Пт','Сб','Вс']
export const plannedMinutesRange=(days:readonly {estimated_minutes?:number}[]):string => {
  if(!days.length||days.some(d=>d.estimated_minutes==null||!Number.isFinite(d.estimated_minutes)||d.estimated_minutes<=0))return '—'
  const values=days.map(d=>d.estimated_minutes!)
  const min=Math.round(Math.min(...values)),max=Math.round(Math.max(...values))
  return min===max?String(min):`${min}–${max}`
}
export function estimatedCalendarWeeks(passes:number,schedule?:TrainingSchedule,rotationSize?:number):string|null {
  if(!rotationSize||rotationSize<=0)return null
  const days=schedule?.kind==='2_2'?passes*rotationSize*4:schedule?.kind==='7_7'?passes*14:passes*7
  return String(Math.round(days/7))
}
export const plannedSessionPhrase=(n:number)=>`${n} ${plural(n,'занятие','занятия','занятий')} до пересмотра`

// Translate the engine's stable phase kind, not its internal/legacy wording.
const PHASE_COPY:Record<string,{title:string;text:string}>={
 calibrate:{title:'Подбираем нагрузку',text:'Начнём с меньшего числа подходов. Выбери посильный вес и запиши, сколько повторений сделал и насколько тяжело было.'},
 build:{title:'Постепенно развиваемся',text:'Выполняй все подходы по плану. Приложение будет учитывать твои записи и ощущения при подборе веса, а не прибавлять его просто по календарю.'},
 strength_practice:{title:'Больше внимания силе',text:'В основных подходах выбранного силового упражнения может быть 3–5 вместо 4–6 повторений. Вес уточняется по результатам, а не по дате.'},
 review:{title:'Снизим нагрузку и сверим результаты',text:'Сделай меньше подходов в тех же упражнениях. Оценим результаты и самочувствие. Проверять максимальный вес не нужно.'},
}
export function describeTrainingPhase(phase:TrainingPhase){
 return PHASE_COPY[phase.kind]??{title:phase.label,text:phase.description}
}
export function plainPhaseLabel(label:string){
 const old:Record<string,string>={'Вход и калибровка':'calibrate','Калибровка':'calibrate','Рабочая фаза':'build','Силовая практика':'strength_practice','Облегчённый круг и оценка':'review','Облегчённый круг':'review'}
 return PHASE_COPY[old[label]]?.title??label
}
export function phaseWorkoutRange(phase:TrainingPhase,days:number){
 if(!Number.isInteger(days)||days<=0)return `Повтор программы ${phase.from_round}${phase.to_round!==phase.from_round?'–'+phase.to_round:''}`
 const first=(phase.from_round-1)*days+1,last=phase.to_round*days
 return first===last?`Занятие ${first}`:`Занятия ${first}–${last}`
}

/** A calendar graphic displays the chosen schedule, never a promised completion. */
export function PlanSchedule({schedule,dates,remaining=false}:{schedule?:TrainingSchedule|null;dates?:string[];remaining?:boolean}){
  if(!schedule)return null
  const count=schedule.kind==='weekly'?schedule.weekdays.length:schedule.kind==='2_2'?1:schedule.sessions
  const cadence=schedule.kind==='weekly'||schedule.kind==='flexible'?`${count} ${plural(count,'тренировка','тренировки','тренировок')} в неделю`:schedule.kind==='7_7'?`${count} ${plural(count,'тренировка','тренировки','тренировок')} в неделю отдыха`:'1 тренировка на первом выходном'
  return <section className="plan-schedule-visual" aria-label="График программы">
    <div className="plan-schedule-visual-head"><Icon name="clock" size={19}/><span><strong>{cadence}</strong><small>{schedule.kind==='weekly'?'Твои дни недели':schedule.kind==='flexible'?'Дни можно менять':schedule.kind==='7_7'?'Вахта 7/7, две недели на повторение':'График 2/2, два рабочих и два выходных'}</small></span></div>
    {schedule.kind==='weekly'?<div className="plan-week-visual" role="group" aria-label="Недельный график">{DAY_NAMES.map((day,i)=><div key={day} aria-label={`${day} — ${schedule.weekdays.includes(i)?'тренировка':'отдых'}`}><span>{day}</span><i className={schedule.weekdays.includes(i)?'is-selected':''}>{schedule.weekdays.includes(i)?<Icon name="tick" size={16}/>:<span aria-hidden="true">·</span>}</i></div>)}</div>:schedule.kind==='7_7'?<div className="plan-shift-visual" aria-label="График вахты"><span>7 дней работы</span><strong>7 дней отдыха · {count} трен.</strong></div>:schedule.kind==='2_2'?<div className="plan-shift-visual" aria-label="График 2/2"><span>2 рабочих</span><strong>2 выходных · 1 трен.</strong></div>:<div className="plan-flex-visual" role="group" aria-label="Число тренировок за неделю">{Array.from({length:7},(_,i)=><i key={i} className={i<count?'is-selected':''} aria-hidden="true"/>)}<small>Количество занятий, без привязки к дням.</small></div>}
    {!!dates?.length&&<div className="plan-upcoming"><b>{remaining?'Следующее занятие':'Ближайшие занятия'}</b><div>{dates.map((d,i)=><span key={d+'-'+i}>{formatTrainingDate(d)}</span>)}</div></div>}
  </section>
}
