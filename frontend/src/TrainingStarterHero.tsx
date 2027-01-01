import {useEffect,useState} from 'react'
import {Mascot} from './Mascot'
import {accountOwner} from './accountCache'
import type {MascotEmotion} from './mascotSkins'

type Kind='ready'|'pro'|'academy'
const options:Record<Kind,{tab:string;kicker:string;first:string;accent:string;cta:string;name:string;emotion:MascotEmotion}>={
 ready:{tab:'Готовые',kicker:'Программа не выбрана',first:'Выбери',accent:'программу',cta:'Готовые программы',name:'Программы',emotion:'encouraging'},
 pro:{tab:'Персональная',kicker:'NEXTLY PRO',first:'Персональная',accent:'программа',cta:'Создать свой план',name:'Создать персональную программу',emotion:'workout-done'},
 academy:{tab:'Академия',kicker:'АКАДЕМИЯ NEX',first:'Тренируйся',accent:'с пониманием',cta:'Как выбрать рабочий вес?',name:'Как выбрать рабочий вес?',emotion:'thinking'},
}
function pickNext(kinds:Kind[],key:string):Kind{
 try { const index=kinds.indexOf(sessionStorage.getItem(key) as Kind);return kinds[(index+1)%kinds.length] } catch {return kinds[0]}
}
export default function TrainingStarterHero({onPrograms,onPro,onAcademy}:{onPrograms:()=>void;onPro?:()=>void;onAcademy?:()=>void}){
 const actions={ready:onPrograms,pro:onPro,academy:onAcademy}
 const kinds=(Object.keys(options) as Kind[]).filter(kind=>!!actions[kind])
 const key=`setly-workout-starter-v1:${accountOwner()??'guest'}`
 const [selected,setSelected]=useState<Kind>(()=>pickNext(kinds,key))
 const active=kinds.includes(selected)?selected:kinds[0]
 const poster=options[active]
 useEffect(()=>{try{sessionStorage.setItem(key,active)}catch{/* private mode */}},[key,active])
 return <div className="starter-carousel">
  <button className="starter-hero" data-hero={active} type="button" aria-label={poster.name} onClick={actions[active]}>
   <span className="starter-hero-copy"><span className="starter-kicker">{poster.kicker}</span><strong>{poster.first} <em>{poster.accent}</em></strong><span className="starter-hero-cta">{poster.cta} <span aria-hidden="true">→</span></span></span>
   <span className="starter-hero-nex" aria-hidden="true"><Mascot decorative emotion={poster.emotion}/></span>
  </button>
  {kinds.length>1&&<div className="starter-carousel-switch" role="group" aria-label="Выбрать постер" style={{gridTemplateColumns:`repeat(${kinds.length},minmax(0,1fr))`}}>{kinds.map(kind=><button type="button" key={kind} aria-pressed={kind===active} onClick={()=>setSelected(kind)}>{options[kind].tab}</button>)}</div>}
 </div>
}
