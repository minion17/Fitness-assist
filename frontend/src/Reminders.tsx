// Bot reminder settings (Profile). Saved on every change; the bot reads them once a minute.
import { Offline } from './NexNote'
import { useEffect, useState } from 'react'
import { api, ApiError, postJson } from './telegram'
import { Chevron } from './ui'
import { Icon, type IconName } from './icons'
import type { ReactNode } from 'react'
import './Reminders.css'

type Settings = {
  meals: boolean; water: boolean; streak: boolean; weekly: boolean; workout: boolean; checkin?: boolean; habits?: boolean; tidy?: boolean
  breakfast_at: string; lunch_at: string; dinner_at: string; streak_at: string; weekly_at: string; workout_at: string; checkin_at?: string
}

function Switch({ on, label, onChange }: { on: boolean; label: string; onChange: (v: boolean) => void }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className="reminder-switch" onClick={() => onChange(!on)}><span className="reminder-switch-track" aria-hidden="true"><span className="reminder-switch-thumb"><Icon name={on ? 'tick' : 'close'} size={11}/></span></span></button>
}

function Time({ value, label, onChange, icon }: { value: string; label: string; onChange: (v: string) => void; icon?: IconName }) {
  return (
    <label className="time-field">
      <span>{icon && <Icon name={icon} size={14}/>} {label}</span>
      <input type="time" value={value} aria-label={`${label}, время`} onChange={(e) => e.target.value && onChange(e.target.value)} />
    </label>
  )
}

function ReminderRow({ icon, title, detail, on, label, onChange, tone, children }: {
  icon: IconName; title: string; detail: string; on: boolean; label: string; onChange: (v: boolean) => void; tone?: 'water' | 'streak'; children?: ReactNode
}) {
  return <div className={`reminder-row${tone ? ' is-'+tone : ''}`}>
    <span className="reminder-icon" aria-hidden="true"><Icon name={icon} size={20}/></span>
    <div className="reminder-copy"><b>{title}</b><span>{detail}</span></div>
    <Switch on={on} label={label} onChange={onChange}/>
    {children && <div className="reminder-row-time">{children}</div>}
  </div>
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
      <button className="reminders-toggle" aria-expanded={expanded} aria-controls="reminders-panel" onClick={() => setExpanded(v => !v)}>
        <span className="reminders-header"><span className="reminders-header-icon"><Icon name="clock" size={20}/></span><span>Напоминания в боте</span></span><span className="reminders-chevron" aria-hidden="true"><Chevron /></span>
      </button>
      <div className="reminders-panel" id="reminders-panel" data-open={expanded} inert={!expanded}><div className="reminders-inner" role="region" aria-label="Настройки напоминаний в боте">
        <div className="reminders-schedule">
          <span className="reminders-kicker"><Icon name="sparkles" size={14}/> NEX · ТВОЙ РИТМ</span>
          <h3>Только <em>незавершённое</em></h3>
          <p>Днём и вечером — только то, что не сделано. Всё выполнил — бот молчит.</p>
          <div className="time-row">
            <Time label="Днём" icon="sun" value={s.lunch_at} onChange={(v) => save({ lunch_at: v })} />
            <Time label="Вечером" icon="moon" value={s.dinner_at} onChange={(v) => save({ dinner_at: v })} />
          </div>
        </div>
        <div className="reminders-group" aria-label="Дневной список" role="group">
          <ReminderRow icon="utensils" title="Еда" detail="Незаписанные приёмы и нехватка белка" on={s.meals} label="Напоминать о приёмах пищи" onChange={(v) => save({meals:v})}/>
          <ReminderRow icon="drop" tone="water" title="Вода" detail="Если отстаёшь от нормы" on={s.water} label="Напоминать о воде" onChange={(v) => save({water:v})}/>
          <ReminderRow icon="dumbbell" title="Тренировки" detail="По плану, если ещё не завершена" on={s.workout ?? true} label="Напоминать о тренировках" onChange={(v) => save({workout:v})}/>
          <ReminderRow icon="check" title="Привычки и БАДы" detail="Неотмеченные привычки и приёмы · своё время у каждой" on={s.habits ?? true} label="Напоминать о привычках и БАДах" onChange={(v) => save({habits:v})}/>
          <ReminderRow icon="flame" tone="streak" title="Серия дней" detail="Вечером, если за день ничего не записано" on={s.streak} label="Напоминать о серии" onChange={(v) => save({streak:v})}/>
        </div>
        <div className="reminders-group" aria-label="Отдельные напоминания" role="group">
          <div className="reminders-group-label">По расписанию</div>
          <ReminderRow icon="moon" title="Как спалось?" detail="Утренний вопрос о сне и энергии" on={s.checkin ?? true} label="Спрашивать про сон утром" onChange={(v) => save({checkin:v})}>
            {(s.checkin ?? true) && <Time label="Утром в" value={s.checkin_at ?? '09:00'} onChange={(v) => save({checkin_at:v})}/>}
          </ReminderRow>
          <ReminderRow icon="progress" title="Итоги недели" detail="Карточка недели и совет" on={s.weekly} label="Присылать итоги недели" onChange={(v) => save({weekly:v})}>
            {s.weekly && <Time label="В воскресенье в" value={s.weekly_at} onChange={(v) => save({weekly_at:v})}/>}
          </ReminderRow>
        </div>
        <div className="reminders-group">
          <div className="reminders-group-label">Чат с ботом</div>
          <ReminderRow icon="settings" title="Чистить чат с ботом" detail="Записи еды сразу, ответы и напоминания через пару часов" on={s.tidy ?? true} label="Чистить чат с ботом" onChange={(v) => save({tidy:v})}/>
        </div>
      <div className="reminders-test">
        {next && <p className="sub">Ближайшее: {next.tomorrow ? 'завтра' : 'сегодня'} в {next.at} · {next.what}.</p>}
        <button className="btn btn-ghost" disabled={test === 'wait'} onClick={sendTest}>{test === 'wait' ? 'Отправляем…' : 'Прислать пробное в чат'}</button>
        {test === 'ok' && <p className="sub" role="status">Отправлено, проверь чат с ботом.</p>}
        {test === 'fail' && <p className="error" role="alert">Бот не ответил: он не запущен. Попробуй чуть позже.</p>}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      </div></div>
    </section>
  )
}
