import {calendarWindow,rangeLabel,summarizeNutrition,sliceStats,type Bucket,type Period} from './progressCalendar'
import type {Stats} from './stats'
import {Icon} from './icons'
const winCrossYear=(win:ReturnType<typeof calendarWindow>)=>win.start.slice(0,4)!==win.end.slice(0,4)
const fmt=(n:number,d=0)=>n.toLocaleString('ru-RU',{maximumFractionDigits:d})
export default function PeriodCalendar({period,window,stats,part,selected,onSelect,onRecap}:{period:Period;window:ReturnType<typeof calendarWindow>;stats:Stats|null;part:'food'|'body'|'training'|'habits';selected:Bucket|null;onSelect:(b:Bucket|null)=>void;onRecap?:()=>void}){
 const active=selected??{start:window.start,end:window.end}
 return <section className="card progress-calendar" aria-label="Календарь прогресса">
   <div className="card-head"><h2>{window.title}</h2><button className="period-all" aria-pressed={!selected} onClick={()=>onSelect(null)}>Весь период</button></div>
   <div className="progress-calendar-range"><Icon name="clock" size={15}/><span>{rangeLabel(active.start,active.end)}{period>=90&&` · ${active.start.slice(0,4)}${active.end.slice(0,4)!==active.start.slice(0,4)?`–${active.end.slice(0,4)}`:''}`}</span>{active.end>window.today&&<span className="sub">данные по сегодня</span>}</div>
   <div className={`period-grid period-grid-${period} bucket-count-${window.buckets.length}`} role="group" aria-label={period===7?'Дни недели':period===30?'Недели месяца':'Месяцы'}>
     {window.buckets.map(b=>{
       const portion=stats?sliceStats(stats,b.start,b.end):null
       const summary=portion?summarizeNutrition(portion.days,portion.goal?.calories):null
       const value=part==='food'?(summary?.percent!=null?`${summary.percent}%`:summary?.averageKcal!=null?fmt(summary.averageKcal):'—'):part==='training'?(summary?String(summary.workouts):'—'):part==='body'?(portion?.weight.length?fmt(portion.weight.at(-1)!.kg,1):'—'):null
       const ring=part==='food'&&summary?.percent!=null?Math.min(100,Math.max(0,summary.percent)):null
       return <button key={b.start} type="button" disabled={b.future} aria-label={b.title} aria-pressed={selected?.start===b.start} className={`period-cell${b.start<=window.today&&b.end>=window.today?' is-current':''}`} onClick={()=>onSelect(selected?.start===b.start?null:b)}>
         {period===7&&part==='food'&&<span className="period-ring" aria-hidden="true" style={{background:`conic-gradient(var(--accent) ${ring??0}%,var(--ring-track) 0)`}}><i/></span>}
         <b>{b.label}</b>{period===30&&<small>{Number(b.start.slice(-2))}–{Number(b.end.slice(-2))}</small>}{period>=90&&winCrossYear(window)&&<small>{b.start.slice(0,4)}</small>}
         {value!==null&&<span className="period-value">{b.future?'—':value}</span>}
       </button>
     })}
   </div>
   {part==='food'&&<p className="sub period-caption">{stats&&!stats.goal?'Средние ккал за дни с записями':'% от нормы за дни с записями'} · без записей —</p>}
   {selected&&<p className="period-selected" role="status">{selected.title} · итоги ниже</p>}
   {!selected&&period===7&&part==='food'&&onRecap&&<button className="link period-recap" onClick={onRecap}>История последних 7 дней ›</button>}
 </section>
}
