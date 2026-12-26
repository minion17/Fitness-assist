// Home: the user's own daily checks (sleep, steps, no sweets...). One tap ticks today; a tick keeps the streak.
import { useEffect, useState } from 'react'
import { api, postJson, tgUser } from './telegram'
import { isSupplementHabitTitle, useHealthPreview } from './healthPreviewState'
import './SupplementToday.css'
import { enqueue, unreachable } from './offline'
import { Chevron } from './ui'
import { Icon } from './icons'
import { Mascot } from './Mascot'
import { useBack } from './back'
import { haptic } from './haptics'
import Faq from './Faq'

export type Habit = { id: number; title: string; emoji: string; done: boolean; streak: number; remind_at?: string | null }

const PRESETS = [
  { emoji: '😴', title: 'Сон 8 часов' }, { emoji: '👟', title: '10 000 шагов' }, { emoji: '🍬', title: 'Без сладкого' },
  { emoji: '💊', title: 'Витамины' }, { emoji: '🧘', title: 'Растяжка' }, { emoji: '📖', title: 'Чтение 20 минут' },
]
const MAX = 8

export default function Habits({ habits, onChange, onQueued, onBack }: { onBack: () => void; habits: Habit[]; onChange: (list: Habit[]) => void; onQueued?: () => void }) {
  const [editing, setEditing] = useState(false)
  const [changeHelp,setChangeHelp]=useState(false)
  const supplement=useHealthPreview(tgUser?.id)
  const hasSupplement=supplement.total>0
  const visibleHabits=hasSupplement?habits.filter(h=>!isSupplementHabitTitle(h.title)):habits
  useBack(() => editing && (visibleHabits.length || hasSupplement) ? setEditing(false) : onBack())
  const showEditor = editing || (!visibleHabits.length && !hasSupplement)
  const [title, setTitle] = useState('')
  const [error, setError] = useState('')
  const [removed, setRemoved] = useState<Habit | null>(null) // just removed: «Вернуть» for a few seconds
  useEffect(() => {
    if (!removed) return
    const t = setTimeout(() => setRemoved(null), 6000)
    return () => clearTimeout(t)
  }, [removed])

  async function send(path: string, init: RequestInit) {
    setError('')
    try {
      const list = await api<Habit[]>(path, init)
      if (list) onChange(list)
      return true
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : 'Не получилось. Попробуй ещё раз.')
      return false
    }
  }

  function tick(h: Habit) {
    haptic('light')
    onChange(habits.map((x) => (x.id === h.id ? { ...x, done: !h.done } : x))) // instant; the server answer replaces it
    const body = { done: !h.done, day: new Date().toLocaleDateString('sv') } // the day it was ticked, even if sent tomorrow
    api<Habit[]>(`/api/habits/${h.id}/check`, postJson(body)).then((list) => { if (list) onChange(list) }).catch((e) => {
      if (!unreachable(e)) { onChange(habits); setError(e instanceof Error && e.message ? e.message : 'Не получилось. Попробуй ещё раз.'); return }
      enqueue({ path: `/api/habits/${h.id}/check`, kind: 'habit', name: h.title, body }) // no network: the tick stays and goes out later
      onQueued?.()
    })
  }

  const add = async (emoji: string, t: string) => {
    if(hasSupplement&&isSupplementHabitTitle(t)){setError('БАДы уже отслеживаются автоматически');return}
    if (await send('/api/habits', postJson({ emoji, title: t }))) setTitle('')
  }
  const has = (t: string) => habits.some((h) => h.title.toLowerCase() === t.toLowerCase())
  const done = visibleHabits.filter((h) => h.done).length + (supplement.habitDone?1:0)
  const total = visibleHabits.length + (hasSupplement?1:0)

  const complete = total > 0 && done === total
  const message = showEditor ? 'Выбери то, что хочется делать каждый день. Начни с одной привычки. У тебя получится!'
    : complete ? 'Все привычки на сегодня выполнены. Отличная работа!'
    : done ? 'Уже есть первый успех! Продолжай в своём темпе.'
    : 'Начни с самого простого. Сделай один маленький шаг и поставь галочку. Я рядом!'

  if(changeHelp)return <Faq initialTopic="change_habits" onBack={()=>{setChangeHelp(false);window.scrollTo(0,0)}}/>

  return (
    <div className="habits">
      <button className="link habits-back" onClick={onBack}><Chevron dir="left" /> На главную</button>
      <section className="card habits-poster">
        <div className="habits-hero">
          <div>
            <h1>Мои <em>привычки</em></h1>
            <p aria-live="polite">{message}</p>
          </div>
          <Mascot emotion={complete ? 'celebrate' : done ? 'happy' : 'encouraging'} />
        </div>
        {total > 0 && <div className="habits-progress">
          <span>Сегодня</span><b>{done} из {total}</b>
          <div aria-hidden="true">{Array.from({length:total},(_,i)=><i key={i} className={i < done ? 'lit' : undefined}/>)}</div>
        </div>}
      </section>
      <div className="card-head">
        <h2>{showEditor ? 'Выбери привычки' : 'На сегодня'}</h2>
        {total > 0 && <button className="link habits-edit-toggle" onClick={() => { setEditing(!editing); setError('') }}>{editing ? 'Готово' : 'Изменить'}</button>}
      </div>
      {!showEditor && (
        <div className="habit-today" role="group" aria-label="Привычки на сегодня">
          {hasSupplement&&<div className="habit-task supplement-habit" data-done={supplement.habitDone} role="status" aria-label={`БАДы (демо): ${supplement.habitDone?'выполнено':'не выполнено'}, ${supplement.done} из ${supplement.total} приёмов`}>
            <span className="habit-symbol" aria-hidden="true">💊</span><span className="habit-title">БАДы <small>Автоматически по отметкам на главной · демо</small></span>
            <span className="supplement-habit-progress">{supplement.done}/{supplement.total}</span><span className="habit-tick" aria-hidden="true">{supplement.habitDone&&<Icon name="tick" size={18}/>}</span>
          </div>}
          {visibleHabits.map((h) => (
            <button key={h.id} type="button" className="habit-task" aria-pressed={h.done} onClick={() => tick(h)}>
              <span className="habit-symbol" aria-hidden="true">{h.emoji}</span>
              <span className="habit-title">{h.title}</span>
              {h.streak > 1 && <small aria-label={`Серия дней: ${h.streak}`}><Icon name="flame" size={16} />{h.streak}</small>}
              <span className="habit-tick" aria-hidden="true"><Icon name="tick" size={18} /></span>
            </button>
          ))}
        </div>
      )}

      {showEditor && (
        <div className="card habit-edit">
          {visibleHabits.length > 0 && <p className="sub">Выбери время напоминания для каждой привычки. Если уже поставишь галочку, сообщение не придёт.</p>}
          {removed && <p className="sub habit-removed" role="status">Убрали «{removed.title}» · <button className="link" onClick={async () => { if (await send(`/api/habits/${removed.id}/restore`, { method: 'POST' })) setRemoved(null) }}>Вернуть</button></p>}
          {visibleHabits.map((h) => (
            <div key={h.id} className="habit-line">
              <span aria-hidden="true">{h.emoji}</span><span className="habit-line-title">{h.title}</span>
              <input type="time" className="habit-time" aria-label={`Напоминание: ${h.title}`} value={h.remind_at ?? ''}
                onChange={(e) => send(`/api/habits/${h.id}`, { ...postJson({ remind_at: e.target.value || null }), method: 'PATCH' })} />
              <button className="link" aria-label={`Убрать «${h.title}»`} onClick={async () => { if (await send(`/api/habits/${h.id}`, { method: 'DELETE' })) setRemoved(h) }}>✕</button>
            </div>
          ))}
          {habits.length < MAX && (
            <>
              <div className="habit-chips">
                {PRESETS.filter((p) => !has(p.title)&&!(hasSupplement&&isSupplementHabitTitle(p.title))).map((p) => (
                  <button key={p.title} className="habit-chip" onClick={() => add(p.emoji, p.title)}>+ {p.emoji} {p.title}</button>
                ))}
              </div>
              <form className="habit-new" onSubmit={(e) => { e.preventDefault(); if (title.trim()) add('✅', title.trim()) }}>
                <div className="input-wrap"><input aria-label="Своя привычка" placeholder="Своя привычка" maxLength={40} value={title} onChange={(e) => setTitle(e.target.value)} /></div>
                <button className="btn btn-side" disabled={!title.trim()||(hasSupplement&&isSupplementHabitTitle(title))}>Добавить</button>
              </form>
              {hasSupplement&&isSupplementHabitTitle(title)&&<p className="sub" role="status">БАДы уже отслеживаются автоматически</p>}
            </>
          )}
        </div>
      )}
      <button className="card faq-poster" type="button" onClick={()=>{setChangeHelp(true);window.scrollTo(0,0)}}>
        <span><small>NEX · СПРАВОЧНИК</small><b>Хочу изменить привычки</b><span className="sub">Курение, алкоголь, питание, активность</span></span><Chevron dir="right"/>
      </button>
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  )
}
