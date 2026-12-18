import { useState } from 'react'
import type { ProgramDay } from './types'
import { Sheet } from './ui'
import { workoutMinutes } from './workoutTime'
import { MUSCLES, type Muscle } from './muscles'
import { plural } from './plural'
import MuscleMap from './MuscleMap'
import './WorkoutOverview.css'

export default function WorkoutOverview({day,primary,onRecord}:{day:ProgramDay;primary:string[];onRecord?:()=>void}) {
  const [info,setInfo]=useState(false)
  const sets=day.exercises.reduce((total,e)=>total+e.sets,0)
  const muscles=primary.map(m=>MUSCLES[m as Muscle]??m)
  const rest=day.exercises.map(e=>e.rest_seconds).filter(n=>Number.isFinite(n)&&n>=0)
  const restLabel=rest.length ? Math.min(...rest)===Math.max(...rest) ? `${rest[0]} с` : `${Math.min(...rest)}–${Math.max(...rest)} с` : 'Не указан'
  const volume=sets<=8?'небольшой':sets<=18?'умеренный':'высокий'
  return <>
    <div className="workout-overview">
      <div className="workout-overview-heading">
        <p className="workout-overview-kicker">Следующая тренировка</p>
        <div className="workout-overview-title"><h2>{day.day_name}</h2><button className="workout-info" aria-label={`О тренировке: ${day.day_name}`} onClick={()=>setInfo(true)}>i</button></div>
      </div>
      <div className="workout-overview-body"><MuscleMap primary={primary} mini enhanced /></div>
      <div className="workout-overview-facts">
        <span>≈ {workoutMinutes(day)} мин · {sets} {plural(sets,'подход','подхода','подходов')}</span>
        <span>{muscles.length?muscles.join(', '):'Мышцы не указаны в программе'}</span>
      </div>
    </div>
    {info&&<Sheet title="О тренировке" onClose={()=>setInfo(false)}>
      <h3>{day.day_name}</h3>
      <dl className="workout-info-list">
        <div><dt>Мышцы</dt><dd>{muscles.length?muscles.join(', '):'Не указаны для этих упражнений'}</dd></div>
        <div><dt>Время</dt><dd>Примерно {workoutMinutes(day)} мин, включая подходы, отдых и переходы</dd></div>
        <div><dt>Объём нагрузки</dt><dd>{volume} · {day.exercises.length} {plural(day.exercises.length,'упражнение','упражнения','упражнений')}, {sets} {plural(sets,'подход','подхода','подходов')}</dd></div>
        <div><dt>Отдых между подходами</dt><dd>{restLabel}</dd></div>
      </dl>
      <p className="sub">Объём оценён по числу подходов. Лёгкой или тяжёлой тренировка станет в зависимости от выбранного веса и темпа. Время ориентировочное.</p>
      {day.exercises.some(e=>e.notes)&&<div className="workout-info-notes">{day.exercises.filter(e=>e.notes).map((e,i)=><p key={i}><b>{e.name}:</b> {e.notes}</p>)}</div>}
      {onRecord&&<div className="workout-record-later"><p className="sub">Уже выполнил тренировку без приложения? Можно внести результат сейчас.</p><button className="btn btn-ghost" onClick={()=>{setInfo(false);onRecord()}}>Записать выполненную тренировку</button></div>}
    </Sheet>}
  </>
}
