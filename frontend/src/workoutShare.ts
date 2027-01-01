import { plural } from './plural'

export type WorkoutResult = {
  title: string; completedAt: string; minutes: number | null; manualTime?:boolean; sets: number; plannedSets: number | null; tonnage: number; xp: number
  note?: string | null; tip?: string | null
  exercises: { name: string; sets: number; plannedSets: number; reps: number; seconds: number; maxWeight: number }[]
}
const fmt = (n: number) => n.toLocaleString('ru-RU', { maximumFractionDigits: 1 })
export function workoutMetrics(result: WorkoutResult) {
  const reps = result.exercises.reduce((n, e) => n + e.reps, 0)
  const seconds = result.exercises.reduce((n, e) => n + e.seconds, 0)
  return [
    { value: result.minutes===null?'—':result.minutes===0?'<1':fmt(result.minutes), label: result.minutes===null?'время неизвестно':result.manualTime?'мин (вручную)':'мин' },
    { value: fmt(result.sets), label: plural(result.sets, 'подход', 'подхода', 'подходов') },
    result.tonnage > 0 ? { value: fmt(result.tonnage), label: 'кг объёма' }
      : reps > 0 ? { value: fmt(reps), label: plural(reps, 'повтор', 'повтора', 'повторов') }
        : { value: fmt(seconds), label: 'сек работы' },
  ]
}
export function workoutPosterDate(completedAt:string):string {
  const d=new Date(completedAt)
  return [d.getDate(),d.getMonth()+1,d.getFullYear()%100].map(n=>String(n).padStart(2,'0')).join('.')
}
/** Display the actual workout, not the database's concatenated day/program name. */
export function workoutPresentationTitle(title: string): {day:string|null;name:string} {
  const match=title.match(/^(День\s+\d+)\s*:\s*(.+)$/iu)
  if(!match)return {day:null,name:title}
  const day=match[1]
  const known=match[2].match(/^(?:Push|Pull|Legs)\s*\(([^()]+)\)(?:\s*·.*)?$/i)
  const name=known?known[1].replace(/,\s*([А-ЯЁ])/gu,(_,letter:string)=>', '+letter.toLowerCase()):match[2]
  return {day,name}
}
export function workoutCompletion(result: WorkoutResult) {
  const planned = result.plannedSets != null && result.plannedSets > 0 ? result.plannedSets : null
  return { planned, percent: planned!==null ? Math.max(0,Math.min(100,result.sets/planned*100)) : null,
    readable: `Выполнено ${result.sets}${planned===null?'':` из ${planned}`} подходов` }
}
export function workoutCaption(result: WorkoutResult) {
  const progress=workoutCompletion(result)
  return `Тренировка завершена · ${result.title}\n${workoutMetrics(result).map(m => `${m.value} ${m.label}`).join(' · ')}\n${progress.readable}${result.xp > 0 ? ` · +${result.xp} XP` : ''}\nNEXTLY`
}

