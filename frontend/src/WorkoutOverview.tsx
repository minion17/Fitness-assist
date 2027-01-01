import { useLayoutEffect,useState,type ReactNode } from 'react'
import type { ProgramDay } from './types'
import { Chevron } from './ui'
import { useBack } from './back'
import { workoutMinutes } from './workoutTime'
import { MUSCLES, type Muscle } from './muscles'
import { plural } from './plural'
import type { MuscleShare } from './exerciseMuscles'
import MuscleMap from './MuscleMap'
import './WorkoutOverview.css'
import './WorkoutJournalPages.css'

type OverviewProps={day:ProgramDay;primary:string[];secondary?:string[];shares?:MuscleShare[];unknown?:number;onRecord?:()=>void}
const name=(m:string)=>MUSCLES[m as Muscle]??m
export default function WorkoutOverview({day,primary,secondary=[],shares=[],unknown=0,onRecord,onOpen}:{onOpen?:()=>void}&OverviewProps) {
  const [info,setInfo]=useState(false)
  const dayPrefix = day.day_name.match(/^День\s+\d+[:.·]?\s+/i)?.[0]
  const title = dayPrefix ? <><em>{dayPrefix.trim()}</em> {day.day_name.slice(dayPrefix.length)}</> : day.day_name
  const sets=day.exercises.reduce((total,e)=>total+e.sets,0)
  const muscles=primary.map(name)
  if(info&&!onOpen)return <WorkoutPlanDetail day={day} primary={primary} secondary={secondary} shares={shares} unknown={unknown} onBack={()=>setInfo(false)} onRecord={onRecord?()=>{setInfo(false);onRecord()}:undefined}/>
  return <div className="workout-overview">
    <div className="workout-overview-heading"><div className="workout-overview-title"><p className="workout-overview-kicker">Следующая тренировка</p></div><h2>{title} <span className="workout-info" aria-hidden="true">i</span></h2></div>
    <div className="workout-overview-body"><MuscleMap primary={primary} secondary={secondary} mini /></div>
    <div className="workout-overview-facts"><div className="workout-numbers"><span><b>≈ {workoutMinutes(day)}</b> мин</span><span><b>{sets}</b> {plural(sets,'подход','подхода','подходов')}</span></div><span>{muscles.length?muscles.join(', '):'Мышцы не указаны в программе'}</span></div>
    <button type="button" className="workout-overview-trigger" aria-label={`О тренировке: ${day.day_name}`} onClick={onOpen??(()=>setInfo(true))}/>
  </div>
}
export function WorkoutPlanDetail({day,primary,secondary=[],shares=[],unknown=0,onRecord,onBack,onStart,schedule}:OverviewProps&{onBack:()=>void;onStart?:()=>void;schedule?:ReactNode}){
  useBack(onBack);useLayoutEffect(()=>window.scrollTo(0,0),[])
  const sets=day.exercises.reduce((total,e)=>total+e.sets,0),notes=day.exercises.filter(e=>e.notes)
  const muscles=primary.map(name),main=shares.filter(s=>primary.includes(s.muscle)),helpers=shares.filter(s=>!primary.includes(s.muscle))
  const shown=Math.max(0,6-main.length),rows=[...main,...helpers.slice(0,shown)],tail=helpers.slice(shown)
  const rest=day.exercises.map(e=>e.rest_seconds).filter(n=>Number.isFinite(n)&&n>=0)
  const restLabel=rest.length?Math.min(...rest)===Math.max(...rest)?`${rest[0]} с`:`${Math.min(...rest)}–${Math.max(...rest)} с`:'Не указан'
  return <section className="workout-plan-detail" aria-label="О тренировке">
    <header className="workout-journal-top"><span>NEXTLY / ТРЕНИРОВКА</span><button className="link" onClick={onBack}><Chevron dir="left"/>Назад к тренировкам</button></header>
    <div className="workout-journal-hero"><span>СЛЕДУЮЩАЯ ТРЕНИРОВКА</span><h1>{day.day_name}</h1><p>План занятия</p><div className="workout-journal-figures three"><div><b>≈ {workoutMinutes(day)}</b><span>минут</span></div><div><b>{sets}</b><span>подходов</span></div><div><b>{day.exercises.length}</b><span>упражнений</span></div></div></div>
    <section className="workout-journal-muscles"><h2>Какие <em>мышцы работают</em></h2><MuscleMap primary={primary} secondary={secondary} mini/>
      {!!muscles.length?<div className="workout-journal-muscle-labels"><span><b>Основные</b>{muscles.join(', ')}</span>{secondary.length>0&&<span><b>Дополнительные</b>{secondary.map(name).join(', ')}</span>}</div>:<p>Не указаны для этих упражнений</p>}
    </section>
    {shares.length>0&&<section className="workout-shares"><h3>Условная доля работы</h3><ul>{rows.map(({muscle,percent})=><li key={muscle}><span>{name(muscle)}</span><i aria-hidden="true"><b className={primary.includes(muscle)?undefined:'helper'} style={{width:`${percent}%`}}/></i><em>{percent}%</em></li>)}</ul>{tail.length>0&&<p className="workout-share-copy">Ещё помогают ({tail.reduce((sum,s)=>sum+s.percent,0)}%): {tail.map(s=>name(s.muscle).toLowerCase()).join(', ')}.</p>}
    <p className="workout-share-copy">{helpers.length>0&&'Яркие мышцы основные, бледные помогают.'}{unknown>0&&` Без учёта ${unknown} ${plural(unknown,'упражнения','упражнений','упражнений')}: мышцы не указаны.`}</p></section>}
    <dl className="workout-info-list"><div><dt>Отдых между подходами</dt><dd>{restLabel}</dd></div></dl>
    <p className="workout-share-copy">Объём оценён по числу подходов: основные мышцы учитываем полностью, вспомогательные наполовину. Сложность зависит от веса и темпа.</p>
    {notes.length>0&&<details className="workout-note-toggle"><summary>Подсказки к подходам</summary><div className="workout-info-notes">{notes.map((e,i)=><p key={i}><b>{e.name}</b> {e.notes}</p>)}</div></details>}
    {schedule}
    {onStart&&<button className="btn btn-ghost workout-journal-action workout-journal-start" onClick={onStart}>Начать тренировку</button>}
    {onRecord&&<div className="workout-record-later"><p>Уже потренировался без приложения?</p><button className="btn btn-ghost workout-journal-action" onClick={onRecord}>Записать выполненную тренировку</button></div>}
  </section>
}
