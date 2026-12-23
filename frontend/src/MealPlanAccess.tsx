import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { api } from './telegram'
import { Mascot } from './Mascot'
import { Icon, type IconName } from './icons'
import { Sheet } from './ui'
import { useBack } from './back'
import type { ProfileData } from './profile'
import './mealPlanAccess.css'

const MealPlan = lazy(() => import('./MealPlan'))
type Mode = 'new' | 'saved' | 'renew' | 'repeat'
type Subscription = { active: boolean; expires_at: string | null; checkout_available: boolean }
const benefits: {icon:IconName; title:string; copy:string}[] = [
  {icon:'profile',title:'Для тебя и семьи',copy:'На 1–10 человек. Общие блюда или только твои приёмы пищи.'},
  {icon:'clock',title:'Под твой режим',copy:'На 1, 3, 7 или 14 дней. Готовь ежедневно или сразу на несколько дней.'},
  {icon:'heart',title:'С учётом предпочтений',copy:'Цели, любимые блюда, тип питания, ограничения и техника на кухне.'},
  {icon:'target',title:'Порции и КБЖУ',copy:'Меню по дням, граммовки и расчёт калорий, белков, жиров и углеводов.'},
  {icon:'wallet',title:'Бюджет и покупки',copy:'Примерная стоимость, количество продуктов и общий список закупок.'},
]

function Intro({onBack, onStart, checking, error, repeat}:{onBack:()=>void;onStart:()=>void;checking:boolean;error:string;repeat:boolean}) {
  useBack(onBack)
  return <section className="meal-access-page" aria-label="Подбор рациона">
    <div className="meal-access-top"><span>NEXTLY / ПИТАНИЕ</span><button className="link" onClick={onBack}>Назад</button></div>
    <header className="meal-access-hero">
      <div className="meal-access-hero-copy"><span>ПЕРСОНАЛЬНОЕ ПИТАНИЕ <b>PRO</b></span><h1>Твой <em>рацион</em></h1><p>«Подберу блюда под твою цель, бюджет и привычки. Осталось ответить на несколько вопросов.»</p></div>
      <div className="meal-access-nex"><Mascot decorative emotion="encouraging"/></div>
    </header>
    <section className="meal-access-benefits" aria-label="Что ты получишь">
      <h2>Что тебя <em>ждёт</em></h2>
      {benefits.map(b=><div className="meal-access-benefit" key={b.title}><span className="meal-access-icon"><Icon name={b.icon} size={22}/></span><div><h3>{b.title}</h3><p>{b.copy}</p></div></div>)}
    </section>
    <p className="meal-access-note">Цены ориентировочные, зависят от магазина и наличия продуктов.</p>
    {error&&<p className="error" role="alert">{error}</p>}
    <button className="btn meal-access-start" disabled={checking} onClick={onStart}>{checking?'Проверяем доступ…':repeat?'Повторить рацион':'Составить рацион'}</button>
  </section>
}

export default function MealPlanAccess({mode,canEdit,healthConsent,profile,onClose,onRepeat}:{mode:Mode;canEdit:boolean;healthConsent:boolean;profile:ProfileData|null;onClose:()=>void;onRepeat?:()=>Promise<void>}) {
  const [entered,setEntered]=useState(mode==='saved')
  const [offer,setOffer]=useState(false)
  const [checking,setChecking]=useState(false)
  const [error,setError]=useState('')
  const pending=useRef<(()=>void)|null>(null)
  const inFlight=useRef(false)
  const requestId=useRef(0)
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
  const start=()=>void check(()=>{if(mode==='repeat'){void onRepeat?.().finally(onClose)}else setEntered(true)})
  const closeOffer=()=>{requestId.current++;inFlight.current=false;setChecking(false);setOffer(false);pending.current=null;setError('')}
  return <>
    {entered?<Suspense fallback={<p className="sub">Открываем рацион…</p>}><MealPlan onClose={onClose} showSaved={mode==='saved'} renew={mode==='renew'} canEdit={canEdit} healthConsent={healthConsent} profile={profile} onRequirePro={action=>void check(action)}/></Suspense>:<Intro onBack={onClose} onStart={start} checking={checking} error={error} repeat={mode==='repeat'}/>}
    {entered&&error&&!offer&&<p className="error" role="alert">{error}</p>}
    {offer&&<Sheet title="Nextly Pro" heading={<span className="meal-pro-heading"><small aria-hidden="true">NEXTLY / ПОДПИСКА</small><span>Nextly <em>Pro</em></span></span>} smooth onClose={closeOffer} className="meal-pro-sheet">
      <header className="meal-pro-hero"><div><span className="meal-pro-kicker">ПЕРСОНАЛЬНЫЙ РАЦИОН</span><h3>Питание <em>под тебя</em></h3><p>Индивидуальный подбор доступен с Nextly Pro.</p></div><div className="meal-pro-nex"><Mascot decorative emotion="happy"/></div></header>
      <div className="meal-pro-list">{['Меню и КБЖУ на каждый день','Порции на семью и режим готовки','Бюджет и список покупок','Предпочтения и ограничения'].map(t=><div key={t}><Icon name="tick" size={18}/>{t}</div>)}</div>
      <button className="btn" disabled>Оформить Nextly Pro</button>
      <p className="sub meal-pro-note">{canEdit?'Оплата пока не подключена.':'Открой Nextly из Telegram, чтобы проверить подписку.'}</p>
      {error&&<p className="error" role="alert">{error}</p>}
      {canEdit&&<button className="btn btn-ghost" disabled={checking} onClick={()=>{if(pending.current)void check(pending.current)}}>{checking?'Проверяем…':'Проверить подписку'}</button>}
      <button className="link" onClick={closeOffer}>Не сейчас</button>
    </Sheet>}
  </>
}
