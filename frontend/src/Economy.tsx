import {useEffect,useRef,useState} from 'react'
import {api,postJson} from './telegram'
import {useBack} from './back'
import {Icon,type IconName} from './icons'
import DiamondGem from './DiamondGem'
import './economy.css'

type Item={code:string;title:string;kind:'nick'|'theme';price:number;owned:boolean}
export type EconomyState={enabled:true;xp:number;level:number;level_xp:number;level_xp_needed:number;available:number;pending:number;debt:number;today_xp:number;domains:{code:string;xp:number;done:boolean}[];items:Item[];active_nick:string|null;active_theme:string|null;price_version:string;qualified_14:number;timezone:string;rest_can_plan:boolean;rest_planned_tomorrow:boolean;rest_pending_today:boolean;rest_completed_today:boolean}
const titles:Record<string,string>={movement:'Движение / восстановление',nutrition:'Дневник питания',water:'Вода',habits:'Привычки',sleep:'Самочувствие и сон'}
export async function activateEconomy():Promise<EconomyState|null>{
 try{return await api<EconomyState>('/api/economy/activate',{method:'POST'})}catch{return null}
}
const domainIcons:Record<string,IconName>={movement:'dumbbell',nutrition:'utensils',water:'drop',habits:'check',sleep:'moon'}
const fmt=(n:number)=>n.toLocaleString('ru-RU')
function Meter({value,max,label}:{value:number;max:number;label:string}){
 const safeMax=Math.max(1,max),safeValue=Math.max(0,Math.min(safeMax,value))
 return <div className="economy-meter" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={safeMax} aria-valuenow={safeValue}><i style={{width:safeValue/safeMax*100+'%'}}/></div>
}
function GemArt(){
 return <div className="economy-gem" aria-hidden="true"><div className="economy-orbit"/><DiamondGem size={110}/><span className="economy-gem-flare">✦</span></div>
}
export function EconomyPanel({state,onChanged,onShop,compact=false}:{state:EconomyState;onChanged:(s:EconomyState)=>void;onShop:()=>void;compact?:boolean}){
 const [busy,setBusy]=useState(false),[error,setError]=useState('')
 async function diary(){setBusy(true);setError('');try{const p=await api<EconomyState>('/api/economy/complete-diary',{method:'POST'});if(p)onChanged(p)}catch{setError('Сначала добавь еду в дневник за сегодня.')}finally{setBusy(false)}}
 async function rest(path:'plan-rest'|'complete-rest'|'undo-rest'){setBusy(true);setError('');try{const p=await api<EconomyState>('/api/economy/'+path,{method:'POST'});if(p)onChanged(p)}catch{setError('Не удалось сохранить день восстановления. Проверь график тренировок.')}finally{setBusy(false)}}
 if(compact)return <button type="button" className="economy-compact" aria-label="Открыть прогресс и оформление" onClick={onShop}>
   <div className="economy-compact-level"><div><b>Уровень {state.level}</b><span>{fmt(state.level_xp)} / {fmt(state.level_xp_needed)} XP</span></div>
   <small>{state.today_xp}/80 XP сегодня</small><Meter label="XP до следующего уровня" value={state.level_xp} max={state.level_xp_needed}/></div>
   <div className="economy-compact-gems"><DiamondGem size={34}/><div><strong>{fmt(state.available)}</strong><span>Алмазы</span></div><span className="economy-entry-arrow">→</span></div>
 </button>
 return <section className="economy-panel">
  <header className="economy-banner">
    <div className="economy-banner-copy"><small>NEXTLY / ТВОИ НАГРАДЫ</small><h2>Каждый день <em>сильнее</em></h2><div className="economy-hero-number"><strong>{fmt(state.available)}</strong><span>Алмазы</span></div>
      <p>Уровень {state.level} · {fmt(state.xp)} XP</p></div><GemArt/>
  </header>
  <div className="economy-panel-body">
  <div className="economy-stat-head"><div><span className="economy-number">{state.today_xp}<i>/80 XP</i></span><small>Опыт за сегодня</small></div><span className="economy-domains-count">{state.domains.filter(d=>d.done).length} / {state.domains.length} выполнено</span></div>
  <Meter label="Дневной прогресс" value={state.today_xp} max={80}/>
  <div className="economy-pending">
    <div className="economy-pending-caption"><DiamondGem size={23}/><span>{state.pending>0?<><b>+{fmt(state.pending)}</b> ожидают подтверждения</>:'Алмазы за полезные действия'}</span></div>
    <div className="economy-window"><div><span>Дни с 2+ направлениями · 14 дней</span><strong>{Math.min(state.qualified_14,6)}/6</strong></div><div className="economy-window-segments" aria-hidden="true">{Array.from({length:6},(_,i)=><i key={i} data-done={i<state.qualified_14}/>)}</div></div>
  </div>
  <h3>Сегодня <em>в деле</em></h3><div className="economy-domains">{state.domains.map(d=><div key={d.code} className={d.done?'is-done':''}><span className={'economy-tick '+(d.done?'done':'')}><Icon name={d.done?'tick':domainIcons[d.code]??'star'} size={17}/></span><span>{titles[d.code]}</span><b>+{d.xp} XP</b></div>)}</div>
  {!state.domains.find(d=>d.code==='nutrition')?.done&&<button className="economy-secondary" disabled={busy} onClick={diary}>Завершить дневник питания</button>}
  {state.rest_pending_today&&<button className="economy-secondary" disabled={busy} onClick={()=>rest("complete-rest")}>Отметить запланированное восстановление</button>}
  {state.rest_completed_today&&<button className="economy-secondary" disabled={busy} onClick={()=>rest("undo-rest")}>Отменить отметку восстановления</button>}
  {state.rest_planned_tomorrow?<p className="economy-note">Завтра запланирован отдых.</p>:state.rest_can_plan&&<button className="economy-secondary" disabled={busy} onClick={()=>rest("plan-rest")}>Запланировать восстановление на завтра</button>}
  {error&&<p role="alert" className="economy-error">{error}</p>}
  <p className="economy-note">Не нужно тренироваться больше или есть меньше ради XP. Алмазы за ежедневные и долгосрочные цели подтверждаются через два дня.</p>
  {state.debt>0&&<p className="economy-note">После исправления записей {state.debt} алмазов будут погашены будущими наградами. Купленное остаётся.</p>}
  <button className="economy-cta" onClick={onShop}>Магазин оформления <span aria-hidden="true">→</span></button>
  </div>
 </section>
}
export function EconomyShop({state,onChanged,onBack}:{state:EconomyState;onChanged:(s:EconomyState)=>void;onBack:()=>void}){
 useBack(onBack);useEffect(()=>{window.scrollTo(0,0)},[])
 const [kind,setKind]=useState<'nick'|'theme'>('nick'),[busy,setBusy]=useState(false),[error,setError]=useState('')
 const receipts=useRef(new Map<string,string>())
 async function action(item:Item){
 setBusy(true);setError('')
 try{
  let next:EconomyState|null
  if(item.owned){next=await api('/api/economy/equip',postJson({code:item.code}))}
  else {let id=receipts.current.get(item.code);if(!id){id=crypto.randomUUID();receipts.current.set(item.code,id)}next=await api('/api/economy/purchase',postJson({code:item.code,request_id:id,price_version:state.price_version}))}
  if(next)onChanged(next)
 }catch{setError('Не удалось выполнить действие. Проверь баланс и попробуй снова.')}finally{setBusy(false)}
 }
 async function reset(){setBusy(true);try{const p=await api<EconomyState>('/api/economy/equip',postJson({code:null,kind}));if(p)onChanged(p)}catch{setError('Не удалось снять оформление')}finally{setBusy(false)}}
 return <section className="screen economy-shop"><button className="link" onClick={onBack}>‹ Профиль</button>
 <header className="economy-banner economy-shop-banner"><div className="economy-banner-copy"><small>NEXTLY / КОЛЛЕКЦИЯ</small><h1>Твой <em>стиль</em></h1><div className="economy-hero-number"><strong>{fmt(state.available)}</strong><span>Доступные алмазы</span></div><p>Оформление без влияния на прогресс</p></div><GemArt/></header>
 <div className="economy-shop-pending"><DiamondGem size={26}/><span>Ожидают подтверждения</span><strong>{fmt(state.pending)}</strong></div>
 <div className="economy-tabs"><button aria-pressed={kind==='nick'} onClick={()=>setKind('nick')}>Никнеймы</button><button aria-pressed={kind==='theme'} onClick={()=>setKind('theme')}>Темы</button></div>
 <div className="economy-catalog">{state.items.filter(x=>x.kind===kind).map(item=>{const active=item.code===(kind==='nick'?state.active_nick:state.active_theme);return <article key={item.code} className="economy-item"><div className={`economy-swatch swatch-${item.code}`}>{kind==='nick'?<b className={`name-style style-${item.code}`}>NEXTLY</b>:<Icon name="sparkles" size={30}/>}</div><h3>{item.title}</h3><button aria-label={!item.owned?`Купить ${item.title} за ${item.price} алмазов`:undefined} disabled={busy||active||(!item.owned&&state.available<item.price)} onClick={()=>action(item)}>{active?'Выбрано':item.owned?'Применить':<><DiamondGem size={22}/><strong>{fmt(item.price)}</strong></>}</button></article>})}</div>
 <button className="economy-secondary" disabled={busy} onClick={reset}>Снять оформление</button>{error&&<p className="economy-error" role="alert">{error}</p>}
 </section>
}
