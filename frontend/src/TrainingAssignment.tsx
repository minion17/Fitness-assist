import {useRef,useState} from 'react'
import {api,postJson} from './telegram'
import {formatTrainingDate,type Program} from './types'

type Action='skipped'|'rescheduled'
const uuid=()=>globalThis.crypto?.randomUUID?.()??'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const n=Math.floor(Math.random()*16);return(c==='x'?n:(n&3)|8).toString(16)})
export default function TrainingAssignment({program,onSaved}:{program:Program;onSaved:(p:Program)=>void}) {
 const a=program.schedule?.assignment
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('')
 const request=useRef<{key:string;id:string}|null>(null)
 if(!a||a.status==='completed'||!a.due_date||!a.day_id||!a.round)return null
 const {due_date,day_id,round}=a
 const canDefer=a.status==='due'||a.status==='missed'
 async function defer(action:Action){
   if(busy||!canDefer)return
   const key=`${action}:${due_date}:${day_id}:${round}`
   if(request.current?.key!==key)request.current={key,id:uuid()}
   setBusy(true);setError('');setNotice('')
   try{
     const next=await api<Program>(`/api/programs/${program.id}/assignment/defer`,postJson({action,due_date,day_id,round,client_request_id:request.current.id}))
     if(!next)throw new Error('Не удалось сохранить дату')
     onSaved(next);request.current=null;setNotice('Дата обновлена. Назначение осталось незавершённым.')
   }catch(e){setError(e instanceof Error?e.message:'Не удалось сохранить дату')}
   finally{setBusy(false)}
 }
 return <section className="training-assignment" aria-label="Назначение тренировки">
   <p>{a.status==='missed'?`Пропущена дата ${formatTrainingDate(due_date)}`:a.status==='due'?'Сегодня по графику':`Следующая дата ${formatTrainingDate(due_date)}`} · круг {round}</p>
   {a.status==='missed'&&<p className="sub">Ближайшая дата по графику: {a.next_date?formatTrainingDate(a.next_date):'—'}. Можно продолжить назначение кнопкой «Начать тренировку».</p>}
   {canDefer&&<><p className="sub">Круг и подходы не засчитываются при пропуске или переносе даты. Это же занятие останется в плане.</p>
     <div className="assignment-actions"><button type="button" className="link" disabled={busy} onClick={()=>void defer('rescheduled')}>Перенести на следующую дату</button>
     <button type="button" className="link" disabled={busy} onClick={()=>void defer('skipped')}>Отметить пропуск даты</button></div></>}
   {a.events.length>0&&<details><summary>История переноса и пропуска дат ({a.events.length})</summary><ul>{[...a.events].reverse().map((event,i)=><li key={i}>{formatTrainingDate(event.from)}: {event.action==='skipped'?'пропущена':'перенесена'} → {formatTrainingDate(event.to)} (круг {event.round})</li>)}</ul></details>}
   {error&&<p role="alert" className="error">{error}</p>}{notice&&<p role="status" className="sub">{notice}</p>}
 </section>
}
