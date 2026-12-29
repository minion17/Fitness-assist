// A private 9:16 preview; only the person's explicit share/save action creates media.
import { useRef, useState } from 'react'
import type { WeekDay } from './Home'
import { canStory, shareStory, saveWeekStory, type WeekStory } from './story'
import { fmt, period, summarizeWeek, weekDay } from './weekRecapData'
import { Mascot } from './Mascot'
import { readMascotSkin, mascotImage } from './mascotSkins'
import { Icon, type IconName } from './icons'
import { storedAccent } from './theme'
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
  const [dates,month]=period(days[0]?.date??'',end??'')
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
  const metrics:{icon:IconName;value:string;label:string;note:string}[]=[
    {icon:'dumbbell',value:fmt(s.workouts,0),label:'Тренировок',note:'За 7 дней'},
    {icon:'flame',value:fmt(s.activeDays,0),label:'Ударных дней',note:s.streak?`Серия сейчас: ${s.streak} дн.`:'За 7 дней'},
    {icon:'drop',value:fmt(s.water),label:'Л воды в среднем',note:s.waterDays?`По записям: ${s.waterDays} дн.`:'Нет записей'},
    {icon:'scale',value:(s.weightDelta!==null&&s.weightDelta>0?'+':'')+fmt(s.weightDelta),label:'Кг за неделю',note:s.weightDelta===null?'Нужны 2 замера':'Первый и последний замер'}
  ]
  const peak=Math.max(1,...days.map((d,i)=>Math.max(d.kcal,s.targets[i]*1.1)))
  return <div className="recap week-recap" role="dialog" aria-modal="true" aria-label="Итоги недели">
    <header className="week-recap-top"><span>Твой отчёт</span><button className="recap-close" aria-label="Закрыть" disabled={busy!==null} onClick={onClose}>✕</button></header>
    <article className="week-poster" style={theme==='light'?{'--accent':storedAccent()} as React.CSSProperties:undefined} aria-label="Постер итогов недели">
      <div className="week-poster-hall" aria-hidden="true"/>
      <div className="week-poster-brand"><i/>NEXTLY</div>
      <h1>Итоги<em>недели</em></h1>
      <time><b>{dates}</b>{month}</time>
      <div className="week-poster-nex">{motion?<Mascot skin={skin} decorative emotion="happy"/>:<img src={mascotImage(skin,"happy")} alt=""/>}</div>
      <section className="week-poster-metrics">{metrics.map((m,i)=><div key={m.label} data-accent={i===1||undefined}><b><Icon name={m.icon}/>{m.value}</b><span>{m.label}</span><small>{m.note}</small></div>)}</section>
      <section className="week-poster-kcal"><h2>Калории по дням<em>{s.norm===null?'пока нет записей':`в норме ${s.norm} из ${days.length}`}</em></h2>
        <div className="week-poster-days">{days.map((d,i)=><span key={d.date} data-status={s.statuses[i]} title={`${Math.round(d.kcal)} ккал`}>
          <i><u style={{height:d.kcal?`max(19%, ${d.kcal/peak*100}%)`:0}}/>{s.targets[i]>0&&<s style={{bottom:`${s.targets[i]/peak*100}%`}}/>}</i>{weekDay(d.date)}</span>)}</div>
        <p>{s.avgKcal===null?'Запиши еду, и здесь появится картина недели':`В среднем ${fmt(s.avgKcal,0)} ккал в день${s.best?` · ближе всего к норме ${weekDay(s.best.date)}`:''}`}</p>
      </section>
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
