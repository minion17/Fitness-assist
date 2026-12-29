// A private 9:16 preview; only the person's explicit share/save action creates media.
import { useRef, useState } from 'react'
import type { WeekDay } from './Home'
import { canStory, shareStory, saveWeekStory, type WeekStory } from './story'
import { fmt, period, summarizeWeek, weekDay } from './weekRecapData'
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
  const s=summarizeWeek(days,goal,streak,weightDelta)
  const end=days.at(-1)?.date
  const skin=readMascotSkin()
  const title=period(days[0]?.date??'',end??'')
  const theme=document.documentElement.dataset.theme
  const body:WeekStory={kind:'week',week_end:end,motion,skin:skin.id as WeekStory['skin'],theme:(theme==='green'||theme==='light'||theme==='dark')?theme:undefined}
  const full=days.length===7
  async function action(kind:'share'|'save') {
    if(locked.current||!full)return
    locked.current=true;setBusy(kind);setError('');setNote('')
    try {
      const format=await (kind==='share'?shareStory(body):saveWeekStory(body))
      if(motion&&format==='png')setNote('Видео сейчас недоступно. Подготовлен статичный PNG.')
      else setNote(kind==='share'?'Проверь аудиторию в редакторе Telegram перед публикацией.':'Файл подготовлен. Подтверди сохранение, если появится окно.')
    } catch(e) {
      setError(e instanceof Error?e.message:'Не удалось подготовить файл. Попробуй ещё раз.')
    } finally {locked.current=false;setBusy(null)}
  }
  const maxWater=Math.max(1,...days.map(d=>d.water_ml))
  const metrics=[
    {value:fmt(s.workouts,0),label:'Тренировок',note:'За 7 дней'},
    {value:fmt(s.streak,0),label:'Дней подряд',note:'Серия активности'},
    {value:fmt(s.water),label:'Л воды в среднем',note:s.waterDays?`По записям: ${s.waterDays} дн.`:'Нет записей'},
    {value:(s.weightDelta!==null&&s.weightDelta>0?'+':'')+fmt(s.weightDelta),label:'Кг за неделю',note:s.weightDelta===null?'Нужны 2 замера':'Первый и последний замер'}
  ]
  return <div className="recap week-recap" role="dialog" aria-modal="true" aria-label="Итоги недели">
    <header className="week-recap-top"><span>Твой отчёт</span><button className="recap-close" aria-label="Закрыть" disabled={busy!==null} onClick={onClose}>✕</button></header>
    <article className="week-poster" aria-label="Постер итогов недели" data-skin={skin.id} data-motion={motion?'on':'off'} style={{'--week-gym': `url("/images/week-posters/${skin.id}.webp")`} as React.CSSProperties}>
      <div className="week-poster-brand"><b><i/>NEXTLY</b></div>
      <div className="week-poster-hero"><div className="week-poster-title"><h1>Итоги<br/><em>недели</em></h1><time>{title}</time></div>
        <div className="week-poster-nex">{motion?<Mascot skin={skin} decorative emotion="happy"/>:<img src={mascotImage(skin,"happy")} alt=""/>}</div>
      </div>
      <section className="week-poster-activity" aria-label="Ритм недели">
        <div className="week-chart-heading"><h2>Ритм недели</h2><span>7 дней</span></div>
        <div className="week-chart" role="group" aria-label="Тренировки, вода и питание по дням">
          <span/>{days.map(d=><span className="week-chart-day" key={d.date}>{weekDay(d.date)}</span>)}
          <span className="week-chart-label">Тренировки<small>кол-во</small></span>{days.map(d=><span key={d.date+'-training'} className="week-chart-workout" data-active={d.workouts>0||undefined} aria-label={weekDay(d.date)+': '+d.workouts+' тренировок'}>{d.workouts||'—'}</span>)}
          <span className="week-chart-label">Вода<small>литры</small></span>{days.map(d=><span key={d.date+'-water'} className="week-chart-water" aria-label={weekDay(d.date)+': '+(d.water_ml?fmt(d.water_ml/1000)+' л':'нет записи')}><i style={{height:`${d.water_ml>0?Math.max(14,d.water_ml/maxWater*100):0}%`}} data-active={d.water_ml>0||undefined}/><b>{d.water_ml>0?fmt(d.water_ml/1000):'—'}</b></span>)}
          <span className="week-chart-label">Калории<small>% цели</small></span>{days.map((d,i)=>{
            const target=d.goal??goal
            const pct=d.kcal>0&&target&&target>0?Math.round(d.kcal/target*100):null
            return <span key={d.date+'-food'} className="week-chart-food" data-status={s.statuses[i]} aria-label={weekDay(d.date)+': '+(pct!==null?pct+'% цели':d.kcal>0?'записано, цель не задана':'нет записи')}>{pct!==null?pct+'%':d.kcal>0?'✓':'—'}</span>
          })}
        </div>
        <p>— нет записей{days.some(d=>d.kcal>0&&!(d.goal??goal))?' · ✓ записано без цели':''}</p>
      </section>
      <section className="week-poster-metrics">{metrics.map((m)=><div key={m.label} data-accent={m.value!=='—'||undefined}><b>{m.value}</b><span>{m.label}</span><small>{m.note}</small></div>)}</section>


    </article>
    <div className="week-poster-controls">
      <label className="week-poster-motion"><span><Icon name="sparkles" size={18}/> Живой Некс <small>{motion?'Видео MP4':'Постер PNG'}</small></span><input type="checkbox" checked={motion} onChange={e=>setMotion(e.target.checked)} disabled={busy!==null}/></label>
      <p className="week-poster-private">В постере видны твои показатели. Для истории и сохранения через Telegram создаётся временная ссылка. Публикацию подтверждаешь ты.</p>
      {canStory()&&<button className="btn" disabled={busy!==null||!full} onClick={()=>action('share')}>{busy==='share'?'Готовим историю…':'В историю'}</button>}
      <button className={canStory()?'btn btn-ghost':'btn'} disabled={busy!==null||!full} onClick={()=>action('save')}>{busy==='save'?'Готовим файл…':'Сохранить постер'}</button>
      {note&&<p role="status" className="sub">{note}</p>}{error&&<p role="alert" className="error">{error}</p>}
      <button className="week-poster-next" disabled={busy!==null} onClick={onClose}>Дальше</button>
    </div>
  </div>
}
