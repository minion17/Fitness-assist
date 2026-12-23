import { useEffect, useRef, useState } from 'react'
import { api } from './telegram'
import { Sheet } from './ui'
import { Mascot } from './Mascot'
import { Icon } from './icons'
import './mealPlanAccess.css'

type Subscription = { active:boolean; expires_at:string|null; checkout_available:boolean }
export type ProGate = ReturnType<typeof useProAccess>

/** One status check for every paid feature. A failed request never grants access. */
export function useProAccess(canEdit:boolean) {
  const [offer,setOffer]=useState(false),[checking,setChecking]=useState(false),[error,setError]=useState('')
  const pending=useRef<(()=>void)|null>(null)
  const inFlight=useRef(false),requestId=useRef(0)
  useEffect(()=>()=>{requestId.current++},[])
  async function check(action:()=>void) {
    if(inFlight.current)return
    pending.current=action;setError('')
    if(!canEdit){setOffer(true);return}
    const request=++requestId.current
    inFlight.current=true;setChecking(true)
    try{
      const status=await api<Subscription>('/api/subscription')
      if(request!==requestId.current)return
      if(typeof status?.active!=='boolean')throw new Error()
      if(status.active){setOffer(false);pending.current=null;action()}
      else setOffer(true)
    } catch {if(request===requestId.current)setError('Не удалось проверить подписку. Проверь интернет и попробуй снова.')}
    finally{if(request===requestId.current){inFlight.current=false;setChecking(false)}}
  }
  const close=()=>{requestId.current++;inFlight.current=false;setChecking(false);setOffer(false);pending.current=null;setError('')}
  const retry=()=>{if(pending.current)void check(pending.current)}
  return {offer,checking,error,check,close,retry}
}

const FEATURES={
  nutrition:{kicker:'ПЕРСОНАЛЬНЫЙ РАЦИОН',title:'Питание',accent:'под тебя',description:'Индивидуальный подбор доступен с Nextly Pro.',rows:['Меню и КБЖУ на каждый день','Порции на семью и режим готовки','Бюджет и список покупок','Предпочтения и ограничения']},
  training:{kicker:'ПЕРСОНАЛЬНЫЙ ТРЕНЕР',title:'Тренировки',accent:'под тебя',description:'Индивидуальная программа доступна с Nextly Pro.',rows:['Программа под твою цель и инвентарь','Прогрессия веса и повторений','Подсказки по фактическим результатам','Пересмотр плана и новых целей']}
} as const

export function ProOffer({gate,canEdit,feature}:{gate:ProGate;canEdit:boolean;feature:keyof typeof FEATURES}) {
  if(!gate.offer)return null
  const f=FEATURES[feature]
  return <Sheet title="Nextly Pro" heading={<span className="meal-pro-heading"><small aria-hidden="true">NEXTLY / ПОДПИСКА</small><span>Nextly <em>Pro</em></span></span>} smooth onClose={gate.close} className="meal-pro-sheet">
      <header className="meal-pro-hero"><div><span className="meal-pro-kicker">{f.kicker}</span><h3>{f.title} <em>{f.accent}</em></h3><p>{f.description}</p></div><div className="meal-pro-nex"><Mascot decorative emotion="happy"/></div></header>
      <div className="meal-pro-list">{f.rows.map(t=><div key={t}><Icon name="tick" size={18}/>{t}</div>)}</div>
      <button className="btn" disabled>Оформить Nextly Pro</button>
      <p className="sub meal-pro-note">{canEdit?'Оплата пока не подключена.':'Открой Nextly из Telegram, чтобы проверить подписку.'}</p>
      {gate.error&&<p className="error" role="alert">{gate.error}</p>}
      {canEdit&&<button className="btn btn-ghost" disabled={gate.checking} onClick={gate.retry}>{gate.checking?'Проверяем…':'Проверить подписку'}</button>}
      <button className="link" onClick={gate.close}>Не сейчас</button>
  </Sheet>
}
