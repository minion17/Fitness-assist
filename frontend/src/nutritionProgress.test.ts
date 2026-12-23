import { expect, test } from 'vitest'
import { nutritionPercent } from './nutritionProgress'

test('uses daily calories and preserves over-target values', () => {
  expect(nutritionPercent(102, 2670)).toBe(4)
  expect(nutritionPercent(0, 2100)).toBe(0)
  expect(nutritionPercent(2200, 2000)).toBe(110)
  expect(nutritionPercent(100, 0)).toBeNull()
})
