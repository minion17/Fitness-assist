import {useState} from 'react'
import {mascotImage,readMascotSkin,type MascotEmotion} from './mascotSkins'
import type {Mode} from './academyResume'

type CourseId='nutrition'|'training'|'recovery'
const visuals:Record<CourseId,{image?:string;pose: MascotEmotion;eyebrow:string;lines:[string,string]}> = {
 nutrition:{image:'/images/recipes/chicken-quinoa-salad.jpg',pose:'eating',eyebrow:'ПИТАНИЕ / ЭНЕРГИЯ',lines:['Что такое','калории?']},
 training:{image:'/images/mascot/workout-poster-gym.jpg',pose:'encouraging',eyebrow:'ТРЕНИРОВКИ / АДАПТАЦИЯ',lines:['Зачем','тренироваться?']},
 recovery:{pose:'rest',eyebrow:'ВОССТАНОВЛЕНИЕ / БАЛАНС',lines:['Как','восстанавливаться?']},
}
const art=(id:string)=>visuals[id as CourseId]??visuals.nutrition
function NightArt(){return <svg className="academy-night-art" viewBox="0 0 350 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><linearGradient id="nightSlope" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#20243c"/><stop offset="1" stopColor="#0e101b"/></linearGradient><radialGradient id="nightGlow"><stop stopColor="#cecaff" stopOpacity=".34"/><stop offset="1" stopColor="#a99bff" stopOpacity="0"/></radialGradient></defs><path fill="url(#nightSlope)" d="M0 0H350V300H0Z"/><circle cx="247" cy="75" r="112" fill="url(#nightGlow)"/><path d="M266 33a40 40 0 1 0 30 65 43 43 0 0 1-30-65Z" fill="#f0efff"/><g stroke="#c8c0e5" fill="none" opacity=".48"><path d="M0 166Q82 118 174 170T350 149M0 191Q85 146 177 191T350 170M0 216Q100 163 190 221T350 197"/><circle cx="119" cy="42" r="1.5"/><path d="M202 23v8m-4-4h8M326 76v10m-5-5h10M155 82v6m-3-3h6"/></g></svg>}
export function GuidePoster({id,subtitle,compact=false}:{id:string;subtitle?:string;compact?:boolean}){
 const v=art(id)
 return <div className={'guide-poster guide-poster--'+id+(compact?' compact':'')}>
  {v.image?<img className="guide-poster-photo" src={v.image} alt="" />:<NightArt/>}
  <div className="guide-poster-shade" aria-hidden="true"/>
  <div className="guide-poster-copy"><span className="guide-poster-kicker">{v.eyebrow}</span><h2><span>{v.lines[0]}</span><em>{v.lines[1]}</em></h2>{subtitle&&!compact&&<p>{subtitle}</p>}</div>
  <div className="guide-poster-portrait"><img className="guide-poster-nex" src={mascotImage(readMascotSkin(),v.pose)} alt=""/></div>
 </div>
}
// Original NEX in purpose-made photographic editorial scenes.  Keep the
// explanatory content as real DOM text; never bake measurements into artwork.
const scenes:Record<string,{image:string;alt:string;caption:string}> = {
 'nutrition:energy':{image:'/images/academy/nutrition-energy.webp',alt:'NEX сравнивает две порции ягод и орехов на кухонных весах',caption:'Если масса порций одинакова, энергетическая ценность может отличаться.'},
 'nutrition:label':{image:'/images/academy/nutrition-label.webp',alt:'NEX и кухонные весы с порцией овсяных хлопьев, рядом упаковка продукта',caption:'Масса продукта и состав на упаковке помогают понять размер порции.'},
 'training:function':{image:'/images/academy/training-function.webp',alt:'NEX около лестницы, сумки с продуктами и спортивной обуви',caption:'Подниматься по лестнице, переносить покупки, ходить пешком — физические возможности важны каждый день.'},
 'training:progress':{image:'/images/academy/training-progress.webp',alt:'NEX сравнивает две гантели разного размера, лежащие на полу',caption:'Меняй нагрузку постепенно. Не обязательно повышать вес на каждом занятии.'},
 'recovery:cycle':{image:'/images/academy/recovery-cycle.webp',alt:'NEX отдыхает на кровати; рядом часы и отложенная гантель',caption:'Между нагрузками есть время для сна, питания и отдыха. Универсального таймера готовности нет.'},
 'recovery:return':{image:'/images/academy/recovery-return.webp',alt:'NEX держит стакан воды у входа на прогулочную дорожку в свете утра',caption:'День отдыха может включать спокойное движение и обычную жизнь.'},
}
export function GuideScene({course,section}:{course:string;section:string}){
 const scene=scenes[course+':'+section]
 if(!scene)return null
 return <figure className={'guide-scene guide-scene--'+section}>
  <img className="guide-scene-poster" src={scene.image} alt={scene.alt} width={1024} height={512} loading="lazy" decoding="async"/>
  <figcaption>{scene.caption}</figcaption>
 </figure>
}
export const hasGuideScene=(course:string,section:string)=>Boolean(scenes[course+':'+section])
type IconName='plate'|'heart'|'move'|'digest'|'protein'|'fat'|'carb'|'weight'|'moon'|'sun'|'repeat'
function FigureIcon({name}:{name:IconName}){
 const common={fill:'none',stroke:'currentColor',strokeWidth:1.8,strokeLinecap:'round' as const,strokeLinejoin:'round' as const}
 return <svg viewBox="0 0 48 48" width="48" height="48" aria-hidden="true" {...common}>
 {name==='plate'&&<><circle cx="24" cy="24" r="18"/><circle cx="24" cy="24" r="12"/><path d="M24 12v12l10 7M24 24l-9 8"/><circle cx="29" cy="19" r="1.5" fill="currentColor"/><circle cx="20" cy="29" r="1.5" fill="currentColor"/><path d="M15 19l4 2"/></>}
 {name==='heart'&&<><path d="M24 38 8 23C-1 11 13 3 24 15 35 3 49 11 40 23Z"/><path d="M7 24h10l4-7 5 13 5-6h10"/></>}
 {name==='move'&&<><path d="M9 28c7 0 10-7 12-15l6 3 3 12 12 6c2 1 3 4 0 6H10c-6 0-7-4-4-7l3-5Z"/><path d="M10 35h31m-16-14 5 1m-6 3 6 1M5 16h10M3 22h6"/></>}
 {name==='digest'&&<><path d="M23 6v12c6-1 9 2 11 5 3-6 10-4 10 3-1 13-22 16-28 10-4-4-3-11 4-15V6"/><path d="M18 32c5 4 13 0 17-4"/></>}
 {name==='protein'&&<><path d="M9 14 23 7 38 15 39 30 24 40 10 32Z"/><path d="m9 14 15 10 14-9M24 24v16"/><circle cx="24" cy="24" r="4" fill="currentColor"/></>}
 {name==='fat'&&<><path d="M24 6C18 16 10 24 10 31a14 14 0 0 0 28 0c0-7-8-15-14-25Z"/><path d="M16 32c0 4 3 7 7 8"/></>}
 {name==='carb'&&<><path d="M24 42V7M24 30C10 31 9 23 10 17c10 0 15 6 14 13Zm0-9c1-9 8-12 15-10 0 9-6 13-15 10Zm0 19c10-9 16-6 18-1-6 5-12 6-18 1Z"/></>}
 {name==='weight'&&<><path d="M5 19v10m6-16v22m7-16v10m12-10v10m7-16v22m6-16v10M11 24h26"/><path d="M18 24h12"/></>}
 {name==='moon'&&<><path d="M28 5A19 19 0 1 0 42 35 20 20 0 0 1 28 5Z"/><path d="M36 5v8m-4-4h8M42 18v6m-3-3h6"/></>}
 {name==='sun'&&<><circle cx="24" cy="24" r="10"/><path d="M24 3v8m0 26v8M3 24h8m26 0h8M9 9l6 6m18 18 6 6m0-30-6 6M15 33l-6 6"/></>}
 {name==='repeat'&&<><path d="M38 16A15 15 0 0 0 12 10l-4 6M8 6v10h10M10 32a15 15 0 0 0 26 6l4-6m0 10V32H30"/></>}
 </svg>
}
function EnergyFlow(){return <div className="guide-energy" role="img" aria-label="Энергия пищи используется в покое, для движения и переваривания">
 <div className="guide-energy-origin"><FigureIcon name="plate"/><b>Энергия из пищи</b></div><div className="guide-spine" aria-hidden="true"><i/><i/><i/></div>
 <div className="guide-energy-dest"><div><FigureIcon name="heart"/><b>В покое</b><small>Органы и дыхание</small></div><div><FigureIcon name="move"/><b>Движение</b><small>Быт и тренировки</small></div><div><FigureIcon name="digest"/><b>Пища</b><small>Переваривание</small></div></div>
</div>}
function Balance(){return <div className="guide-balance-wrap" role="img" aria-label="Поступление и расход энергии за период: меньше, примерно равно или больше">
 <div className="guide-balance-legend"><span><i/> Получено</span><span><i/> Использовано</span></div>
 <div className="guide-balance"><div><div className="guide-balance-bars"><i style={{height:'48%'}}/><i style={{height:'82%'}}/></div><b>Меньше</b><small>Расход выше</small></div><div><div className="guide-balance-bars"><i style={{height:'68%'}}/><i style={{height:'68%'}}/></div><b>Близко</b><small>Примерно равно</small></div><div><div className="guide-balance-bars"><i style={{height:'82%'}}/><i style={{height:'48%'}}/></div><b>Больше</b><small>Поступление выше</small></div></div>
 </div>}
