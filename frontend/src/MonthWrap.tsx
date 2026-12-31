// Private, member-initiated monthly story. Backend owns all diary arithmetic; export uses only aggregate metrics.
import {useEffect,useRef,useState,type CSSProperties,type PointerEvent} from 'react'
import {useBack} from './back'
import {plural} from './plural'
import {canStory,shareStory,saveMonthStory,type MonthStory} from './story'
import {api} from './telegram'
import {accountOwner} from './accountCache'
import {Mascot} from './Mascot'
import {readMascotSkin,type MascotEmotion} from './mascotSkins'
import {Icon,type IconName} from './icons'
import './MonthWrap.css'

export type Wrap={
  month:string; title:string; complete:boolean; days:number; start:string; end:string; logged_days:number; in_norm:number; protein_avg:number
  water_l:number; water_days:number; workouts:number; minutes:number; tonnage:number
  record:{exercise:string;kg:number;step:number}|null;record_count:number
  breakfast:{name:string;times:number}|null;weight:{from:number;to:number}|null
  active_days:number;strike_days:number;multi_domain_days?:number;habits:number
  food_highlight:{names:string[];times:number;tied:boolean}|null
}
type Chapter='intro'|'training'|'activity'|'food'|'water'|'poster'|'empty'
type Metric={value:number;label:string;icon:IconName;note?:string;places?:number;strike?:boolean}
type Scene={kind:Chapter;kicker:string;title:string;narration:string;emotion:MascotEmotion;metric?:Metric;details:string[]}
const fmt=(n:number,places=1)=>n.toLocaleString('ru-RU',{maximumFractionDigits:places})
const times=(n:number)=>`${n} ${plural(n,'раз','раза','раз')}`
const days=(n:number)=>`${n} ${plural(n,'день','дня','дней')}`
const dateLabel=(iso:string)=>iso.slice(8,10)+'.'+iso.slice(5,7)+'.'+iso.slice(2,4)
const range=(w:Wrap)=>dateLabel(w.start)+' – '+dateLabel(w.end)
const cap=(s:string)=>s.charAt(0).toUpperCase()+s.slice(1)
export const isBusy=(w:Wrap)=>w.active_days>0||w.workouts>0||w.logged_days>0||w.water_days>0||w.habits>0

export function posterMetrics(w:Wrap):Metric[]{
  const out:Metric[]=[]
  if(w.workouts>0)out.push({value:w.workouts,label:'Тренировок',icon:'dumbbell',note:'Завершённые занятия',places:0})
  if(w.strike_days>0)out.push({value:w.strike_days,label:'Ударных дней',icon:'flame',note:'По дневнику',places:0,strike:true})
  else if(w.active_days>0)out.push({value:w.active_days,label:'Активных дней',icon:'bolt',note:'По записям в Nextly',places:0})
  if(w.logged_days>0)out.push({value:w.logged_days,label:'Дней с дневником',icon:'utensils',note:'Записи о питании',places:0})
  if(w.water_days>0)out.push({value:w.water_l,label:'Литров воды',icon:'drop',note:`По записям: ${w.water_days} дн.`,places:3})
  if(!out.length&&w.habits>0)out.push({value:w.habits,label:'Привычки',icon:'tick',note:'Отметки',places:0})
  return out
}

