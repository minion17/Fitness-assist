import { beforeEach, expect, test, vi } from 'vitest'
import { ApiError } from './telegram'
import { cancel, enqueue, flush, localId, pending, real, unreachable, waitingOn, hasUnownedQueue, rejectedFood, dismissRejectedFood, pendingFoodEntries, sendOrQueue } from './offline'

const owner=vi.hoisted(()=>({id:101 as number|null}))
vi.mock('./telegram',async orig=>{const actual=await orig<typeof import('./telegram')>();return {...actual,get tgUser(){return owner.id===null?undefined:{id:owner.id}}}})
beforeEach(()=>{localStorage.clear();owner.id=101})

const food = (n: number) => ({ path: '/api/food-logs', body: { n }, name: String(n), kind: 'food' as const })

test('offline queue: sent in order, stops at a network failure, drops what the server refuses', async () => {
  enqueue(food(1)); enqueue(food(2)); enqueue(food(3))
  const sent: unknown[] = []
  let fail: unknown = null
  const send = async (_: string, init: RequestInit) => {
    const n = JSON.parse(init.body as string).n
    if (fail && n === 2) throw fail
    sent.push(n)
  }
  fail = new TypeError('Failed to fetch')
  expect(await flush(send)).toBe(1)
  expect(pending().map((p) => p.name)).toEqual(['2', '3']) // kept for later
  fail = new ApiError(422, '{"detail":"Дописать можно только последние 30 дней"}')
  expect(await flush(send)).toBe(1) // 2 refused and dropped, 3 sent
  expect(pending()).toEqual([])
  expect(sent).toEqual([1, 3])
  expect(unreachable(new ApiError(503, ''))).toBe(true)
  expect(unreachable(new ApiError(401, ''))).toBe(true) // the sign-in went stale offline: reopen and retry
  expect(unreachable(new ApiError(404, ''))).toBe(false)
})

test('a workout made offline: its sets wait behind it and get its real id; an undone set never leaves', async () => {
  const w = localId(), s1 = localId(), s2 = localId()
  expect(w).toBeLessThan(0)
  enqueue({ path: '/api/workout-logs', body: { title: 'Ноги' }, local: w, kind: 'workout' })
  enqueue({ path: `/api/workout-logs/${w}/sets`, body: { reps: 8 }, local: s1, kind: 'workout' })
  enqueue({ path: `/api/workout-logs/${w}/sets`, body: { reps: 9 }, local: s2, kind: 'workout' })
  expect(waitingOn(w)).toBe(true)
  expect(cancel(s2)).toBe(true) // undone before sending
  enqueue({ path: `/api/workout-logs/${w}/complete`, kind: 'workout' })
  const calls: string[] = []
  let next = 500
  expect(await flush(async (path) => { calls.push(path); return { id: next++ } })).toBe(3)
  expect(calls).toEqual(['/api/workout-logs', '/api/workout-logs/500/sets', '/api/workout-logs/500/complete'])
  expect(real(w)).toBe(500) // the open workout screen keeps working with the server id
  expect(real(42)).toBe(42)
  expect(waitingOn(w)).toBe(false)
})

test('a record whose parent was refused is dropped, not stuck', async () => {
  const w = localId()
  enqueue({ path: '/api/workout-logs', body: {}, local: w })
  enqueue({ path: `/api/workout-logs/${w}/sets`, body: {} })
  enqueue(food(7))
  const calls: string[] = []
  await flush(async (path) => { calls.push(path); if (path === '/api/workout-logs') throw new ApiError(422, '') })
  expect(calls).toEqual(['/api/workout-logs', '/api/food-logs'])
  expect(pending()).toEqual([])
})

test('legacy ownerless queue is quarantined, no accidental migration to a new account',()=>{
  const legacy=JSON.stringify([{name:'Творог',body:{product_id:1}}])
  localStorage.setItem('setly-food-queue',legacy);localStorage.setItem('setly-offline-queue',legacy)
  expect(pending()).toEqual([]);expect(hasUnownedQueue()).toBe(true)
  expect(localStorage.getItem('setly-food-queue')).toBe(legacy);expect(localStorage.getItem('setly-offline-queue')).toBe(legacy)
})
test('queued food and ID mapping are isolated to the signed account; guests cannot replay',async()=>{
  enqueue({...food(1),local:-1})
  owner.id=102;expect(pending()).toEqual([])
  const send=vi.fn().mockResolvedValue({id:42})
  expect(await flush(send)).toBe(0)
  enqueue({...food(2),local:-1});await flush(send);expect(real(-1)).toBe(42)
  owner.id=101;expect(real(-1)).toBe(-1);expect(pending().map(j=>j.name)).toEqual(['1'])
  owner.id=null;expect(pending()).toEqual([]);expect(enqueue(food(3))).toBe(false);expect(await flush(send)).toBe(0)
})

