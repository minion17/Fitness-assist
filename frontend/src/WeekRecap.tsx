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
  const metrics=[
    {value:fmt(s.workouts,0),label:'Тренировок',note:'За 7 дней'},
    {value:fmt(s.streak,0),label:'Дней подряд',note:'Серия активности'},
    {value:fmt(s.water),label:'Л воды в среднем',note:s.waterDays?`По записям: ${s.waterDays} дн.`:'Нет записей'},
    {value:(s.weightDelta!==null&&s.weightDelta>0?'+':'')+fmt(s.weightDelta),label:'Кг за неделю',note:s.weightDelta===null?'Нужны 2 замера':'Первый и последний замер'}
  ]
  return <div className="recap week-recap" role="dialog" aria-modal="true" aria-label="Итоги недели">
    <header className="week-recap-top"><span>Твой отчёт</span><button className="recap-close" aria-label="Закрыть" disabled={busy!==null} onClick={onClose}>✕</button></header>
    <article className="week-poster" aria-label="Постер итогов недели" data-skin={skin.id} style={{'--week-gym': `url("/images/week-posters/${skin.id}.webp")`} as React.CSSProperties}>
      <div className="week-poster-brand"><b><i/>NEXTLY</b><time>{title}</time></div>
      <div className="week-poster-hero"><div><h1>Итоги<br/><em>недели</em></h1><p>Движение вперёд,<br/>шаг за шагом</p></div>
        <div className="week-poster-nex">{motion?<Mascot skin={skin} decorative emotion="happy"/>:<img src={mascotImage(skin,"happy")} alt=""/>}</div>
      </div>
      <section className="week-poster-main">
        <div className="week-poster-ring" style={{'--recap-progress':`${(s.norm??0)/Math.max(1,days.length)*100}%`} as React.CSSProperties}><div><b>{fmt(s.norm,0)}</b><small>из {days.length}</small></div></div>
        <div className="week-poster-norm"><h2>Дней в норме</h2><p>калорий (±10%)</p><p>Питание: {s.foodDays} из {days.length}</p>
          <div className="week-poster-days" aria-label="Питание по дням">{days.map((d,i)=><span key={d.date} data-status={s.statuses[i]} title={s.statuses[i]==='norm'?'В норме':s.statuses[i]==='logged'?'Есть запись':'Нет записи'}><i/>{weekDay(d.date)}</span>)}</div>
        </div>
      </section>
      <section className="week-poster-metrics">{metrics.map((m,i)=><div key={m.label} data-accent={i===1||undefined}><b>{m.value}</b><span>{m.label}</span><small>{m.note}</small></div>)}</section>
      {s.best?<p className="week-poster-best"><b>Ближе всего к норме</b>{weekDay(s.best.date)} · {fmt(s.best.kcal,0)} из {fmt(s.best.target!,0)} ккал</p>:<p className="week-poster-best">Каждая запись помогает видеть картину.</p>}
      <footer>ДНЕВНИК / ТРЕНИРОВКИ / ПРОГРЕСС</footer>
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
