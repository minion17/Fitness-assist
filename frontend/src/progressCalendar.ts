import type {Day, Stats} from './stats'
export type Period = 7 | 30 | 90 | 365
export type Bucket = {start:string; end:string; label:string; title:string; future:boolean}
export const PERIODS = [[7,'Неделя'],[30,'Месяц'],[90,'3 месяца'],[365,'Год']] as const
const DAY=86400000
const iso=(n:number)=>new Date(n).toISOString().slice(0,10)
const utc=(y:number,m:number,d:number)=>Date.UTC(y,m,d)
const parse=(d:string)=>Date.parse(d+'T00:00:00Z')
const ru=(n:number,options:Intl.DateTimeFormatOptions)=>new Date(n).toLocaleDateString('ru-RU',{...options,timeZone:'UTC'})
const cap=(s:string)=>s.charAt(0).toUpperCase()+s.slice(1)
export const rangeLabel=(start:string,end:string)=> start===end?ru(parse(start),{day:'numeric',month:'long'}):`${ru(parse(start),{day:'numeric',month:'short'})} – ${ru(parse(end),{day:'numeric',month:'short'})}`
export function calendarWindow(period:Period,now=new Date()) {
 const y=now.getFullYear(), m=now.getMonth(), today=utc(y,m,now.getDate())
 const monday=today-((new Date(today).getUTCDay()+6)%7)*DAY
 const count=period===90?3:period===365?12:1
 const start=period===7?monday:utc(y,m-count+1,1)
 const end=period===7?monday+6*DAY:utc(y,m+1,1)-DAY
 const buckets:Bucket[]=[]
 function add(a:number,b:number,label:string,title:string){buckets.push({start:iso(a),end:iso(b),label,title,future:a>today})}
 if(period===7) for(let i=0;i<7;i++){const d=start+i*DAY;add(d,d,['Пн','Вт','Ср','Чт','Пт','Сб','Вс'][i],cap(ru(d,{weekday:'long',day:'numeric',month:'long'})))}
 else if(period===30){for(let a=start,i=1;a<=end;i++){const b=Math.min(a+((7-new Date(a).getUTCDay())%7)*DAY,end); // calendar Sunday (Sunday itself closes a partial week)
   add(a,b,`${i} нед.`,`${i}-я неделя: ${rangeLabel(iso(a),iso(b))}`);a=b+DAY}}
 else for(let i=0;i<count;i++){const a=utc(y,m-count+1+i,1),b=utc(y,m-count+2+i,1)-DAY;add(a,b,cap(ru(a,{month:'short'}).replace('.','')),cap(ru(a,{month:'long',year:'numeric'})))}
 const title=period===7?'Неделя':period===30?cap(ru(today,{month:'long',year:'numeric'})):period===90?'3 месяца':'Год'
 return {start:iso(start),end:iso(end),today:iso(today),elapsedEnd:iso(Math.min(today,end)),title,buckets,requestDays:Math.max(7,Math.round((today-start)/DAY)+1)}
}
export const hasFood=(d:Day)=>d.food_logged??d.kcal>0
export function summarizeNutrition(days:Day[],fallbackGoal=0){
 const logged=days.filter(hasFood), target=(d:Day)=>d.goal??fallbackGoal, goals=logged.filter(d=>target(d)>0)
 const total=logged.reduce((n,d)=>n+d.kcal,0), sumGoal=goals.reduce((n,d)=>n+target(d),0), water=days.filter(d=>d.water_ml>0)
 return {logged:logged.length,averageKcal:logged.length?total/logged.length:null,percent:logged.length&&goals.length===logged.length&&sumGoal>0?Math.round(total/sumGoal*100):null,inNorm:goals.filter(d=>Math.abs(d.kcal-target(d))<=target(d)*.1).length,waterAverage:water.length?water.reduce((n,d)=>n+d.water_ml,0)/water.length:null,workouts:days.reduce((n,d)=>n+d.workouts,0)}
}
export function sliceStats(s:Stats,start:string,end:string):Stats {
 const inRange=(p:{date:string})=>p.date>=start&&p.date<=end
 return {...s,days:s.days.filter(inRange),weight:s.weight.filter(inRange),exercises:s.exercises.map(e=>({...e,points:e.points.filter(inRange)})).filter(e=>e.points.length)}
}
