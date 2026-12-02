import { expect, it } from 'vitest'
import { slides, wrapMonth, type Wrap } from './MonthWrap'

const quiet: Wrap = { month: '2026-11', title: 'ноябрь', complete: true, days: 30, logged_days: 0, in_norm: 0, protein_avg: 0, water_l: 0,
  workouts: 0, minutes: 0, tonnage: 0, record: null, breakfast: null, weight: null }

it('a quiet month is two kind slides, not a row of zeros', () => {
  expect(slides(quiet).map(s => s.big)).toEqual(['Итоги: ноябрь', 'Новая страница'])
})

it('a busy month tells what happened', () => {
  const s = slides({ ...quiet, logged_days: 24, in_norm: 15, protein_avg: 118, workouts: 12, minutes: 600, tonnage: 31000,
    record: { exercise: 'Жим лёжа', kg: 80, step: 5 }, breakfast: { name: 'Овсянка', times: 14 }, weight: { from: 82.4, to: 80.9 }, water_l: 52.5 })
  expect(s.map(x => x.emoji)).toEqual(['✨', '🥗', '💪', '🏆', '🍳', '⚖️', '💧', '🔥'])
  expect(s[2].lines[0]).toBe('10 ч в деле')
  expect(s[2].lines[1]).toMatch(/^Поднято 31\s000 кг — как 21 легковая машина$/)
  expect(s[5].big).toBe('−1,5 кг')
  expect(s.at(-1)!.title).toBe('Отличный ноябрь')
})

it('opens last month in the first week, this one later', () => {
  expect(wrapMonth(new Date(2026, 11, 3))).toBe('ноябрь')
  expect(wrapMonth(new Date(2026, 11, 15))).toBe('декабрь')
})
