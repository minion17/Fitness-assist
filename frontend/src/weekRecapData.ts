import type { WeekDay } from './Home'

const round = (x:number) => Math.sign(x)*Math.round((Math.abs(x) + 1e-9) * 10) / 10
export const fmt = (n:number|null, places=1) => n === null ? '—' : n.toLocaleString('ru-RU',{maximumFractionDigits:places})
export const weekDay = (iso:string) => new Date(iso+'T12:00').toLocaleDateString('ru-RU',{weekday:'short'})
/** The big and the small part of the dates, as on the exported poster: «21–27», «ДЕК 2026». */
export function period(start:string,end:string):[string,string] {
  const a=new Date(start+'T12:00'), b=new Date(end+'T12:00')
  const day=(d:Date)=>`${d.getDate()}.${String(d.getMonth()+1).padStart(2,'0')}`
  const month=['янв','фев','мар','апр','май','июн','июл','авг','сен','окт','ноя','дек'][b.getMonth()]
  return a.getMonth()===b.getMonth()?[`${a.getDate()}–${b.getDate()}`,`${month} ${b.getFullYear()}`]:[`${day(a)}–${day(b)}`,String(b.getFullYear())]
}

export function summarizeWeek(days:WeekDay[],goal:number|null,streak:number,weightDelta:number|null) {
  const rows=days.map(d=>({...d, target:d.goal??goal}))
  const logged=rows.filter(d=>d.kcal>0)
  const target=logged.filter(d=>d.target!==null&&d.target>0)
  const good=target.filter(d=>Math.abs(d.kcal-d.target!)<=d.target!*.1)
  const best=good.reduce<(typeof rows)[number]|null>((a,d)=>!a||Math.abs(d.kcal-d.target!)/d.target!<Math.abs(a.kcal-a.target!)/a.target!?d:a,null)
  const water=rows.filter(d=>d.water_ml>0)
  return {norm:target.length?good.length:null, foodDays:logged.length, activeDays:rows.filter(d=>d.kcal>0||d.water_ml>0||d.workouts>0).length,
    avgKcal:logged.length?Math.round(logged.reduce((n,d)=>n+d.kcal,0)/logged.length):null, targets:rows.map(d=>d.target??0),
    workouts:rows.reduce((n,d)=>n+d.workouts,0),streak,
    water:water.length?round(water.reduce((n,d)=>n+d.water_ml,0)/water.length/1000):null, waterDays:water.length, weightDelta,
    best, statuses:rows.map(d=>good.includes(d)?'norm':logged.includes(d)?'logged':'empty')}
}

export function weightChange(measurements:{measured_on:string;weight_kg:number|null}[], start:string,end:string) {
  const w=measurements.filter(m=>m.weight_kg!==null&&m.measured_on>=start&&m.measured_on<=end)
    .sort((a,b)=>a.measured_on.localeCompare(b.measured_on))
  return w.length>1?round(w.at(-1)!.weight_kg!-w[0].weight_kg!):null
}
