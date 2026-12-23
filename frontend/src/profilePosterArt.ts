import { GOALS, type Goal, type ProfileData, type Targets } from './profile'
import { plural } from './plural'
import { trainingGoalPhoto } from './trainingGoals'

/** Separate art for general mass gain; keep all training-goal routes unchanged. */
export function profileGoalPhoto(goal: Goal, sex: ProfileData['sex']) {
  if (goal === 'mass_gain' || goal === 'maintenance') return '/images/training-goals/profile-' + goal + '-' + sex + '.jpg'
  return trainingGoalPhoto(goal === 'fat_loss' ? 'recompose' : goal, sex)
}
export function profileDirection(goal: Goal) {
  return goal==='muscle_gain'||goal==='mass_gain'?'Силовые тренировки · всё тело или сплит':goal==='weight_loss'||goal==='fat_loss'?'Силовые тренировки · повседневная активность':'Регулярные тренировки для сохранения формы'
}
export function profileSchedule(p: ProfileData) {
  return [p.sessions_per_week?`${p.sessions_per_week} ${plural(p.sessions_per_week,'тренировка','тренировки','тренировок')} в неделю`:null,p.session_minutes?`${p.session_minutes} мин на занятие`:null].filter(Boolean).join(' · ')
}
export function profileGoalDate(date:string) { return date.split('-').reverse().join('.') }
export type ProfilePosterData = { profile: ProfileData; targets?: Targets; restricted: boolean; program?: string }
const fmt = (n:number) => n.toLocaleString('ru-RU',{maximumFractionDigits:1})
// The image stays on the phone: no upload, URL or third-party requests.
export async function createProfilePoster({profile:p,targets,restricted,program}:ProfilePosterData):Promise<File> {
  await document.fonts?.ready
  const img=new Image();img.src=profileGoalPhoto(p.goal,p.sex);await img.decode()
  const c=document.createElement('canvas');c.width=1080;c.height=1560
  const ctx=c.getContext('2d');if(!ctx)throw new Error('Не удалось создать постер')
  const dark='#10141b', lime='#c8f169', white='#f6f7f5', gray='#b9bfc8'
  ctx.fillStyle=dark;ctx.fillRect(0,0,1080,1440)
  ctx.save();ctx.beginPath();ctx.rect(0,0,1080,530);ctx.clip()
  const scale=Math.max(700/img.width,530/img.height);ctx.drawImage(img,1080-img.width*scale,0,img.width*scale,img.height*scale)
  const shade=ctx.createLinearGradient(0,0,850,320);shade.addColorStop(0,'#10141bf5');shade.addColorStop(1,'#10141b17');ctx.fillStyle=shade;ctx.fillRect(0,0,1080,530)
  const bottom=ctx.createLinearGradient(0,210,0,530);bottom.addColorStop(0,'#10141b00');bottom.addColorStop(1,dark);ctx.fillStyle=bottom;ctx.fillRect(0,0,1080,530);ctx.restore()
  function write(t:string,x:number,y:number,size:number,color=white,bold=700,italic=false){ctx!.fillStyle=color;ctx!.font=`${italic?'italic ':''}${bold} ${size}px "Onest Variable", sans-serif`;ctx!.fillText(t,x,y)}
  function wrap(t:string,x:number,y:number,size:number,width:number,color=white,maxLines=3,bold=700){ctx!.font=`${bold} ${size}px "Onest Variable", sans-serif`;let line='',n=0;for(const word of t.split(/\s+/)){const next=line?line+' '+word:word;if(ctx!.measureText(next).width>width&&line){if(n===maxLines-1){while(ctx!.measureText(line+'…').width>width)line=line.slice(0,-1);write(line+'…',x,y+n*size*1.22,size,color,bold);return}write(line,x,y+n++*size*1.22,size,color,bold);line=word}else line=next}write(line,x,y+n*size*1.22,size,color,bold)}
  write('NEXTLY / МОЯ АНКЕТА',64,85,30,lime,800);write('МОЯ ЦЕЛЬ',64,172,26,gray,700);wrap(GOALS[p.goal],64,260,76,680,white,3,850)
  write('СЕЙЧАС',64,470,24,gray);write('ЦЕЛЬ',590,470,24,gray);write(fmt(p.weight_kg)+' кг',64,530,66,white,800,true);write(p.target_weight_kg?fmt(p.target_weight_kg)+' кг':'—',590,530,66,lime,800,true)
  if(p.target_date)write('Ориентир по сроку: '+profileGoalDate(p.target_date),64,575,28,gray,550)
  ctx.fillStyle='#ffffff16';ctx.fillRect(64,605,952,2)
  write('ПИТАНИЕ НА ДЕНЬ',64,665,26,lime,800)
  if(targets){
    write(fmt(targets.calories),64,780,104,lime,850,true);write('ккал / сутки',650,780,36,white)
    ;[[targets.protein,'Белки'],[targets.fat,'Жиры'],[targets.carbs,'Углеводы']].forEach(([v,l],i)=>{write(fmt(Number(v))+' г',64+i*324,900,52,white,800,true);write(String(l),64+i*324,945,30,gray,600)})
  } else wrap('Индивидуальный расчёт недоступен',64,767,44,920,white,2)
  ctx.fillStyle='#ffffff18';ctx.fillRect(64,1000,952,2)
  write('ТРЕНИРОВКИ',64,1070,26,lime,800)
  wrap(restricted?'Готовые программы для ознакомления':profileDirection(p.goal),64,1140,45,950,white,2,800)
  if(!restricted&&profileSchedule(p))write(profileSchedule(p),64,1260,30,gray,600)
  if(program&&!restricted)wrap('Готовая программа: '+program,64,1331,31,950,gray,2,600)
  write('Ориентиры, не гарантированный результат',64,1480,27,gray,500)
  const blob=await new Promise<Blob>((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(new Error('Не удалось сохранить постер')),'image/png'))
  return new File([blob],'nextly-my-goal.png',{type:'image/png'})
}
