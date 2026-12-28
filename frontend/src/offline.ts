// Records made without a connection (the gym basement, the metro, a plane) wait on the phone and go out by themselves
// when the network is back, in the order they were made: food, water, habits, a whole workout with its sets.
//
// Something created offline (a workout, a set) gets a local negative id; later records point at it by that id in
// their path (/api/workout-logs/-123/sets) and are rewritten to the real id once the server has created it.
import { ApiError } from './telegram'
import {accountOwner,accountKey,readPrivate} from './accountCache'
import type {FoodItem} from './types'

const KEY = 'setly-offline-queue'
const OLD_FOOD_KEY = 'setly-food-queue' // owner unknown: do not replay automatically
const IDS = 'setly-offline-ids'
const REJECTED_FOOD = 'setly-offline-rejected-food'
const REJECTED_WORKOUT = 'setly-offline-rejected-workout'
const REJECTED_WATER = 'setly-offline-rejected-water'
const KEEP_IDS_MS = 3 * 24 * 3600_000

export type Job = {
  path: string
  method?: string // POST by default
  body?: Record<string, unknown>
  local?: number // this job creates the object known locally by this (negative) id
  name?: string
  kind?: 'food' | 'water' | 'habit' | 'workout'
  queueKey?: string
  foodPreview?: {date:string;item:FoodItem}
  foodInfo?: {date:string;grams?:number}
  bulkIntent?: string // identical pending submission, account scoped
  bulkCancel?: string // request UUID cancelled as one logical meal
}

/** Worth retrying later: no connection, the server or the tunnel down, or the Telegram sign-in went stale while
 * offline (fixed by reopening). Any other answer is final — food refusals are kept separately for the user to review, not retried forever. */
export const unreachable = (e: unknown) => !(e instanceof ApiError) || [401, 429, 502, 503, 504].includes(e.status)