export function slides(w:Wrap):Scene[]{
  const hasData=isBusy(w)
  const out:Scene[]=[{kind:'intro',kicker:'NEXTLY / Личный отчёт',title:w.complete?'Итоги месяца':'Итоги на сегодня',
    narration:hasData?'Давай вместе посмотрим, что ты уже сделал. Каждая запись рассказывает часть твоей истории.':'Пока я не вижу записей за этот период. Покажу, что у нас есть.',
    emotion:hasData?'happy':'encouraging',details:[]}]
  if(!hasData)return [...out,{kind:'empty',kicker:'NEXTLY / Месяц',title:'Новая страница',
    narration:'За выбранный период нет записей питания, воды, завершённых занятий или отметок привычек. Это не оценка твоего месяца — пока нечего подсчитать.',emotion:'calm',details:[]}]
  if(w.workouts>0){
    const details:string[]=[]
    if(w.minutes>0)details.push(w.minutes>=60?`${fmt(w.minutes/60)} ч тренировок по журналу`:`${fmt(w.minutes,0)} мин тренировок по журналу`)
    if(w.record_count>0&&w.record&&w.record.step>0){
      details.push(`${w.record.exercise}: ${fmt(w.record.kg)} кг (+${fmt(w.record.step)} кг к прежнему максимуму)`)
      if(w.record_count>1)details.push(`Рост максимального веса в ${w.record_count} упражнениях`)
    }
    out.push({kind:'training',kicker:'01 / Движение',title:'Твоя сила в деле',
      narration:w.record_count>0&&w.record?'Ты не просто тренировался: по журналу вырос максимальный записанный вес.':'Ты выделял время на тренировки. Это уже конкретная работа над собой.',
      emotion:'workout-done',metric:{value:w.workouts,label:plural(w.workouts,'завершённая тренировка','завершённые тренировки','завершённых тренировок'),icon:'dumbbell',places:0},details})
  }
  if(w.active_days>0||w.habits>0){
    const strike=w.strike_days>0
    const details:string[]=[]
    if(strike)details.push('Как и в итогах недели: активные записи питания, вода, завершённая тренировка или отметка привычки.')
    if(w.multi_domain_days)details.push(`${days(w.multi_domain_days)} с записями в двух и более сферах`)
    if(w.active_days>0&&(!strike||w.active_days!==w.strike_days))details.push(`${days(w.active_days)} с записями из ${w.days} за период`)
    if(w.habits>0)details.push(`${fmt(w.habits,0)} отметок привычек`)
    out.push({kind:'activity',kicker:'02 / Ритм',title:strike?'В твоём ритме есть сила':'Дни в твоём дневнике',
      narration:strike?'Ты возвращался к своим делам и отмечал их в дневнике. Посмотри, сколько ударных дней набралось за этот период.':'В этом месяце у тебя есть записи. Важна сама привычка замечать свои действия.',
      emotion:strike?'celebrate':'encouraging',metric:{value:strike?w.strike_days:w.active_days,label:strike?plural(w.strike_days,'ударный день','ударных дня','ударных дней'):plural(w.active_days,'активный день','активных дня','активных дней'),icon:strike?'flame':'bolt',strike,places:0},details})
  }
  if(w.logged_days>0){
    const f=w.food_highlight
    const names=f?.names.slice(0,3).join(', ')
    const details:string[]=[]
    if(f&&names)details.push(f.tied?`${names}${f.names.length>3?' и ещё записи':''} — одинаково часто (${times(f.times)}).`:`Чаще всего в дневнике: ${names} — ${times(f.times)}.`)
    out.push({kind:'food',kicker:'03 / Питание',title:'Ты замечал, что ешь',
      narration:'Я посмотрел записи питания. Важно, что ты их вёл: так становится проще понимать собственные привычки.',emotion:'eating',
      metric:{value:w.logged_days,label:plural(w.logged_days,'день с записью питания','дня с записями питания','дней с записями питания'),icon:'utensils',places:0},details})
  }
  if(w.water_days>0)out.push({kind:'water',kicker:'04 / Вода',title:'Вода в твоём дневнике',
    narration:'Ты отмечал выпитую воду. Вот сколько получилось по твоим записям — только то, что было в дневнике.',emotion:'happy',
    metric:{value:w.water_l,label:'литров по записям',icon:'drop',places:3},details:[`Вода записана за ${days(w.water_days)}.`]})
  out.push({kind:'poster',kicker:'NEXTLY / Твой результат',title:w.complete?'Итоги месяца':'Итоги на сегодня',narration:'Твой путь в цифрах. Сохрани памятный постер, если хочешь.',
    emotion:'happy',details:[]})
  return out
}

/** Which month the entry card opens by default, only on the first week of a new month. */
export function wrapMonth(today=new Date()):string{
  const d=today.getDate()<=7?new Date(today.getFullYear(),today.getMonth()-1,1):today
  return d.toLocaleDateString('ru-RU',{month:'long'}).toLowerCase()
}