test('a tunnel HTML page never reaches the user as an error text', () => {
  expect(new ApiError(404, '<html><head><title>Туннель не найден</title></head></html>').message).toBe('Нет связи с сервером. Попробуй через минуту')
  expect(new ApiError(422, '{"detail":"Слишком много"}').message).toBe('Слишком много')
})

test('adding a food while another job is in flight does not lose the new queued record', async()=>{
  enqueue(food(1))
  let release!:()=>void
  const gate=new Promise<void>(r=>{release=r}),sent:number[]=[]
  const run=flush(async(_path,init)=>{const n=JSON.parse(String(init.body)).n;sent.push(n);if(n===1)await gate})
  enqueue(food(2)); release();await run
  expect(sent).toEqual([1,2]);expect(pending()).toEqual([])
})
test('two overlapping queue flushes do not send the same record twice',async()=>{
  enqueue(food(1))
  let release!:()=>void
  const gate=new Promise<void>(r=>{release=r}),calls:string[]=[]
  const send=async(path:string)=>{calls.push(path);await gate}
  const a=flush(send),b=flush(send);release();await Promise.all([a,b])
  expect(calls).toEqual(['/api/food-logs'])
})
test('food undo queued during an in-flight replay stays behind that exact POST',async()=>{
  enqueue({path:'/api/food-logs',local:-100,kind:'food',body:{client_request_id:'demo-uuid'}})
  let release!:()=>void
  const gate=new Promise<void>(r=>{release=r}),paths:string[]=[]
  const run=flush(async(path)=>{paths.push(path);if(path==='/api/food-logs')await gate;return {id:25}})
  enqueue({path:'/api/food-logs/by-request/demo-uuid',method:'DELETE',kind:'food'})
  release();await run;expect(paths).toEqual(['/api/food-logs','/api/food-logs/by-request/demo-uuid'])
})

test.each([404,409,422])('terminal food refusal %s stays in the account archive, not the queue or totals',async status=>{
  const date='2026-12-24'
  const job={...food(1),name:'Гречка',body:{product_id:7,amount_g:150,day:date,client_request_id:'demo'}}
  enqueue(job)
  const send=vi.fn().mockRejectedValue(new ApiError(status,'{"detail":"Продукт недоступен"}'))
  expect(await flush(send)).toBe(0)
  expect(pending()).toEqual([])
  expect(rejectedFood()).toEqual([expect.objectContaining({name:'Гречка',grams:150,date,status,reason:'Продукт недоступен'})])
  expect(pendingFoodEntries(date)).toEqual([])
  await flush(send);expect(send).toHaveBeenCalledTimes(1)
  owner.id=102;expect(rejectedFood()).toEqual([])
  owner.id=null;expect(rejectedFood()).toEqual([])
  owner.id=101;const [reject]=rejectedFood()
  expect(dismissRejectedFood(reject.key)).toBe(true)
  expect(rejectedFood()).toEqual([])
})
test('cancelled UUID replay 410 does not create an error archive',async()=>{
  enqueue({...food(1),body:{client_request_id:'cancelled'}})
  enqueue({path:'/api/food-logs/by-request/cancelled',method:'DELETE',kind:'food'})
  await flush(async(path)=>{if(path==='/api/food-logs')throw new ApiError(410,'{"detail":"Отменено"}')})
  expect(rejectedFood()).toEqual([]);expect(pending()).toEqual([])
})

test('terminal workout failures keep an account-scoped review record including orphaned sets',async()=>{
  const {rejectedWorkouts,dismissRejectedWorkout}=await import('./offline')
  const w=localId();enqueue({path:'/api/workout-logs',local:w,kind:'workout',name:'Тренировка A',body:{title:'Тренировка A'}})
  enqueue({path:`/api/workout-logs/${w}/sets`,kind:'workout',name:'Жим',body:{reps:8,weight_kg:80}})
  await flush(async()=>{throw new ApiError(409,'Назначение изменилось')})
  expect(pending()).toEqual([])
  const refused=rejectedWorkouts();expect(refused).toHaveLength(2);expect(refused[1].body).toMatchObject({reps:8,weight_kg:80})
  owner.id=102;expect(rejectedWorkouts()).toEqual([]);owner.id=101
  expect(dismissRejectedWorkout(refused[0].key)).toBe(true);expect(rejectedWorkouts()).toHaveLength(1)
})


