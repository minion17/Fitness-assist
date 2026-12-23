import {useState} from 'react'
import {api,postJson} from './telegram'
import {formatTrainingDate,scheduleLabel,type Program,type TrainingSchedule} from './types'
import {Icon} from './icons'
import {plural} from './plural'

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
  const options: {kind:TrainingSchedule['kind']; title:string; detail:string}[]=[
    {kind:'weekly',title:'По дням недели',detail:'Точные дни занятий'},
    {kind:'flexible',title:'Свободный график',detail:'Гибкий ритм недели'},
    ...(original?.kind==='2_2' ? [{kind:'2_2' as const,title:'2/2',detail:'Текущий сменный график'}]:[]),
    ...(original?.kind==='7_7' ? [{kind:'7_7' as const,title:'7/7',detail:'Текущий график вахты'}]:[]),
  ]
  return <section className="schedule-workspace" aria-label="Настройки расписания">
    <div className="schedule-poster"><span className="program-kicker">NEXTLY / РАСПИСАНИЕ</span><h2>Твой <em>ритм</em></h2>
      <div className="schedule-poster-metrics"><div><strong>{count}</strong><span>{plural(count,'тренировка','тренировки','тренировок')} в круге</span></div>{original?.next_date && <div><strong>{formatTrainingDate(original.next_date)}</strong><span>следующее занятие</span></div>}</div>
      <p>{original ? scheduleLabel(original.kind) : 'Расписание не задано'}. Упражнения и история сохраняются.</p>
    </div>
    <h3 className="program-section-title">Выбери график</h3>
    <div className="schedule-mode-grid" role="radiogroup" aria-label="Новый график">{options.map(option=><label key={option.kind} className="schedule-mode">
      <input type="radio" name="schedule-mode" value={option.kind} aria-label={option.title} checked={mode===option.kind} onChange={()=>{setMode(option.kind);setNotice('')}}/>
      <strong>{option.title}</strong><span>{option.detail}</span><i aria-hidden="true">{mode===option.kind&&<Icon name="tick" size={13}/>}</i>
    </label>)}</div>
    {(mode==='2_2'||mode==='7_7')&&<label className="schedule-date">Первый выходной (новый график)<input type="date" value={anchor} onChange={e=>{setAnchor(e.target.value);setNotice('')}}/></label>}
    {mode==='weekly'&&<section className="schedule-week"><div className="schedule-week-head"><h3>Дни тренировок</h3><span><b>{weekdays.length}</b> из {count}</span></div><div className="schedule-week-grid" role="group" aria-label="Дни тренировок">{['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].map((d,i)=><label key={d} className="schedule-week-day"><input type="checkbox" aria-label={d} checked={weekdays.includes(i)} onChange={e=>{setWeekdays(prev=>e.target.checked?[...prev,i].sort((a,b)=>a-b):prev.filter(x=>x!==i));setNotice('')}}/><span>{d}</span><small aria-hidden="true">{weekdays.includes(i)?'✓':'·'}</small></label>)}</div>
      <p className="sub">Выбери {count} {plural(count,'день','дня','дней')} для своего текущего плана.</p></section>}
    <button type="button" className="btn schedule-save" disabled={busy || mode==='weekly'&&weekdays.length!==count || (mode==='2_2'||mode==='7_7')&&!anchor} onClick={save}>{busy?'Сохраняем…':'Сохранить график'}<span aria-hidden="true">→</span></button>
    {notice&&<p role="status" className="sub">{notice}</p>}
  </section>
}
