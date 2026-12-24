// Test-only private diary: never use remote storage or global account attributes.
import { useEffect, useState } from 'react'

export const SLOTS = [['morning','Утро','sunrise'], ['day','День','sun'], ['evening','Вечер','moon'], ['night','Ночь','star']] as const
export type Slot = typeof SLOTS[number][0]
export type SupplementPlan = { id: string; name: string; dose: string; slots: Slot[] }
export type LegacySupplement = { id: string; name: string; dose: string; day: string; time: string }
export type Supplement = SupplementPlan | LegacySupplement
export type Lab = { id: string; marker: string; day: string; value: number; unit: string; reference: string }
// Immutable description of what was marked, distinct from the editable plan.
export type Intake = { planId: string; slot: Slot; day: string; at: string; name: string; dose: string }
export type Diary = { consent: boolean; labs: Lab[]; supplements: Supplement[]; intakes: Intake[] }

export const emptyHealth = (): Diary => ({ consent:false, labs:[], supplements:[], intakes:[] })
export const isSupplementHabitTitle = (title: string) => ['витамины','бады','прием бадов'].includes(title.trim().toLocaleLowerCase('ru-RU').replace(/ё/g,'е').replace(/\s+/g,' '))
export const localHealthDay = () => new Date().toLocaleDateString('sv-SE')
const key = (devId: number) => `nextly-health-preview-v1:${devId}`
const EVENT = 'nextly-health-preview-changed'
export const canHealthPreview = (devId: number | undefined): devId is number => !!devId && Number.isInteger(devId) && devId >= -1000 && devId <= -1 && ['127.0.0.1','localhost','[::1]'].includes(window.location.hostname)
const validSlot = (s: unknown): s is Slot => SLOTS.some(([k])=>k===s)
const validDay = (s: unknown): s is string => typeof s==='string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s))
export const isPlan = (s: Supplement): s is SupplementPlan => 'slots' in s && Array.isArray(s.slots)
const validSupplement = (x: Supplement) => typeof x?.id==='string'&&typeof x.name==='string'&&typeof x.dose==='string'&&(isPlan(x)?x.slots.length>0&&x.slots.every(validSlot):validDay(x.day)&&typeof x.time==='string')
const uniqueBy = <T,>(rows:T[], k:(r:T)=>string):T[] => { const seen=new Set<string>(); return rows.filter(r=>{const v=k(r);if(seen.has(v))return false;seen.add(v);return true}) }
const intakeKey = (i: Pick<Intake,'planId'|'slot'|'day'>) => JSON.stringify([i.planId,i.slot,i.day])
const validIntake = (x: Intake) => typeof x?.planId==='string'&&validSlot(x.slot)&&validDay(x.day)&&typeof x.at==='string'&&Number.isFinite(Date.parse(x.at))&&typeof x.name==='string'&&typeof x.dose==='string'

export function readHealth(devId: number | undefined): Diary {
  if(!canHealthPreview(devId))return emptyHealth()
  try {
    const s=JSON.parse(sessionStorage.getItem(key(devId))??'null')
    if(s?.consent===true&&Array.isArray(s.labs)&&Array.isArray(s.supplements))return {
      consent:true,
      labs:s.labs.filter((x:Lab)=>typeof x?.id==='string'&&typeof x.marker==='string'&&typeof x.unit==='string'&&typeof x.reference==='string'&&validDay(x.day)&&Number.isFinite(x.value)),
      supplements:uniqueBy<Supplement>(s.supplements.filter(validSupplement),s=>s.id).map(s=>isPlan(s)?{...s,slots:[...new Set(s.slots)]}:s),
      intakes:uniqueBy<Intake>(Array.isArray(s.intakes)?s.intakes.filter(validIntake):[],intakeKey),
    }
  } catch { /* private mode: no records */ }
  return emptyHealth()
}
export function updateHealth(devId:number|undefined, update:(current:Diary)=>Diary):boolean {
  if(!canHealthPreview(devId))return false
  try {
    const next=update(readHealth(devId))
    if (next.consent) sessionStorage.setItem(key(devId),JSON.stringify(next))
    else sessionStorage.removeItem(key(devId))
    window.dispatchEvent(new Event(EVENT)) // no health details in the event itself
    return true
  } catch { return false }
}

export function todayPlan(diary: Diary, day: string) {
  const plans=diary.consent?diary.supplements.filter(isPlan):[]
  const posted=diary.consent?diary.intakes.filter(i=>i.day===day):[]
  const groups=SLOTS.map(([slot,label,icon])=>{
    const rows=plans.filter(p=>p.slots.includes(slot)).map(plan=>({ plan, slot, intake:posted.find(i=>i.planId===plan.id&&i.slot===slot) }))
    return {slot,label,icon,rows,done:rows.filter(r=>r.intake).length,total:rows.length}
  })
  const done=groups.reduce((n,g)=>n+g.done,0),total=groups.reduce((n,g)=>n+g.total,0)
  return {groups,done,total,habitDone:total>0&&done===total}
}

// Only record an active plan's current slots. Repeated "mark all" is idempotent,
// and removing a slot doesn't delete the historical intake. A restored identical
// slot stays marked for that day to avoid falsely suggesting it was not taken.
export function recordSlot(devId:number|undefined, day:string, slot:Slot, planId?:string, unmark=false):boolean {
  if(day!==localHealthDay()||!validSlot(slot))return false
  return updateHealth(devId, data=>{
    if (!data.consent) return data
    const plans=data.supplements.filter(isPlan).filter(p=>p.slots.includes(slot)&&(!planId||p.id===planId))
    const ids=new Set(plans.map(p=>p.id))
    if(!ids.size)return data
    if(unmark&&planId) return {...data,intakes:data.intakes.filter(i=>!(i.day===day&&i.slot===slot&&ids.has(i.planId)))}
    const previous=new Set(data.intakes.map(intakeKey))
    const next=plans.map(p=>({planId:p.id,slot,day,at:new Date().toISOString(),name:p.name,dose:p.dose})).filter(i=>!previous.has(intakeKey(i)))
    return {...data,intakes:[...data.intakes,...next]}
  })
}
export function useHealthPreview(devId:number|undefined) {
  // Derive from storage on each render so changing the account cannot expose
  // a previous account even for the one render before an effect executes.
  const [,refresh]=useState(0)
  useEffect(()=>{
    if(!canHealthPreview(devId))return
    const rerender=()=>refresh(n=>n+1)
    const clock=window.setInterval(rerender,15000)
    window.addEventListener(EVENT,rerender)
    window.addEventListener('focus',rerender)
    document.addEventListener('visibilitychange',rerender)
    return ()=>{window.clearInterval(clock);window.removeEventListener(EVENT,rerender);window.removeEventListener('focus',rerender);document.removeEventListener('visibilitychange',rerender)}
  },[devId])
  const data=readHealth(devId),day=localHealthDay()
  return {data,day,...todayPlan(data,day)}
}
