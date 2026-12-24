// Test fixture only; real API security/persistence tested in pytest.
import { emptyHealth, localHealthDay, type Diary, type Intake, type Lab, type Slot, type SupplementPlan } from './healthPreviewState'
export function healthTestServer(identity:{id:number}) {
  const accounts=new Map<number,Diary>()
  const token=()=>globalThis.crypto.randomUUID()
  const initial=()=>({...emptyHealth(),consent_id:token()})
  const read=(id=identity.id)=>{if(!accounts.has(id))accounts.set(id,initial());return accounts.get(id)!}
  const seed=(data:Partial<Diary>,id=identity.id)=>accounts.set(id,{...read(id),consent:true,consent_at:'2026-12-24T10:00:00Z',...data})
  const api=async(path:string,init?:RequestInit):Promise<any>=>{
    const prefix='/api/health-diary', method=init?.method??'GET', key=path.slice(prefix.length), id=identity.id
    if(!path.startsWith(prefix))return null
    const data=structuredClone(read(id)), day=localHealthDay(), body=init?.body?JSON.parse(String(init.body)):null
    const out=(state:Diary,onlyToday=false)=>({...structuredClone(state),day,...(onlyToday?{labs:[],intakes:state.intakes.filter(i=>i.day===day)}:{})})
    if(method==='GET'&&(key===''||key==='/today'))return out(data,key==='/today')
    if(!data.consent_id||(init?.headers as Record<string,string>)?.['X-Health-Consent']!==data.consent_id)throw Error('consent')
    if(method==='POST'&&key==='/consent'){
      if(!body?.accepted||body.version!=='local-test-v1')throw Error('consent')
      seed({consent_id:data.consent_id});return out(read(id))
    }
    if(!data.consent)throw Error('consent')
    if(method==='GET'&&key==='/export')return out(data)
    if(method==='DELETE'&&key==='/consent'){accounts.set(id,initial());return out(read(id))}
    if(method==='DELETE'&&key==='/records'){data.labs=[];data.supplements=[];data.intakes=[];data.consent_id=token()}
    else if(method==='POST'&&key==='/labs'){if(!data.labs.some(x=>x.id===body.id))data.labs.push(body as Lab)}
    else if(method==='DELETE'&&key.startsWith('/labs/'))data.labs=data.labs.filter(x=>x.id!==key.split('/')[2])
    else if(method==='POST'&&key==='/supplements'){if(!data.supplements.some(x=>x.id===body.id))data.supplements.push(body as SupplementPlan)}
    else if(method==='PUT'&&key.startsWith('/supplements/'))data.supplements=data.supplements.map(x=>x.id===key.split('/')[2]?body as SupplementPlan:x)
    else if(method==='DELETE'&&key.startsWith('/supplements/'))data.supplements=data.supplements.filter(x=>x.id!==key.split('/')[2])
    else if(method==='POST'&&key==='/intakes'){
      if(body.day!==day)throw Error('day')
      const slot=body.slot as Slot
      if(!body.done)data.intakes=data.intakes.filter(i=>!(i.planId===body.plan_id&&i.slot===slot&&i.day===day))
      else for(const p of data.supplements.filter(p=>p.slots.includes(slot)&&(!body.plan_id||body.plan_id===p.id))){
        if(!data.intakes.some(i=>i.planId===p.id&&i.day===day&&i.slot===slot))data.intakes.push({planId:p.id,slot,day,at:new Date().toISOString(),name:p.name,dose:p.dose} satisfies Intake)
      }
    }else throw Error('unhandled test API')
    accounts.set(id,data)
    return out(data,key==='/intakes')
  }
  return {api,seed,read,clear:()=>accounts.clear()}
}
