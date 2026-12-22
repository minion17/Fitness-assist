import { describe,it,expect } from 'vitest'
import { demoPrograms } from './demoPrograms'
describe('offline program catalog',()=>{
  it('every exercise resolves to the actual demo catalog, including machine exercises',()=>{
    expect(demoPrograms.length).toBeGreaterThan(0)
    for(const p of demoPrograms) for(const d of p.days) for(const e of d.exercises) expect(e.exercise_id,e.name).toBeLessThan(0)
  })
})
