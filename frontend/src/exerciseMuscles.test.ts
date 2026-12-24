import { expect, test } from 'vitest'
import { dayMuscles } from './exerciseMuscles'
import type { ProgramDay } from './types'

const day = (...items: [string, number][]): ProgramDay => ({ id: 1, day_order: 1, day_name: 'День 1',
  exercises: items.map(([name, sets], i) => ({ exercise_id: i, name, sets, reps: '8', rest_seconds: 60, notes: null })) })

test('main muscles count a full set, helpers half, and the percents add up to 100', () => {
  const bench = dayMuscles(day(['Жим штанги лежа', 4]))
  expect(bench).toMatchObject({ primary: ['chest'], secondary: ['shoulders', 'triceps'], unknown: 0 })
  expect(bench.shares).toEqual([{ muscle: 'chest', percent: 50 }, { muscle: 'shoulders', percent: 25 }, { muscle: 'triceps', percent: 25 }])
  const mixed = dayMuscles(day(['Жим штанги лежа', 3], ['Приседания со штангой', 3], ['Французский жим', 2]))
  expect(mixed.shares.reduce((sum, s) => sum + s.percent, 0)).toBe(100)
  expect(mixed.primary).toContain('triceps') // a helper of the bench press, but trained on its own too
  expect(mixed.secondary).not.toContain('triceps')
})

test('exercises without muscles are counted, not guessed', () => {
  expect(dayMuscles(day(['Моё упражнение', 3]))).toEqual({ primary: [], secondary: [], shares: [], unknown: 1 })
})
