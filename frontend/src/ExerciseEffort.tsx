import { useRef, useState } from 'react'
import type { Effort } from './types'
import { sendOrQueue } from './offline'
import { api } from './telegram'
import { Chevron } from './ui'

export type RatedExercise = {name: string; sets: {id: number; number: number; effort?:Effort|null}[]}
const OPTIONS: {value: Effort; label: string}[] = [{value:'easy',label:'Легко'}, {value:'ok',label:'Нормально'}, {value:'hard',label:'Тяжело'}]

/** Each rating describes a real saved working set. Unrated sets remain unknown. */
export default function ExerciseEffort({logId, exercises}: {logId: number; exercises: RatedExercise[]}) {
  const [ratings,setRatings]=useState<Record<number,Effort>>(()=>Object.fromEntries(exercises.flatMap(x=>x.sets.flatMap(s=>s.effort?[[s.id,s.effort]]:[]))))
  const [queued,setQueued]=useState<Record<number,boolean>>({})
  const [error,setError]=useState('')
  const [pending,setPending]=useState<number[]>([])
  const busy=useRef(new Set<number>())
  async function choose(id:number,value:Effort){
    if(busy.current.has(id))return
    busy.current.add(id);setPending(old=>[...old,id]);setError('')
    try{
      const result=await sendOrQueue({path:`/api/workout-logs/${logId}/sets/${id}/effort`,body:{effort:value},kind:'workout'},(p,i)=>api(p,i))
      setRatings(old=>({...old,[id]:value}));setQueued(old=>({...old,[id]:result.queued}))
    }catch{setError('Оценка не сохранилась. Можно повторить.')}
    finally{busy.current.delete(id);setPending(old=>old.filter(x=>x!==id))}
  }
  if(!exercises.some(x=>x.sets.length))return null
  function choices(name:string,set:{id:number;number:number}){
    return <div className="exercise-effort-rating" role="group" aria-label={`${name}, подход ${set.number}: усилие`}>
      <span className="sub">Подход {set.number}{queued[set.id]?' · сохранено на телефоне':''}</span>
      <div className="effort-row">{OPTIONS.map(x=><button type="button" className={`chip${ratings[set.id]===x.value?' selected':''}`} key={x.value} aria-pressed={ratings[set.id]===x.value} disabled={pending.includes(set.id)} onClick={()=>void choose(set.id,x.value)}>{x.label}</button>)}</div>
    </div>
  }
  return <section className="effort exercise-effort"><h3>Усилие <em>по упражнениям</em></h3>
    <p className="sub">Оцени последний рабочий подход. Легко — есть запас повторов, нормально — небольшой запас, тяжело — почти без запаса.</p>
    {exercises.filter(x=>x.sets.length).map((exercise,i)=>{const last=exercise.sets[exercise.sets.length-1];return <div className="exercise-effort-item" key={`${i}:${last.id}`}>
      <b>{exercise.name}</b>{choices(exercise.name,last)}
      {exercise.sets.length>1&&<details><summary className="sub">Уточнить предыдущие подходы <Chevron/></summary>{exercise.sets.slice(0,-1).map(set=><div key={set.id}>{choices(exercise.name,set)}</div>)}</details>}
    </div>})}
    {error&&<p role="alert" className="sub">{error}</p>}
  </section>
}
