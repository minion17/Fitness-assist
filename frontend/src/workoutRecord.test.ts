import { expect, test } from 'vitest'
import { recordLabel } from './workoutRecord'
test('weighted record shows total recorded mass and repetition count, not added weight alone',()=>{
  expect(recordLabel('Подтягивания',{kind:'total_load',value:112.5,reps:5,added_weight_kg:32.5,bodyweight_kg:80})).toBe('Подтягивания · 112,5 кг суммарно × 5')
  expect(recordLabel('Жим',{kind:'weight',value:80})).toBe('Жим')
})