function write(base:string,value:unknown,keep:boolean,owner=accountOwner()){
  const key=accountKey(base,owner)
  if(!key)return false
  try{if(keep)localStorage.setItem(key,JSON.stringify(value));else localStorage.removeItem(key);return true}catch{return false}
}
export function pending(owner=accountOwner()):Job[]{
  const rows=readPrivate<Job[]>(KEY,[],owner)
  return Array.isArray(rows)?rows:[]
}
export function hasUnownedQueue():boolean{
  try{return [KEY,OLD_FOOD_KEY].some(k=>{const rows=JSON.parse(localStorage.getItem(k)||'[]');return Array.isArray(rows)&&rows.length>0})}catch{return false}
}
const save=(q:Job[],owner=accountOwner())=>{
  if(!write(KEY,q,q.length>0,owner))return false
  try{window.dispatchEvent(new Event(CHANGED))}catch{/* tests */}
  return true
}
export const CHANGED='setly-offline-queue'
export type RejectedFood = {key:string;name:string;date:string|null;grams:number|null;status:number;reason:string;rejectedAt:number;action:'add'|'undo'}
export function rejectedFood(owner=accountOwner()):RejectedFood[]{
  const rows=readPrivate<RejectedFood[]>(REJECTED_FOOD,[],owner)
  return Array.isArray(rows)?rows:[]
}
function saveRejected(rows:RejectedFood[],owner=accountOwner()){
  if(!write(REJECTED_FOOD,rows,rows.length>0,owner))return false
  try{window.dispatchEvent(new Event(CHANGED))}catch{/* tests */}
  return true
}
export function dismissRejectedFood(key:string){
  const owner=accountOwner()
  // An archive write can succeed even if saving the reduced queue failed (e.g. power loss).
  // Do not remove the marker until the matching queued job has been removed.
  const q=pending(owner)
  if(q.some(j=>j.queueKey===key)&&!save(q.filter(j=>j.queueKey!==key),owner))return false
  return saveRejected(rejectedFood(owner).filter(j=>j.key!==key),owner)
}
function archiveFood(job:Job,e:ApiError,owner:number){
  const key=job.queueKey!,rows=rejectedFood(owner)
  if(rows.some(r=>r.key===key))return true
  const body=job.body,preview=job.foodPreview,amount=Number(body?.amount_g??preview?.item.amount_g??job.foodInfo?.grams)
  const isUndo=job.method==='DELETE'
  const row:RejectedFood={key,name:job.name||preview?.item.product.name||(isUndo?'Отмена записи':'Продукт'),
    date:typeof body?.day==='string'?body.day:preview?.date??job.foodInfo?.date??null,grams:Number.isFinite(amount)&&amount>0?amount:null,
    status:e.status,reason:e.message.slice(0,300)||'Сервер отклонил запись',rejectedAt:Date.now(),action:isUndo?'undo':'add'}
  // Never evict an unseen refusal or delete the only copy when local storage is full.
  return saveRejected([...rows,row],owner)
}
export type RejectedWorkout={key:string;name:string;path:string;body?:Record<string,unknown>;status:number;reason:string;rejectedAt:number}
export function rejectedWorkouts(owner=accountOwner()):RejectedWorkout[]{
  const rows=readPrivate<RejectedWorkout[]>(REJECTED_WORKOUT,[],owner)
  return Array.isArray(rows)?rows:[]
}
function saveRejectedWorkouts(rows:RejectedWorkout[],owner=accountOwner()){
  if(!write(REJECTED_WORKOUT,rows,rows.length>0,owner))return false
  try{window.dispatchEvent(new Event(CHANGED))}catch{/* tests */}
  return true
}
function archiveWorkout(job:Job,status:number,reason:string,owner:number){
  const rows=rejectedWorkouts(owner),key=job.queueKey!
  if(rows.some(r=>r.key===key))return true
  return saveRejectedWorkouts([...rows,{key,name:job.name??'Тренировочная запись',path:job.path,body:job.body,status,reason:reason.slice(0,300),rejectedAt:Date.now()}],owner)
}
export function dismissRejectedWorkout(key:string){
  const owner=accountOwner(),q=pending(owner)
  if(q.some(j=>j.queueKey===key)&&!save(q.filter(j=>j.queueKey!==key),owner))return false
  return saveRejectedWorkouts(rejectedWorkouts(owner).filter(r=>r.key!==key),owner)
}
export type RejectedWater={key:string;day:string|null;deltaMl:number;status:number;reason:string}
export function rejectedWater(owner=accountOwner()):RejectedWater[]{
  const rows=readPrivate<RejectedWater[]>(REJECTED_WATER,[],owner)
  return Array.isArray(rows)?rows:[]
}
function saveRejectedWater(rows:RejectedWater[],owner=accountOwner()){
  if(!write(REJECTED_WATER,rows,rows.length>0,owner))return false
  try{window.dispatchEvent(new Event(CHANGED))}catch{/* tests */}
  return true
}
function archiveWater(job:Job,e:ApiError,owner:number){
  const key=job.queueKey!,rows=rejectedWater(owner)
  if(rows.some(r=>r.key===key))return true
  return saveRejectedWater([...rows,{key,day:typeof job.body?.day==='string'?job.body.day:null,
    deltaMl:Number(job.body?.delta_ml)||0,status:e.status,reason:e.message.slice(0,300)||'Сервер отклонил запись'}],owner)
}
export function dismissRejectedWater(key:string){
  const owner=accountOwner(),q=pending(owner)
  if(q.some(j=>j.queueKey===key)&&!save(q.filter(j=>j.queueKey!==key),owner))return false
  return saveRejectedWater(rejectedWater(owner).filter(r=>r.key!==key),owner)
}

