import {useEffect,useRef,useState,type ReactNode} from 'react'
import {api,postJson} from './telegram'
import {useBack} from './back'
import {Icon,type IconName} from './icons'
import DiamondGem from './DiamondGem'
import './economy.css'

type Item={code:string;title:string;kind:'nick'|'theme';price:number;owned:boolean}
export type EconomyState={enabled:true;xp:number;level:number;level_xp:number;level_xp_needed:number;available:number;pending:number;debt:number;today_xp:number;domains:{code:string;xp:number;done:boolean}[];items:Item[];active_nick:string|null;active_theme:string|null;price_version:string;qualified_14:number;timezone:string;rest_can_plan:boolean;rest_planned_tomorrow:boolean;rest_pending_today:boolean;rest_completed_today:boolean}
const titles:Record<string,string>={movement:'Тренировка или плановый отдых',nutrition:'Записать питание',water:'Выпить свою норму воды',habits:'Выполнить привычки',sleep:'Отметить сон и состояние'}
export async function activateEconomy():Promise<EconomyState|null>{
 try{return await api<EconomyState>('/api/economy/activate',{method:'POST'})}catch{return null}
}
const domainIcons:Record<string,IconName>={movement:'dumbbell',nutrition:'utensils',water:'drop',habits:'check',sleep:'moon'}
const fmt=(n:number)=>n.toLocaleString('ru-RU')
function Meter({value,max,label}:{value:number;max:number;label:string}){
 const safeMax=Math.max(1,max),safeValue=Math.max(0,Math.min(safeMax,value))
 return <div className="economy-meter" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={safeMax} aria-valuenow={safeValue}><i style={{width:safeValue/safeMax*100+'%'}}/></div>
}
function GemBalance({amount}:{amount:number}){
 return <div className="economy-hero-number" role="img" aria-label={`Доступно ${fmt(amount)} алмазов`}><strong>{fmt(amount)}</strong><DiamondGem size={86}/></div>
}
export function EconomyPanel({state,onChanged,onShop,navigation}:{state:EconomyState;onChanged:(s:EconomyState)=>void;onShop:()=>void;navigation?:ReactNode}){
 const [busy,setBusy]=useState(false),[error,setError]=useState('')
 async function diary(){setBusy(true);setError('');try{const p=await api<EconomyState>('/api/economy/complete-diary',{method:'POST'});if(p)onChanged(p)}catch{setError('Сначала добавь еду в дневник за сегодня.')}finally{setBusy(false)}}
 async function rest(path:'plan-rest'|'complete-rest'|'undo-rest'){setBusy(true);setError('');try{const p=await api<EconomyState>('/api/economy/'+path,{method:'POST'});if(p)onChanged(p)}catch{setError('Не удалось сохранить день восстановления. Проверь график тренировок.')}finally{setBusy(false)}}
 return <section className="economy-panel">
  <header className="economy-banner economy-wallet-banner">
    <div className="economy-banner-copy"><small>NEXTLY / ТВОИ НАГРАДЫ</small><h2>Каждый день <em>сильнее</em></h2>
      <div className="economy-wallet-balance"><div className="economy-wallet-value"><span>Доступные алмазы</span><GemBalance amount={state.available}/></div></div>
      <div className="economy-poster-meta"><span><strong>{fmt(state.level)}</strong><small>уровень</small></span><span><strong>{fmt(state.xp)}</strong><small>XP всего</small></span></div>
    </div>
    {state.pending>0&&<div className="economy-wallet-pending"><strong>+{fmt(state.pending)}</strong><span>Алмазы ожидают<br/><small>Доступны через 2 дня после начисления</small></span></div>}
  </header>
  <div className="economy-hub-actions" aria-label="Награды и возможности">
    {navigation}
    <button type="button" className="economy-hub-action economy-shop-action" aria-label="Магазин оформления" onClick={onShop}><span className="economy-action-icon"><Icon name="sparkles" size={26}/></span><span className="economy-action-copy"><strong>Магазин оформления</strong><small>Никнеймы и темы</small></span><span className="economy-action-arrow" aria-hidden="true">→</span></button>
  </div>
  <div className="economy-panel-body">
  <section className="economy-editorial-section economy-level-progress"><h3>Твой <em>уровень</em></h3><div className="economy-level-caption"><span>До следующего уровня</span><b>{fmt(state.level_xp)} / {fmt(state.level_xp_needed)} XP</b></div><Meter label="XP до следующего уровня" value={state.level_xp} max={state.level_xp_needed}/></section>
  <section className="economy-editorial-section economy-today"><h3>Опыт <em>сегодня</em></h3><div className="economy-stat-head"><div><span className="economy-number">{fmt(state.today_xp)}<i>/ 80 XP</i></span></div><span className="economy-domains-count">{state.domains.filter(d=>d.done).length} из {state.domains.length}<small>дел выполнено</small></span></div><Meter label="Дневной прогресс" value={state.today_xp} max={80}/></section>
  <section className="economy-editorial-section economy-window"><h3>Активные <em>дни</em></h3><div className="economy-window-head"><span>Цель на 14 дней</span><strong>{fmt(state.qualified_14)} <small>/ 6</small></strong></div><div className="economy-window-segments" aria-hidden="true">{Array.from({length:6},(_,i)=><i key={i} data-done={i<state.qualified_14}/>)}</div><p>2 разных полезных дела за день. Бонусы за 3 и 6 таких дней.</p></section>
  <section className="economy-editorial-section economy-daily-actions"><h3>Сегодня <em>в деле</em></h3><div className="economy-domains">{state.domains.map(d=><div key={d.code} className={d.done?'is-done':''}><span className={'economy-tick '+(d.done?'done':'')}><Icon name={d.done?'tick':domainIcons[d.code]??'star'} size={19}/></span><span>{titles[d.code]??d.code}</span><b>{d.done?'✓ ':''}+{d.xp} XP</b></div>)}</div>
  {!state.domains.find(d=>d.code==='nutrition')?.done&&<button className="economy-secondary" disabled={busy} onClick={diary}>Завершить дневник питания</button>}
  {state.rest_pending_today&&<button className="economy-secondary" disabled={busy} onClick={()=>rest("complete-rest")}>Отметить запланированное восстановление</button>}
  {state.rest_completed_today&&<button className="economy-secondary" disabled={busy} onClick={()=>rest("undo-rest")}>Отменить отметку восстановления</button>}
  {state.rest_planned_tomorrow?<p className="economy-note">Завтра запланирован отдых.</p>:state.rest_can_plan&&<button className="economy-secondary" disabled={busy} onClick={()=>rest("plan-rest")}>Запланировать восстановление на завтра</button>}
  {error&&<p role="alert" className="economy-error">{error}</p>}
  <p className="economy-note">Не нужно тренироваться больше или есть меньше ради XP. Алмазы становятся доступны через 2 дня после начисления.</p>
  {state.debt>0&&<p className="economy-note">После исправления записей {state.debt} алмазов будут погашены будущими наградами. Купленное остаётся.</p>}
  </section>
  </div>
 </section>
}
export function EconomyShop({state,onChanged,onBack,backLabel='Профиль'}:{state:EconomyState;onChanged:(s:EconomyState)=>void;onBack:()=>void;backLabel?:string}){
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
 return <section className="screen economy-shop"><button className="link" onClick={onBack}>‹ {backLabel}</button>
 <header className="economy-banner economy-shop-banner"><div className="economy-banner-copy"><small>NEXTLY / КОЛЛЕКЦИЯ</small><h1>Твой <em>стиль</em></h1><div className="economy-banner-footer"><GemBalance amount={state.available}/><p>Доступные алмазы<br/>Оформление без влияния на прогресс</p></div></div></header>
 <div className="economy-shop-pending"><DiamondGem size={26}/><span>Доступны через 2 дня после начисления</span><strong>{fmt(state.pending)}</strong></div>
 <div className="economy-tabs"><button aria-pressed={kind==='nick'} onClick={()=>setKind('nick')}>Никнеймы</button><button aria-pressed={kind==='theme'} onClick={()=>setKind('theme')}>Темы</button></div>
 <div className="economy-catalog">{state.items.filter(x=>x.kind===kind).map(item=>{const active=item.code===(kind==='nick'?state.active_nick:state.active_theme);return <article key={item.code} className="economy-item"><div className={`economy-swatch swatch-${item.code}`}>{kind==='nick'?<b className={`name-style style-${item.code}`}>NEXTLY</b>:<Icon name="sparkles" size={30}/>}</div><h3>{item.title}</h3><button aria-label={!item.owned?`Купить ${item.title} за ${item.price} алмазов`:undefined} disabled={busy||active||(!item.owned&&state.available<item.price)} onClick={()=>action(item)}>{active?'Выбрано':item.owned?'Применить':<><DiamondGem size={22}/><strong>{fmt(item.price)}</strong></>}</button></article>})}</div>
 <button className="economy-secondary" disabled={busy} onClick={reset}>Снять оформление</button>{error&&<p className="economy-error" role="alert">{error}</p>}
 </section>
}
