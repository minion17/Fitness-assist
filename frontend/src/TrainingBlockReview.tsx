import { useState } from 'react'
import { api } from './telegram'
import { ProOffer, useProAccess } from './ProAccess'
import type { ProgramDraft } from './ProgramBuilder'
import type { TrainingIntake } from './TrainingFocusFields'

type Snapshot={weight_kg:number|null;total_reps:number;assistance:string|null;bodyweight_kg?:number|null;sets?:{number:number;weight_kg:number;reps:number}[]}
type Review={completed:boolean;goal_reached:boolean;review_required?:string;next_date?:string;next_intake?:TrainingIntake;draft:ProgramDraft|null;days:{name:string;exercises:{
  exercise_id:number;name:string;first:Snapshot|null;last:Snapshot|null;trend:string;code:string;message:string
}[]}[]}
const number=(n:number)=>n.toLocaleString('ru-RU')
const label=(s:Snapshot)=>s.assistance ? s.assistance+' · '+s.total_reps+' повт.' : (s.weight_kg==null ? (s.sets??[]).map(x=>number(x.weight_kg)+' кг × '+x.reps).join(' / ') : number(s.weight_kg)+' кг · '+s.total_reps+' повт.')+(s.bodyweight_kg!=null?' · масса тела '+number(s.bodyweight_kg)+' кг':'')
const trend:Record<string,string>={more_weight:'Больше вес при не меньшем числе повторов',more_reps:'Больше повторов с тем же весом',stable:'Сопоставимые результаты без изменений',fewer_reps:'Меньше повторов при том же весе',less_weight:'Меньше вес при не большем числе повторов',not_comparable:'Недостаточно сопоставимых данных'}

export default function TrainingBlockReview({programId,onSave,onNewGoal,proGated=false}:{programId:number;onSave:(draft:ProgramDraft)=>Promise<void>;onNewGoal:(intake?:TrainingIntake)=>void;proGated?:boolean}){
  const gate=useProAccess(true)
  const [result,setResult]=useState<Review|null>(null)
  const [loading,setLoading]=useState(false)
  const [saving,setSaving]=useState(false)
  const [error,setError]=useState('')
  async function load(){
    setLoading(true);setError('');setResult(null)
    try { const data=await api<Review>('/api/programs/'+programId+'/block-review')
      if(!data)throw new Error('Нет связи')
      setResult(data)
    } catch(e){setError(e instanceof Error?e.message:'Не удалось получить итоги')}
    finally{setLoading(false)}
  }
  async function save(){
    if(!result?.draft || saving)return
    if(result.draft.source_program_id!==programId){setError("Сервер не подтвердил следующий блок. Обнови приложение и открой итоги заново.");return}
    setSaving(true);setError('')
    try{await onSave(result.draft);setResult(null)}
    catch(e){setError(e instanceof Error?e.message:'Не удалось сохранить следующий блок')}
    finally{setSaving(false)}
  }
  return <div className="training-block-review">
    {!result && <button className="btn" disabled={loading} onClick={load}>{loading?'Сверяем журнал…':'Посмотреть итоги блока'}</button>}
    {error && <p className="error" role="alert">{error}</p>}
    {gate.error&&!gate.offer&&<p className="error" role="alert">{gate.error}</p>}
    {result && <section aria-live="polite">
      <h3>{result.goal_reached?'Цель достигнута':'Что изменилось за блок'}</h3>
      <p className="sub">Сравниваем записанные полные подходы одного дня плана. Это фактические результаты, не прогноз роста силы.</p>
      {result.days.map((day,di)=><details key={di} open={di===0||undefined}>
        <summary>{day.name}</summary>
        {day.exercises.map((item,i)=>{
          const next=result.draft?.days[di]?.exercises[i]
          const weights=next?.planned_weights
          const weightLabel=weights?.some(w=>w!=null)
            ? (weights.every(w=>w!=null)&&new Set(weights).size===1?number(weights[0]!):weights.map(w=>w==null?'—':number(w)).join(' / '))+' кг'+(weights.some(w=>w==null)?' · — подбери по факту':'')
            : 'вес подбери по самочувствию'
          return <div className="row" key={i}><div className="row-main">
            <div className="row-title">{item.name}</div>
            <p className="sub">{item.first&&item.last?label(item.first)+' → '+label(item.last):'Нет пары полных сопоставимых записей'}</p>
            <small>{trend[item.trend]??item.trend}</small>
            <p className="sub">{item.message}</p>
            {next&&<p>Следующий блок: {next.sets} × {next.reps} · {weightLabel}</p>}
          </div></div>
        })}
      </details>)}
      {result.review_required&&<p className="sub" role="status">{result.review_required}</p>}
      {result.draft && <><p className="sub">Сохраним отдельную программу с прежним графиком. История и результаты этого блока останутся.</p>
        {result.next_date && <p className="sub">Следующее занятие: {result.next_date.slice(8,10)}.{result.next_date.slice(5,7)}</p>}
        <button className="btn" disabled={saving||gate.checking} onClick={()=>proGated?void gate.check(()=>void save()):void save()}>{saving?'Сохраняем…':'Начать следующий блок'}</button></>}
      {result.next_intake && <p className="sub">Достигнутый результат перенесём как исходный. Новую цель выберешь сам, не будем автоматически обещать следующий рекорд.</p>}
      <button className="link" disabled={saving} onClick={()=>onNewGoal(result.next_intake)}>Выбрать новую цель</button>
    </section>}
    <ProOffer gate={gate} canEdit feature="training"/>
  </div>
}
