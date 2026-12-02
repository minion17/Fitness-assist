import { expect, it } from 'vitest'
import { insights } from './insights'
import type { Day } from './stats'

// 4 weeks from Monday 2 Nov 2026: workouts on Tuesdays and Thursdays with more protein, bigger weekends
const days: Day[] = Array.from({ length: 28 }, (_, i) => {
  const date = new Date(2026, 10, 2 + i), wd = date.getDay()
  const workout = wd === 2 || wd === 4 ? 1 : 0
  return { date: date.toLocaleDateString('sv-SE'), kcal: wd === 0 || wd === 6 ? 2600 : 2000, protein: workout ? 150 : 110, fat: 70, carbs: 200, water_ml: 2000, workouts: workout }
})

it('finds the strongest patterns, two at most', () => {
  expect(insights(days)).toEqual(['В дни тренировок ты ешь на 36% больше белка — мышцам это и нужно', 'В выходные ты ешь на 30% больше, чем в будни'])
})
it('says nothing with too few days or no pattern', () => {
  expect(insights(days.slice(0, 7))).toEqual([])
  expect(insights(days.map(d => ({ ...d, kcal: 2000, protein: 120, workouts: 0 })))).toEqual([])
})
