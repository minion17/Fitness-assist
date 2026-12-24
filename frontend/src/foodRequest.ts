import type {FoodDay,FoodItem,MealType} from './types'
/** Freeze date, slot and UUID before starting network I/O; retry uses the same body. */
export function makeFoodRequest(product_id:number,amount_g:number,meal_type:MealType,slot:string|null|undefined,
  counted:{unit:string;qty:number}|undefined,day:string,localDay:string,localTime:string) {
  const requestId=globalThis.crypto?.randomUUID?.()??'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{
    const v=Math.floor(Math.random()*16);return (c==='x'?v:(v&3)|8).toString(16)
  })
  return {product_id,amount_g,meal_type,snack_slot:meal_type==='snack'?(slot??(day===localDay?localTime:'16:00')):null,
    ...(counted??{}),day,client_request_id:requestId}
}
export function mergeProvisionalFood(d:FoodDay,provisional:FoodItem[],hidden:Set<string>=new Set()):FoodDay{
  const visible=d.items.filter(i=>!i.client_request_id||!hidden.has(i.client_request_id))
  const ids=new Set(visible.map(i=>i.id)),requestIds=new Set(visible.flatMap(i=>i.client_request_id?[i.client_request_id]:[]))
  const extra=provisional.filter(i=>{
    if(ids.has(i.id)||(i.client_request_id&&(requestIds.has(i.client_request_id)||hidden.has(i.client_request_id))))return false
    ids.add(i.id);if(i.client_request_id)requestIds.add(i.client_request_id);return true
  })
  if(!extra.length&&visible.length===d.items.length)return d
  const items=[...visible,...extra],sum=(k:'kcal'|'protein_g'|'fat_g'|'carbs_g')=>items.reduce((n,i)=>n+i[k],0)
  return {...d,items,totals:{kcal:sum('kcal'),protein_g:sum('protein_g'),fat_g:sum('fat_g'),carbs_g:sum('carbs_g')}}
}
