import {useEffect,useState} from 'react'
import {EconomyPanel,EconomyShop,type EconomyState} from './Economy'
import NexSequence from './NexSequence'
import {Icon} from './icons'
import {Chevron} from './ui'
import {useBack} from './back'
import './RewardsHub.css'

export function RewardsHubEntry({onOpen}:{onOpen:()=>void}){
 return <button type="button" className="card profile-settings-entry profile-support-entry rewards-hub-entry" aria-label="Награды и развитие" onClick={onOpen}>
  <Icon name="trophy" size={23}/><span><b>Награды и развитие</b><small className="sub">XP, алмазы, достижения и стиль</small></span><Chevron dir="right"/>
 </button>
}
function HubPage({state,onChanged,onBack,onAwards,count,onShop,onSequence}:{state:EconomyState;onChanged:(s:EconomyState)=>void;onBack:()=>void;onAwards?:()=>void;count:string;onShop:()=>void;onSequence:()=>void}){
 useBack(onBack);useEffect(()=>{window.scrollTo(0,0)},[])
 return <section className="screen rewards-hub" aria-label="Награды и развитие">
  <header className="rewards-hub-header"><button type="button" className="link" onClick={onBack}><Chevron dir="left"/> Профиль</button><small>NEXTLY / ТВОЙ ПРОГРЕСС</small><h1>Награды и <em>развитие</em></h1></header>
  <EconomyPanel state={state} onChanged={onChanged} onShop={onShop} navigation={<>
   {onAwards&&<button type="button" className="economy-hub-action reward-awards-action" aria-label="Достижения" onClick={onAwards}><span className="economy-action-icon"><Icon name="trophy" size={28}/></span><span className="economy-action-copy"><strong>Достижения</strong><small>{count}</small></span><span className="economy-action-arrow" aria-hidden="true">↗</span></button>}
   <button type="button" className="economy-hub-action reward-games-action" aria-label="Мини-игры NEX" onClick={onSequence}><span className="economy-action-icon"><Icon name="target" size={28}/></span><span className="economy-action-copy"><strong>Мини-игры NEX</strong><small>Последовательность · игра для памяти</small></span><span className="economy-action-arrow" aria-hidden="true">↗</span></button>
  </>}/>
 </section>
}
export default function RewardsHub({state,onChanged,onBack,onAwards,count}:{state:EconomyState;onChanged:(s:EconomyState)=>void;onBack:()=>void;onAwards?:()=>void;count:string}){
 const [child,setChild]=useState<'shop'|'sequence'|null>(null)
 if(child==='shop')return <EconomyShop state={state} onChanged={onChanged} onBack={()=>setChild(null)} backLabel="Награды и развитие"/>
 if(child==='sequence')return <NexSequence onBack={()=>setChild(null)}/>
 return <HubPage state={state} onChanged={onChanged} onBack={onBack} onAwards={onAwards} count={count} onShop={()=>setChild('shop')} onSequence={()=>setChild('sequence')}/>
}
