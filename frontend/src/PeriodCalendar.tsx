import {calendarWindow,summarizeNutrition,sliceStats,type Bucket,type Period} from './progressCalendar'
import type {Stats} from './stats'
import {MiniRing} from './Week'
const winCrossYear=(win:ReturnType<typeof calendarWindow>)=>win.start.slice(0,4)!==win.end.slice(0,4)
const fmt=(n:number,d=0)=>n.toLocaleString('ru-RU',{maximumFractionDigits:d})
export default function PeriodCalendar({period,window,stats,part,selected,onSelect,onRecap}:{period:Period;window:ReturnType<typeof calendarWindow>;stats:Stats|null;part:'food'|'body'|'training'|'habits';selected:Bucket|null;onSelect:(b:Bucket|null)=>void;onRecap?:()=>void}){
 const overall=stats?summarizeNutrition(stats.days,stats.goal?.calories):null
 const note=part==='food'&&overall?.logged?`${overall.inNorm} из ${overall.logged} дней в норме`:part==='food'?'пока без записей':''
 return <section className="card week-card progress-calendar" aria-label="Календарь прогресса">
   <div className="card-head"><h2>{window.title}</h2>{selected?<button className="link period-all" aria-pressed={false} onClick={()=>onSelect(null)}>Весь период</button>:<span className="sub">{note}</span>}</div>
   <div className={`week period-grid period-grid-${period} bucket-count-${window.buckets.length}`} role="group" aria-label={period===7?'Дни недели':period===30?'Недели месяца':'Месяцы'}>
     {window.buckets.map(b=>{
       const portion=stats?sliceStats(stats,b.start,b.end):null
       const summary=portion?summarizeNutrition(portion.days,portion.goal?.calories):null
       const value=part==='food'?(summary?.percent!=null?`${summary.percent}%`:summary?.averageKcal!=null?fmt(summary.averageKcal):'—'):part==='training'?(summary?String(summary.workouts):'—'):part==='body'?(portion?.weight.length?fmt(portion.weight.at(-1)!.kg,1):'—'):null
       const ring=part==='food'&&summary?.percent!=null?Math.min(100,Math.max(0,summary.percent))/100:0
       const today=b.start<=window.today&&b.end>=window.today
       return <button key={b.start} type="button" disabled={b.future} aria-label={b.title} aria-pressed={selected?.start===b.start} className={`week-day period-cell${today?' today':''}${selected?.start===b.start?' picked':''}`} onClick={()=>onSelect(selected?.start===b.start?null:b)}>
         {part==='food'&&<MiniRing frac={b.future?0:ring} today={today}/>}
         <span>{b.label}{period>=90&&winCrossYear(window)&&` ${b.start.slice(2,4)}`}</span>
         {value!==null&&<span className="week-kcal">{b.future?'—':value}</span>}
       </button>
     })}
   </div>
   {selected&&<p className="week-detail" role="status">{selected.title} · итоги ниже</p>}
   {!selected&&period===7&&part==='food'&&onRecap&&<button className="link period-recap" onClick={onRecap}>История последних 7 дней ›</button>}
 </section>
}