const queueKey=()=>globalThis.crypto?.randomUUID?.()??String(localId())
const bulkUuid=()=>globalThis.crypto?.randomUUID?.()??'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{
  const v=Math.floor(Math.random()*16);return (c==='x'?v:(v&3)|8).toString(16)
})
const canonical=(value:unknown):string=>JSON.stringify(value,(_key,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v)
const bulkPath=(path:string)=>path==='/api/food-logs/batch'||path==='/api/food-logs/copy'||path==='/api/ai/meal/confirm'||/^\/api\/meal-sets\/\d+\/log$/.test(path)
const bulkRetryable=(e:unknown)=>unreachable(e)||(e instanceof ApiError&&(e.status>=500||e.status===408||(e.status===404&&e.message.startsWith('Нет связи с сервером'))))
// Only widen retries for workout creates protected by a request UUID, or known idempotent updates.
// Water deltas and legacy creates are not safe to retry blindly on additional HTTP failures.
const workoutRetryable=(job:Job,e:unknown)=>{
  const method=job.method??'POST'
  const idempotent=typeof job.body?.client_request_id==='string'||
    (method==='DELETE'&&job.path.startsWith('/api/workout-logs/'))||
    (method==='POST'&&/^\/api\/workout-logs\/-?\d+\/(?:complete|effort|sets\/-?\d+\/effort)$/.test(job.path))
  return job.kind==='workout'&&idempotent?bulkRetryable(e):unreachable(e)
}
export type WaterReceipt={ml:number;goal_ml:number;xp_awarded:number;xp_revoked:number}
function validWaterReceipt(r:unknown):r is WaterReceipt{
  const v=r as WaterReceipt|null
  return !!v&&Number.isInteger(v.ml)&&v.ml>=0&&v.ml<=6000&&Number.isInteger(v.goal_ml)&&v.goal_ml>0&&
    Number.isInteger(v.xp_awarded)&&v.xp_awarded>=0&&Number.isInteger(v.xp_revoked)&&v.xp_revoked>=0
}
const postingWater=new Set<number>()
const waterUuid=(job:Job)=>job.kind==='water'&&job.path==='/api/water'&&typeof job.body?.client_request_id==='string'

/** One deliberate tap = one new durable UUID and frozen local day. A lost acknowledgement must not add another glass. */
export async function submitWater(delta:number,day:string,send:(path:string,init:RequestInit)=>Promise<unknown>,
  onPersist?:()=>void):Promise<{queued:true}|{queued:false;value:WaterReceipt}>{
  const owner=accountOwner()
  if(owner===null||!Number.isInteger(delta)||delta===0||Math.abs(delta)>1000||!/^\d{4}-\d{2}-\d{2}$/.test(day))throw new Error('Войди в аккаунт и укажи объём воды.')
  const job:Job={path:'/api/water',kind:'water',name:`${delta>0?'+':''}${delta} мл воды`,queueKey:queueKey(),
    body:{delta_ml:delta,day,client_request_id:bulkUuid()}}
  if(!save([...pending(owner),job],owner))throw new Error('Не удалось сохранить воду на устройстве. Проверь свободное место.')
  onPersist?.()
  if(pending(owner)[0]?.queueKey!==job.queueKey||postingWater.has(owner)||activeFlush.has(owner))return {queued:true}
  postingWater.add(owner)
  try{
    const r=await send(job.path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(job.body)})
    if(!validWaterReceipt(r))throw new Error('Нет подтверждения записи воды')
    if(!save(pending(owner).filter(j=>j.queueKey!==job.queueKey),owner))return {queued:true}
    if(accountOwner()!==owner)throw new Error('Аккаунт изменился')
    return {queued:false,value:r}
  }catch(e){
    if(accountOwner()!==owner)throw e
    if(bulkRetryable(e))return {queued:true}
    if(e instanceof ApiError&&archiveWater(job,e,owner))save(pending(owner).filter(j=>j.queueKey!==job.queueKey),owner)
    throw e
  }finally{postingWater.delete(owner)}
}

export type BulkFoodReceipt={ids:number[];xp_awarded:number;logged?:number;copied?:number;added?:number}
function validBulkReceipt(path:string,r:unknown):r is BulkFoodReceipt{
  const receipt=r as BulkFoodReceipt|null
  const count=path==='/api/food-logs/copy'?receipt?.copied:path==='/api/ai/meal/confirm'?receipt?.added:receipt?.logged
  return !!receipt&&typeof count==='number'&&Number.isInteger(count)&&count>0&&Array.isArray(receipt.ids)&&receipt.ids.length===count&&
    receipt.ids.every(id=>Number.isSafeInteger(id)&&id>0)&&new Set(receipt.ids).size===count&&Number.isSafeInteger(receipt.xp_awarded)&&receipt.xp_awarded>=0
}
const postingBulk=new Set<string>()
const bulkId=(owner:number,job:Job)=>`${owner}:${job.bulkCancel??job.body?.client_request_id}`
const bulkAck=(path:string,job:Job,r:unknown)=>job.bulkCancel?(r as {ok?:boolean}|null)?.ok===true:validBulkReceipt(path,r)
type BulkResult={queued:true;requestId:string}|{queued:false;requestId:string;value:BulkFoodReceipt}

