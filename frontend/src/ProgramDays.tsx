import {useEffect} from 'react'
import {useBack} from './back'
import {Icon} from './icons'
import {Chevron} from './ui'
import {Mascot} from './Mascot'
import {dayMuscles} from './exerciseMuscles'
import {MUSCLES, type Muscle} from './muscles'
import {plural} from './plural'
import {repsLabel} from './reps'
import type {ProgramDay} from './types'
import './ProgramDays.css'

const setsIn=(day:ProgramDay)=>day.exercises.reduce((total,e)=>total+e.sets,0)
const muscleLabel=(muscle:string)=>MUSCLES[muscle as Muscle]??muscle
const count=(n:number,one:string,few:string,many:string)=>`${n} ${plural(n,one,few,many)}`

/** Work prescribed in one pass through the program. Never invent dates, loads or performance. */
export default function ProgramDays({title,days,nextId,onStart,onBack}:{title:string;days:ProgramDay[];nextId:number;onStart:(day:ProgramDay)=>void;onBack:()=>void}){
  useBack(onBack)
  useEffect(()=>{window.scrollTo(0,0)},[])
  const ordered=[...days].sort((a,b)=>a.day_order-b.day_order)
  const entries=ordered.map(day=>({day,sets:setsIn(day),muscles:dayMuscles(day)}))
  const totalSets=entries.reduce((sum,e)=>sum+e.sets,0)
  const totalExercises=days.reduce((sum,day)=>sum+day.exercises.length,0)
  const maxSets=Math.max(1,...entries.map(e=>e.sets))
  return <section className="program-days-page" aria-label="Дни программы">
    <div className="coach-page-top"><span>NEXTLY / ТРЕНИРОВКИ</span><button type="button" className="link" aria-label="Назад к тренеру" onClick={onBack}>Назад</button></div>
    <header className="program-days-hero">
      <div className="program-days-copy"><span>МОЙ ПЛАН</span><h1>Дни <em>программы</em></h1><p>{title}</p></div>
      <div className="program-days-mascot"><Mascot decorative emotion="encouraging"/></div>
      <div className="program-days-totals" role="group" aria-label="Объём плана">
        <div><strong>{days.length}</strong><small>{plural(days.length,'тренировка','тренировки','тренировок')}</small></div>
        <div><strong>{totalExercises}</strong><small>{plural(totalExercises,'упражнение','упражнения','упражнений')}</small></div>
        <div><strong>{totalSets}</strong><small>{plural(totalSets,'подход','подхода','подходов')}</small></div>
      </div>
    </header>
    <section className="program-days-chart" role="group" aria-label="Подходы по дням">
      <div className="program-days-section-head"><h2>Объём <em>по дням</em></h2><span>За один круг плана</span></div>
      <div className="program-days-bars">
        {entries.map(({day,sets})=><div key={day.id} className={'program-days-bar-row'+(day.id===nextId?' is-next':'')}>
          <span className="program-days-bar-label"><b>{String(day.day_order).padStart(2,'0')}</b>{day.day_name.replace(/^День\s+\d+\s*[:·–-]\s*/i,'')}</span>
          <span className="program-days-bar-number">{count(sets,'подход','подхода','подходов')}</span>
          <div className="program-days-track" aria-hidden="true"><i style={{width:`${sets/maxSets*100}%`}}/></div>
        </div>)}
      </div>
      <p className="program-days-note">Сравнение количества подходов в плане, а не фактической тяжести или прогресса.</p>
    </section>
    <section className="program-days-list" aria-label="Тренировки по порядку">
      <div className="program-days-section-head"><h2>Тренировки <em>по порядку</em></h2></div>
      {entries.map(({day,sets,muscles})=>{
        const isNext=day.id===nextId
        return <article className={'program-day-panel'+(isNext?' is-next':'')} key={day.id} aria-label={day.day_name}>
          <div className="program-day-heading"><span className="program-day-order">{String(day.day_order).padStart(2,'0')}</span><div><h3>{day.day_name}</h3>{isNext&&<small className="program-day-next"><Icon name="tick" size={13}/>Следующая по плану</small>}</div></div>
          <div className="program-day-metrics"><span><Icon name="dumbbell" size={16}/>{count(day.exercises.length,'упражнение','упражнения','упражнений')}</span><span><Icon name="list" size={16}/>{count(sets,'подход','подхода','подходов')}</span>{typeof day.estimated_minutes==='number'&&day.estimated_minutes>0&&<span><Icon name="clock" size={16}/>≈ {day.estimated_minutes} мин</span>}</div>
          {muscles.primary.length>0&&<div className="program-day-chips" aria-label="Основные мышцы">{muscles.primary.map(m=><span key={m}>{muscleLabel(m)}</span>)}</div>}
          {muscles.unknown>0&&<p className="program-days-note">Для {count(muscles.unknown,'упражнения','упражнений','упражнений')} нет данных о мышцах.</p>}
          <details className="program-day-details"><summary>Состав тренировки <Chevron/></summary>
            <ol>{day.exercises.map((e,i)=><li key={`${e.planned_item_id??e.exercise_id}-${i}`}><span>{e.name}</span><b>{e.sets} × {repsLabel(e.reps)}{e.unit==='seconds'?' сек':''}</b></li>)}</ol>
            {!!muscles.shares.length&&<div className="program-day-distribution" role="group" aria-label="Распределение мышц в тренировке">
              <h4>Распределение работы</h4>
              {muscles.shares.filter(s=>s.percent>0).map(({muscle,percent})=><div className="program-day-muscle-row" key={muscle}><span>{muscleLabel(muscle)}</span><b>{percent}%</b><div className="program-days-track" aria-hidden="true"><i style={{width:`${percent}%`}}/></div></div>)}
              <p className="program-days-note">Расчётная доля по подходам с известными мышцами, основные и вспомогательные считаются с разным весом.</p>
            </div>}
          </details>
          <button type="button" className={'program-day-start'+(isNext?' btn':'')} aria-label={`Начать ${day.day_name}`} onClick={()=>onStart(day)} disabled={!day.exercises.length}>Начать тренировку <Chevron dir="right"/></button>
        </article>
      })}
    </section>
  </section>
}
