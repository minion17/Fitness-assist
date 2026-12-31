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
// Editorial scenes use the original NEXTLY mascot renders with existing approved
// project photos and new, local vector props. No exercise technique is depicted.
const scenes:Record<string,{pose:MascotEmotion|'water';alt:string;caption:string;photo?:string;prop?:'scale'|'weights'|'night'|'day'|'energyPair'|'daily'|'pause'}>={
 'nutrition:energy':{pose:'thinking',alt:'NEX сравнивает две порции одинаковой массы: ягоды и орехи содержат разное количество энергии',caption:'Одинаковая масса. Разная энергетическая ценность.',prop:'energyPair'},
 'nutrition:label':{pose:'thinking',alt:'NEX и кухонные весы с порцией овсяных хлопьев',caption:'Масса продукта и состав на упаковке помогают понять размер порции.',prop:'scale',photo:'/images/recipes/oats-banana-peanut.jpg'},
 'training:function':{pose:'happy',alt:'NEX рядом с лестницей, сумкой продуктов и кроссовком — примерами повседневных движений',caption:'Подниматься по лестнице, переносить покупки, ходить пешком — физические возможности важны каждый день.',prop:'daily'},
 'training:progress':{pose:'thinking',alt:'NEX сравнивает две гантели и небольшое увеличение сопротивления',caption:'Меняй нагрузку постепенно. Не обязательно повышать вес на каждом занятии.',prop:'weights'},
 'recovery:cycle':{pose:'rest',alt:'NEX отдыхает; рядом часы и отложенная гантель, обозначающие паузу между тренировками',caption:'Между нагрузками есть время для сна, питания и отдыха. Универсального таймера готовности нет.',prop:'pause'},
 'recovery:return':{pose:'water',alt:'NEX спокойно пьёт воду на фоне восходящего солнца',caption:'День отдыха может включать спокойное движение и обычную жизнь.',prop:'day'},
}
function SceneProp({kind}:{kind:'scale'|'weights'|'night'|'day'|'energyPair'|'daily'|'pause'}){
 if(kind==='energyPair')return <svg className="guide-scene-prop guide-concept-prop" viewBox="0 0 360 220" aria-hidden="true">
 <defs><linearGradient id="pairShell" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#a1a1b3"/><stop offset="1" stopColor="#373a4a"/></linearGradient><radialGradient id="berryColor" cx=".32" cy=".15"><stop stopColor="#fe9b91"/><stop offset=".62" stopColor="#c84456"/><stop offset="1" stopColor="#6c283a"/></radialGradient><linearGradient id="nutColor" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#efd3a6"/><stop offset="1" stopColor="#966b48"/></linearGradient></defs>
 <ellipse cx="181" cy="182" rx="155" ry="20" fill="#0d0f18" opacity=".58"/>
 {[90,265].map((x,i)=><g key={x} transform={`translate(${x-90} 0)`}>
 <rect x="15" y="124" width="146" height="53" rx="15" fill="url(#pairShell)" stroke="#b8bbcc" strokeWidth="1"/><ellipse cx="88" cy="125" rx="67" ry="14" fill="#d3d5df"/><ellipse cx="88" cy="113" rx="62" ry="17" fill="#b4b5cb"/>
 <path d="M29 98Q33 125 88 128Q143 125 147 98Z" fill="#c8c9d8"/><ellipse cx="88" cy="98" rx="59" ry="18" fill="#eeebf3"/>
 {i===0?<g>{[[61,88,-20],[89,75,10],[111,90,28],[84,94,-7]].map(([a,b,r],j)=><g key={j} transform={`translate(${a} ${b}) rotate(${r})`}><path d="M-16 -7C-23 -28 -4 -37 0 -23C12 -38 25 -26 17 -7Q10 11 0 20Q-10 10 -16 -7Z" fill="url(#berryColor)"/><path d="M-12 -24 -1 -20 0 -32 5 -22 17 -28 11 -18 0 -13Z" fill="#95a685"/><g fill="#f3d8ac" opacity=".9"><ellipse cx="-8" cy="-6" rx="1.1" ry="2.1"/><ellipse cx="7" cy="-4" rx="1.1" ry="2.1"/><ellipse cx="-2" cy="4" rx="1.1" ry="2.1"/></g></g>)}</g>:<g>{Array.from({length:25},(_,j)=>{const x=46+(j%6)*16+(Math.floor(j/6)%2)*3,y=87+Math.floor(j/6)*6;return <ellipse key={j} cx={x} cy={y} rx="11" ry="5" transform={`rotate(${j%2?24:-28} ${x} ${y})`} fill="url(#nutColor)" stroke="#ae8d65" strokeWidth=".8"/>})}</g>}
 <rect x="44" y="142" width="88" height="25" rx="6" fill="#1a1e2a" stroke="#9295a9"/><text x="88" y="160" textAnchor="middle" fill="#e6e0ff" fontSize="17" fontWeight="700" fontFamily="system-ui,sans-serif">100 г</text></g>)}
 <g stroke="#c8b8ff" strokeWidth="3" strokeLinecap="round"><path d="M168 104h17M168 112h17"/></g>
 </svg>
 if(kind==='daily')return <svg className="guide-scene-prop guide-concept-prop" viewBox="0 0 360 220" aria-hidden="true">
 <defs><linearGradient id="stairs" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#8582aa"/><stop offset="1" stopColor="#3a3c59"/></linearGradient><linearGradient id="groceryBag" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#e2d8c4"/><stop offset="1" stopColor="#837765"/></linearGradient></defs><ellipse cx="200" cy="196" rx="143" ry="15" fill="#0c101d" opacity=".65"/>
 <path d="M32 182v-36h51v-38h52V69h53V31h65v151Z" fill="url(#stairs)" stroke="#b7b1d2" strokeWidth="1.5"/><path d="M32 146h51V108h52V69h53V31h65" fill="none" stroke="#e1ddf6" strokeWidth="5" strokeLinejoin="round"/><path d="M41 181h213" stroke="#24263a" strokeWidth="3"/>
 <g transform="translate(209 86)"><path d="M18 35V19Q18 3 38 3Q57 3 57 19v16" fill="none" stroke="#bfb1ca" strokeWidth="7" strokeLinecap="round"/><path d="M1 29h78l-8 93H12Z" fill="url(#groceryBag)" stroke="#d1c5b4"/><path d="M7 43h65M16 106h51" stroke="#a79687" strokeWidth="2" opacity=".7"/><path d="M44 15Q55 4 65 7Q68 21 47 31Z" fill="#96a17d"/><path d="M27 31 19 8Q29 -2 34 12l7 19" fill="#d4b181"/></g>
 <g transform="translate(112 145)"><path d="M5 28q20-1 29-21l15-2 7 15 25 9q9 3 9 12H0V34Z" fill="#bab9cf" stroke="#eeeaf5" strokeWidth="1.6" strokeLinejoin="round"/><path d="M1 41h88v9H1Z" fill="#75768e"/><path d="M45 12l-9 5m16-1-10 6m15-2-9 5" stroke="#4c4e67" strokeWidth="2.6" strokeLinecap="round"/></g>
 </svg>
 if(kind==='pause')return <svg className="guide-scene-prop guide-concept-prop" viewBox="0 0 360 220" aria-hidden="true">
 <defs><radialGradient id="clockFace"><stop stopColor="#45466d"/><stop offset="1" stopColor="#20253b"/></radialGradient><linearGradient id="clockRim" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#d0cafa"/><stop offset="1" stopColor="#5e6283"/></linearGradient></defs><ellipse cx="199" cy="191" rx="138" ry="18" fill="#0b0e1a" opacity=".5"/>
 <circle cx="218" cy="84" r="71" fill="url(#clockRim)"/><circle cx="218" cy="84" r="62" fill="url(#clockFace)" stroke="#d3c9ff" strokeOpacity=".45"/>
 {Array.from({length:12},(_,i)=>{const a=i*Math.PI/6;return <path key={i} d={`M${218+Math.sin(a)*52} ${84-Math.cos(a)*52}L${218+Math.sin(a)*47} ${84-Math.cos(a)*47}`} stroke="#e0dbf3" strokeWidth="2" strokeLinecap="round"/>})}
 <path d="M218 84v-34m0 34 24 13" stroke="#f1edff" strokeWidth="5" strokeLinecap="round"/><circle cx="218" cy="84" r="5" fill="#cabbff"/>
 <g transform="translate(132 145) rotate(-9 84 23)"><rect x="21" y="16" width="132" height="15" rx="7" fill="#aab0c7"/><g fill="#5a5e7c" stroke="#a9a8c7" strokeWidth="1.3"><rect x="4" y="1" width="21" height="49" rx="6"/><rect x="23" y="-4" width="23" height="60" rx="6"/><rect x="129" y="-4" width="23" height="60" rx="6"/><rect x="150" y="1" width="21" height="49" rx="6"/></g></g>
 <g fill="#c9b8ff" opacity=".95"><rect x="110" y="38" width="9" height="29" rx="4"/><rect x="125" y="38" width="9" height="29" rx="4"/></g>
 </svg>

 if(kind==='scale')return <svg className="guide-scene-prop" viewBox="0 0 320 200" aria-hidden="true"><defs><linearGradient id="scale-body" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#9599b0"/><stop offset="1" stopColor="#323742"/></linearGradient></defs><ellipse cx="172" cy="169" rx="120" ry="16" fill="#090a13" opacity=".6"/><path d="M63 112 82 158Q86 165 97 165H249Q259 165 263 154l14-42Z" fill="url(#scale-body)" stroke="#c6c8dc" strokeWidth="1"/><ellipse cx="170" cy="110" rx="107" ry="20" fill="#a9aebc"/><ellipse cx="170" cy="109" rx="93" ry="15" fill="#d1d5e0"/><rect x="128" y="132" width="78" height="22" rx="6" fill="#191d2c" stroke="#858ca2"/><path d="M152 143h30" stroke="#a9a2fd" strokeWidth="2" strokeLinecap="round"/><path d="M103 85Q112 114 170 117Q228 114 237 85Z" fill="#c8c9d3"/><ellipse cx="170" cy="85" rx="67" ry="17" fill="#ded8cc"/><g fill="#bfa26c" stroke="#ded1a8" strokeWidth=".7">{Array.from({length:17},(_,i)=><ellipse key={i} cx={128+(i%6)*16} cy={76+Math.floor(i/6)*8} rx="10" ry="4" transform={`rotate(${i%2?22:-18} ${128+(i%6)*16} ${76+Math.floor(i/6)*8})`}/>)}</g></svg>
 if(kind==='weights')return <svg className="guide-scene-prop guide-scene-weights" viewBox="0 0 320 200" aria-hidden="true"><defs><linearGradient id="weight-metal" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#858ba3"/><stop offset=".5" stopColor="#34384a"/><stop offset="1" stopColor="#171a26"/></linearGradient></defs><g transform="translate(6 5) rotate(-18 155 118)"><ellipse cx="159" cy="154" rx="109" ry="13" fill="#10121b" opacity=".6"/><rect x="84" y="106" width="151" height="16" rx="8" fill="#9b9fac"/><g fill="url(#weight-metal)" stroke="#b1b5ca" strokeWidth="1.1"><rect x="52" y="84" width="26" height="61" rx="8"/><rect x="75" y="74" width="29" height="81" rx="8"/><rect x="216" y="74" width="29" height="81" rx="8"/><rect x="241" y="84" width="26" height="61" rx="8"/></g></g><g transform="translate(65 -45) scale(.76) rotate(20 156 114)"><rect x="84" y="106" width="151" height="16" rx="8" fill="#9b9fac"/><g fill="url(#weight-metal)" stroke="#bbc0d6" strokeWidth="1.3"><rect x="49" y="78" width="31" height="73" rx="8"/><rect x="75" y="67" width="32" height="94" rx="8"/><rect x="213" y="67" width="32" height="94" rx="8"/><rect x="241" y="78" width="31" height="73" rx="8"/></g></g></svg>
 const night=kind==='night'
 return <svg className="guide-scene-prop guide-scene-landscape" viewBox="0 0 320 200" aria-hidden="true"><defs><linearGradient id={kind+'sky'} x1="0" y1="0" x2="0" y2="1"><stop stopColor={night?'#181b3b':'#77729d'}/><stop offset="1" stopColor={night?'#5b5289':'#d0bad6'}/></linearGradient></defs><rect x="40" y="8" width="254" height="168" rx="80" fill={`url(#${kind}sky)`} stroke="#c4c3ec" strokeOpacity=".4"/>{night?<path d="M228 35a33 33 0 1 0 24 55 35 35 0 0 1-24-55Z" fill="#f5f0ff"/>:<circle cx="230" cy="86" r="28" fill="#efe5f6"/>}<path d="M41 135Q76 91 132 126T236 122Q269 105 294 130V176H41Z" fill={night?'#383c68':'#9188a4'} opacity=".85"/><path d="M41 151Q89 110 146 148T294 143V176H41Z" fill={night?'#282942':'#6b6a86'}/><path d="M72 176H263" stroke="#a8a3c5" strokeWidth="1.5"/>{night&&<g fill="#d9d9ef"><circle cx="125" cy="42" r="2"/><circle cx="182" cy="21" r="1.5"/><circle cx="255" cy="29" r="2"/><circle cx="78" cy="80" r="1.6"/></g>}</svg>
}
export function GuideScene({course,section}:{course:string;section:string}){
 const scene=scenes[course+':'+section]
 if(!scene)return null
 return <figure className={'guide-scene guide-scene--'+section}><div className="guide-scene-art" role="img" aria-label={scene.alt}>
  {scene.photo&&<img className="guide-scene-photo" src={scene.photo} alt="" loading="lazy"/>}
  <div className="guide-scene-wash" aria-hidden="true"/>
  {scene.prop&&<SceneProp kind={scene.prop}/>}
  <img className="guide-scene-nex" src={mascotImage(readMascotSkin(),scene.pose)} alt="" loading="lazy"/>
 </div><figcaption>{scene.caption}</figcaption></figure>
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
