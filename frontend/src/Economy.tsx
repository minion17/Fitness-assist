import {useEffect,useRef,useState} from 'react'
import {api,postJson} from './telegram'
import {useBack} from './back'
import {Icon} from './icons'
import './economy.css'

type Item={code:string;title:string;kind:'nick'|'theme';price:number;owned:boolean}
export type EconomyState={enabled:true;xp:number;level:number;level_xp:number;level_xp_needed:number;available:number;pending:number;debt:number;today_xp:number;domains:{code:string;xp:number;done:boolean}[];items:Item[];active_nick:string|null;active_theme:string|null;price_version:string;qualified_14:number;timezone:string;rest_can_plan:boolean;rest_planned_tomorrow:boolean;rest_pending_today:boolean;rest_completed_today:boolean}
const titles:Record<string,string>={movement:'Движение / восстановление',nutrition:'Дневник питания',water:'Вода',habits:'Привычки',sleep:'Самочувствие и сон'}
export async function activateEconomy():Promise<EconomyState|null>{
 try{return await api<EconomyState>('/api/economy/activate',{method:'POST'})}catch{return null}
}
function Gem(){return <svg aria-hidden="true" viewBox="0 0 32 32" width="32" height="32"><path d="M3 11 9 4h14l6 7-13 17Z" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"/><path d="M3 11h26M9 4l4 7 3 17 3-17 4-7" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round"/></svg>}
export function EconomyPanel({state,onChanged,onShop,compact=false}:{state:EconomyState;onChanged:(s:EconomyState)=>void;onShop:()=>void;compact?:boolean}){
 const [busy,setBusy]=useState(false),[error,setError]=useState('')
 async function diary(){setBusy(true);setError('');try{const p=await api<EconomyState>('/api/economy/complete-diary',{method:'POST'});if(p)onChanged(p)}catch{setError('Сначала добавь еду в дневник за сегодня.')}finally{setBusy(false)}}
 async function rest(path:'plan-rest'|'complete-rest'|'undo-rest'){setBusy(true);setError('');try{const p=await api<EconomyState>('/api/economy/'+path,{method:'POST'});if(p)onChanged(p)}catch{setError('Не удалось сохранить день восстановления. Проверь график тренировок.')}finally{setBusy(false)}}
 if(compact)return <button type="button" className="economy-compact" aria-label="Открыть прогресс и оформление" onClick={onShop}>
   <div className="economy-compact-level"><div><b>Уровень {state.level}</b><span>{state.level_xp.toLocaleString('ru-RU')} / {state.level_xp_needed.toLocaleString('ru-RU')} XP</span></div>
   <div className="economy-meter" aria-label="XP до следующего уровня"><i style={{width:Math.max(0,Math.min(100,state.level_xp/Math.max(1,state.level_xp_needed)*100))+'%'}}/></div>
   <small>{state.today_xp}/80 XP сегодня</small></div>
   <div className="economy-compact-gems"><Gem/><strong>{state.available.toLocaleString('ru-RU')}</strong><span>Алмазы</span></div>
 </button>
 return <section className="economy-panel">
  <header className="economy-banner"><div><small>NEXTLY / ТВОЙ ПРОГРЕСС</small><h2>Каждый день <em>сильнее</em></h2><p>Уровень {state.level} · {state.xp.toLocaleString('ru-RU')} XP</p></div><div className="economy-gem"><Gem/></div></header>
  <div className="economy-balance"><div><span className="economy-number">{state.available}</span> <Gem/><small>Алмазы</small></div><div><span className="economy-number">{state.today_xp}<i>/80</i></span><small>XP сегодня</small></div></div>
  <div className="economy-meter" aria-label="Дневной прогресс"><i style={{width:state.today_xp/80*100+'%'}}/></div>
  <div className="economy-pending"><span>{state.pending>0?`+ ${state.pending} алмазов ожидают подтверждения`:'Алмазы за полезные действия'}</span><span>{Math.min(state.qualified_14,6)}/6 · 14 дней</span></div>
  {!compact&&<><h3>Твой <em>ритм</em></h3><div className="economy-domains">{state.domains.map(d=><div key={d.code}><span className={'economy-tick '+(d.done?'done':'')}>{d.done?'✓':'·'}</span><span>{titles[d.code]}</span><b>+{d.xp} XP</b></div>)}</div>
  {!state.domains.find(d=>d.code==='nutrition')?.done&&<button className="economy-secondary" disabled={busy} onClick={diary}>Завершить дневник питания</button>}
  {state.rest_pending_today&&<button className="economy-secondary" disabled={busy} onClick={()=>rest("complete-rest")}>Отметить запланированное восстановление</button>}
  {state.rest_completed_today&&<button className="economy-secondary" disabled={busy} onClick={()=>rest("undo-rest")}>Отменить отметку восстановления</button>}
  {state.rest_planned_tomorrow?<p className="economy-note">Завтра запланирован отдых.</p>:state.rest_can_plan&&<button className="economy-secondary" disabled={busy} onClick={()=>rest("plan-rest")}>Запланировать восстановление на завтра</button>}
  {error&&<p role="alert" className="economy-error">{error}</p>}
  <p className="economy-note">Не нужно тренироваться больше или есть меньше ради XP. Алмазы за ежедневные и долгосрочные цели подтверждаются через два дня.</p></>}
  {state.debt>0&&<p className="economy-note">После исправления записей {state.debt} алмазов будут погашены будущими наградами. Купленное остаётся.</p>}
  <button className="economy-cta" onClick={onShop}>Магазин оформления <span>→</span></button>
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
 <header className="economy-banner"><div><small>NEXTLY / КОЛЛЕКЦИЯ</small><h1>Твой <em>стиль</em></h1><p>Только оформление. Не влияет на прогресс.</p></div><div className="economy-gem"><Gem/></div></header>
 <div className="economy-balance"><div><span className="economy-number">{state.available}</span> <Gem/><small>Доступные алмазы</small></div><div><span className="economy-number">{state.pending}</span><small>Ожидают</small></div></div>
 <div className="economy-tabs"><button aria-pressed={kind==='nick'} onClick={()=>setKind('nick')}>Никнеймы</button><button aria-pressed={kind==='theme'} onClick={()=>setKind('theme')}>Темы</button></div>
 <div className="economy-catalog">{state.items.filter(x=>x.kind===kind).map(item=>{const active=item.code===(kind==='nick'?state.active_nick:state.active_theme);return <article key={item.code} className="economy-item"><div className={`economy-swatch swatch-${item.code}`}>{kind==='nick'?<b className={`name-style style-${item.code}`}>NEXTLY</b>:<Icon name="sparkles" size={30}/>}</div><h3>{item.title}</h3><button disabled={busy||active||(!item.owned&&state.available<item.price)} onClick={()=>action(item)}>{active?'Выбрано':item.owned?'Применить':`◈ ${item.price}`}</button></article>})}</div>
 <button className="economy-secondary" disabled={busy} onClick={reset}>Снять оформление</button>{error&&<p className="economy-error" role="alert">{error}</p>}
 </section>
}
