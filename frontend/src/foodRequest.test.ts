import {beforeEach, expect, test, vi} from 'vitest'
import {enqueue, pendingFoodEntries, pendingFoodUndoIds, pending} from './offline'
import {makeFoodRequest, mergeProvisionalFood} from './foodRequest'
import type {FoodDay,FoodItem,Product} from './types'
vi.mock('./telegram',async orig=>({...await orig<typeof import('./telegram')>(),tgUser:{id:101}}))
const p:Product={id:1,name:'Тест',brand:null,category:null,kcal:200,protein_g:10,fat_g:5,carbs_g:25}
const day='2026-12-24'
const empty:FoodDay={date:day,items:[],totals:{kcal:0,protein_g:0,fat_g:0,carbs_g:0}}
beforeEach(()=>localStorage.clear())
test('food operation freezes UTC-independent local day, chosen meal, snack time and request UUID',()=>{
  const r=makeFoodRequest(1,125,'snack',undefined,undefined,day,day,'18:42')
  expect(r).toMatchObject({product_id:1,amount_g:125,meal_type:'snack',snack_slot:'18:42',day})
  expect(r.client_request_id).toMatch(/^[a-f0-9-]{36}$/)
  expect(makeFoodRequest(1,6,'snack',null,undefined,'2026-12-23',day,'18:42').snack_slot).toBe('16:00')
  expect(makeFoodRequest(1,6,'dinner','18:42',{unit:'шт',qty:2},day,day,'18:42')).toMatchObject({snack_slot:null,unit:'шт',qty:2})
})
test('queued food appears after reload only on its recorded date and not after a queued undo',()=>{
  const req=makeFoodRequest(1,150,'lunch',null,undefined,day,day,'18:42')
  const item:FoodItem={...p,id:-6,product:p,meal_type:'lunch',amount_g:150,logged_at:day+'T13:00:00Z',client_request_id:req.client_request_id}
  enqueue({path:'/api/food-logs',local:-6,kind:'food',body:req,foodPreview:{date:day,item}})
  expect(pending()[0].body?.client_request_id).toBe(req.client_request_id)
  expect(pendingFoodEntries(day)).toEqual([item]);expect(pendingFoodEntries('2026-12-23')).toEqual([])
  enqueue({path:'/api/food-logs/by-request/'+req.client_request_id,method:'DELETE',kind:'food'})
  expect(pendingFoodEntries(day)).toEqual([])
  expect(mergeProvisionalFood({...empty,items:[{...item,id:1001}]},[],pendingFoodUndoIds()).items).toEqual([])
})
test('server acknowledgement of uncertain queued log never doubles displayed totals',()=>{
  const item:FoodItem={...p,id:-6,product:p,meal_type:'lunch',amount_g:150,logged_at:day+'T13:00:00Z',client_request_id:'demo'}
  const server={...item,id:7}
  expect(mergeProvisionalFood({...empty,items:[server],totals:{kcal:200,protein_g:10,fat_g:5,carbs_g:25}},[item]).items).toEqual([server])
  expect(mergeProvisionalFood(empty,[item,item]).items).toEqual([item])
})
