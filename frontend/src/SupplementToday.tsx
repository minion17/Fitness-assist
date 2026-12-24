// Synthetic server-backed intake tracking, never a dosage recommendation.
import { useEffect, useRef, useState } from 'react'
import { useBack } from './back'
import { Chevron } from './ui'
import { Icon } from './icons'
import { useHealthPreview, type Slot } from './healthPreviewState'
import './SupplementToday.css'

export default function SupplementToday({ devId }: { devId:number }) {
  const {groups,total,done,recordSlot,busy,loading,failed,refresh}=useHealthPreview(devId), [markFailed,setMarkFailed]=useState(false)
  const record=async(slot:Slot,planId?:string,unmark=false)=>setMarkFailed(!await recordSlot(slot,planId,unmark))
  if(loading&&!total)return <p className="sub">Загружаем дневник…</p>
  if(failed&&!total)return <p role="alert" className="sub">Не удалось загрузить дневник. <button className="link" onClick={refresh}>Повторить</button></p>
  if(!total)return <p className="sub supplement-today-empty">Добавь БАД и время приёма в разделе «Моё здоровье».</p>
  return <section className="supplement-today" aria-label="БАДы сегодня">
    <div className="supplement-today-head"><div><small>СЕГОДНЯ</small><h2>Мой <em>приём</em></h2></div><strong>{done}<span> / {total}</span></strong></div>
    <div className="supplement-today-progress" role="progressbar" aria-label="Отмечено приёмов сегодня" aria-valuenow={done} aria-valuemax={total}><span style={{width:`${done/total*100}%`}}/></div>
    <p className="supplement-today-note"><Icon name="lock" size={14}/> Демо: только вымышленные отметки</p>
    {groups.filter(g=>g.total>0).map(g=><div className="supplement-today-group" key={g.slot} data-slot={g.slot}>
      <div className="supplement-today-group-head"><Icon name={g.icon} size={20}/><h3>{g.label}</h3><b>{g.done}/{g.total}</b>
        <button className="supplement-mark-period" disabled={busy||g.done===g.total} onClick={()=>record(g.slot)} aria-label={`Отметить все: ${g.label}`}>{g.done===g.total?<><Icon name="tick" size={15}/> Готово</>:'Отметить все'}</button></div>
      <div className="supplement-today-rows">{g.rows.map(({plan,intake})=><button key={plan.id} className="supplement-today-row" disabled={busy} aria-pressed={!!intake}
        aria-label={`${intake?'Снять отметку':'Отметить'}: ${plan.name}, ${g.label}`} onClick={()=>record(g.slot,plan.id,!!intake)}>
        <span className="supplement-today-copy"><b>{intake?.name??plan.name}</b><small>{intake?.dose??plan.dose}{intake&&(intake.dose!==plan.dose||intake.name!==plan.name)?' · по записи':''}{!intake&&plan.times?.[g.slot]?` · ${plan.times[g.slot]}`:''}</small></span>
        <span className="supplement-today-tick" aria-hidden="true">{intake&&<Icon name="tick" size={17}/>}</span>
      </button>)}</div>
    </div>)}
    {done===total&&<p className="supplement-today-done" role="status"><Icon name="tick" size={18}/> Все плановые приёмы отмечены</p>}
    {(failed||markFailed)&&<p className="supplement-today-note" role="alert">Отметка не сохранена. Обнови экран и попробуй ещё раз.</p>}
  </section>
}


// Same full-page navigation pattern as the habits and profile sections.
export function SupplementTodayPage({devId,onBack}:{devId:number;onBack:()=>void}){
  const top=useRef<HTMLDivElement>(null)
  useBack(onBack)
  useEffect(()=>{top.current?.scrollIntoView?.({block:'start'})},[])
  return <div className="supplement-today-page" ref={top}>
    <button type="button" className="link habits-back" onClick={onBack}><Chevron dir="left"/> На главную</button>
    <h1>БАДы <em>сегодня</em></h1>
    <section className="card"><SupplementToday devId={devId}/></section>
  </div>
}
