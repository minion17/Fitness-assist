// A private 9:16 preview; only the person's explicit share/save action creates media.
import { useEffect, useRef, useState } from 'react'
import { useBack } from './back'
import type { WeekDay } from './Home'
import { canStory, shareStory, saveWeekStory, type WeekStory } from './story'
import { countWeekMetric, period, summarizeWeek, WEEK_COUNT_END_MS } from './weekRecapData'
import { Mascot } from './Mascot'
import { readMascotSkin, mascotImage } from './mascotSkins'
import { Icon } from './icons'
import './weekRecapPoster.css'

export default function WeekRecap({days,goal,streak,weightDelta,onClose}:{
  days:WeekDay[];goal:number|null;streak:number;weightDelta:number|null;onClose:()=>void
}) {
  const [motion,setMotion]=useState(()=>!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  const [busy,setBusy]=useState<'share'|'save'|null>(null)
  const [note,setNote]=useState('')
  const [error,setError]=useState('')
  const locked=useRef(false)
  const dialog=useRef<HTMLDivElement>(null),closeButton=useRef<HTMLButtonElement>(null)
  const close=()=>{if(!locked.current)onClose()}
  useBack(close)
  useEffect(()=>{
    const previous=document.activeElement
    const oldOverflow=document.body.style.overflow
    document.body.style.overflow='hidden'
    closeButton.current?.focus({preventScroll:true})
    return()=>{
      document.body.style.overflow=oldOverflow
      if(previous instanceof HTMLElement&&previous.isConnected)previous.focus({preventScroll:true})
    }
  },[])
  const s=summarizeWeek(days,goal,streak,weightDelta)
  const end=days.at(-1)?.date
  const skin=readMascotSkin()
  const title=period(days[0]?.date??'',end??'')
  const dateParts=title.match(/^(\d+–\d+) (.+)$/)
  const theme=document.documentElement.dataset.theme
  const body:WeekStory={kind:'week',week_end:end,motion,skin:skin.id as WeekStory['skin'],theme:(theme==='green'||theme==='light'||theme==='dark')?theme:undefined}
  const full=days.length===7
  async function action(kind:'share'|'save') {
    if(locked.current||!full)return
    locked.current=true;dialog.current?.focus({preventScroll:true});setBusy(kind);setError('');setNote('')
    try {
      const format=await (kind==='share'?shareStory(body):saveWeekStory(body))
      if(motion&&format==='png')setNote('Видео сейчас недоступно. Подготовлен статичный PNG.')
      else setNote(kind==='share'?'Проверь аудиторию в редакторе Telegram перед публикацией.':'Файл подготовлен. Подтверди сохранение, если появится окно.')
    } catch(e) {
      setError(e instanceof Error?e.message:'Не удалось подготовить файл. Попробуй ещё раз.')
    } finally {locked.current=false;setBusy(null)}
  }
  const metrics: Metric[]=[
    {value:s.workouts,tone:'training',places:0,label:'Тренировок',note:'За 7 дней'},
    {value:s.strikeDays,tone:'streak',places:0,label:'Ударных дней',note:'За 7 дней'},
    {value:s.water,tone:'water',places:1,label:'Л воды в среднем',note:s.waterDays?`По записям: ${s.waterDays} дн.`:'Нет записей'},
    {value:s.weightDelta,tone:'weight',places:1,signed:true,label:'Кг за неделю',note:s.weightDelta===null?'Нужны 2 замера':'Первый и последний замер'}
  ]
  return <div ref={dialog} className="recap week-recap" role="dialog" aria-modal="true" aria-label="Итоги недели" tabIndex={-1}
    onKeyDown={e=>{
      if(e.key!=='Tab'||!dialog.current)return
      const focusable=Array.from(dialog.current.querySelectorAll<HTMLElement>('button:not([disabled]),a[href],input:not([disabled]),summary,[tabindex="0"]'))
      const active=document.activeElement
      const edge=e.shiftKey?focusable.at(-1):focusable[0]
      if(!focusable.length||!focusable.includes(active as HTMLElement)||(e.shiftKey?active===focusable[0]:active===focusable.at(-1))){
        e.preventDefault();(edge??dialog.current).focus({preventScroll:true})
      }
    }}>
    <header className="week-recap-top"><span>Твой отчёт</span><button ref={closeButton} className="recap-close" aria-label="Закрыть" disabled={busy!==null} onClick={close}>✕</button></header>
    <article className="week-poster" aria-label="Постер итогов недели" data-skin={skin.id} data-motion={motion?'on':'off'} style={{'--week-gym': `url("/images/week-posters/${skin.id}.webp")`} as React.CSSProperties}>
      <div className="week-poster-brand"><b><i/>NEXTLY</b></div>
      <div className="week-poster-hero"><div className="week-poster-title"><h1>Итоги<br/><em>недели</em></h1><time className="week-poster-date">{dateParts?<><b>{dateParts[1]}</b>{' '}<span>{dateParts[2]}</span></>:<span className="week-date-cross">{title}</span>}</time></div>
        <div className="week-poster-nex">{motion?<Mascot skin={skin} decorative emotion="happy"/>:<img src={mascotImage(skin,"happy")} alt=""/>}</div>
      </div>
      <WeekMetrics metrics={metrics} motion={motion}/>
    </article>
    <div className="week-poster-controls">
      <label className="week-poster-motion"><span><Icon name="sparkles" size={18}/> Живой Некс <small>{motion?'Видео MP4':'Постер PNG'}</small></span><input type="checkbox" checked={motion} onChange={e=>setMotion(e.target.checked)} disabled={busy!==null}/></label>
      <p className="week-poster-private">В постере видны твои показатели. Для истории и сохранения через Telegram создаётся временная ссылка. Публикацию подтверждаешь ты.</p>
      {canStory()&&<button className="btn" disabled={busy!==null||!full} onClick={()=>action('share')}>{busy==='share'?'Готовим историю…':'В историю'}</button>}
      <button className={canStory()?'btn btn-ghost':'btn'} disabled={busy!==null||!full} onClick={()=>action('save')}>{busy==='save'?'Готовим файл…':'Сохранить постер'}</button>
      {note&&<p role="status" className="sub">{note}</p>}{error&&<p role="alert" className="error">{error}</p>}
      <button className="week-poster-next" disabled={busy!==null} onClick={close}>Дальше</button>
    </div>
  </div>
}

type Metric={value:number|null;tone:'training'|'streak'|'water'|'weight';places:number;signed?:boolean;label:string;note:string}
function WeekMetrics({metrics,motion}:{metrics:Metric[];motion:boolean}) {
  const [elapsed,setElapsed]=useState(0)
  const animate=motion&&!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  useEffect(()=>{
    if(!animate){setElapsed(WEEK_COUNT_END_MS);return}
    setElapsed(0)
    const start=performance.now()
    let frame=0
    const advance=(now:number)=>{
      const time=Math.min(WEEK_COUNT_END_MS,Math.max(0,now-start))
      setElapsed(time)
      if(time<WEEK_COUNT_END_MS) frame=requestAnimationFrame(advance)
    }
    frame=requestAnimationFrame(advance)
    return ()=>cancelAnimationFrame(frame)
  },[animate])
  return <section className="week-poster-metrics" aria-label="Показатели недели">
    {metrics.map((m,index)=>{
      const final=countWeekMetric(m.value,WEEK_COUNT_END_MS,index,m.places,m.signed)
      const shown=animate?countWeekMetric(m.value,elapsed,index,m.places,m.signed):final
      return <div key={m.label} data-tone={m.tone} data-accent={m.value!==null||undefined}>
        <div className="week-metric-number"><Icon name={m.tone==='training'?'dumbbell':m.tone==='streak'?'flame':m.tone==='water'?'drop':'scale'} size={34} filled={m.tone==='streak'}/><b aria-label={final} data-wide={final.length>4||undefined}>{shown}</b></div><span className="week-metric-label">{m.label}</span><small>{m.note}</small>
      </div>
    })}
  </section>
}
