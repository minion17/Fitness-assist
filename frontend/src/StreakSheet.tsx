// What stands behind the streak number: today's status, calendar, record, the next goal, freezes, one honest tip.
import { useEffect, useState } from 'react'
import { api } from './telegram'
import { Icon } from './icons'
import { NexInsight } from './NexNote'
import { Mascot } from './Mascot'
import { plural } from './plural'
import { Sheet, Skeletons } from './ui'

export type StreakDayState = 'none' | 'on' | 'frozen' | 'off' | 'today'

export type StreakInfo = {
  streak: number; best: number; started: string | null; today_done: boolean; freezes: number; max_freezes: number
  next_milestone: number | null; to_next_week: number; week_xp: number; active_30: number; weak_weekday: number | null
  days: { date: string; state: StreakDayState }[]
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
  const shown = d.days.filter((c) => c.state !== 'none').map((c) => c.state === 'frozen' ? { ...c, state: 'on' as const } : c) // a covered day counts like any other // days before the first one aren't drawn, and no empty row ahead of it
  const cells = [...Array<null>(monday(shown[0]?.date ?? d.days[0].date)).fill(null), ...shown]
  const today = d.days[d.days.length - 1].date
  const goal = d.next_milestone
  const status = d.today_done
    ? 'Сегодня уже засчитан.'
    : d.streak > 0
      ? 'Сегодня ещё можно. Любая запись сохранит серию до полуночи: еда, вода, тренировка или привычка.'
      : 'Любая запись сегодня запускает серию: еда, вода, тренировка или привычка.'
  return <>
    <div className="streak-hero">
      <Mascot emotion={d.streak >= 7 ? 'celebrate' : d.streak > 0 ? 'happy' : 'encouraging'} />
      <div>
        <div className="streak-big"><span><Icon name="flame" size={30} />{d.streak}</span> {plural(d.streak, 'день', 'дня', 'дней')} подряд</div>
        <p className="sub">{status}</p>
      </div>
    </div>

    <div className="streak-tiles">
      <div><b>{days(d.best)}</b><small>рекорд</small></div>
      <div><b>{d.started ? shortDate(d.started) : '—'}</b><small>начало серии</small></div>
      <div><b>{d.active_30} из 30</b><small>активных дней</small></div>
    </div>

    <section className="streak-calendar">
      <h3>Календарь активности</h3>
      <div className="streak-cal" role="img" aria-label={`Активных дней за последние 30: ${d.active_30}`}>
        {WEEKDAYS.map((w) => <span key={w} className="streak-wd">{w}</span>)}
        {cells.map((c, i) => c ? (
          <span key={c.date} className={`streak-day ${c.state}`} aria-current={c.date === today ? 'date' : undefined}
            title={`${shortDate(c.date)}: ${c.state === 'on' ? 'день засчитан' : c.state === 'today' ? 'сегодня' : 'пропуск'}`}>
            {Number(c.date.slice(8))}
          </span>
        ) : <span key={`b${i}`} />)}
      </div>
      <div className="streak-legend">
        <span><i className="on" />Засчитано</span><span><i />Пропуск</span><span><i className="current" />Сегодня</span>
      </div>
    </section>

    <section className="streak-next">
      <h3>Следующая цель</h3>
      <div className="streak-week">
        <p>До следующей недели серии {days(d.to_next_week)}</p>
        <b>+{d.week_xp} XP</b>
      </div>
      {goal && <>
        <div className="streak-bar" aria-hidden="true"><i style={{ width: `${Math.min(100, d.streak / goal * 100)}%` }} /></div>
        <p className="sub">До серии в {days(goal)} ещё {days(goal - d.streak)}</p>
      </>}
    </section>

    {d.weak_weekday !== null && <NexInsight title="Твой ритм" items={[`Чаще всего серия пустует в ${WEAK[d.weak_weekday]}. Поставь на этот вечер напоминание: Профиль, Напоминания.`]} nested/>}
  </>
}
