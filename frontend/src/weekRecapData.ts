import type { WeekDay } from './Home'

const round = (x:number) => Math.sign(x)*Math.round((Math.abs(x) + 1e-9) * 10) / 10
export const fmt = (n:number|null, places=1) => n === null ? '—' : n.toLocaleString('ru-RU',{maximumFractionDigits:places})
export const weekDay = (iso:string) => new Date(iso+'T12:00').toLocaleDateString('ru-RU',{weekday:'short'})
/** Date range in the same format as the exported poster. */
export function period(start:string,end:string):string {
  const a=new Date(start+'T12:00'), b=new Date(end+'T12:00')
  const month=(d:Date)=>d.toLocaleDateString('ru-RU',{month:'short'}).replace('.','')
  return a.getFullYear()===b.getFullYear()&&a.getMonth()===b.getMonth() ? `${a.getDate()}–${b.getDate()} ${month(b)} ${b.getFullYear()}`
    : `${a.getDate()} ${month(a)} — ${b.getDate()} ${month(b)} ${b.getFullYear()}`
}

export function summarizeWeek(days:WeekDay[],goal:number|null,streak:number,weightDelta:number|null) {
  const rows=days.map(d=>({...d, target:d.goal??goal}))
  const logged=rows.filter(d=>d.kcal>0)
  const target=logged.filter(d=>d.target!==null&&d.target>0)
  const good=target.filter(d=>Math.abs(d.kcal-d.target!)<=d.target!*.1)
  const best=good.reduce<(typeof rows)[number]|null>((a,d)=>!a||Math.abs(d.kcal-d.target!)/d.target!<Math.abs(a.kcal-a.target!)/a.target!?d:a,null)
  const water=rows.filter(d=>d.water_ml>0)
  return {norm:target.length?good.length:null, foodDays:logged.length, workouts:rows.reduce((n,d)=>n+d.workouts,0),streak,
    activeDays:rows.filter(d=>d.kcal>0||d.water_ml>0||d.workouts>0).length,
    avgKcal:logged.length?Math.round(logged.reduce((n,d)=>n+d.kcal,0)/logged.length):null, targets:rows.map(d=>d.target??0),
    strikeDays:rows.filter(d=>d.strike??(d.kcal>0||d.water_ml>0||d.workouts>0||(d.habits??0)>0)).length,
    water:water.length?round(water.reduce((n,d)=>n+d.water_ml,0)/water.length/1000):null, waterDays:water.length, weightDelta,
    best, statuses:rows.map(d=>good.includes(d)?'norm':logged.includes(d)?'logged':'empty')}
}

export function weightChange(measurements:{measured_on:string;weight_kg:number|null}[], start:string,end:string) {
  const w=measurements.filter(m=>m.weight_kg!==null&&m.measured_on>=start&&m.measured_on<=end)
    .sort((a,b)=>a.measured_on.localeCompare(b.measured_on))
  return w.length>1?round(w.at(-1)!.weight_kg!-w[0].weight_kg!):null
}

// One shared timeline for the UI and exported story: staggered, no overshoot.
export const WEEK_COUNT_END_MS = 2640
export function countWeekMetric(value:number|null,elapsed:number,index:number,places=1,signed=false) {
  if(value===null) return '—'
  const progress=Math.min(1,Math.max(0,(elapsed-(950+index*180))/1150))
  const factor=10**places
  const n=Math.sign(value)*Math.round(Math.abs(value)*(1-(1-progress)**3)*factor)/factor
  const result=progress===1?value:n
  return (signed&&result>0?'+':'')+fmt(result===0?0:result,places)
}
