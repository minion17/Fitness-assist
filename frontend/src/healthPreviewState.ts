// Local DEV_AUTH only, with server-backed synthetic health data. Never cache or
// enqueue these records; old sessionStorage demos are deliberately not imported.
import { useCallback, useEffect, useRef, useState } from 'react'
import { api, ApiError, tg, tgUser } from './telegram'

export const SLOTS = [['morning','Утро','sunrise'], ['day','День','sun'], ['evening','Вечер','moon'], ['night','Ночь','star']] as const
export type Slot = typeof SLOTS[number][0]
export type SupplementPlan = { id: string; name: string; dose: string; slots: Slot[]; times?: Partial<Record<Slot,string>> }
export type Lab = { id: string; marker: string; day: string; value: number; unit: string; reference: string }
export type Intake = { planId: string; slot: Slot; day: string; at: string; name: string; dose: string }
export type Diary = { consent: boolean; consent_version: string; consent_id: string | null; consent_at: string | null; day: string; labs: Lab[]; supplements: SupplementPlan[]; intakes: Intake[] }
export const CONSENT_VERSION = 'local-test-v1'
export const localHealthDay = () => new Date().toLocaleDateString('sv-SE')
export const emptyHealth = (): Diary => ({ consent:false,consent_version:CONSENT_VERSION,consent_id:null,consent_at:null,day:localHealthDay(),labs:[],supplements:[],intakes:[] })
export const isSupplementHabitTitle = (title: string) => ['витамины','бады','прием бадов'].includes(title.trim().toLocaleLowerCase('ru-RU').replace(/ё/g,'е').replace(/\s+/g,' '))
export const canHealthPreview = (devId: number | undefined): devId is number => !!devId && Number.isInteger(devId) && devId >= -1000 && devId <= -1 && ['127.0.0.1','localhost','[::1]'].includes(window.location.hostname) && tgUser?.id===devId && tg?.initData===`dev=${devId}`

export function todayPlan(diary: Diary, day: string) {
  const plans=diary.consent?diary.supplements:[]
  const posted=diary.consent?diary.intakes.filter(i=>i.day===day):[]
  const groups=SLOTS.map(([slot,label,icon])=>{
    const rows=plans.filter(p=>p.slots.includes(slot)).map(plan=>({ plan, slot, intake:posted.find(i=>i.planId===plan.id&&i.slot===slot) }))
    return {slot,label,icon,rows,done:rows.filter(r=>r.intake).length,total:rows.length}
  })
  const done=groups.reduce((n,g)=>n+g.done,0),total=groups.reduce((n,g)=>n+g.total,0)
  return {groups,done,total,habitDone:total>0&&done===total}
}

const PATH='/api/health-diary', EVENT='nextly-health-diary-changed'
const GENERIC_ERROR='Не удалось подтвердить загрузку или сохранение. Проверь связь и актуальные записи.'
type Snapshot={owner:number;data:Diary}

/** Account and request generations fence stale async UI results. Other mounted
 * views reload when a mutation succeeds; events contain no health data.
 * The default view only reads today's supplement plans/marks, never labs.
 */
