import { afterEach, describe, expect, it, vi } from 'vitest'
import { pricesAge } from './mealCatalog'
import { repeatSaved, restOfDay } from './planDay'
import * as tg from './telegram'

const m = (kcal: number, completed = false, away = false) => ({ nutrition: { kcal }, completed, away })

describe('restOfDay', () => {
  it('keeps the plan when the day goes as planned', () => {
    expect(restOfDay([m(500, true), m(700), m(600)], 500)).toBeNull()
  })
  it('shrinks the dishes ahead after an off-plan meal, not below half', () => {
    // pizza for 1000 kcal «вне дома» instead of a 700 lunch: 300 kcal more to take from dinner
    expect(restOfDay([m(500, true), m(700, false, true), m(600)], 1500)).toBe(0.5)
    expect(restOfDay([m(500, true), m(700, false, true), m(600)], 1300)).toBe(0.8)
  })
  it('makes them bigger when less was eaten, at most ×1.3', () => {
    expect(restOfDay([m(500, true), m(700), m(600)], 200)).toBe(1.2)
    expect(restOfDay([m(500, true), m(700), m(600)], 0)).toBe(1.3)
  })
  it('has nothing to say when every dish is done', () => {
    expect(restOfDay([m(500, true)], 900)).toBeNull()
  })
})

describe('repeatSaved', () => {
  afterEach(() => vi.restoreAllMocks())
  it('starts the same dishes the day after the plan ends, or today when it is over', async () => {
    const put = vi.spyOn(tg, 'api').mockResolvedValue({})
    const plan = { days: [{}, {}, {}] }
    expect(await repeatSaved({ input: {}, plan, start: '2026-12-01' }, '2026-12-02')).toBe('2026-12-04')
    expect(await repeatSaved({ input: {}, plan, start: '2026-11-20' }, '2026-12-02')).toBe('2026-12-02')
    expect(JSON.parse(String((put.mock.calls[0][1] as RequestInit).body)).start).toBe('2026-12-04')
  })
})

it('tells old prices apart', () => {
  expect(pricesAge('vkusvill', new Date('2026-12-10')).stale).toBe(false)
  expect(pricesAge('magnit', new Date('2027-02-10')).stale).toBe(true)
})
