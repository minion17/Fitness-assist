import { useLayoutEffect, useMemo } from 'react'
import { useBack } from './back'
import Empty from './Empty'
import { Icon } from './icons'
import MuscleMap from './MuscleMap'
import { exerciseMuscles } from './exerciseMuscles'
import { MUSCLES, type Muscle } from './muscles'
import { plural } from './plural'
import type { Effort, WorkoutLog, Program } from './types'
import { Chevron } from './ui'
import WorkoutImport from './WorkoutImport'
import { resultFromHistory, workoutPosterDate, workoutPresentationTitle, workoutMetrics, historicalMinutes } from './workoutShare'
import './WorkoutJournalPages.css'

export type HistorySet={id:number;name:string;set_number:number;reps:number|null;duration_seconds:number|null;weight_kg:number;assistance?:string|null;planned_item_id?:number|null;effort?:Effort|null}
const fmt=(n:number)=>n.toLocaleString('ru-RU',{maximumFractionDigits:2})
export function historyTitle(log:WorkoutLog,programs:Program[]){
  const day=programs.flatMap(p=>p.days).find(d=>d.id===log.program_day_id)
  const dayName=day?.day_name
  // Use the historical title as truth; split off only a verbatim matching day name.
  const programName=dayName&&log.title.startsWith(dayName+' · ')?log.title.slice(dayName.length+3):null
  return {...workoutPresentationTitle(programName&&dayName?dayName:log.title),programName}
}
export const historyGroups=(sets:HistorySet[])=>{
  const groups=new Map<string,{name:string;sets:HistorySet[]}>()
  for(const set of sets){const key=JSON.stringify([set.planned_item_id??null,set.name]);const item=groups.get(key)??{name:set.name,sets:[]};item.sets.push(set);groups.set(key,item)}
  return [...groups.values()].map(item=>({...item,sets:[...item.sets].sort((a,b)=>a.set_number-b.set_number||a.id-b.id)}))
}
function JournalTop({onBack,label,kicker}:{onBack:()=>void;label:string;kicker:string}){
  return <header className="workout-journal-top"><span>NEXTLY / {kicker}</span><button type="button" className="link" onClick={onBack}><Chevron dir="left"/>{label}</button></header>
}
export function WorkoutHistoryPage({logs,programs,onBack,onOpen,onAdd,onChanged,scroll=0}:{logs:WorkoutLog[];programs:Program[];onBack:()=>void;onOpen:(log:WorkoutLog)=>void;onAdd?:()=>void;onChanged?:()=>void;scroll?:number}){
  useBack(onBack)
  useLayoutEffect(()=>{window.scrollTo(0,scroll)},[scroll])
  const completed=logs.filter(l=>l.completed_at), sets=logs.reduce((sum,l)=>sum+l.sets,0)
  return <section className="workout-journal-page" aria-label="История тренировок">
    <JournalTop onBack={onBack} label="Назад к тренеру" kicker="ЖУРНАЛ"/>
    <div className="workout-journal-hero"><span>ТВОЙ ПУТЬ</span><h1>История <em>тренировок</em></h1><p>Все записанные занятия, подходы и рабочие веса.</p><div className="workout-journal-figures"><div><b>{completed.length}</b><span>завершено в журнале</span></div><div><b>{sets}</b><span>записано подходов</span></div></div></div>
    {onAdd&&<button type="button" className="btn btn-ghost workout-journal-action" onClick={onAdd}><Icon name="clock"/> Записать прошедшую тренировку <Chevron dir="right"/></button>}
    <h2 className="workout-journal-section-title">Последние занятия</h2>
    {!logs.length?<Empty nex="workout-done" title="Здесь будет история тренировок" text="Проведи первую: подходы и веса сохранятся, а в следующий раз подскажем, с чего начать."/>:<div className="workout-journal-list">{logs.map(l=>{
      const title=historyTitle(l,programs), minutes=historicalMinutes(l)
      return <button type="button" className="workout-journal-log" key={l.id} onClick={()=>onOpen(l)}>
        <span className="workout-journal-date"><strong>{workoutPosterDate(l.started_at).slice(0,5)}</strong><small>{workoutPosterDate(l.started_at).slice(-2)}</small></span>
        <span className="workout-journal-log-copy"><b>{title.day&&`${title.day} · `}{title.name}</b><span>{l.sets} {plural(l.sets,'подход','подхода','подходов')}{minutes!==null?` · ${minutes===0?'<1':minutes} мин`:''}{l.after?' · запись после':''}</span><small>{title.programName&&`${title.programName} · `}{l.completed_at?'Завершена':'Не завершена'}</small></span><Chevron dir="right"/>
      </button>
    })}</div>}
    {onChanged&&<div className="workout-journal-import"><WorkoutImport onDone={onChanged}/></div>}
  </section>
}
export function WorkoutHistoryDetail({log,programs,sets,error,onBack,onPoster,onRetry}:{log:WorkoutLog;programs:Program[];sets:HistorySet[]|null;error:boolean;onBack:()=>void;onPoster?:()=>void;onRetry:()=>void}){
  useBack(onBack)
  useLayoutEffect(()=>window.scrollTo(0,0),[log.id])
  const groups=useMemo(()=>historyGroups(sets??[]),[sets])
  const worked=useMemo(()=>{
    const primary=new Set<string>(), secondary=new Set<string>();let unknown=0
    for(const group of groups){const m=exerciseMuscles(group.name);if(!m.primary.length&&!m.secondary.length)unknown++;m.primary.forEach(x=>primary.add(x));m.secondary.forEach(x=>secondary.add(x))}
    return {primary:[...primary],secondary:[...secondary].filter(x=>!primary.has(x)),unknown}
  },[groups])
  const title=historyTitle(log,programs), result=sets?resultFromHistory(log,sets):null
  const volume=result?workoutMetrics(result)[2]:null, minutes=historicalMinutes(log)
  return <section className="workout-journal-page" aria-label="Выполненная тренировка">
    <JournalTop onBack={onBack} label="Назад к истории" kicker="ТРЕНИРОВКА"/>
    <div className="workout-journal-hero"><span>{log.completed_at?'ТРЕНИРОВКА ЗАВЕРШЕНА':'НЕ ЗАВЕРШЕНА'} · {workoutPosterDate(log.started_at)}</span><h1>{title.day&&<em>{title.day}<br/></em>}{title.name}</h1>{title.programName&&<p>{title.programName}</p>}{log.after&&<p>Записано после занятия · время указано вручную</p>}
      <div className="workout-journal-figures three"><div><b>{log.sets}</b><span>{plural(log.sets,'подход','подхода','подходов')}</span></div><div><b>{minutes===0?'<1':minutes??'—'}</b><span>{minutes===null?'время неизвестно':'мин'}</span></div><div><b>{volume?.value??'—'}</b><span>{volume?.label??'результат'}</span></div></div></div>
    {error?<div role="alert" className="workout-journal-empty"><p>Не удалось загрузить подходы.</p><button className="btn btn-ghost" onClick={onRetry}>Повторить</button></div>:sets===null?<p role="status">Загрузка подходов…</p>:!sets.length?<p>Подходы не записаны.</p>:<>
      <section className="workout-journal-muscles" aria-label="Мышцы в тренировке"><h2>Работавшие <em>мышцы</em></h2>
      {(worked.primary.length>0||worked.secondary.length>0)?<><MuscleMap primary={worked.primary} secondary={worked.secondary} mini/><div className="workout-journal-muscle-labels"><span><b>Основные</b> {worked.primary.map(m=>MUSCLES[m as Muscle]??m).join(', ')||'—'}</span>{worked.secondary.length>0&&<span><b>Дополнительные</b> {worked.secondary.map(m=>MUSCLES[m as Muscle]??m).join(', ')}</span>}</div><p>По упражнениям, которые ты записал, не по измеренной нагрузке.</p></>:<p>Для этих упражнений мышцы не указаны.</p>}
      {worked.unknown>0&&<p>Не определены мышцы для {worked.unknown} {plural(worked.unknown,'упражнения','упражнений','упражнений')}.</p>}</section>
      <h2 className="workout-journal-section-title">Записанные упражнения <em>{groups.length}</em></h2>
      <div className="workout-journal-exercises">{groups.map((group,i)=><section className="workout-journal-exercise" key={i} aria-label={group.name}><div className="workout-journal-exercise-heading"><span>{String(i+1).padStart(2,'0')}</span><h3>{group.name}</h3><span>{group.sets.length} подх.</span></div>
        <table><thead><tr><th>Подход</th><th>Результат</th><th>Вес / опора</th></tr></thead><tbody>{group.sets.map(set=><tr key={set.id}><th scope="row">{set.set_number}</th><td><strong>{set.duration_seconds!=null?fmt(set.duration_seconds):set.reps??'—'}</strong> {set.duration_seconds!=null?'с':'повт.'}</td><td>{set.assistance|| (set.weight_kg>0?<><strong>{fmt(set.weight_kg)}</strong> кг</>:'—')}</td></tr>)}</tbody></table>
        {group.sets.some(s=>s.effort)&&<details className="workout-journal-effort-link"><summary>Оценки подходов <Chevron/></summary><p className="workout-journal-effort">{group.sets.filter(s=>s.effort).map(s=>`${s.set_number}: ${s.effort==='easy'?'Легко':s.effort==='ok'?'Нормально':'Тяжело'}`).join(' · ')}</p></details>}
      </section>)}</div>
      {onPoster&&<button type="button" className="btn btn-ghost workout-journal-action" onClick={onPoster}><Icon name="share"/> Итоги и карточка <Chevron dir="right"/></button>}
    </>}
  </section>
}
