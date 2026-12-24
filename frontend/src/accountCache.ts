import {tgUser} from './telegram'
export function accountOwner():number|null{
  try{const id=tgUser?.id;return typeof id==='number'&&Number.isSafeInteger(id)&&id!==0?id:null}catch{return null}
}
export const accountKey=(base:string,owner=accountOwner())=>owner===null?null:`${base}:${owner}`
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
