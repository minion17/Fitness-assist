// Bot reminder settings (Profile). Saved on every change; the bot reads them once a minute.
import { Offline } from './NexNote'
import { useEffect, useState } from 'react'
import { api, ApiError, postJson } from './telegram'
import { Chevron } from './ui'

type Settings = {
  meals: boolean; water: boolean; streak: boolean; weekly: boolean; workout: boolean; checkin?: boolean; habits?: boolean; tidy?: boolean
  breakfast_at: string; lunch_at: string; dinner_at: string; streak_at: string; weekly_at: string; workout_at: string; checkin_at?: string
}

function Switch({ on, label, onChange }: { on: boolean; label: string; onChange: (v: boolean) => void }) {
  return <button role="switch" aria-checked={on} aria-label={label} className="switch" onClick={() => onChange(!on)}><i /></button>
}

function Time({ value, label, onChange }: { value: string; label: string; onChange: (v: string) => void }) {
  return (
    <label className="time-field">
      <span>{label}</span>
      <input type="time" value={value} aria-label={`${label}, время`} onChange={(e) => e.target.value && onChange(e.target.value)} />
    </label>
  )
}

export default function Reminders() {
  const [s, setS] = useState<Settings | null>(null)
  const [expanded, setExpanded] = useState(false)
  const [error, setError] = useState('')
  const [next, setNext] = useState<{ at: string; what: string; tomorrow: boolean } | null>(null)
  const [test, setTest] = useState<'idle' | 'wait' | 'ok' | 'fail'>('idle')
  useEffect(() => { api<Settings>('/api/reminders').then(setS).catch(() => setError('Нет связи. Напоминания откроются, как только вернётся интернет')) }, [])
  useEffect(() => { if (expanded) api<typeof next>('/api/reminders/next').then(setNext).catch(() => {}) }, [expanded, s])

  /** A message through the bot now; if the bot doesn't pick it up in 20 s, it isn't running. */
  async function sendTest() {
    setTest('wait')
    try {
      const r = await api<{ id: number }>('/api/reminders/test', postJson({}))
      for (let i = 0; i < 10; i++) {
        await new Promise((ok) => setTimeout(ok, 2000))
        if ((await api<{ sent: boolean }>(`/api/reminders/test/${r!.id}`))?.sent) return setTest('ok')
      }
    } catch { /* below */ }
    setTest('fail')
  }
  if (!s) return error ? <Offline text={error} /> : null

  async function save(patch: Partial<Settings>) {
    const next = { ...s!, ...patch }
    setS(next)
    setError('')
    try {
      await api('/api/reminders', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(next) })
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Не сохранилось. Проверь интернет')
    }
  }

  return (
    <section className="card reminders-card">
      <button className="reminders-toggle" aria-expanded={expanded} aria-controls="reminders-panel" onClick={() => setExpanded(v => !v)}><span>Напоминания в боте</span><span className="reminders-chevron" aria-hidden="true"><Chevron /></span></button>
      <div className="reminders-panel" id="reminders-panel" data-open={expanded} inert={!expanded}><div className="reminders-inner"><div className="list">
        <p className="sub">Днём и вечером бот присылает один список того, что ещё не сделано, с кнопками отметки. Всё сделано — молчит.</p>
        <div className="time-row">
          <Time label="Днём" value={s.lunch_at} onChange={(v) => save({ lunch_at: v })} />
          <Time label="Вечером" value={s.dinner_at} onChange={(v) => save({ dinner_at: v })} />
        </div>
        <div className="row">
          <div className="row-main">
            <div className="row-title">Еда</div>
            <div className="row-sub">Незаписанные приёмы и нехватка белка</div>
          </div>
          <Switch on={s.meals} label="Напоминать о приёмах пищи" onChange={(v) => save({ meals: v })} />
        </div>
        <div className="row">
          <div className="row-main">
            <div className="row-title">Вода</div>
            <div className="row-sub">Если отстаёшь от нормы</div>
          </div>
          <Switch on={s.water} label="Напоминать о воде" onChange={(v) => save({ water: v })} />
        </div>
        <div className="row">
          <div className="row-main">
            <div className="row-title">Тренировки</div>
            <div className="row-sub">В дни из анкеты, если ещё не начали</div>
          </div>
          <Switch on={s.workout ?? true} label="Напоминать о тренировках" onChange={(v) => save({ workout: v })} />
        </div>
        <div className="row">
          <div className="row-main">
            <div className="row-title">Привычки и БАДы</div>
            <div className="row-sub">Что не отмечено. Своё время задаётся у каждой отдельно</div>
          </div>
          <Switch on={s.habits ?? true} label="Напоминать о привычках и БАДах" onChange={(v) => save({ habits: v })} />
        </div>
        <div className="row">
          <div className="row-main">
            <div className="row-title">Серия дней</div>
            <div className="row-sub">Вечером, если сегодня ещё ничего не записано</div>
          </div>
          <Switch on={s.streak} label="Напоминать о серии" onChange={(v) => save({ streak: v })} />
        </div>
        <div className="row">
          <div className="row-main">
            <div className="row-title">Как спалось?</div>
            <div className="row-sub">Утром две кнопки: сон и энергия. Через пару недель появятся наблюдения</div>
          </div>
          <Switch on={s.checkin ?? true} label="Спрашивать про сон утром" onChange={(v) => save({ checkin: v })} />
        </div>
        {s.checkin && <div className="time-row"><Time label="Утром в" value={s.checkin_at ?? '09:00'} onChange={(v) => save({ checkin_at: v })} /></div>}
        <div className="row">
          <div className="row-main">
            <div className="row-title">Итоги недели</div>
            <div className="row-sub">По воскресеньям: карточка недели и совет</div>
          </div>
          <Switch on={s.weekly} label="Присылать итоги недели" onChange={(v) => save({ weekly: v })} />
        </div>
        {s.weekly && <div className="time-row"><Time label="В воскресенье в" value={s.weekly_at} onChange={(v) => save({ weekly_at: v })} /></div>}
        <div className="row">
          <div className="row-main">
            <div className="row-title">Чистить чат с ботом</div>
            <div className="row-sub">Напоминания и ответы бота пропадают через пару часов, записанные «гречка 50 г» — сразу</div>
          </div>
          <Switch on={s.tidy ?? true} label="Чистить чат с ботом" onChange={(v) => save({ tidy: v })} />
        </div>
      </div>
      <div className="reminders-test">
        {next && <p className="sub">Ближайшее: {next.what} {next.tomorrow ? 'завтра' : 'сегодня'} в {next.at} — придёт, только если это ещё не сделано.</p>}
        <button className="btn btn-ghost" disabled={test === 'wait'} onClick={sendTest}>{test === 'wait' ? 'Отправляем…' : 'Прислать пробное в чат'}</button>
        {test === 'ok' && <p className="sub" role="status">Отправлено, проверь чат с ботом.</p>}
        {test === 'fail' && <p className="error" role="alert">Бот не ответил: он не запущен. Попробуй чуть позже.</p>}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      </div></div>
    </section>
  )
}
