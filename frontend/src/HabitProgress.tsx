import { useEffect, useState } from 'react'
import { api } from './telegram'
import { Bar, Skeletons } from './ui'
import { Icon } from './icons'
import Empty from './Empty'
import './HabitProgress.css'

type HabitHistoryRow = { id: number; title: string; emoji: string; archived: boolean; checked_dates: string[]; streak: number | null; known_from: string | null; eligible_dates: string[]; eligible: number; completed: number; percent: number | null }
type HabitHistory = { dates: string[]; habits: HabitHistoryRow[]; today_total: number; today_done: number; eligible: number; completed: number; eligible_calendar_days: number; percent: number | null }
const dateTitle = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })
const monthTitle = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' })
const count = (n: number) => n.toLocaleString('ru-RU')

function DateMarks({ dates, checked, eligible }: { dates: string[]; checked: string[]; eligible: string[] }) {
  const sets = new Set(checked)
  const expected = new Set(eligible)
  const months = new Map<string, string[]>()
  for (const date of dates) {
    const month = date.slice(0, 7)
    const group = months.get(month) ?? []
    group.push(date)
    months.set(month, group)
  }
  return <div className="habit-history-cal">
    {Array.from(months.values()).map(group => <div key={group[0]}>
      <h3>{monthTitle(group[0])}</h3>
      <div className={`habit-history-days ${dates.length > 7 ? 'is-long' : ''}`} role="list" aria-label={monthTitle(group[0])}>
        {group.map(date => {
          const done = sets.has(date)
          const planned = expected.has(date)
          const label = `${dateTitle(date)}: ${done ? 'выполнено' : planned ? 'по расписанию, нет отметки' : 'нет отметки'}`
          return <span key={date} role="listitem" aria-label={label} title={label} className={done ? 'habit-day is-done' : planned ? 'habit-day is-expected' : 'habit-day'}>
            <b>{Number(date.slice(-2))}</b><i aria-hidden="true">{done ? '✓' : planned ? '○' : '·'}</i>
          </span>
        })}
      </div>
    </div>)}
  </div>
}

