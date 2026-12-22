import {useState} from 'react'
import {api,postJson} from './telegram'
import type {Program,TrainingSchedule} from './types'

export default function ScheduleEditor({program,onSaved}:{program:Program;onSaved:(p:Program)=>void}) {
  const original=program.schedule
  const count=program.days.length
  const [mode,setMode]=useState<TrainingSchedule['kind']>(original?.kind??'flexible')
  const [anchor,setAnchor]=useState((original && 'anchor' in original?original.anchor:undefined)??new Date().toLocaleDateString('sv-SE'))
  const [weekdays,setWeekdays]=useState(original?.kind==='weekly'?original.weekdays:[0,2,4,6].slice(0,count))
  const [busy,setBusy]=useState(false)
  const [notice,setNotice]=useState('')
  async function save() {
    if (busy) return
    if ((mode==='weekly' && weekdays.length!==count) || ((mode==='2_2'||mode==='7_7')&&!anchor)) {
      setNotice('Выбери даты для всех дней программы');return
    }
    const schedule:TrainingSchedule=mode==='weekly'?{kind:mode,weekdays}:mode==='2_2'?{kind:mode,anchor}
      :mode==='7_7'?{kind:mode,anchor,sessions:count}:{kind:'flexible',sessions:count}
    setBusy(true);setNotice('')
    try {
      const result=await api<Program>(`/api/programs/${program.id}/schedule`,{...postJson(schedule),method:'PUT'})
      if (!result) throw new Error('Не удалось сохранить график')
      onSaved(result);setNotice('График обновлён. Прогресс сохранён.')
    } catch(e){setNotice(e instanceof Error?e.message:'Не удалось сохранить график')}
    finally{setBusy(false)}
  }
  return <details className="training-intent">
    <summary>Изменить график</summary>
    <p className="sub">Меняется только календарь, не упражнения и история. В круге {count} тренировки.</p>
    <label>Новый график<select value={mode} onChange={e=>{setMode(e.target.value as typeof mode);setNotice('')}}>
      <option value="flexible">Свободный</option><option value="weekly">По дням недели</option>
      {original?.kind==='2_2' && <option value="2_2">Текущий график 2/2</option>}
      {original?.kind==='7_7' && <option value="7_7">Текущий график 7/7</option>}
    </select></label>
    {(mode==='2_2'||mode==='7_7')&&<label>Первый выходной (новый график)<input type="date" value={anchor} onChange={e=>setAnchor(e.target.value)}/></label>}
    {mode==='weekly'&&<div className="training-intent-gear">{['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].map((d,i)=><label key={d}><input type="checkbox" checked={weekdays.includes(i)} onChange={e=>setWeekdays(prev=>e.target.checked?[...prev,i].sort((a,b)=>a-b):prev.filter(x=>x!==i))}/>{d}</label>)}</div>}
    <button type="button" className="btn btn-ghost" disabled={busy} onClick={save}>Сохранить график</button>
    {notice&&<p role="status" className="sub">{notice}</p>}
  </details>
}
