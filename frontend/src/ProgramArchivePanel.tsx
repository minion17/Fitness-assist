import {useEffect,useRef,useState} from 'react'
import {api} from './telegram'
import {accountOwner} from './accountCache'
import {Chevron} from './ui'
import {Icon} from './icons'
import type {Program} from './types'
import './programArchive.css'

type ArchivedProgram={id:number;name:string;days_per_week:number}
export default function ProgramArchivePanel({onRestore}:{onRestore:(program:Program)=>void}){
 const [open,setOpen]=useState(false),[items,setItems]=useState<ArchivedProgram[]|null>(null)
 const [error,setError]=useState(''),[busy,setBusy]=useState<number|null>(null)
 const [notice,setNotice]=useState('')
 const mounted=useRef(true)
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[])
 async function refresh(){
  const owner=accountOwner();setError('');setItems(null)
  try{const rows=await api<ArchivedProgram[]>('/api/programs/archive');if(!rows)throw Error();if(mounted.current&&accountOwner()===owner)setItems(rows)}
  catch{if(mounted.current)setError('Не удалось загрузить архив.')}
 }
 async function restore(id:number){
  if(busy!==null)return
  const owner=accountOwner();setBusy(id);setError('');setNotice('')
  try{
   const program=await api<Program>(`/api/programs/${id}/restore`,{method:'POST'})
   if(!program)throw Error()
   if(mounted.current&&accountOwner()===owner){setItems(prev=>prev?.filter(p=>p.id!==id)??[]);onRestore(program);setNotice('Программа возвращена в «Мои программы».')}
  }catch{if(mounted.current)setError('Не удалось восстановить программу. Повтори попытку.')}
  finally{if(mounted.current)setBusy(null)}
 }
 return <section className="program-archive">
  <button type="button" aria-expanded={open} disabled={busy!==null} className="program-archive-trigger" onClick={()=>{setOpen(!open);if(!open)void refresh()}}>
   <Icon name="list" size={21}/><span><b>Архив программ</b><small>Вернуть удалённый план</small></span><Chevron dir={open?'down':'right'}/>
  </button>
  {open&&<div className="program-archive-list">
    {error&&<p className="error" role="alert">{error}{!items&&<> <button type="button" className="link" onClick={()=>void refresh()}>Повторить</button></>}</p>}
    {items===null&&!error&&<p role="status">Загружаем архив…</p>}
    {items?.length===0&&<p>В архиве пока нет программ.</p>}
    {items?.map(p=><article key={p.id}><div><strong>{p.name}</strong><span>Тренировок в плане: {p.days_per_week}</span></div><button type="button" className="link" disabled={busy!==null} aria-label={`Вернуть: ${p.name}`} onClick={()=>void restore(p.id)}>{busy===p.id?'Возвращаем…':'Вернуть'}</button></article>)}
    {notice&&<p role="status">{notice}</p>}
  </div>}
 </section>
}