export function selectHabitRange(data:HabitHistory,range:{start:string;end:string}):HabitHistory {
 const inside=(d:string)=>d>=range.start&&d<=range.end
 const dates=data.dates.filter(inside), habits=data.habits.map(h=>{
   const checked_dates=h.checked_dates.filter(inside),eligible_dates=h.eligible_dates.filter(inside),done=new Set(checked_dates)
   const completed=eligible_dates.filter(d=>done.has(d)).length,eligible=eligible_dates.length
   return {...h,checked_dates,eligible_dates,eligible,completed,percent:eligible?Math.round(completed/eligible*100):null}
 }).filter(h=>!h.archived||h.checked_dates.length||h.eligible)
 const eligible=habits.reduce((n,h)=>n+h.eligible,0),completed=habits.reduce((n,h)=>n+h.completed,0)
 const includesToday=dates.includes(data.dates.at(-1)??'')
 return {...data,dates,habits,eligible,completed,percent:eligible?Math.round(completed/eligible*100):null,eligible_calendar_days:new Set(habits.flatMap(h=>h.eligible_dates)).size,today_total:includesToday?data.today_total:0,today_done:includesToday?data.today_done:0}
}
export default function HabitProgress({days,range}:{days:number;range?:{start:string;end:string}}) {
  const [response, setResponse] = useState<{ period: number; value: HabitHistory } | null>(null)
  const [error, setError] = useState<number | null>(null)
  const [retry, setRetry] = useState(0)
  const [expanded, setExpanded] = useState<Record<number, boolean>>({})
  useEffect(() => {
    let stale = false
    setError(null)
    api<HabitHistory>(`/api/habits/history?days=${days}`).then(data => {
      if (stale) return
      if (data) setResponse({ period: days, value: data })
      else setError(days)
    }).catch(() => { if (!stale) setError(days) })
    return () => { stale = true }
  }, [days, retry])
  const raw = response?.period === days ? response.value : null
  const data = raw&&range?selectHabitRange(raw,range):raw
  if (error === days) return <section className="card habit-history-error" role="alert">
    <h2>Не удалось загрузить привычки</h2><button className="btn" onClick={() => setRetry(n => n + 1)}>Повторить</button>
  </section>
  if (!data) return <Skeletons rows={2} tall />
  if (!data.habits.length) return <Empty title="История привычек пока пуста" text="Добавь привычку на главной и отмечай её каждый день. Здесь появится твой прогресс." />
  const ticks = data.habits.reduce((n, h) => n + h.checked_dates.length, 0)
  const activeDays = new Set(data.habits.flatMap(h => h.checked_dates)).size
  const todayPercent = data.today_total ? Math.round(data.today_done * 100 / data.today_total) : null
  const open = (id: number, first: boolean) => expanded[id] ?? first
  const toggle = (id: number, first: boolean) => setExpanded(prev => ({...prev, [id]: !(prev[id] ?? first)}))
  return <>
    <section className="card habit-history-hero">
      <div className="habit-history-hero-heading"><span className="habit-history-kicker">Твой ритм</span><Icon name="tick" size={24} /></div>
      <h2>Маленькие шаги <em>каждый день</em></h2>
      <div className="habit-history-period">
        <div><b>{data.percent === null ? '—' : <>{data.percent}<span className="habit-percent-sign">%</span></>}</b><small>выполнение за период</small></div>
        {data.eligible > 0 ? <div><strong>{data.completed} из {data.eligible}</strong><small>Дней с известным расписанием: {data.eligible_calendar_days}</small></div> : <p className="sub">Появится после первого завершённого дня с известным расписанием.</p>}
        {data.eligible > 0 && <Bar value={data.completed} goal={data.eligible} />}
      </div>
      <div className="habit-history-stats">
        <div><b>{count(ticks)}</b><small>отметок за период</small></div>
        <div><b>{activeDays}<span> / {data.dates.length}</span></b><small>дней с отметками</small></div>
      </div>
      {todayPercent !== null && <div className="habit-history-today">
        <span>Сегодня</span><b>{data.today_done} из {data.today_total} · <span className="habit-today-percent">{todayPercent}%</span></b>
        <Bar value={data.today_done} goal={data.today_total} />
      </div>}
    </section>
    <section className="card habit-history-list" aria-label="История привычек">
      <h2>Динамика <em>привычек</em></h2>
      <p className="sub habit-history-legend"><i className="is-done" /> Выполнено <i className="is-expected" /> По плану без отметки <i /> Не оценивается</p>
      {data.habits.map((h, index) => <article className="habit-history-item" key={h.id}>
        <button type="button" className="habit-history-item-head" aria-expanded={open(h.id, index === 0)} onClick={() => toggle(h.id, index === 0)}>
          <span className="habit-history-symbol" aria-hidden="true">{h.emoji}</span>
          <span className="habit-history-title"><b>{h.title}</b><small>{h.archived ? 'В архиве' : `Серия: ${h.streak ?? 0} дн.`}{h.percent !== null ? ` · Отметок: ${h.checked_dates.length}` : ''}</small></span>
          <span className="habit-history-check-count"><b>{h.percent !== null ? `${h.percent}%` : h.checked_dates.length}</b><small>{h.percent !== null ? `${h.completed} из ${h.eligible}` : 'отметок'}</small></span>
          <span className="habit-history-chevron" aria-hidden="true">›</span>
        </button>
        {open(h.id, index === 0) && <>
          {h.known_from && h.known_from > data.dates[0] && <p className="sub habit-history-known">Расписание известно с {dateTitle(h.known_from)}. Ранее — только отметки.</p>}
          {!h.known_from && <p className="sub habit-history-known">История расписания недоступна.</p>}
          <DateMarks dates={data.dates} checked={h.checked_dates} eligible={h.eligible_dates} />
        </>}
      </article>)}
      <p className="sub">Процент учитывает только завершённые дни с известным расписанием. Сегодня, дни без активной привычки и неизвестная история не входят в расчёт.</p>
    </section>
  </>
}