function Count({metric,delay=360}:{metric:Metric;delay?:number}){
  const [shown,setShown]=useState(metric.value)
  useEffect(()=>{
    if(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return
    const start=performance.now()+delay
    setShown(0)
    let frame=0
    function next(now:number){
      const p=Math.min(1,Math.max(0,(now-start)/1050))
      setShown(p===1?metric.value:metric.value*(1-(1-p)**3))
      if(p<1)frame=requestAnimationFrame(next)
    }
    frame=requestAnimationFrame(next)
    return()=>cancelAnimationFrame(frame)
  },[metric.value,delay])
  return <div className="month-story-number" data-strike={metric.strike||undefined}>
    <Icon name={metric.icon} size={45} filled={metric.strike}/>
    <b data-wide={fmt(metric.value,metric.places??1).length>5||undefined} aria-label={fmt(metric.value,metric.places??1)}>{fmt(shown,metric.places??1)}</b>
  </div>
}

export default function MonthWrap({month,onClose}:{month:string;onClose:()=>void}){
  const [w,setW]=useState<Wrap|null>(null)
  const [error,setError]=useState('')
  const [retry,setRetry]=useState(0)
  const [at,setAt]=useState(0)
  const [busy,setBusy]=useState<'share'|'save'|null>(null)
  const [note,setNote]=useState('')
  const locked=useRef(false)
  const close=()=>{if(!locked.current)onClose()}
  useBack(close)
  const [owner]=useState(accountOwner)
  const skin=readMascotSkin()
  const theme=document.documentElement.dataset.theme
  const surface=useRef<HTMLDivElement>(null)
  const dialog=useRef<HTMLDivElement>(null)
  const firstFocus=useRef<HTMLButtonElement>(null)
  const loaded=useRef(false)
  useEffect(()=>{
    let cancelled=false
    setW(null);setError('');setNote('');setAt(0)
    const check=()=>!cancelled&&owner!==null&&accountOwner()===owner
    const retire=()=>{setW(null);setError('Аккаунт изменился. Открой отчёт заново.')}
    window.addEventListener('nextly-account-retired',retire)
    api<Wrap>('/api/month-wrap?month='+encodeURIComponent(month)).then(r=>{
      if(!check())return
      if(r?.month===month)setW(r)
      else setError('Итоги этого месяца пока недоступны.')
    }).catch(()=>{if(check())setError('Не получилось загрузить итоги. Проверь связь.')})
    return()=>{cancelled=true;window.removeEventListener('nextly-account-retired',retire)}
  },[month,retry,owner])
  useEffect(()=>{
    const previous=document.activeElement
    if(!loaded.current){firstFocus.current?.focus();loaded.current=true}
    return()=>{if(previous instanceof HTMLElement&&previous.isConnected)previous.focus()}
  },[])
  const scenes=w?slides(w):[]
  const scene=scenes[at]
  const last=at===scenes.length-1
  const next=(delta:number)=>{if(!locked.current)setAt(i=>Math.min(Math.max(0,i+delta),scenes.length-1))}
  const pointer=useRef<{x:number;y:number;id:number}|null>(null)
  function pointerDown(e:PointerEvent<HTMLDivElement>){
    if(e.button!==0||!(e.target instanceof Element)||e.target.closest('button,a,input')||scene?.kind==='poster')return
    pointer.current={x:e.clientX,y:e.clientY,id:e.pointerId}
  }
  function pointerUp(e:PointerEvent<HTMLDivElement>){
    const p=pointer.current;pointer.current=null
    if(!p||p.id!==e.pointerId||!surface.current)return
    const dx=e.clientX-p.x,dy=e.clientY-p.y
    if(Math.abs(dx)>48&&Math.abs(dx)>Math.abs(dy)*1.4)next(dx<0?1:-1)
    else if(Math.abs(dx)<9&&Math.abs(dy)<9){
      const rect=surface.current.getBoundingClientRect()
      next(e.clientX<rect.left+rect.width/2?-1:1)
    }
  }
  async function action(kind:'share'|'save'){
    if(!w||!isBusy(w)||locked.current||accountOwner()!==owner)return
    locked.current=true;setBusy(kind);setNote('');setError('')
    const body:MonthStory={kind:'wrap',month:w.month,skin:skin.id as 'original'|'lime'|'black',theme:(theme==='green'||theme==='light'||theme==='dark')?theme:undefined}
    try{
      await (kind==='share'?shareStory(body):saveMonthStory(body))
      setNote(kind==='share'?'Проверь аудиторию в редакторе Telegram перед публикацией.':'Постер подготовлен. Подтверди сохранение, если появится окно.')
    }catch(e){setError(e instanceof Error?e.message:'Не удалось подготовить постер. Попробуй ещё раз.')}
    finally{setBusy(null);locked.current=false}
  }

  return <div ref={dialog} className="month-story" role="dialog" aria-modal="true" aria-label={w?`${w.complete?'Итоги месяца':'Итоги на сегодня'}: ${w.title}`:'Итоги месяца'}
    style={{'--month-gym':`url("/images/week-posters/${skin.id}.webp")`} as CSSProperties}
    onKeyDown={e=>{
      if(scenes.length&&(e.key==='ArrowRight'||e.key==='ArrowLeft')){e.preventDefault();next(e.key==='ArrowRight'?1:-1)}
      if(e.key==='Tab'&&dialog.current){
        const focusable=Array.from(dialog.current.querySelectorAll<HTMLElement>('button:not([disabled]),a[href],input:not([disabled]),[tabindex="0"]'))
        if(focusable.length&&(e.shiftKey?document.activeElement===focusable[0]:document.activeElement===focusable.at(-1))){e.preventDefault();(e.shiftKey?focusable.at(-1):focusable[0])?.focus()}
      }
    }}>
    <div className="month-story-shell">
      <header className="month-story-header">
        <div className="month-story-progress" role="progressbar" aria-label="История месяца" aria-valuemin={0} aria-valuemax={scenes.length||1} aria-valuenow={w?at+1:0}>
          {(scenes.length?scenes:[null]).map((_,i)=><i key={i} data-current={w&&i<=at||undefined}/>)}
        </div>
        <div className="month-story-top"><span className="month-story-brand"><i/> NEXTLY <small>{w?cap(w.title):'Месяц'}</small></span>
          <button ref={firstFocus} type="button" className="month-story-close" aria-label="Закрыть итоги" onClick={close} disabled={busy!==null}><Icon name="close" size={24}/></button>
        </div>
      </header>
      {!w||!scene?<div className="month-story-loading" role="status">
        <Mascot decorative skin={skin} emotion={error?'calm':'thinking'}/>
        <p>{error||'Некс собирает твою историю…'}</p>
        {error&&<button className="btn" onClick={()=>setRetry(n=>n+1)}>Повторить</button>}
      </div>:scene.kind==='poster'?<div className="month-story-final" key="poster">
        <MonthlyPoster w={w} skin={skin}/>
        <p className="month-story-privacy">На постере только общие цифры. Записи о блюдах, весе и конкретных упражнениях остаются в твоём дневнике. Публикацию подтверждаешь ты.</p>
        <div className="month-story-actions">
          {canStory()&&<button className="btn" disabled={busy!==null} onClick={()=>action('share')}>{busy==='share'?'Готовим историю…':'В историю'}</button>}
          <button className={canStory()?'btn btn-ghost':'btn'} disabled={busy!==null} onClick={()=>action('save')}>{busy==='save'?'Готовим файл…':'Сохранить постер'}</button>
          <button className="month-story-link" disabled={busy!==null} onClick={()=>next(-1)}>← К предыдущей главе</button>
        </div>
        {note&&<p role="status" className="month-story-feedback">{note}</p>}
        {error&&<p role="alert" className="month-story-feedback">{error}</p>}
      </div>:<div ref={surface} className="month-story-body" key={scene.kind} onPointerDown={pointerDown} onPointerUp={pointerUp} onPointerCancel={()=>{pointer.current=null}}>
        <article className="month-story-scene" aria-label={scene.title} aria-live="polite" data-chapter={scene.kind}>
          {scene.kind==='intro'?<div className="month-story-intro">
            <p className="month-story-eyebrow">Твой личный отчёт</p>
            <div className="month-story-hero-art"><Mascot decorative skin={skin} emotion={scene.emotion}/></div>
            <div className="month-story-intro-copy"><h1>{cap(w.title)}<em>{scene.title}</em></h1><time>{range(w)}</time></div>
          </div>:<><div className="month-story-chapter-head"><p className="month-story-eyebrow">{scene.kicker}</p><div className="month-story-avatar"><Mascot decorative skin={skin} emotion={scene.emotion}/></div></div>
            <h1>{scene.title}</h1>
            {scene.metric&&<div className="month-story-hero-stat"><Count metric={scene.metric}/><span>{scene.metric.label}</span></div>}
          </>}
          <div className="month-story-narration"><span className="month-story-eyebrow">НЕКС <i/></span><p>{scene.narration}</p></div>
          {!!scene.details.length&&<ul className="month-story-details">{scene.details.map((d,i)=><li key={i}>{d}</li>)}</ul>}
        </article>
      </div>}
      {!!w&&!!scene&&scene.kind!=='poster'&&<footer className="month-story-nav">
        <button type="button" disabled={at===0} aria-label="Назад" onClick={()=>next(-1)} className="month-story-prev">←</button>
        <button className="btn" onClick={()=>last?close():next(1)}>{last?'Готово':at===0?'Начать':scenes[at+1]?.kind==='poster'?'Показать постер':'Дальше'} {!last&&<span aria-hidden="true">→</span>}</button>
        {isBusy(w)&&<button className="month-story-link" aria-label="К постеру" onClick={()=>setAt(scenes.length-1)}>К постеру ›</button>}
        <span className="month-story-page">{at+1} / {scenes.length}</span>
      </footer>}
    </div>
  </div>
}
function MonthlyPoster({w,skin}:{w:Wrap;skin:ReturnType<typeof readMascotSkin>}){
  const metrics=posterMetrics(w)
  return <section className="month-story-poster" aria-label="Постер итогов месяца">
    <div className="month-story-poster-brand"><i/>NEXTLY</div>
    <div className="month-story-poster-hero">
      <div className="month-story-poster-title"><h1>Итоги<br/><em>{w.complete?'месяца':'на сегодня'}</em></h1><span>{cap(w.title)}</span><time>{range(w)}</time></div>
      <div className="month-story-poster-nex"><Mascot decorative skin={skin} emotion="happy"/></div>
    </div>
    <div className="month-story-poster-metrics" data-count={metrics.length}>
      {metrics.map((m,i)=><div key={m.label} className="month-story-poster-metric" style={{'--month-delay':`${.36+i*.15}s`} as CSSProperties}>
        <Count metric={m} delay={360+i*150}/><span>{m.label}</span><small>{m.note}</small>
      </div>)}
    </div>
  </section>
}
