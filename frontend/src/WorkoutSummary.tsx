import './WorkoutSummary.css'
import { useEffect, useState, type ReactNode } from 'react'
import { Mascot } from './Mascot'
import { mascotImage, readMascotSkin } from './mascotSkins'
import { Icon } from './icons'
import { Chevron } from './ui'
import { NexInsight } from './NexNote'
import { createWorkoutCard, downloadWorkoutCard, workoutCaption, workoutMetrics, type WorkoutResult } from './workoutShare'

export default function WorkoutSummary({ result, records, effort, recovery, onExit, celebrate=false }: {
  result: WorkoutResult; records: string[]; effort?: ReactNode; recovery?: string; onExit: () => void; celebrate?: boolean
}) {
  const [skin] = useState(readMascotSkin)
  const [card, setCard] = useState<File | null>(null)
  const [preparing, setPreparing] = useState(true)
  const [cardUrl, setCardUrl] = useState('')
  const [sharing, setSharing] = useState(false)
  const [message, setMessage] = useState('')
  const [cardAttempt, setCardAttempt] = useState(0)
  useEffect(() => {
    let stale = false, url = ''
    createWorkoutCard(result, mascotImage(skin, 'workout-done')).then(file => {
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
  return <section className="card workout-summary" aria-label="Итоги тренировки">
    <div className={`workout-poster${celebrate?" workout-poster-enter":""}`}>
      <div className="workout-poster-brand"><span><i/> NEXTLY</span><time dateTime={result.completedAt}>{new Date(result.completedAt).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })}</time></div>
      <header className="workout-result-head">
        <div><span className="workout-result-kicker"><Icon name="tick" size={15}/> Тренировка завершена</span><h1><span>Ещё одна</span><em>тренировка</em><span>позади.</span></h1><p className="sub">{result.title}</p></div>
        <Mascot emotion="workout-done" progress={100} skin={skin} />
      </header>
      <div className="workout-result-progress">
        <div><b>{result.plannedSets == null ? 'Твоя тренировка' : 'Выполнено подходов'}</b><span>{result.plannedSets == null ? `${result.exercises.length} упр.` : `${result.sets} / ${result.plannedSets}`}</span></div>
        <div className="workout-result-segments" aria-hidden="true">{Array.from({ length: Math.min(12, Math.max(1, result.plannedSets ?? result.exercises.length)) }, (_, i) => <i key={i} className={result.plannedSets == null || i < Math.round(result.sets / Math.max(1, result.plannedSets) * Math.min(12, Math.max(1, result.plannedSets))) ? 'complete' : ''} />)}</div>
        <span className="sr-only">Выполнено {result.sets}{result.plannedSets == null ? '' : ` из ${result.plannedSets}`} подходов</span>
      </div>
      <div className="workout-summary-grid">{workoutMetrics(result).map(metric => <div key={metric.label}><b>{metric.value}</b><span>{metric.label}</span></div>)}</div>
      <div className="workout-poster-footer"><span>Сильнее с каждой тренировкой.</span>{result.xp > 0 && <b>+{result.xp} XP</b>}</div>
    </div>
    {result.note && <p className="sub workout-result-note">{result.note}</p>}
    {records.length > 0 && <div className="workout-result-records"><Icon name="trophy" /><div><b>Личные рекорды</b>{records.map(record => <p key={record}>{record}</p>)}</div></div>}
    <details className="workout-result-details"><summary>Что получилось <span>{result.exercises.length} упр. <Chevron dir="right" /></span></summary>
      <div>{result.exercises.map((exercise, i) => <div className="workout-result-exercise" key={i}><b>{exercise.name}</b><span>{exercise.sets}{result.plannedSets == null ? '' : ` из ${exercise.plannedSets}`} подх. · {exercise.seconds ? `${exercise.seconds} сек` : `${exercise.reps} повт.`}{exercise.maxWeight > 0 ? ` · до ${exercise.maxWeight.toLocaleString('ru-RU')} кг` : ''}</span></div>)}</div>
    </details>
    {effort}
    <div className="workout-result-actions"><button className="btn workout-result-share" disabled={preparing || sharing} onClick={share}><Icon name="share" />{preparing ? 'Готовим карточку…' : sharing ? 'Открываем…' : card ? 'Поделиться результатом' : 'Повторить подготовку карточки'}</button>
      <button className="link workout-result-done" onClick={onExit}>Готово</button></div>
    {message && <p className="sub" role="status">{message}</p>}
    {cardUrl && card && <a className="link workout-result-download" href={cardUrl} download={card.name}>Скачать PNG</a>}
    {(result.tip || recovery) && <details className="workout-result-advice"><summary><span>Восстановление</span><Chevron/></summary><NexInsight title="После тренировки" items={[result.tip, recovery].filter((x): x is string => Boolean(x))} nested/></details>}
  </section>
}