test('workout completion cannot overtake sets still queued under the mapped local workout id',async()=>{
  const w=-101, set=-102
  enqueue({path:'/api/workout-logs',local:w,kind:'workout',body:{client_request_id:'11111111-1111-4111-8111-111111111111'}})
  enqueue({path:`/api/workout-logs/${w}/sets`,local:set,kind:'workout',body:{client_request_id:'22222222-2222-4222-8222-222222222222',reps:8}})
  await flush(async(path)=>{if(path==='/api/workout-logs')return {id:500};throw new TypeError('network lost')})
  expect(real(w)).toBe(500)
  const send=vi.fn().mockResolvedValue({ok:true})
  expect(await sendOrQueue({path:'/api/workout-logs/500/complete',kind:'workout'},send)).toEqual({queued:true})
  expect(send).not.toHaveBeenCalled()
  const calls:string[]=[]
  await flush(async(path)=>{calls.push(path);return path.endsWith('/sets')?{id:501}:{ok:true}})
  expect(calls).toEqual(['/api/workout-logs/500/sets','/api/workout-logs/500/complete'])
  expect(pending()).toEqual([])
})

test('queued dependent workout entries survive connection loss longer than the id mapping retention window',async()=>{
  const w=-101, set=-102
  localStorage.setItem('setly-offline-ids:101',JSON.stringify({[w]:[500,Date.now()-4*24*3600_000]}))
  enqueue({path:`/api/workout-logs/${w}/sets`,local:set,kind:'workout',body:{client_request_id:'22222222-2222-4222-8222-222222222222',reps:8}})
  const send=vi.fn().mockResolvedValue({id:501})
  expect(await flush(send)).toBe(1)
  expect(send.mock.calls[0]?.[0]).toBe('/api/workout-logs/500/sets')
  expect(pending()).toEqual([])
})

test('a failed durable workout id mapping write retains the creator and blocks dependent sends',async()=>{
  const w=-101, set=-102
  const body={client_request_id:'11111111-1111-4111-8111-111111111111'}
  enqueue({path:'/api/workout-logs',local:w,kind:'workout',body})
  enqueue({path:`/api/workout-logs/${w}/sets`,local:set,kind:'workout',body:{client_request_id:'22222222-2222-4222-8222-222222222222',reps:8}})
  // A full/quota-constrained WebView can fail a localStorage write after the network request was accepted.
  const original=Storage.prototype.setItem
  const spy=vi.spyOn(Storage.prototype,'setItem').mockImplementation(function(this:Storage,key,value){
    if(key==='setly-offline-ids:101')throw new Error('full')
    original.call(this,key,value)
  })
  const send=vi.fn(async(path:string,_init:RequestInit)=>({id:path==='/api/workout-logs'?500:501}))
  try{
    await flush(send)
    expect(pending().map(j=>j.path)).toEqual(['/api/workout-logs',`/api/workout-logs/${w}/sets`])
    expect(send.mock.calls.map(([path])=>path)).toEqual(['/api/workout-logs'])
  }finally{spy.mockRestore()}
  expect(await flush(send)).toBe(2)
  expect(send.mock.calls.map(([path])=>path)).toEqual(['/api/workout-logs','/api/workout-logs','/api/workout-logs/500/sets'])
  expect(JSON.parse(String(send.mock.calls[0][1].body))).toEqual(body)
  expect(JSON.parse(String(send.mock.calls[1][1].body))).toEqual(body)
  expect(real(w)).toBe(500)
  expect(pending()).toEqual([])
})

test('transient HTTP 500 keeps an idempotent workout entry and its request id across replay',async()=>{
  const body={client_request_id:'11111111-1111-4111-8111-111111111111'}
  const w=-101
  const offlineSend=vi.fn().mockRejectedValue(new ApiError(500,'Server error'))
  expect(await sendOrQueue({path:'/api/workout-logs',local:w,kind:'workout',body},offlineSend)).toEqual({queued:true})
  expect(await flush(offlineSend)).toBe(0)
  expect(pending().map(j=>j.body)).toEqual([body])
  expect(await flush(async()=>({id:500}))).toBe(1)
  expect(real(w)).toBe(500)
  expect(pending()).toEqual([])
})
