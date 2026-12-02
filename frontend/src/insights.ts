// «Замечено»: small patterns in the user's own days, said plainly and without judgement. Only with enough days to mean it.
import type { Day } from './stats'

const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length
const pct = (a: number, b: number) => Math.round((a / b - 1) * 100)
const WEEKDAYS = ['воскресеньям', 'понедельникам', 'вторникам', 'средам', 'четвергам', 'пятницам', 'субботам']
const weekday = (d: Day) => new Date(`${d.date}T12:00`).getDay()

/** Up to two findings, the strongest first. */
export function insights(days: Day[]): string[] {
  const logged = days.filter(d => d.kcal > 0)
  if (logged.length < 10) return []
  const found: [number, string][] = []
  const train = logged.filter(d => d.workouts > 0), rest = logged.filter(d => d.workouts === 0)
  if (train.length >= 3 && rest.length >= 3) {
    const p = pct(avg(train.map(d => d.protein)), avg(rest.map(d => d.protein)))
    if (p >= 10) found.push([p, `В дни тренировок ты ешь на ${p}% больше белка — мышцам это и нужно`])
    else if (p <= -10) found.push([-p, `В дни тренировок белка на ${-p}% меньше, чем в обычные. После зала стоит его добрать`])
    const w = pct(avg(train.map(d => d.water_ml)), avg(rest.map(d => d.water_ml || 1)))
    if (w >= 15 && w < 300) found.push([w * .8, `В дни тренировок ты пьёшь на ${w}% больше воды`])
  }
  const weekend = logged.filter(d => [0, 6].includes(weekday(d))), weekdays = logged.filter(d => ![0, 6].includes(weekday(d)))
  if (weekend.length >= 3 && weekdays.length >= 5) {
    const k = pct(avg(weekend.map(d => d.kcal)), avg(weekdays.map(d => d.kcal)))
    if (Math.abs(k) >= 12) found.push([Math.abs(k), `В выходные ты ешь на ${Math.abs(k)}% ${k > 0 ? 'больше' : 'меньше'}, чем в будни`])
  }
  const workouts = days.filter(d => d.workouts > 0)
  if (workouts.length >= 4) {
    const by = [0, 1, 2, 3, 4, 5, 6].map(i => workouts.filter(d => weekday(d) === i).length)
    const top = by.indexOf(Math.max(...by))
    if (by[top] / workouts.length >= .4) found.push([15, `Чаще всего ты тренируешься по ${WEEKDAYS[top]}`])
  }
  return found.sort((a, b) => b[0] - a[0]).slice(0, 2).map(f => f[1])
}
