import {expect,it} from 'vitest'
import {legacyWeightCarry,advice} from './progression'
const rows=(weights:number[])=>weights.map(weight_kg=>({weight_kg,reps:12,duration_seconds:null}))
it('copies only verified, complete corresponding last sets, without an invented increase or drop',()=>{
  expect(legacyWeightCarry({date:'',sets:rows([60,55,50]),effort:'easy'},3)).toEqual([60,55,50])
  expect(legacyWeightCarry({date:'',sets:rows([60]),effort:'easy'},3)).toBeNull()
  expect(legacyWeightCarry({date:'',sets:rows([60,60,60]),effort:'hard'},3)).toBeNull()
  expect(legacyWeightCarry({date:'',sets:rows([60,60,60]),effort:'easy'},3,true)).toBeNull()
  expect(advice({date:'',sets:rows([60,60,60]),effort:'easy'},'8-12')).not.toMatch(/\d+ кг/)
})
