import { describe, expect, it } from 'vitest'
import { fillTrainingTargets } from './trainingTargets'

describe('next-session prescriptions', () => {
  const empty = { reps: '6', weight: '', saved: false }
  const advice = [{ exercise_id: 18, message: 'change', code: 'ready', next_target: { weight_kg: 52.5, reps: [5, 5, 5] } }]
  it('fills only the matching, untouched, unsaved sets', () => {
    const saved = {reps: '8', weight: '50', saved: true}
    const typed = {reps: '9', weight: '', saved: false}
    const original = [[empty, saved, typed], [empty]]
    const out = fillTrainingTargets(original, [{exercise_id: 18}, {exercise_id: 99}], advice, new Set(['0:2']))
    expect(out).toEqual([[{reps: '5', weight: '52.5', saved: false}, saved, typed], [empty]])
    expect(original[0][0].weight).toBe('')
  })
  it('does not replace deliberate starting weights or a mismatched prescription', () => {
    expect(fillTrainingTargets([[empty]], [{exercise_id: 18}], advice, new Set())).toEqual([[empty]])
    const original = [[empty, empty, empty]]
    const result = fillTrainingTargets(original, [{exercise_id: 18, planned_weights: [50, null, null]}], advice, new Set())
    expect(result[0][0]).toEqual(empty)
    expect(result[0][1].weight).toBe('52.5')
  })
})