function LabelLab({mode}:{mode:Mode}){
 const [amount,setAmount]=useState(75)
 const gentle=mode==='gentle',base=gentle?8:240,unit=gentle?'г белка':'ккал',answer=base*amount/100
 return <div className="guide-label-lab">
  <div className="guide-label-top"><span>УЧЕБНАЯ ЭТИКЕТКА</span><strong>{base}<small> {unit}</small></strong><span>на 100 г</span><div className="guide-barcode" aria-hidden="true"/></div>
  <div className="guide-label-controls"><label htmlFor="guide-portion">Масса порции <b>{amount} г</b></label><input id="guide-portion" type="range" min={25} max={200} step={25} value={amount} onChange={e=>setAmount(Number(e.target.value))}/><div className="guide-label-scale"><span>25 г</span><span>100 г</span><span>200 г</span></div>
   <div className="guide-label-result" aria-live="polite"><span>{base} × {amount} ÷ 100</span><output>{Number(answer.toFixed(2)).toLocaleString('ru-RU')} <small>{unit}</small></output></div><small>Условный пример. Не цель питания.</small>
  </div>
 </div>
}
function Macros(){return <div className="guide-macros" role="img" aria-label="Белки, жиры и углеводы выполняют разные функции"><div><FigureIcon name="protein"/><b>Белки</b><small>Структуры и процессы</small></div><div><FigureIcon name="fat"/><b>Жиры</b><small>Клетки и витамины</small></div><div><FigureIcon name="carb"/><b>Углеводы</b><small>Энергия</small></div></div>}
function TrainingTypes(){return <div className="guide-training-types" role="img" aria-label="Силовая работа развивает способность преодолевать сопротивление, кардио помогает дольше двигаться"><div><FigureIcon name="weight"/><b>Сила</b><span>Двигать, поднимать, удерживать</span></div><div><FigureIcon name="move"/><b>Выносливость</b><span>Дольше двигаться и выполнять работу</span></div></div>}
function Adaptation(){return <div className="guide-adaptation" role="img" aria-label="Посильная нагрузка даёт стимул, восстановление поддерживает адаптацию, повторяемая работа развивает навык"><div><FigureIcon name="weight"/><b>Стимул</b><small>Посильная работа</small></div><span aria-hidden="true">→</span><div><FigureIcon name="moon"/><b>Отдых</b><small>Ресурсы и адаптация</small></div><span aria-hidden="true">→</span><div><FigureIcon name="repeat"/><b>Повтор</b><small>Наблюдаем динамику</small></div></div>}
function ProgressLab(){
 const [caseId,setCase]=useState('reps'),reps=caseId==='reps'
 return <div className="guide-lab">
  <span className="guide-lab-kicker">ОДИНАКОВОЕ УПРАЖНЕНИЕ · УСЛОВНЫЙ ПРИМЕР</span>
  <div className="guide-toggle" role="group" aria-label="Сравнение"><button aria-pressed={reps} onClick={()=>setCase('reps')}>Повторения</button><button aria-pressed={!reps} onClick={()=>setCase('effort')}>Ощущение нагрузки</button></div>
  <div className="guide-comparison"><div><span>Прошлый раз</span><b>{reps?'2 × 8':'2 × 8'}</b><small>Тот же вес · {reps?'уверенно':'тяжело'}</small></div><span aria-hidden="true">→</span><div><span>Сегодня</span><b>{reps?'2 × 10':'2 × 8'}</b><small>Тот же вес · {reps?'уверенно':'легче'}</small></div></div>
  <p aria-live="polite">{reps?'При сопоставимой технике больше повторений — возможный признак прогресса. Не обязательно сразу добавлять вес.':'Даже при тех же повторениях меньшая субъективная трудность может указывать на улучшение. Подтверди это несколькими занятиями.'}</p>
 </div>
}
function WeekLab(){
 const [place,setPlace]=useState('home'),home=place==='home'
 return <div className="guide-lab">
  <span className="guide-lab-kicker">СТАРТ · ПРИМЕР ДЛЯ ОБЩЕГО ПОНИМАНИЯ</span>
  <div className="guide-toggle" role="group" aria-label="Условия тренировок"><button aria-pressed={home} onClick={()=>setPlace('home')}>Дома</button><button aria-pressed={!home} onClick={()=>setPlace('gym')}>В зале</button></div>
  <div className="guide-week-lines"><div><FigureIcon name="weight"/><span>Пн · Чт</span><b>Посильные силовые</b></div><div><FigureIcon name="move"/><span>Вт · Пт</span><b>Удобное движение</b></div><div><FigureIcon name="moon"/><span>Другие дни</span><b>Отдых или прогулка</b></div></div>
  <p aria-live="polite">{home?'В силовой день: контролируемое приседание к устойчивому стулу, отжимание от опоры и доступная тяга с резинкой. В остальные дни — удобная прогулка или отдых.':'В силовой день: подходящие движения ног, жим и тяга с комфортным сопротивлением. В остальные дни — прогулка, велосипед или отдых.'}</p><small>Не выполнять через боль. Пример меняют под условия и самочувствие.</small>
 </div>
}
function RecoveryCycle(){return <div className="guide-recovery-cycle" role="img" aria-label="Нагрузка, восстановление и следующее посильное занятие образуют повторяемый процесс">
 <div className="guide-cycle-top"><FigureIcon name="weight"/><b>Нагрузка</b></div><svg className="guide-cycle-arcs" viewBox="0 0 250 116" aria-hidden="true"><g fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><path d="M73 10Q17 17 23 77l-7-7m7 7 6-10M45 98Q125 124 205 98l-9-4m9 4-6 8M225 78Q235 23 177 10l8-3m-8 3 5 8"/></g></svg><div className="guide-cycle-bottom"><div><FigureIcon name="moon"/><b>Восстановление</b></div><div><FigureIcon name="repeat"/><b>Следующая работа</b></div></div></div>}
