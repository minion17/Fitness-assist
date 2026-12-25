import { describe, expect, it } from 'vitest'
import { advice, deloadWeight, nextWeight, warmup } from './progression'


describe('advice', () => {
  const sets = (w: number, r: number) => [{ weight_kg: w, reps: r, duration_seconds: null }, { weight_kg: w, reps: r, duration_seconds: null }]
  it('keeps the weight after a hard workout, even if every set hit the top', () => {
    expect(nextWeight(sets(60, 12), '8-12', 'hard')).toBeNull()
    expect(advice({ date: '', sets: sets(60, 12), effort: 'hard' }, '8-12')).toMatch(/тяжело/)
  })
  it('suggests a lighter week on a plateau', () => {
    const history = [{ weight_kg: 60, reps: 9 }, { weight_kg: 60, reps: 10 }, { weight_kg: 60, reps: 9 }]
    expect(advice({ date: '', sets: sets(60, 9), history }, '8-12')).toMatch(/лёгкий день: 54 кг/)
  })
  it('asks for more reps on a bodyweight exercise done to the top', () => {
    expect(advice({ date: '', sets: sets(0, 15) }, '10-15')).toMatch(/на 1–2 повтора больше/)
  })
})

describe('nextWeight', () => {
  const sets = (w: number, r: number) => [{ weight_kg: w, reps: r, duration_seconds: null }]
  it('adds ~2.5 % rounded to the step, ~5 % when it was easy', () => {
    expect(nextWeight(sets(60, 12), '8-12')).toBe(62.5)
    expect(nextWeight(sets(140, 12), '8-12')).toBe(142.5)
    expect(nextWeight(sets(100, 12), '8-12', 'easy')).toBe(105)
    expect(nextWeight(sets(12, 12), '8-12')).toBe(13)
    expect(nextWeight(sets(60, 10), '8-12')).toBeNull()
  })
})

it('warm-up ramp before a working weight, and a deload weight on a plateau', () => {
  expect(warmup(100)).toEqual([{ weight: 50, reps: 8 }, { weight: 70, reps: 5 }, { weight: 85, reps: 2 }])
  expect(warmup(30)).toEqual([{ weight: 15, reps: 10 }])
  expect(warmup(10)).toEqual([])
  const history = [{ weight_kg: 60, reps: 9 }, { weight_kg: 60, reps: 9 }, { weight_kg: 60, reps: 10 }]
  expect(deloadWeight({ date: '', sets: [{ reps: 9, weight_kg: 60, duration_seconds: null }], history }, '8-12')).toBe(54)
  expect(deloadWeight({ date: '', sets: [{ reps: 9, weight_kg: 60, duration_seconds: null }], history: history.slice(0, 2) }, '8-12')).toBeNull()
})

it('no legacy weight increase from incomplete sets or a disproportionately large step',()=>{
  expect(nextWeight([{reps:12,weight_kg:100,duration_seconds:null}],'8-12','easy',3)).toBeNull()
  expect(nextWeight([{reps:12,weight_kg:2,duration_seconds:null}],'8-12','easy',1)).toBeNull()
})
