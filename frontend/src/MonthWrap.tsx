// «Итоги месяца»: the user's month as story slides — tap the right side for the next, the left for the previous;
// the last one shares a card to Telegram Stories. Numbers come from /api/month-wrap (backend/api/wrap.py).
import { useEffect, useState } from 'react'
import { useBack } from './back'
import { plural } from './plural'
import { canStory, shareStory } from './story'
import { api } from './telegram'

export type Wrap = {
  month: string; title: string; complete: boolean; days: number; logged_days: number; in_norm: number; protein_avg: number
  water_l: number; workouts: number; minutes: number; tonnage: number
  record: { exercise: string; kg: number; step: number } | null
  breakfast: { name: string; times: number } | null
  weight: { from: number; to: number } | null
}
type Slide = { emoji: string; big: string; title: string; lines: string[] }

const kg = (n: number) => `${n.toLocaleString('ru-RU')} кг`
const times = (n: number) => `${n} ${plural(n, 'раз', 'раза', 'раз')}`

/** The month told in slides: only what there is to tell, so a quiet month is short, not a row of zeros. */
export function slides(w: Wrap): Slide[] {
  const out: Slide[] = [{ emoji: '✨', big: w.complete ? `Итоги: ${w.title}` : `Твой ${w.title}`, title: w.complete ? 'Каким был месяц' : 'Месяц пока идёт',
    lines: ['Нажимай справа — дальше, слева — назад'] }]
  if (w.logged_days) out.push({ emoji: '🥗', big: String(w.logged_days), title: `${plural(w.logged_days, 'день', 'дня', 'дней')} с дневником`,
    lines: [w.in_norm ? `${w.in_norm} из них — ровно в норме калорий` : 'Каждая запись — уже забота о себе', `Белок в среднем ${w.protein_avg} г в день`] })
  if (w.workouts) {
    const hours = Math.round(w.minutes / 6) / 10
    const cars = Math.round(w.tonnage / 1500)
    out.push({ emoji: '💪', big: String(w.workouts), title: plural(w.workouts, 'тренировка', 'тренировки', 'тренировок'),
      lines: [`${hours.toLocaleString('ru-RU')} ч в деле`, w.tonnage ? `Поднято ${kg(w.tonnage)}${cars >= 1 ? ` — как ${cars} ${plural(cars, 'легковая машина', 'легковые машины', 'легковых машин')}` : ''}` : ''].filter(Boolean) })
  }
  if (w.record) out.push({ emoji: '🏆', big: kg(w.record.kg), title: w.record.exercise, lines: [`+${w.record.step.toLocaleString('ru-RU')} кг к прошлому рекорду`] })
  if (w.breakfast && w.breakfast.times >= 3) out.push({ emoji: '🍳', big: w.breakfast.name, title: 'Любимый завтрак', lines: [`${times(w.breakfast.times)} за месяц`] })
  if (w.weight && w.weight.from !== w.weight.to) {
    const d = Math.round((w.weight.to - w.weight.from) * 10) / 10
    out.push({ emoji: '⚖️', big: `${d > 0 ? '+' : '−'}${Math.abs(d).toLocaleString('ru-RU')} кг`, title: 'Вес за месяц', lines: [`${w.weight.from.toLocaleString('ru-RU')} → ${w.weight.to.toLocaleString('ru-RU')} кг`] })
  }
  if (w.water_l >= 1) out.push({ emoji: '💧', big: `${w.water_l.toLocaleString('ru-RU')} л`, title: 'воды выпито', lines: [] })
  const busy = isBusy(w)
  out.push({ emoji: busy ? '🔥' : '🌱', big: busy ? 'Так держать!' : 'Новая страница', title: busy ? `Отличный ${w.title}` : 'Следующий месяц начнём вместе',
    lines: [busy ? 'Поделись итогами с друзьями — пусть тренируются с тобой' : 'Запиши завтрак сегодня — это уже начало'] })
  return out
}

/** Enough happened to share it (a quiet month isn't offered to Stories). */
export const isBusy = (w: Wrap) => w.logged_days + w.workouts >= 5

/** Which month the entry card opens: the last one in the first week of a month, this one later on. */
export function wrapMonth(today = new Date()): string {
  const d = today.getDate() <= 7 ? new Date(today.getFullYear(), today.getMonth() - 1, 1) : today
  return d.toLocaleDateString('ru-RU', { month: 'long' }).replace(/^./, c => c.toLowerCase())
}

export default function MonthWrap({ onClose }: { onClose: () => void }) {
  const [w, setW] = useState<Wrap | null | 'error'>(null)
  const [at, setAt] = useState(0)
  const [sharing, setSharing] = useState(false)
  useBack(onClose)
  useEffect(() => { api<Wrap>('/api/month-wrap').then(r => setW(r ?? 'error')).catch(() => setW('error')) }, [])
  if (w === null) return <div className="month-wrap" role="dialog" aria-modal="true" aria-label="Итоги месяца"><p className="month-wrap-loading">Собираю твой месяц…</p></div>
  if (w === 'error') return <div className="month-wrap" role="dialog" aria-modal="true" aria-label="Итоги месяца">
    <p className="month-wrap-loading">Не получилось загрузить итоги. Проверь связь</p><button className="btn" onClick={onClose}>Закрыть</button></div>
  const list = slides(w)
  const s = list[at], last = at === list.length - 1
  return <div className="month-wrap" role="dialog" aria-modal="true" aria-label={`Итоги месяца: ${w.title}`}>
    <div className="month-wrap-bars" aria-hidden="true">{list.map((_, i) => <i key={i} className={i <= at ? 'on' : ''} />)}</div>
    <button className="month-wrap-close" aria-label="Закрыть итоги" onClick={onClose}>✕</button>
    <button className="month-wrap-tap prev" aria-label="Назад" disabled={!at} onClick={() => setAt(at - 1)} />
    <button className="month-wrap-tap next" aria-label="Дальше" disabled={last} onClick={() => setAt(at + 1)} />
    <section className="month-wrap-slide" key={at} aria-live="polite">
      <span className="month-wrap-emoji" aria-hidden="true">{s.emoji}</span>
      <strong className={s.big.length > 14 ? 'long' : ''}>{s.big}</strong>
      <h2>{s.title}</h2>
      {s.lines.map(l => <p key={l}>{l}</p>)}
    </section>
    {last && <div className="month-wrap-actions">
      {canStory() && isBusy(w) && <button className="btn" disabled={sharing} onClick={() => { setSharing(true); shareStory({ kind: 'wrap' }).finally(() => setSharing(false)) }}>Поделиться в истории</button>}
      <button className="btn btn-ghost" onClick={onClose}>Готово</button>
    </div>}
  </div>
}
