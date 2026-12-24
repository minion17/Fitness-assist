import {tgUser} from './telegram'
const retiredOwners=new Set<number>()
const validOwner=(id:unknown):id is number=>typeof id==='number'&&Number.isSafeInteger(id)&&id!==0&&!retiredOwners.has(id)
export function accountOwner():number|null{
  try{const id=tgUser?.id;return validOwner(id)?id:null}catch{return null}
}
export const accountKey=(base:string,owner=accountOwner())=>validOwner(owner)?`${base}:${owner}`:null
export function readPrivate<T>(base:string,fallback:T,owner=accountOwner()):T{
  const key=accountKey(base,owner)
  if(!key)return fallback
  try{return JSON.parse(localStorage.getItem(key)||'null')??fallback}catch{return fallback}
}
export function writePrivate(base:string,value:unknown,owner=accountOwner()):boolean{
  const key=accountKey(base,owner)
  if(!key)return false
  try{localStorage.setItem(key,JSON.stringify(value));return true}catch{return false}
}

export function removePrivate(base:string,owner=accountOwner()):boolean{
  const key=accountKey(base,owner)
  if(!key)return false
  try{localStorage.removeItem(key);return true}catch{return false}
}
export function clearAccountStorage(owner:number):boolean{
  if(!Number.isSafeInteger(owner)||owner===0)return false
  const matches=(key:string)=> ((key.startsWith('fa.')||key.startsWith('setly-')||key.startsWith('nextly-')||key.startsWith('t-tip:')) && key.endsWith(`:${owner}`))||key.startsWith(`fa.cache.${owner}.`)
  let cleared=true
  for(const name of ['localStorage','sessionStorage'] as const){
    try{
      const storage=window[name]
      const keys=Array.from({length:storage.length},(_,i)=>storage.key(i)).filter((k):k is string=>!!k&&matches(k))
      for(const key of keys)storage.removeItem(key)
      try{if(JSON.parse(storage.getItem('fa.snapshot')||'null')?.user===owner)storage.removeItem('fa.snapshot')}catch{}
    }catch{cleared=false}
  }
  return cleared
}
export function retireAccountStorage(owner:number|null):boolean{
  if(owner===null)return false
  retiredOwners.add(owner)
  const cleared=clearAccountStorage(owner)
  try{window.dispatchEvent(new Event('nextly-account-retired'))}catch{}
  return cleared
}

