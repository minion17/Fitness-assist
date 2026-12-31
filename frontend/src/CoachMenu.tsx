import { useEffect } from 'react'
import { Mascot } from './Mascot'
import { Icon, type IconName } from './icons'
import { Chevron } from './ui'
import { useBack } from './back'
import './coachMenu.css'

export type CoachAction={label:string;icon:IconName;onClick:()=>void}
export function CoachEntry({onOpen}:{onOpen:()=>void}){
  return <button type="button" className="coach-menu-entry" aria-label="Меню тренера" onClick={onOpen}>
    <div className="coach-entry-nex"><Mascot decorative emotion="encouraging"/></div>
    <span><small>NEX / ТВОЙ ТРЕНЕР</small><strong>Меню тренера</strong></span>
    <Chevron dir="right"/>
  </button>
}
function Row({action}:{action:CoachAction}){
  return <button className="coach-action" type="button" aria-label={action.label} onClick={action.onClick}>
    <span className="coach-action-icon"><Icon name={action.icon} size={23}/></span>
    <span className="coach-action-copy"><strong>{action.label}</strong></span>
    <Chevron dir="right"/>
  </button>
}
export default function CoachMenu({goals,days,builder,catalog,exercises,readiness,history,activity,breathing,onBack}:{goals?:CoachAction;days?:CoachAction;builder:CoachAction;catalog:CoachAction;exercises:CoachAction;readiness?:CoachAction;history:CoachAction;activity?:CoachAction;breathing?:CoachAction;onBack:()=>void}){
  useBack(onBack)
  useEffect(()=>{window.scrollTo(0,0)},[])
  return <section className="coach-workspace" aria-label="Твой тренер">
    <div className="coach-page-top"><span>NEXTLY / ТРЕНИРОВКИ</span><button className="link" type="button" onClick={onBack}>Назад</button></div>
    <header className="coach-hero">
      <div className="coach-hero-copy"><span>ЛИЧНЫЙ ПОМОЩНИК</span><h1>Твой <em>тренер</em></h1></div>
      <div className="coach-hero-nex"><Mascot decorative emotion="encouraging"/></div>
    </header>
    {(goals||days)&&<section className="coach-group" aria-label="Мой план">
      <h2>Мой <em>план</em></h2>
      {goals&&<Row action={goals}/>}
      {days&&<Row action={days}/>}
    </section>}
    <section className="coach-group" aria-label="Выбор тренировок">
      <h2>Выбор <em>тренировок</em></h2>
      <Row action={builder}/><Row action={catalog}/>{activity&&<Row action={activity}/>}
      {breathing&&<Row action={breathing}/>}
    </section>
    <section className="coach-group" aria-label="Техника и прогресс">
      <h2>Техника и <em>прогресс</em></h2>
      <Row action={exercises}/>{readiness&&<Row action={readiness}/>}<Row action={history}/>
    </section>
  </section>
}
