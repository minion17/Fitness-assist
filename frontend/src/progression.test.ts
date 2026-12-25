import { describe, expect, it } from 'vitest'
import { advice, legacyWeightCarry, warmup } from './progression'

const sets = (w: number, r: number) => [{ weight_kg: w, reps: r, duration_seconds: null }, { weight_kg: w, reps: r, duration_seconds: null }]
describe('legacy load handling', () => {
  it('does not prefill after hard effort, missing sets or short sleep', () => {
    expect(legacyWeightCarry({ date: '', sets: sets(60, 12), effort: 'hard' }, 2)).toBeNull()
    expect(legacyWeightCarry({ date: '', sets: sets(60, 12) }, 3)).toBeNull()
    expect(legacyWeightCarry({ date: '', sets: sets(60, 12) }, 2, true)).toBeNull()
    expect(advice({ date: '', sets: sets(60, 12), effort: 'hard' }, '8-12')).toMatch(/тяжело/)
  })
  it('does not prescribe a deload from a plateau', () => {
    const history = [{ weight_kg: 60, reps: 9 }, { weight_kg: 60, reps: 10 }, { weight_kg: 60, reps: 9 }]
    expect(advice({ date: '', sets: sets(60, 9), history }, '8-12')).toMatch(/не растут/)
    expect(legacyWeightCarry({ date: '', sets: sets(60, 9), history }, 2)).toEqual([60,60])
  })
  it('does not invent a new load or reps after a single success', () => {
    expect(legacyWeightCarry({date:'',sets:sets(60,12),effort:'easy'},2)).toEqual([60,60])
    expect(legacyWeightCarry({date:'',sets:sets(0,15)},2)).toBeNull()
    expect(advice({date:'',sets:sets(0,15)},'10-15')).toBeNull()
  })
})
it('warm-up ramp before a working weight', () => {
  expect(warmup(100)).toEqual([{ weight: 50, reps: 8 }, { weight: 70, reps: 5 }, { weight: 85, reps: 2 }])
  expect(warmup(30)).toEqual([{ weight: 15, reps: 10 }])
  expect(warmup(10)).toEqual([])
})
