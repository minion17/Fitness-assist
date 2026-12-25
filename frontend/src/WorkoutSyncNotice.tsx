import {useEffect,useState} from 'react'
import {CHANGED,rejectedWorkouts,dismissRejectedWorkout} from './offline'

/** Never silently erase a workout the server could not accept. */
export default function WorkoutSyncNotice(){
  const [rows,setRows]=useState(rejectedWorkouts)
  useEffect(()=>{const refresh=()=>setRows(rejectedWorkouts());window.addEventListener(CHANGED,refresh);return()=>window.removeEventListener(CHANGED,refresh)},[])
  if(!rows.length)return null
  return <section className="card" role="status"><details><summary><b>Нужна проверка · {rows.length}</b></summary><p className="sub">Эти записи остались на телефоне и не вошли в статистику. Проверь их перед повторным вводом.</p>{rows.map(r=><div className="row" key={r.key}><div className="row-main"><b>{r.name}</b><p className="sub">{r.reason}{typeof r.body?.reps==='number'?` · ${r.body.reps} повт.`:''}{typeof r.body?.weight_kg==='number'?` · ${r.body.weight_kg} кг`:''}{typeof r.body?.duration_seconds==='number'?` · ${r.body.duration_seconds} с`:''}</p></div><button type="button" className="link" onClick={()=>dismissRejectedWorkout(r.key)}>Убрать</button></div>)}</details></section>
}
