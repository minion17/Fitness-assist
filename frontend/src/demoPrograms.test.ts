import { describe,it,expect } from 'vitest'
import { demoPrograms } from './demoPrograms'
import originalExercises from '../../content/exercises/exercises.json'
import translatedExercises from '../../content/exercises/translated_exercises.json'
describe('offline program catalog',()=>{
  it('every exercise resolves to the actual demo catalog, including machine exercises',()=>{
    const exact=new Map([...originalExercises,...translatedExercises].map((e,index)=>[e.name,-100000-index]))
    expect(demoPrograms.length).toBeGreaterThan(0)
    for(const p of demoPrograms) for(const d of p.days) for(const e of d.exercises) {expect(e.exercise_id,e.name).toBeLessThan(0);expect(e.exercise_id,e.name).toBe(exact.get(e.name))}
  })
})
