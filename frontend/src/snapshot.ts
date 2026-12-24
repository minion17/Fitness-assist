// The last data the server sent, kept only for the corresponding account.
import {accountOwner,readPrivate,writePrivate,removePrivate} from './accountCache'
const KEY='fa.snapshot'
export function saveSnapshot<T>(data:T,owner=accountOwner()):void{
  if(owner===null)return
  if(data===null){removePrivate(KEY,owner);try{if(JSON.parse(localStorage.getItem(KEY)??'null')?.user===owner)localStorage.removeItem(KEY)}catch{};return}
  writePrivate(KEY,{user:owner,at:Date.now(),data},owner)
}
export function loadSnapshot<T>(owner=accountOwner()):T|null{
  if(owner===null)return null
  const s=readPrivate<{user:number,data:T}|null>(KEY,null,owner)
  if(s?.user===owner)return s.data
  try{
    const old=JSON.parse(localStorage.getItem(KEY)??'null')
    if(old?.user===owner){saveSnapshot(old.data,owner);localStorage.removeItem(KEY);return old.data as T}
  }catch{}
  return null
}
export function cached<T>(key:string,owner=accountOwner()):T|null{
  if(owner===null)return null
  return readPrivate<T|null>('fa.cache.'+key,null,owner)
}
export function cache<T>(key:string,value:T,owner=accountOwner()):void{
  writePrivate('fa.cache.'+key,value,owner)
}

