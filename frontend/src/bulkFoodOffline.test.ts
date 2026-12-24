import { beforeEach, expect, test, vi } from 'vitest'
import { ApiError } from './telegram'
import { enqueue, flush, pending, pendingFoodEntries, rejectedFood, submitBulkFood, submitBulkUndo } from './offline'
const owner=vi.hoisted(()=>({id:101 as number|null}))
vi.mock('./telegram',async orig=>{const actual=await orig<typeof import('./telegram')>();return {...actual,get tgUser(){return owner.id===null?undefined:{id:owner.id}}}})
beforeEach(()=>{localStorage.clear();owner.id=101})
const day='2026-12-24',body={meal_type:'snack',day,items:[{product_id:7,amount_g:150}]},path='/api/food-logs/batch'
const receipt={logged:1,ids:[501],xp_awarded:10},payload=(init:RequestInit)=>JSON.parse(String(init.body))
const uuid=expect.stringMatching(/^[a-f0-9-]{36}$/)

test('lost response keeps pre-sent UUID/date/slot; acknowledged new action gets another UUID',async()=>{
 const calls:Record<string,unknown>[]=[]
 const lost=vi.fn(async(_path:string,init:RequestInit)=>{const req=payload(init);calls.push(req);expect(pending()[0].body).toEqual(req);throw new ApiError(500,'lost after commit')})
 expect(await submitBulkFood(path,body,'Блюдо',lost)).toEqual({queued:true,requestId:uuid})
 expect(pending()).toHaveLength(1);expect(pendingFoodEntries(day)).toEqual([])
 const send=vi.fn(async(_path:string,init:RequestInit)=>{calls.push(payload(init));return receipt})
 expect(await submitBulkFood(path,{items:body.items,day,meal_type:'snack'},'Блюдо',send)).toEqual({queued:false,value:receipt,requestId:uuid})
 expect(calls[1]).toEqual(calls[0]);expect(pending()).toEqual([])
 await submitBulkFood(path,body,'Блюдо',send);expect(calls[2].client_request_id).not.toBe(calls[0].client_request_id)
})
test.each([
 ['/api/food-logs/copy',{meal_type:'dinner',from_day:'2026-12-23',to_day:day},{copied:1,ids:[1],xp_awarded:0}],
 ['/api/meal-sets/41/log',{meal_type:'breakfast',day},{logged:1,ids:[2],xp_awarded:0}],
 ['/api/ai/meal/confirm',{meal_type:'breakfast',day,items:[{name:'Дневник',grams:100}]},{added:1,ids:[3],xp_awarded:0}],
])('lost %s confirmation survives reopen and account switch',async(path,body,receipt)=>{
 const original=vi.fn().mockRejectedValue(new TypeError('connection lost'))
 expect(await submitBulkFood(String(path),body as Record<string,unknown>,'Еда',original)).toEqual({queued:true,requestId:uuid})
 const first=payload(original.mock.calls[0][1] as RequestInit)
 owner.id=102;const send=vi.fn().mockResolvedValue(receipt);expect(await flush(send)).toBe(0);expect(send).not.toHaveBeenCalled()
 owner.id=101;vi.resetModules();const reopened=await import('./offline');expect(await reopened.flush(send)).toBe(1)
 expect(payload(send.mock.calls[0][1] as RequestInit)).toEqual(first);expect(reopened.pending()).toEqual([])
})
test('double tap and overlapping queue flush keep one pending UUID and one send',async()=>{
 let release!:(r:unknown)=>void;const gate=new Promise<unknown>(r=>{release=r}),send=vi.fn(()=>gate)
 const first=submitBulkFood(path,body,'Блюдо',send)
 expect(await submitBulkFood(path,body,'Блюдо',send)).toEqual({queued:true,requestId:uuid})
 expect(await flush(send)).toBe(0);expect(send).toHaveBeenCalledTimes(1);expect(pending()).toHaveLength(1)
 release(receipt);expect(await first).toEqual({queued:false,value:receipt,requestId:uuid});expect(pending()).toEqual([])
})
test('invalid acknowledgement stays pending; deferred refusal is visible not replayed',async()=>{
 expect(await submitBulkFood(path,body,'Готовое блюдо',async()=>({logged:1,ids:[]}))).toEqual({queued:true,requestId:uuid})
 expect(pending()).toHaveLength(1);const send=vi.fn().mockRejectedValue(new ApiError(422,'{"detail":"Продукт недоступен"}'))
 expect(await flush(send)).toBe(0);expect(pending()).toEqual([])
 expect(rejectedFood()).toEqual([expect.objectContaining({name:'Готовое блюдо',date:day,status:422})])
 expect(await flush(send)).toBe(0);expect(send).toHaveBeenCalledTimes(1)
})
test('if persistence fails, no network side effect starts',async()=>{
 const spy=vi.spyOn(Storage.prototype,'setItem').mockImplementation(()=>{throw new Error('full')})
 try{const send=vi.fn().mockResolvedValue(receipt);await expect(submitBulkFood(path,body,'Еда',send)).rejects.toThrow('сохранить');expect(send).not.toHaveBeenCalled()}finally{spy.mockRestore()}
})
test('bulk undo records durable cancel, removes pending add and replays one DELETE',async()=>{
 const posted=await submitBulkFood(path,body,'Блюдо',async()=>{throw new TypeError('response lost')});const requestId=posted.requestId
 const lost=vi.fn(async(_path:string,init:RequestInit)=>{expect(init.method).toBe('DELETE');expect(pending().map(j=>j.bulkCancel)).toEqual([requestId]);throw new Error('offline')})
 expect(await submitBulkUndo(requestId,day,lost)).toEqual({queued:true});expect(pending()).toHaveLength(1)
 const send=vi.fn().mockResolvedValue({ok:true});expect(await flush(send)).toBe(1)
 expect(send).toHaveBeenCalledWith(`/api/food-logs/bulk-by-request/${requestId}`,{method:'DELETE'});expect(pending()).toEqual([])
 expect(await submitBulkUndo(requestId,day,send)).toEqual({queued:false})
 expect((await submitBulkFood(path,body,'Блюдо',async()=>receipt)).requestId).not.toBe(requestId)
})

test('copy waits for older source meal entries to sync in FIFO order',async()=>{
 const copy='/api/food-logs/copy', copyBody={meal_type:'breakfast',from_day:'2026-12-23',to_day:day}
 expect(enqueue({path:'/api/food-logs',body:{product_id:7,amount_g:150,day:'2026-12-23',meal_type:'breakfast'},kind:'food'})).toBe(true)
 const send=vi.fn(async(p:string)=>p===copy?{copied:1,ids:[501],xp_awarded:0}:{id:500,xp_awarded:10})
 expect(await submitBulkFood(copy,copyBody,'Копия завтрака',send)).toEqual({queued:true,requestId:uuid})
 expect(send).not.toHaveBeenCalled();expect(await flush(send)).toBe(2)
 expect(send.mock.calls.map(([p])=>p)).toEqual(['/api/food-logs',copy]);expect(pending()).toEqual([])
})
