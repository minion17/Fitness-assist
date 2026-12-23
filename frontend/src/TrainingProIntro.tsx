import { useEffect } from 'react'
import { Mascot } from './Mascot'
import { Icon, type IconName } from './icons'
import { useBack } from './back'
import './mealPlanAccess.css'

const items:{icon:IconName;title:string;copy:string}[]=[
  {icon:'target',title:'Твоя цель',copy:'Набор мышц, снижение доли жира, поддержание формы или силовой результат.'},
  {icon:'dumbbell',title:'Твои условия',copy:'Учту стаж, доступный инвентарь, время и график тренировок.'},
  {icon:'list',title:'Индивидуальный план',copy:'Подберу упражнения, подходы, повторения, отдых и стартовую нагрузку.'},
  {icon:'progress',title:'Прогрессия нагрузки',copy:'По записанным подходам подскажу, когда увеличить вес или повторы, оставить нагрузку или снизить её.'},
  {icon:'repeat',title:'Адаптация под тебя',copy:'Сравню результаты, помогу откалибровать нагрузки и предложу следующий блок или новую цель.'}
]
export default function TrainingProIntro({onBack,onStart,checking,error}:{onBack:()=>void;onStart:()=>void;checking:boolean;error:string}) {
  useBack(onBack)
  useEffect(()=>{window.scrollTo(0,0)},[])
  return <section className="meal-access-page training-pro-intro" aria-label="Персональный тренер NEX">
    <div className="meal-access-top"><span>NEXTLY / ТРЕНИРОВКИ</span><button className="link" onClick={onBack}>Назад</button></div>
    <header className="meal-access-hero training-pro-hero">
      <div className="meal-access-hero-copy"><span>ПЕРСОНАЛЬНЫЙ ТРЕНЕР <b>PRO</b></span><h1>Твой <em>тренер</em></h1><p>«Составлю программу под тебя и помогу прогрессировать с учётом твоих реальных тренировок.»</p></div>
      <div className="meal-access-nex"><Mascot decorative emotion="encouraging"/></div>
    </header>
    <section className="meal-access-benefits" aria-label="Что ты получишь">
      <h2>Что тебя <em>ждёт</em></h2>
      {items.map(i=><div className="meal-access-benefit" key={i.title}><span className="meal-access-icon"><Icon name={i.icon} size={22}/></span><div><h3>{i.title}</h3><p>{i.copy}</p></div></div>)}
    </section>
    <p className="meal-access-note">Твоя история сохранится. Рекомендации опираются на записи и не обещают рекорд к заданной дате.</p>
    {error&&<p className="error" role="alert">{error}</p>}
    <button className="btn meal-access-start" disabled={checking} onClick={onStart}>{checking?'Проверяем доступ…':'Далее'}</button>
  </section>
}
