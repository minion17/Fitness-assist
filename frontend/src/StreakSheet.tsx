// What stands behind the streak number: today's status, calendar, record, the next goal, freezes, one honest tip.
import { useEffect, useState } from 'react'
import { api } from './telegram'
import { NexSpot } from './NexNote'
import { plural } from './plural'
import { Sheet, Skeletons } from './ui'

export type StreakInfo = {
  streak: number; best: number; started: string | null; today_done: boolean; freezes: number; max_freezes: number
  next_milestone: number | null; to_next_week: number; week_xp: number; active_30: number; weak_weekday: number | null
  days: { date: string; state: 'none' | 'on' | 'frozen' | 'off' | 'today' }[]
}

const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']
const WEAK = ['понедельник', 'вторник', 'среду', 'четверг', 'пятницу', 'субботу', 'воскресенье']
const days = (n: number) => `${n} ${plural(n, 'день', 'дня', 'дней')}`
const shortDate = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })
const monday = (iso: string) => (new Date(`${iso}T12:00:00`).getDay() + 6) % 7 // 0 = Monday

export function StreakSheet({ onClose }: { onClose: () => void }) {
  const [d, setD] = useState<StreakInfo | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => { api<StreakInfo>('/api/streak').then((r) => r ? setD(r) : setFailed(true)).catch(() => setFailed(true)) }, [])

  return (
    <Sheet title="Серия дней" onClose={onClose} className="streak-sheet">
      {failed && <p className="sub" role="alert">Не получилось загрузить. Попробуй через минуту.</p>}
      {!d && !failed && <Skeletons rows={2} />}
      {d && <Body d={d} />}
    </Sheet>
  )
}

function Body({ d }: { d: StreakInfo }) {
  const shown = d.days.filter((c) => c.state !== 'none') // days before the first one aren't drawn, and no empty row ahead of it
  const cells = [...Array<null>(monday(shown[0]?.date ?? d.days[0].date)).fill(null), ...shown]
  const goal = d.next_milestone
  const status = d.today_done
    ? 'Сегодня уже засчитан.'
    : d.streak > 0
      ? 'Сегодня ещё можно. Любая запись сохранит серию до полуночи: еда, вода, тренировка или привычка.'
      : 'Любая запись сегодня запускает серию: еда, вода, тренировка или привычка.'
  return <>
    <div className="streak-hero">
      <NexSpot emotion={d.streak >= 7 ? 'celebrate' : d.streak > 0 ? 'happy' : 'encouraging'} size={84} />
      <div>
        <div className="streak-big"><span>{d.streak}</span> {plural(d.streak, 'день', 'дня', 'дней')} подряд</div>
        <p className="sub">{status}</p>
      </div>
    </div>

    <div className="streak-tiles">
      <div><b>{days(d.best)}</b><small>рекорд</small></div>
      <div><b>{d.started ? shortDate(d.started) : '—'}</b><small>серия идёт с</small></div>
      <div><b>{d.active_30} из 30</b><small>активных дней</small></div>
    </div>

    <h3>Последние 5 недель</h3>
    <div className="streak-cal" role="img" aria-label={`Активных дней за последние 30: ${d.active_30}`}>
      {WEEKDAYS.map((w) => <span key={w} className="streak-wd">{w}</span>)}
      {cells.map((c, i) => c ? <span key={c.date} className={`streak-day ${c.state}`} title={`${shortDate(c.date)}: ${c.state === 'on' ? 'был' : c.state === 'frozen' ? 'заморожен' : c.state === 'today' ? 'сегодня' : 'пропуск'}`}>{Number(c.date.slice(8))}</span> : <span key={`b${i}`} />)}
    </div>
    <p className="streak-legend"><i className="on" /> был <i className="frozen" /> заморожен <i className="off" /> пропуск</p>

    <h3>Что дальше</h3>
    <div className="streak-next">
      <p>До следующей недели серии {days(d.to_next_week)}: <b>+{d.week_xp} XP</b>{d.freezes < d.max_freezes ? ' и заморозка' : ''}.</p>
      {goal && <>
        <div className="streak-bar" aria-hidden="true"><i style={{ width: `${Math.min(100, d.streak / goal * 100)}%` }} /></div>
        <p className="sub">Веха {days(goal)}: ещё {days(goal - d.streak)}.</p>
      </>}
    </div>

    <h3>Заморозки</h3>
    <div className="streak-freezes">
      {Array.from({ length: d.max_freezes }, (_, i) => <span key={i} className={i < d.freezes ? 'on' : ''} aria-hidden="true" />)}
      <p className="sub">{d.freezes} из {d.max_freezes}. Заморозка сама закрывает один пропущенный день, чтобы серия не сгорела. Новая даётся за каждые 7 дней серии.</p>
    </div>

    {d.weak_weekday !== null && <p className="streak-tip">Чаще всего серия пустует в {WEAK[d.weak_weekday]}. Поставь на этот вечер напоминание: Профиль, Напоминания.</p>}
  </>
}
