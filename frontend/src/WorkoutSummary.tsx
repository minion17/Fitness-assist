import './WorkoutSummary.css'
import { useEffect, useState, type ReactNode, type CSSProperties } from 'react'
import { Mascot } from './Mascot'
import { mascotImage, readMascotSkin } from './mascotSkins'
import { Icon } from './icons'
import { Chevron } from './ui'
import {useBack} from './back'
import { NexInsight } from './NexNote'
import { createWorkoutCard, downloadWorkoutCard, workoutCaption, workoutMetrics, workoutCompletion, workoutPresentationTitle, workoutPosterDate, type WorkoutResult } from './workoutShare'

export default function WorkoutSummary({ result, records, effort, recovery, onExit, celebrate=false }: {
  result: WorkoutResult; records: string[]; effort?: ReactNode; recovery?: string; onExit: () => void; celebrate?: boolean
}) {
  useBack(onExit)
  const [skin] = useState(readMascotSkin)
  const [card, setCard] = useState<File | null>(null)
  const [preparing, setPreparing] = useState(true)
  const [cardUrl, setCardUrl] = useState('')
  const [sharing, setSharing] = useState(false)
  const [message, setMessage] = useState('')
  const [cardAttempt, setCardAttempt] = useState(0)
  // History may be scrolled; a new result starts with the complete poster visible.
  useEffect(() => { window.scrollTo(0,0) }, [result.completedAt])
  useEffect(() => {
    let stale = false, url = ''
    createWorkoutCard(result, mascotImage(skin, 'workout-done'), skin.id).then(file => {
      if (!stale) {
        if (URL.createObjectURL) { url = URL.createObjectURL(file); setCardUrl(url) }
        setCard(file); setPreparing(false)
      }
    }).catch(() => { if (!stale) { setPreparing(false); setMessage('Не удалось подготовить карточку. Попробуй ещё раз.') } })
    return () => { stale = true; if (url) URL.revokeObjectURL(url) }
  }, [result, skin, cardAttempt])
  const share = async () => {
    if (!card) { setMessage(''); setPreparing(true); setCardAttempt(n => n + 1); return }
    setSharing(true); setMessage('')
    try {
      if (navigator.share && navigator.canShare?.({ files: [card] })) {
        await navigator.share({ files: [card], title: result.title, text: workoutCaption(result) })
      } else {
        downloadWorkoutCard(card)
        setMessage('Карточка скачана — её можно отправить в любой чат.')
      }
    } catch (error) {
      if (!(typeof error === 'object' && error !== null && 'name' in error && error.name === 'AbortError')) setMessage('Не удалось поделиться. Можно скачать карточку ниже.')
    } finally { setSharing(false) }
  }
  const progress=workoutCompletion(result)
  const presented=workoutPresentationTitle(result.title)
  const metrics=workoutMetrics(result)
  const posterStyle={'--workout-gym':`url("/images/week-posters/${skin.id}.webp")`,'--poster-accent':getComputedStyle(document.documentElement).getPropertyValue('--accent-text').trim()||'var(--accent-display)'} as CSSProperties
  return <section className="workout-summary workout-summary-page" aria-label="Итоги тренировки">
    <article className={`workout-poster${celebrate?" workout-poster-enter":""}`} style={posterStyle} aria-label="Постер тренировки">
      <div className="workout-poster-brand"><span><i/> NEXTLY</span><span className="workout-result-kicker"><Icon name="tick" size={16}/> Тренировка завершена</span></div>
      <header className="workout-result-head">
        <div><h1>Итоги <em>тренировки</em></h1>
          <time className="workout-poster-date" dateTime={result.completedAt}><b>{workoutPosterDate(result.completedAt)}</b></time>
          <p className="workout-program-title" title={result.title}>{presented.day&&<span className="workout-day-tag">{presented.day}</span>}<strong>{presented.name}</strong></p>
        </div>
        <Mascot emotion="workout-done" progress={100} skin={skin} />
      </header>
      <div className="workout-result-progress">
        <div className="workout-progress-label"><span><Icon name="check" size={22}/> Выполнено подходов</span><strong>{result.sets}{progress.planned!==null&&<small> / {progress.planned}</small>}</strong></div>
        {progress.planned!==null&&<div className="workout-completion-rail" role="progressbar" aria-label="Выполнено подходов" aria-valuenow={Math.min(result.sets,progress.planned)} aria-valuemin={0} aria-valuemax={progress.planned} aria-valuetext={progress.readable}><i style={{width:`${progress.percent}%`}}/></div>}
        <span className="sr-only">{progress.readable}</span>
      </div>
      <div className="workout-summary-grid">
        {[metrics[0],metrics[2]].map((metric,i)=><div key={metric.label}>
          <div className="workout-stat-line"><Icon name={i===0?'clock':result.tonnage>0?'dumbbell':'bolt'} size={29}/><b data-long={metric.value.length>5||undefined}>{metric.value}</b></div>
          <span>{metric.label}</span>
        </div>)}
      </div>
      {result.xp>0&&<div className="workout-poster-footer"><b><Icon name="sparkles" size={16}/> +{result.xp} XP</b></div>}
    </article>
    <div className="workout-summary-panel">
    {result.note && <p className="sub workout-result-note"><Icon name="sparkles" size={16}/>{result.note}</p>}
    {records.length > 0 && <div className="workout-result-records"><Icon name="trophy" /><div><b>Личные рекорды</b>{records.map(record => <p key={record}>{record}</p>)}</div></div>}
    <details className="workout-result-details"><summary><span className="workout-disclosure-title"><Icon name="list" size={19}/> <b>Что получилось</b></span><span>{result.exercises.length} упр. <Chevron /></span></summary>
      <div className="workout-exercise-list">{result.exercises.map((exercise,i)=>{
        const stats=[{value:progress.planned!==null&&exercise.plannedSets>0?`${exercise.sets} / ${exercise.plannedSets}`:String(exercise.sets),label:'подх.'},
          ...(exercise.reps>0?[{value:exercise.reps.toLocaleString('ru-RU'),label:'повт.'}]:[]),
          ...(exercise.seconds>0?[{value:exercise.seconds.toLocaleString('ru-RU'),label:'сек'}]:[]),
          ...(exercise.maxWeight>0?[{value:exercise.maxWeight.toLocaleString('ru-RU',{maximumFractionDigits:2}),label:'кг макс.'}]:[])]
        return <div className="workout-result-exercise" key={i}>
          <span className="workout-exercise-index" aria-hidden="true">{String(i+1).padStart(2,'0')}</span>
          <div className="workout-exercise-copy"><b>{exercise.name}</b>
            <div className="workout-exercise-stats">{stats.map(stat=><span key={stat.label}><strong>{stat.value}</strong><small>{stat.label}</small></span>)}</div>
          </div>
        </div>
      })}</div>
    </details>
    {effort}
    {(result.tip || recovery) && <details className="workout-result-advice"><summary><span className="workout-disclosure-title"><Icon name="heart" size={19}/> <b>Восстановление</b></span><Chevron/></summary><NexInsight title="После тренировки" items={[result.tip, recovery].filter((x): x is string => Boolean(x))} nested/></details>}
    <div className="workout-result-actions"><button className="btn workout-result-share" disabled={preparing || sharing} onClick={share}><Icon name="share" />{preparing ? 'Готовим карточку…' : sharing ? 'Открываем…' : card ? 'Поделиться результатом' : 'Повторить подготовку карточки'}</button>
      <button className="link workout-result-done" onClick={onExit}>Готово</button></div>
    {message && <p className="sub" role="status">{message}</p>}
    {cardUrl && card && <a className="link workout-result-download" href={cardUrl} download={card.name}>Скачать PNG</a>}
    </div>
  </section>
}
