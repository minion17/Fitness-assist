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

it('replaces only adaptive starter suggestions once the journal has a better target', () => {
  const suggested = { reps: '6', weight: '45', saved: false }
  const target = [{ exercise_id: 18, message: '', code: 'ready', next_target: { weight_kg: 50, reps: [5,5,5] } }]
  const out = fillTrainingTargets([[suggested,suggested,suggested]],
    [{exercise_id:18, planned_weights:[45,45,45]}], target, new Set(['0:1']), true)
  expect(out[0].map(x => x.weight)).toEqual(['50','45','50'])
})

it('removes an obsolete adaptive suggestion after a gap but preserves manual input', () => {
  const s = { reps: '6', weight: '45', saved: false }
  const out = fillTrainingTargets([[s,s]], [{exercise_id:18, planned_weights:[45,45]}],
    [{exercise_id:18,message:'',code:'return',next_target:null}], new Set(['0:1']), true)
  expect(out[0].map(x => x.weight)).toEqual(['','45'])
})

it('the first confirmed starting prescription does not disappear when there is no journal yet',()=>{
  const s={reps:'4',weight:'72.5',saved:false}
  const rows=[{exercise_id:1,message:'Стартовый вес подтверждён',code:'initial_confirmed',next_target:null}]
  expect(fillTrainingTargets([[s,s,s]],[{exercise_id:1,planned_weights:[72.5,72.5,72.5]}],rows,new Set(),true)[0].map(x=>x.weight)).toEqual(['72.5','72.5','72.5'])
})

it('a hold without a comparable numeric target clears only an untouched adaptive suggestion',()=>{
  const s={reps:'6',weight:'45',saved:false}
  const out=fillTrainingTargets([[s,s]],[{exercise_id:18,planned_weights:[45,45]}],
    [{exercise_id:18,message:'',code:'sleep_hold',next_target:null}],new Set(['0:1']),true)
  expect(out[0].map(x=>x.weight)).toEqual(['','45'])
})

it('uses matching per-slot weights without overwriting saved or edited slots',()=>{
  const s={reps:'8',weight:'',saved:false}
  const out=fillTrainingTargets([[s,s,{...s,saved:true}]], [{exercise_id:18}],
    [{exercise_id:18,message:'',code:'ready',next_target:{weights_kg:[82.5,70,60],reps:[8,10,10]}}],new Set(['0:1']))
  expect(out[0].map(x=>x.weight)).toEqual(['82.5','',''])
})