/** Persist the intent BEFORE network I/O; exact pending action reuses UUID/date/slot across restart. */
export async function submitBulkFood(path:string,body:Record<string,unknown>,name:string,
  send:(path:string,init:RequestInit)=>Promise<unknown>):Promise<BulkResult>{
  const owner=accountOwner()
  if(owner===null||!bulkPath(path))throw new Error('Войди в аккаунт, чтобы записать блюдо.')
  const day=String(body.day??body.to_day??'')
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day))throw new Error('Не указана дата записи.')
  const intent=canonical([path,body]),refused=new Set(rejectedFood(owner).map(r=>r.key))
  let job=pending(owner).find(j=>j.bulkIntent===intent&&!refused.has(j.queueKey??''))
  if(!job){
    const time=new Date().toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'})
    const frozen={...body,...(path!=='/api/food-logs/copy'&&body.meal_type==='snack'&&!body.snack_slot?{snack_slot:day===new Date().toLocaleDateString('sv-SE')?time:'16:00'}:{}),client_request_id:bulkUuid()}
    job={path,body:frozen,name,kind:'food',queueKey:queueKey(),bulkIntent:intent,foodInfo:{date:day}}
    if(!save([...pending(owner),job],owner))throw new Error('Не удалось сохранить блюдо на устройстве. Проверь свободное место.')
  }
  const id=bulkId(owner,job),requestId=String(job.body?.client_request_id)
  // Do not copy a source meal before earlier offline additions have reached the server.
  if(pending(owner)[0]?.queueKey!==job.queueKey||postingBulk.has(id)||activeFlush.has(owner))return {queued:true,requestId}
  postingBulk.add(id)
  try{
    const r=await send(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(job.body)})
    if(!validBulkReceipt(path,r))throw new Error('Нет подтверждения записи')
    save(pending(owner).filter(j=>j.queueKey!==job!.queueKey),owner)
    if(accountOwner()!==owner)throw new Error('Аккаунт изменился')
    return {queued:false,value:r,requestId}
  }catch(e){
    if(accountOwner()!==owner)throw e
    if(bulkRetryable(e))return {queued:true,requestId}
    if(e instanceof ApiError&&e.status===410){save(pending(owner).filter(j=>j.queueKey!==job!.queueKey),owner);throw e}
    if(e instanceof ApiError&&archiveFood(job,e,owner))save(pending(owner).filter(j=>j.queueKey!==job!.queueKey),owner)
    throw e
  }finally{postingBulk.delete(id)}
}

/** Cancel whole logical meal with one durable DELETE; suppress its pending add. */
export async function submitBulkUndo(requestId:string,day:string,send:(path:string,init:RequestInit)=>Promise<unknown>):Promise<{queued:boolean}>{
  const owner=accountOwner()
  if(owner===null||!/^[a-f0-9-]{36}$/i.test(requestId))throw new Error('Войди в аккаунт, чтобы отменить запись.')
  const path=`/api/food-logs/bulk-by-request/${requestId}`
  const remaining=pending(owner).filter(j=>!j.bulkIntent||j.body?.client_request_id!==requestId)
  const job=remaining.find(j=>j.bulkCancel===requestId)??{path,method:'DELETE',kind:'food' as const,name:'Отмена приёма пищи',bulkCancel:requestId,queueKey:queueKey(),foodInfo:{date:day}}
  if(!save(remaining.some(j=>j.queueKey===job.queueKey)?remaining:[...remaining,job],owner))throw new Error('Не удалось сохранить отмену.')
  const id=bulkId(owner,job)
  if(postingBulk.has(id)||activeFlush.has(owner))return {queued:true}
  postingBulk.add(id)
  try{
    const r=await send(path,{method:'DELETE'})
    if(!bulkAck(path,job,r))throw new Error('Нет подтверждения отмены')
    save(pending(owner).filter(j=>j.queueKey!==job.queueKey),owner)
    if(accountOwner()!==owner)throw new Error('Аккаунт изменился')
    return {queued:false}
  }catch(e){
    if(accountOwner()!==owner)throw e
    if(bulkRetryable(e))return {queued:true}
    if(e instanceof ApiError&&archiveFood(job,e,owner))save(pending(owner).filter(j=>j.queueKey!==job.queueKey),owner)
    throw e
  }finally{postingBulk.delete(id)}
}