/** Local, themed portrait poster. Same key figures as the page, no public link. */
export async function createWorkoutCard(result: WorkoutResult, mascotSrc: string, skinId='original'): Promise<File> {
  await document.fonts?.ready
  const load = async (src: string) => { const image = new Image(); image.src = src; await image.decode(); return image }
  const skin=['original','lime','black'].includes(skinId)?skinId:'original'
  const [mascot, background] = await Promise.all([load(mascotSrc), load(`/images/week-posters/${skin}.webp`).catch(() => null)])
  const canvas = document.createElement('canvas'), W=1080, H=1350
  canvas.width = W; canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Не удалось создать карточку')
  const root=document.documentElement, style=getComputedStyle(root)
  const light=root.dataset.theme==='light'
  const text=style.getPropertyValue('--text').trim()||(light?'#252934':'#f4f4f8'),
    muted=style.getPropertyValue('--muted').trim()||(light?'#626a78':'#b7bac8'),
    accent=style.getPropertyValue('--accent-text').trim()||'#ff8a5b',
    bg=light?'#e1e5eb':style.getPropertyValue('--bg').trim()||'#101119'
  ctx.fillStyle=bg;ctx.fillRect(0,0,W,H)
  if(background){
    const scale=Math.max(W/background.width,H/background.height)
    ctx.save();ctx.globalAlpha=light ? .58 : .8
    ctx.drawImage(background,(W-background.width*scale)/2,(H-background.height*scale)/2,background.width*scale,background.height*scale);ctx.restore()
  }
  const bgHex=light?'#e1e5eb':root.dataset.theme==='green'?'#0e1510':'#101119'
  const shade=ctx.createLinearGradient(0,0,W,0)
  shade.addColorStop(0,bgHex);shade.addColorStop(.55,bgHex+'70');shade.addColorStop(1,bgHex+'18')
  ctx.fillStyle=shade;ctx.fillRect(0,0,W,H)
  const floor=ctx.createLinearGradient(0,400,0,H)
  floor.addColorStop(0,bgHex+'00');floor.addColorStop(.55,bgHex+'b8');floor.addColorStop(1,bgHex)
  ctx.fillStyle=floor;ctx.fillRect(0,0,W,H)
  ctx.save();ctx.globalAlpha=.12;ctx.strokeStyle=accent;ctx.lineWidth=2
  for(const r of [235,310,385]){ctx.beginPath();ctx.arc(925,275,r,0,Math.PI*2);ctx.stroke()}
  ctx.restore()
  const write=(content:string,x:number,y:number,size:number,ink=text,weight=500)=>{
    ctx.fillStyle=ink;ctx.font=`${weight} ${size}px "Onest Variable", Onest, sans-serif`;ctx.fillText(content,x,y)
  }
  const fit=(content:string,x:number,y:number,size:number,maxWidth:number,ink=text,weight=800)=>{
    while(size>20){ctx.font=`${weight} ${size}px "Onest Variable", Onest, sans-serif`;if(ctx.measureText(content).width<=maxWidth)break;size-=2}
    write(content,x,y,size,ink,weight)
  }
  const wrap=(content:string,x:number,y:number,width:number,size:number,ink=text,weight=750)=>{
    ctx.font=`${weight} ${size}px "Onest Variable", Onest, sans-serif`
    let line='',row=0
    for(const word of content.split(/\s+/)){
      const candidate=line?`${line} ${word}`:word
      if(ctx.measureText(candidate).width>width&&line){
        if(row===1){while(ctx.measureText(line+'…').width>width&&line.length)line=line.slice(0,-1);write(line+'…',x,y+row*size*1.35,size,ink,weight);return}
        write(line,x,y+row*size*1.35,size,ink,weight);row++;line=word
      }else line=candidate
    }
    if(ctx.measureText(line).width>width){while(ctx.measureText(line+'…').width>width&&line.length)line=line.slice(0,-1);line+='…'}
    write(line,x,y+row*size*1.35,size,ink,weight)
  }
  const rule=(x:number,y:number,w:number,highlight=false)=>{
    ctx.save();ctx.globalAlpha=.18;ctx.fillStyle=text;ctx.fillRect(x,y,w,2);ctx.restore()
    ctx.fillStyle=highlight?accent:text;ctx.beginPath();ctx.roundRect(x,y-1,52,4,2);ctx.fill()
  }
  const icon=(name:'clock'|'dumbbell'|'bolt'|'check',x:number,y:number,size:number)=>{
    const paths={clock:'M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18M12 7v5l3 2',
      dumbbell:'M6.5 6.5v11M3.5 9v6M17.5 6.5v11M20.5 9v6M6.5 12h11',
      bolt:'M13 3 5 13.5h6L10 21l8-10.5h-6z',
      check:'M4 5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zM8.5 12.5l2.5 2.5 4.5-5'}
    ctx.save();ctx.translate(x,y);ctx.scale(size/24,size/24);ctx.strokeStyle=accent;ctx.lineWidth=1.8;ctx.lineCap='round';ctx.lineJoin='round';ctx.stroke(new Path2D(paths[name]));ctx.restore()
  }
  ctx.fillStyle=accent;ctx.beginPath();ctx.roundRect(68,79,35,7,3.5);ctx.fill()
  write('NEXTLY',116,96,35,text,800)
  ctx.textAlign='right';write('✓  Тренировка завершена',1012,96,26,text,650);ctx.textAlign='left'
  ctx.drawImage(mascot,575,205,485,485)
  write('ИТОГИ',68,282,99,text,850)
  ctx.save();if(!light){ctx.shadowColor=accent;ctx.shadowBlur=15}
  fit('ТРЕНИРОВКИ',68,377,82,565,accent,850);ctx.restore()
  ctx.fillStyle=accent;ctx.fillRect(68,421,5,50)
  write(workoutPosterDate(result.completedAt),86,466,52,text,800)
  const presented=workoutPresentationTitle(result.title)
  if(presented.day){write(presented.day.toUpperCase(),68,524,27,accent,800);wrap(presented.name,68,577,510,37)}
  else wrap(presented.name,68,546,525,37)
  const progress=workoutCompletion(result)
  rule(68,690,944,true)
  icon('check',68,730,40);write('Выполнено подходов',124,762,34,text,700)
  ctx.textAlign='right'
  fit(progress.planned===null?String(result.sets):`${result.sets} / ${progress.planned}`,1012,773,76,410,accent,850);ctx.textAlign='left'
  if(progress.percent!==null){
    ctx.save();ctx.globalAlpha=.15;ctx.fillStyle=text;ctx.beginPath();ctx.roundRect(68,811,944,10,5);ctx.fill();ctx.restore()
    const width=944*progress.percent/100
    if(width>0){ctx.fillStyle=accent;ctx.beginPath();ctx.roundRect(68,811,width,10,5);ctx.fill()}
  }
  const metrics=workoutMetrics(result)
  ;[metrics[0],metrics[2]].forEach((m,i)=>{
    const x=68+i*490
    rule(x,895,454)
    icon(i===0?'clock':result.tonnage>0?'dumbbell':'bolt',x,944,60)
    fit(m.value,x+78,1010,95,374,text,850)
    write(m.label,x,1072,34,muted,650)
  })
  if(result.xp>0){ctx.textAlign='right';write(`+${result.xp} XP`,1012,1204,37,accent,800)}
  const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(new Error('Не удалось сохранить карточку')),'image/png'))
  return new File([blob],`nextly-workout-${result.completedAt.slice(0,10)}.png`,{type:'image/png'})
}
export function downloadWorkoutCard(file: File) {
  const url = URL.createObjectURL(file), link = document.createElement('a')
  link.href = url; link.download = file.name; document.body.append(link); link.click(); link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function historicalMinutes(log:{started_at:string;completed_at:string|null}):number|null {
  if(!log.completed_at)return null
  const elapsed=Date.parse(log.completed_at)-Date.parse(log.started_at)
  return Number.isFinite(elapsed)&&elapsed>=0?Math.round(elapsed/60000):null
}

/** Historical logs do not preserve the old plan, so never invent a completion percentage or XP. */
export function resultFromHistory(log: { title: string; started_at: string; completed_at: string | null; after?:boolean }, sets: {
  name: string; reps: number | null; duration_seconds: number | null; weight_kg: number
}[]): WorkoutResult {
  const grouped = new Map<string, WorkoutResult['exercises'][number]>()
  for (const set of sets) {
    const exercise = grouped.get(set.name) ?? { name: set.name, sets: 0, plannedSets: 0, reps: 0, seconds: 0, maxWeight: 0 }
    exercise.sets++; exercise.plannedSets++
    exercise.reps += set.duration_seconds == null ? set.reps ?? 0 : 0
    exercise.seconds += set.duration_seconds ?? 0
    exercise.maxWeight = Math.max(exercise.maxWeight, set.duration_seconds == null ? set.weight_kg : 0)
    grouped.set(set.name, exercise)
  }
  return { title: log.title, completedAt: log.completed_at ?? log.started_at,
    minutes: historicalMinutes(log), manualTime:log.after===true,
    sets: sets.length, plannedSets: null, xp: 0,
    tonnage: sets.reduce((n, set) => n + (set.duration_seconds == null ? (set.reps ?? 0) * set.weight_kg : 0), 0),
    exercises: [...grouped.values()] }
}