function Essentials(){return <div className="guide-macros" role="img" aria-label="Сон, достаточное питание и разумный отдых"><div><FigureIcon name="moon"/><b>Сон</b><small>Длительность и качество</small></div><div><FigureIcon name="plate"/><b>Питание</b><small>Энергия и вещества</small></div><div><FigureIcon name="sun"/><b>Отдых</b><small>Посильное движение</small></div></div>}
function SignalLab(){
 const cases=[{name:'Обычная усталость',heading:'Небольшая усталость после привычного занятия',response:'Если самочувствие нормальное, дай себе время на отдых, сон и питание. Не нужно добиваться боли, чтобы считать тренировку удачной.'},{name:'Накопилась усталость',heading:'Несколько занятий подряд даются непривычно тяжело',response:'Уменьши нагрузку или отдохни, обрати внимание на сон и другие обстоятельства. При сохраняющейся проблеме обсуди её со специалистом.'},{name:'Тревожный сигнал',heading:'Внезапное давление в груди и сильная одышка',response:'Прекратить нагрузку и срочно обратиться за медицинской помощью. Не ждать окончания таймера и не пытаться завершить упражнение.'}]
 const [idx,setIdx]=useState(0),item=cases[idx]
 return <div className="guide-lab guide-signal-lab"><span className="guide-lab-kicker">РАЗБЕРЁМ СИТУАЦИЮ</span><div className="guide-signal-choice" role="group" aria-label="Примеры состояния">{cases.map((x,i)=><button key={i} aria-pressed={idx===i} onClick={()=>setIdx(i)}>{x.name}</button>)}</div><div className="guide-signal-answer" aria-live="polite"><b>{item.heading}</b><p>{item.response}</p></div></div>
}
export function GuideFigure({kind,mode,caption}:{kind:string;mode:Mode;caption?:string|null}){
 const graphic=kind==='energy'?<EnergyFlow/>:kind==='balance'?<Balance/>:kind==='label'?<LabelLab mode={mode}/>:kind==='macros'?<Macros/>:kind==='trainingTypes'?<TrainingTypes/>:kind==='adapt'?<Adaptation/>:kind==='progressLab'?<ProgressLab/>:kind==='weekLab'?<WeekLab/>:kind==='recoveryCycle'?<RecoveryCycle/>:kind==='essentials'?<Essentials/>:kind==='signalLab'?<SignalLab/>:null
 return graphic?<figure className="guide-figure">{graphic}{caption&&<figcaption>{caption}</figcaption>}</figure>:null
}