export function enqueue(job:Job,owner=accountOwner()){return save([...pending(owner),{...job,queueKey:queueKey()}],owner)}
export function pendingFoodUndoIds():Set<string>{
  const rejected=new Set(rejectedFood().map(j=>j.key))
  return new Set(pending().filter(j=>!rejected.has(j.queueKey??'')&&j.method==='DELETE'&&j.path.startsWith('/api/food-logs/by-request/')).map(j=>j.path.split('/').at(-1)!))
}
export function pendingFoodEntries(day:string):FoodItem[]{
  const undone=pendingFoodUndoIds()
  const rejected=new Set(rejectedFood().map(j=>j.key))
  return pending().flatMap(j=>j.foodPreview?.date===day&&!undone.has(String(j.body?.client_request_id))&&!rejected.has(j.queueKey??'')?[j.foodPreview.item]:[])
}

let counter = 0
/** A fresh local id for something created offline: negative, so it never collides with a server id. */
export const localId = () => -(Date.now() * 1000 + (counter++ % 1000))

/** The server id a local one became, or the id itself if it's already real (or not sent yet). */
export function real(id: number): number {
  return id < 0 ? readPrivate<Record<string,[number,number]>>(IDS,{})[id]?.[0] ?? id : id
}

/** Anything still queued for this object (its own creation, or records that point at it)? Then new records for it
 * queue up behind instead of overtaking: a set must not reach the server before its workout. */
export const waitingOn = (id: number) => {
  const target=real(id)
  return pending().some(j=>(j.local!==undefined&&real(j.local)===target)||
    j.path.split('/').some(segment=>/^-?\d+$/.test(segment)&&real(Number(segment))===target))
}
// shortcut: a numeric path segment is taken as an object id (/api/habits/7/check): fine for this API's paths

/** An unsent record taken back (a set undone before it ever left the phone): true if it was still in the queue. */
export function cancel(local: number): boolean {
  const q = pending()
  const left = q.filter((j) => j.local !== local && !j.path.split('/').includes(String(local)))
  save(left)
  return left.length < q.length
}

