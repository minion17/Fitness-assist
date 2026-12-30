import { lazy, Suspense, useState } from 'react'
import { ProOffer, useProAccess } from './ProAccess'
import { Mascot } from './Mascot'
import { Icon, type IconName } from './icons'
import { useBack } from './back'
import type { ProfileData } from './profile'
import './mealPlanAccess.css'

const MealPlan = lazy(() => import('./MealPlan'))
type Mode = 'new' | 'goal' | 'saved' | 'renew' | 'repeat'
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
      <div className="meal-access-nex"><Mascot decorative emotion="eating"/></div>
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
  const [entered,setEntered]=useState(mode==='saved'||mode==='goal')
  const gate=useProAccess(canEdit)
  const start=()=>void gate.check(()=>{if(mode==='repeat'){void onRepeat?.().finally(onClose)}else setEntered(true)})
  return <>
    {entered?<Suspense fallback={<p className="sub">Открываем рацион…</p>}><MealPlan onClose={onClose} showSaved={mode==='saved'} renew={mode==='renew'} canEdit={canEdit} healthConsent={healthConsent} profile={profile} onRequirePro={action=>void gate.check(action)}/></Suspense>:<Intro onBack={onClose} onStart={start} checking={gate.checking} error={gate.error} repeat={mode==='repeat'}/>}
    {entered&&gate.error&&!gate.offer&&<p className="error" role="alert">{gate.error}</p>}
    <ProOffer gate={gate} canEdit={canEdit} feature="nutrition"/>
  </>
}