export function useHealthPreview(devId:number|undefined, full=false) {
  const enabled=canHealthPreview(devId)
  const [snapshot,setSnapshot]=useState<Snapshot|null>(null)
  const [loading,setLoading]=useState(enabled)
  const [failed,setFailed]=useState(false)
  const [busy,setBusy]=useState(false)
  const source=useRef(Symbol('health-diary-view'))
  const lifecycle=useRef(0), requests=useRef(0), writing=useRef(false)
  const currentOwner=useRef<number|undefined>(enabled?devId:undefined)
  currentOwner.current=enabled?devId:undefined

  const sync=useCallback(async(clear=false, preserveError=false)=>{
    if(!canHealthPreview(devId))return false
    const life=lifecycle.current, seq=++requests.current
    // A cross-view mutation may have revoked consent. Hide old state at once.
    if(clear)setSnapshot(null)
    setLoading(true)
    if(!preserveError)setFailed(false)
    try {
      const result=await api<Diary>(full?PATH:`${PATH}/today`,{cache:'no-store'})
      if(life!==lifecycle.current||seq!==requests.current||currentOwner.current!==devId||!canHealthPreview(devId))return false
      if(!result)throw new Error('unavailable')
      setSnapshot({owner:devId,data:result})
      return true
    }catch(e){
      if(life===lifecycle.current&&seq===requests.current&&currentOwner.current===devId){
        if(clear||e instanceof ApiError&&[401,403,404].includes(e.status))setSnapshot(null)
        setFailed(true)
      }
      return false
    }finally{
      if(life===lifecycle.current&&seq===requests.current&&currentOwner.current===devId)setLoading(false)
    }
  },[devId,full])

  useEffect(()=>{
    lifecycle.current++; requests.current++; writing.current=false
    setSnapshot(null);setBusy(false);setFailed(false);setLoading(enabled)
    if(!enabled)return
    void sync(true)
    const invalidated=(event:Event)=>{if((event as CustomEvent).detail!==source.current)void sync(true)}
    const refresh=()=>{if(!document.hidden&&!writing.current)void sync()}
    window.addEventListener(EVENT,invalidated)
    window.addEventListener('focus',refresh)
    document.addEventListener('visibilitychange',refresh)
    const timer=window.setInterval(refresh,30000)
    return ()=>{lifecycle.current++;requests.current++;window.removeEventListener(EVENT,invalidated);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);window.clearInterval(timer)}
  },[enabled,sync])

  const data=enabled&&snapshot?.owner===devId?snapshot.data:emptyHealth()
  async function mutate(path:string,method:string,body?:unknown):Promise<boolean>{
    if(!canHealthPreview(devId)||writing.current||!snapshot||snapshot.owner!==devId||!data.consent_id)return false
    writing.current=true;setBusy(true);setFailed(false)
    const life=lifecycle.current
    ++requests.current;setLoading(false)
    try{
      const headers:Record<string,string>={'X-Health-Consent':data.consent_id}
      if(body!==undefined)headers['Content-Type']='application/json'
      const result=await api<Diary>(`${PATH}${path}`,{method,headers,cache:'no-store',...(body===undefined?{}:{body:JSON.stringify(body)})})
      if(!result)throw new Error('unavailable')
      if(life===lifecycle.current&&currentOwner.current===devId&&canHealthPreview(devId)){
        ++requests.current
        setSnapshot({owner:devId,data:result});setLoading(false)
      }
      window.dispatchEvent(new CustomEvent(EVENT,{detail:source.current}))
      return true
    }catch{
      // Connection loss may mean the server applied the write, or did not.
      // Never replay it automatically; retain entered form, read actual state.
      if(life===lifecycle.current&&currentOwner.current===devId&&canHealthPreview(devId)){
        setFailed(true);void sync(false,true)
      }
      return false
    }finally{
      if(life===lifecycle.current&&currentOwner.current===devId){writing.current=false;setBusy(false)}
    }
  }
  async function exportRecords():Promise<boolean>{
    if(!canHealthPreview(devId)||!data.consent||!data.consent_id||writing.current)return false
    const life=lifecycle.current,seq=requests.current
    try{
      const result=await api<Omit<Diary,'consent_id'>>(`${PATH}/export`,{cache:'no-store',headers:{'X-Health-Consent':data.consent_id}})
      if(!result||life!==lifecycle.current||seq!==requests.current||currentOwner.current!==devId||!canHealthPreview(devId))return false
      const blob=new Blob([JSON.stringify(result,null,2)],{type:'application/json'})
      const url=URL.createObjectURL(blob)
      const link=document.createElement('a');link.href=url;link.download='nextly-health-diary.json';link.hidden=true
      document.body.append(link);link.click();link.remove()
      const release=URL.revokeObjectURL.bind(URL);window.setTimeout(()=>release(url),1000)
      return true
    }catch{if(life===lifecycle.current&&currentOwner.current===devId)setFailed(true);return false}
  }
  const day=data.day
  return {
    data,day,loading:enabled&&(loading||!snapshot&&!failed),failed,busy,ready:enabled&&snapshot?.owner===devId,error:GENERIC_ERROR,
    refresh:()=>sync(),
    grant:()=>mutate('/consent','POST',{accepted:true,version:CONSENT_VERSION}),
    revoke:()=>mutate('/consent','DELETE'), clear:()=>mutate('/records','DELETE'),
    addLab:(lab:Lab)=>mutate('/labs','POST',lab), deleteLab:(id:string)=>mutate(`/labs/${encodeURIComponent(id)}`,'DELETE'),
    savePlan:(plan:SupplementPlan,editing=false)=>mutate(`/supplements${editing?`/${encodeURIComponent(plan.id)}`:''}`,editing?'PUT':'POST',plan),
    deletePlan:(id:string)=>mutate(`/supplements/${encodeURIComponent(id)}`,'DELETE'),
    recordSlot:(slot:Slot,planId?:string,unmark=false)=>mutate('/intakes','POST',{day,slot,done:!unmark,...(planId?{plan_id:planId}:{})}),
    exportRecords,...todayPlan(data,day),
  }
}
