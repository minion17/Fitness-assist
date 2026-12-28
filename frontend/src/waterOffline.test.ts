import {beforeEach, expect, test, vi} from 'vitest'
import {ApiError} from './telegram'
import {enqueue, flush, pending, submitWater, rejectedWater, dismissRejectedWater} from './offline'

const owner=vi.hoisted(()=>({id:101 as number|null}))
vi.mock('./telegram',async orig=>{const actual=await orig<typeof import('./telegram')>();return {...actual,get tgUser(){return owner.id===null?undefined:{id:owner.id}}}})
beforeEach(()=>{localStorage.clear();owner.id=101})
const day='2026-12-27'
const receipt={ml:250,goal_ml:2000,xp_awarded:0,xp_revoked:0}
const uuid=expect.stringMatching(/^[a-f0-9-]{36}$/)

test('a water tap is durable before I/O and its exact request survives a lost response and reopen',async()=>{
  const send=vi.fn(async(_path:string,init:RequestInit)=>{
    expect(JSON.parse(String(init.body))).toEqual({day,delta_ml:250,client_request_id:uuid})
    expect(pending()[0].body).toEqual(JSON.parse(String(init.body)))
    throw new TypeError('response lost after server commit')
  })
  expect(await submitWater(250,day,send)).toEqual({queued:true})
  const body=pending()[0].body
  owner.id=102;expect(await flush(send)).toBe(0)
  owner.id=101;vi.resetModules()
  const reopened=await import('./offline')
  const replay=vi.fn().mockResolvedValue(receipt)
  expect(await reopened.flush(replay)).toBe(1)
  expect(replay).toHaveBeenCalledWith('/api/water',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
  expect(reopened.pending()).toEqual([])
})

test('two deliberate water taps produce distinct UUIDs; a second tap cannot overtake the first',async()=>{
  let release!:(r:unknown)=>void
  const gate=new Promise<unknown>(r=>{release=r}),send=vi.fn(()=>gate)
  const first=submitWater(250,day,send)
  expect(await submitWater(250,day,send)).toEqual({queued:true})
  const ids=pending().map(j=>j.body?.client_request_id)
  expect(ids).toEqual([uuid,uuid]);expect(ids[0]).not.toBe(ids[1])
  expect(await flush(send)).toBe(0);expect(send).toHaveBeenCalledTimes(1)
  release(receipt);expect(await first).toEqual({queued:false,value:receipt})
  const later=vi.fn().mockResolvedValue({...receipt,ml:500})
  expect(await flush(later)).toBe(1)
  expect(later).toHaveBeenCalledTimes(1)
  expect(pending()).toEqual([])
})

test('failed local persistence prevents any water network write',async()=>{
  const spy=vi.spyOn(Storage.prototype,'setItem').mockImplementation(()=>{throw new Error('full')})
  try{
    const send=vi.fn().mockResolvedValue(receipt)
    await expect(submitWater(250,day,send)).rejects.toThrow('сохранить')
    expect(send).not.toHaveBeenCalled()
  } finally {spy.mockRestore()}
})

test('terminal water refusal is retained durably for the owning user, not replayed',async()=>{
  enqueue({path:'/api/water',kind:'water',body:{day,delta_ml:250,client_request_id:'11111111-1111-4111-8111-111111111111'}})
  const send=vi.fn().mockRejectedValue(new ApiError(422,'Запись слишком старая'))
  expect(await flush(send)).toBe(0);expect(pending()).toEqual([])
  const [refusal]=rejectedWater();expect(refusal).toMatchObject({day,deltaMl:250,status:422})
  expect(await flush(send)).toBe(0);expect(send).toHaveBeenCalledTimes(1)
  owner.id=102;expect(rejectedWater()).toEqual([])
  owner.id=101;expect(dismissRejectedWater(refusal.key)).toBe(true)
  expect(rejectedWater()).toEqual([])
})
