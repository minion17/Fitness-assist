import { createPortal } from 'react-dom'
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
  const dayPrefix = day.day_name.match(/^День\s+\d+[:.·]?\s+/i)?.[0]
  const title = dayPrefix ? <><em>{dayPrefix.trim()}</em> {day.day_name.slice(dayPrefix.length)}</> : day.day_name
  const minutes = workoutMinutes(day)
  const notes = day.exercises.filter(e => e.notes)
  const sets=day.exercises.reduce((total,e)=>total+e.sets,0)
  const muscles=primary.map(m=>MUSCLES[m as Muscle]??m)
  const rest=day.exercises.map(e=>e.rest_seconds).filter(n=>Number.isFinite(n)&&n>=0)
  const restLabel=rest.length ? Math.min(...rest)===Math.max(...rest) ? `${rest[0]} с` : `${Math.min(...rest)}–${Math.max(...rest)} с` : 'Не указан'
  const volume=sets<=8?'небольшой':sets<=18?'умеренный':'высокий'
  return <>
    <div className="workout-overview">
      <div className="workout-overview-heading">
        <div className="workout-overview-title">
          <p className="workout-overview-kicker">Следующая тренировка</p>
        </div>
        <h2>{title} <span className="workout-info" aria-hidden="true">i</span></h2>
      </div>
      <div className="workout-overview-body"><MuscleMap primary={primary} mini /></div>
      <div className="workout-overview-facts">
        <div className="workout-numbers">
          <span><b>≈ {minutes}</b> мин</span>
          <span><b>{sets}</b> {plural(sets,'подход','подхода','подходов')}</span>
        </div>
        <span>{muscles.length?muscles.join(', '):'Мышцы не указаны в программе'}</span>
      </div>
      <button type="button" className="workout-overview-trigger" aria-haspopup="dialog"
        aria-label={`О тренировке: ${day.day_name}`} onClick={() => setInfo(true)} />
    </div>
    {info && createPortal(<Sheet smooth className="workout-info-sheet" title="О тренировке" onClose={() => setInfo(false)}>
      <section className="workout-info-poster">
        <div className="workout-overview-body"><MuscleMap primary={primary} mini /></div>
        <dl className="workout-info-list">
          <div><dt>Мышцы</dt><dd>{muscles.length ? muscles.join(', ') : 'Не указаны для этих упражнений'}</dd></div>
          <div><dt>Объём нагрузки</dt><dd>{volume}</dd></div>
          <div><dt>Упражнения</dt><dd>{day.exercises.length}</dd></div>
          <div><dt>Отдых между подходами</dt><dd>{restLabel}</dd></div>
        </dl>
      </section>
      <p className="sub">Объём оценён по числу подходов. Сложность зависит от веса и темпа.</p>
      {notes.length > 0 && <div className="workout-info-notes">
        {notes.map((e,i) => <p key={i}><b>{e.name}</b> {e.notes}</p>)}
      </div>}
      {onRecord && <div className="workout-record-later">
        <p className="sub">Уже потренировался без приложения?</p>
        <button className="btn btn-ghost" onClick={() => { setInfo(false); onRecord() }}>Записать выполненную тренировку</button>
      </div>}
    </Sheet>, document.body)}
  </>
}