/** Send in order; stop at the first network failure. Returns how many went through. */
const activeFlush=new Map<number,Promise<number>>()
export function flush(send:(path:string,init:RequestInit)=>Promise<unknown>):Promise<number>{
  const owner=accountOwner()
  if(owner===null)return Promise.resolve(0)
  const existing=activeFlush.get(owner)
  if(existing)return existing
  const p=flushJobs(send,owner).finally(()=>activeFlush.delete(owner))
  activeFlush.set(owner,p);return p
}
async function flushJobs(send:(path:string,init:RequestInit)=>Promise<unknown>,owner:number):Promise<number>{
  const legacy=pending(owner)
  if(legacy.some(j=>!j.queueKey)&&!save(legacy.map(j=>({...j,queueKey:j.queueKey??queueKey()})),owner))return 0
  let sent=0
  const ids=readPrivate<Record<string,[number,number]>>(IDS,{},owner)
  // Keep mappings needed by unsent children even after several days offline.
  const referenced=new Set(pending(owner).flatMap(j=>[...(j.local!==undefined?[String(j.local)]:[]),...j.path.split('/')]))
  for(const [k,[,at]] of Object.entries(ids))if(Date.now()-at>KEEP_IDS_MS&&!referenced.has(k))delete ids[k]
  const keep=()=>write(IDS,ids,Object.keys(ids).length>0,owner)
  while(accountOwner()===owner){
    const job=pending(owner)[0]
    if(!job)break
    if(rejectedFood(owner).some(r=>r.key===job.queueKey)||rejectedWorkouts(owner).some(r=>r.key===job.queueKey)||rejectedWater(owner).some(r=>r.key===job.queueKey)){
      if(!save(pending(owner).filter(j=>j.queueKey!==job.queueKey),owner))break
      continue
    }
    const path=job.path.split('/').map(s=>/^-\d+$/.test(s)?String(ids[s]?.[0]??s):s).join('/')
    if((job.bulkIntent||job.bulkCancel)&&postingBulk.has(bulkId(owner,job)))break
    if(job.kind==='water'&&postingWater.has(owner))break
    if(!/\/-\d+(\/|$)/.test(path)){
      try{
        const r=await send(path,{method:job.method??'POST',...(job.body?{headers:{'Content-Type':'application/json'},body:JSON.stringify(job.body)}:{})})
        if((job.bulkIntent||job.bulkCancel)&&!bulkAck(path,job,r))throw new Error('Нет подтверждения записи')
        if(waterUuid(job)&&!validWaterReceipt(r))throw new Error('Нет подтверждения записи воды')
        if(job.kind==='workout'&&job.local&&!(typeof (r as {id?:unknown}|null)?.id==='number'&&Number((r as {id:number}).id)>0))throw new Error('Нет подтверждения тренировочной записи')
        const id=(r as {id?:unknown}|null)?.id
        if(job.local&&typeof id==='number'){
          ids[job.local]=[id,Date.now()]
          // Persist the mapping before deleting the creator or sending children. If storage is full,
          // keep the creator (with the request UUID) for safe replay instead of losing its server id.
          if(!keep())break
        }
        sent++
      }catch(e){
        if((job.bulkIntent||job.bulkCancel||waterUuid(job))?bulkRetryable(e):workoutRetryable(job,e))break
        if(e instanceof ApiError&&job.kind==='water'&&!archiveWater(job,e,owner))break
        if(e instanceof ApiError&&job.kind==='workout'&&e.status!==410&&!archiveWorkout(job,e.status,e.message||'Сервер отклонил запись',owner))break
        if(e instanceof ApiError&&job.kind==='food'){
          const uuid=job.body?.client_request_id
          const isPost=job.path==='/api/food-logs'&&(job.method??'POST')==='POST'
          const isUndo=job.method==='DELETE'&&(job.path.startsWith('/api/food-logs/by-request/')||!!job.bulkCancel)
          const cancelled=isPost&&typeof uuid==='string'&&(e.status===410||pending(owner).some(j=>j.method==='DELETE'&&j.path==='/api/food-logs/by-request/'+uuid))
          if((isPost||isUndo||!!job.bulkIntent)&&!cancelled&&!(job.bulkIntent&&e.status===410)&&!archiveFood(job,e,owner))break
        }
      }
    }else if(job.kind==='workout'&&!archiveWorkout(job,409,'Предыдущая запись тренировки не подтверждена сервером',owner))break
    // Read again: another event may have queued or cancelled an entry while send awaited.
    if(!save(pending(owner).filter(j=>j.queueKey!==job.queueKey),owner))break
    keep()
  }
  keep();return sent
}

const resolve = (path: string) => path.split('/').map((p) => (/^-\d+$/.test(p) ? String(real(Number(p))) : p)).join('/')

/** Send now if possible. Queued instead — and `{ queued: true }` returned — when there's no connection, or when it
 * belongs to something still waiting in the queue (a set of a workout not created yet), so the order holds.
 * Other errors are thrown. */
export async function sendOrQueue<T>(job: Job, send: (path: string, init: RequestInit) => Promise<T | null>):
    Promise<{ queued: true } | { queued: false; value: T | null }> {
  const owner=accountOwner()
  const path = resolve(job.path)
  const behind = path.split('/').some((p) => /^-?\d+$/.test(p) && (Number(p) < 0 || waitingOn(Number(p))))
  if (!behind) {
    try {
      const value=await send(path, { method: job.method ?? 'POST', ...(job.body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(job.body) } : {}) })
      if(job.kind==='workout'&&job.local&&!(typeof (value as {id?:unknown}|null)?.id==='number'&&Number((value as {id:number}).id)>0))throw new Error('Нет подтверждения тренировочной записи')
      return { queued: false, value }
    } catch (e) {
      if (!workoutRetryable(job,e)) throw e
    }
  }
  if(!enqueue({...job,path},owner))throw new Error('Не удалось сохранить офлайн. Попробуй освободить место на устройстве.')
  return { queued: true }
}
