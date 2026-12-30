import {useRef,useState} from 'react'
import {api,postJson} from './telegram'
import {Icon} from './icons'
import {Chevron} from './ui'
import './TrainingHistory.css'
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
   <div className="training-assignment-head" data-status={a.status}>
     <span className="training-history-icon"><Icon name="clock" size={19}/></span>
     <div className="training-assignment-date"><small>График тренировки</small><b>{a.status==='missed'?`Пропущена дата ${formatTrainingDate(due_date)}`:a.status==='due'?'Сегодня по графику':`Следующая дата ${formatTrainingDate(due_date)}`}</b></div>
     <span className="training-assignment-round">Круг {round}</span>
   </div>
   {a.status==='missed'&&<p className="sub">Ближайшая дата по графику: {a.next_date?formatTrainingDate(a.next_date):'—'}. Можно продолжить назначение кнопкой «Начать тренировку».</p>}
   {canDefer&&<><p className="sub">Круг и подходы не засчитываются при пропуске или переносе даты. Это же занятие останется в плане.</p>
     <div className="assignment-actions"><button type="button" className="link" disabled={busy} onClick={()=>void defer('rescheduled')}>Перенести на следующую дату</button>
     <button type="button" className="link" disabled={busy} onClick={()=>void defer('skipped')}>Отметить пропуск даты</button></div></>}
   {a.events.length>0&&<details className="training-history training-date-history">
      <summary className="training-history-toggle"><span className="training-history-icon"><Icon name="repeat" size={18}/></span><span className="training-history-title"><strong>История дат</strong><small>Переносы и пропуски</small></span><b className="training-history-count">{a.events.length}</b><span className="training-history-chevron"><Chevron dir="right"/></span></summary>
      <ul className="training-date-events">{[...a.events].reverse().map((event,i)=><li key={i} data-action={event.action}><span><b>{formatTrainingDate(event.from)} → {formatTrainingDate(event.to)}</b><small>Круг {event.round}</small></span><strong>{event.action==='skipped'?'Пропущена':'Перенесена'}</strong></li>)}</ul>
   </details>}
   {error&&<p role="alert" className="error">{error}</p>}{notice&&<p role="status" className="sub">{notice}</p>}
 </section>
}
