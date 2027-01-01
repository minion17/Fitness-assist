import type { TrainingIntake } from './TrainingFocusFields'
import { useEffect, useState } from 'react'
import { Mascot } from './Mascot'
import { Icon } from './icons'
import { getExerciseGuideImage } from './KettlebellExercise'
import { useBack } from './back'
import { plural } from './plural'
import './programBuilderPoster.css'
import './programArchive.css'
import { usesWeight } from './exerciseLoad'
import { repsLabel } from './reps'
import type { Program, TrainingSchedule } from './types'
import { Chevron, Sheet } from './ui'
import { matchesExercise } from './workoutSelection'

const formatRest = (seconds: number) => seconds >= 60 ? `${Math.floor(seconds / 60)} мин${seconds % 60 ? ` ${seconds % 60} с` : ''}` : `${seconds} с`

export type ExerciseOption = { id: number; name: string; source_id?: string | null; equipment?: string[]; is_bodyweight?: boolean; aliases?: string[] }
export type MachineLevel = "none" | "few" | "enough" | "many"
export type MachineAccess = {level:MachineLevel;types:string[]}
export type EquipmentSteps=Partial<Record<'dumbbell'|'kettlebell'|'machine'|'added_weight',number>>
export type VerifiedTrainingRequest = TrainingIntake & {goal:string;equipment:string[];machine_access?:MachineAccess;cycle_weeks:4|8|12;barbell_step_kg?:number|null;equipment_steps?:EquipmentSteps;session_minutes?:number|null;schedule?:TrainingSchedule}
export type ProgramDraft = { activate?:boolean;training_request?:VerifiedTrainingRequest;source_program_id?:number;schedule?: TrainingSchedule; training_intake?: TrainingIntake; adaptive?: boolean; cycle_weeks?: number; strength_target?: { exercise_id: number; weight_kg: number; reps: number } | null; name: string; days: { id?: number; name: string; exercises: { exercise_id: number; sets: number; reps: string; rest_seconds: number; unit?: 'reps' | 'seconds'; notes?: string | null; superset?: number | null; planned_weights?: (number | null)[] | null; load_step_kg?: number | null }[] }[] }

type DraftExercise=ProgramDraft['days'][number]['exercises'][number]
function exerciseBlocks(items:DraftExercise[]){
  const blocks:{superset:number|null;indices:number[]}[]=[]
  for(const [index,item] of items.entries()){
    const group=item.superset||null
    const block=group?blocks.find(b=>b.superset===group):undefined
    if(block)block.indices.push(index)
    else blocks.push({superset:group,indices:[index]})
  }
  return blocks
}
function positionLabel(items:DraftExercise[]){
  const count=exerciseBlocks(items).length
  return `${count} ${items.some(e=>e.superset)?plural(count,'позиция','позиции','позиций'):plural(count,'упражнение','упражнения','упражнений')}`
}
function SupersetHeading({position,count}:{position:number;count:number}){
  return <div className="builder-superset-heading"><b>{position}.</b><strong>Суперсет</strong><small>{count} {plural(count,'упражнение','упражнения','упражнений')}</small></div>
}
function ExerciseCard({item,exercise,position,onEdit}:{item:ProgramDraft['days'][number]['exercises'][number];exercise?:ExerciseOption;position?:number;onEdit:()=>void}){
  const name=exercise?.name??'Упражнение'
  const image=getExerciseGuideImage(name)
  return <button type="button" className="builder-workout-item" aria-label={`Изменить ${name}`} onClick={onEdit}>
    <span className="builder-workout-thumb" aria-hidden="true">{image?<img src={image} alt="" loading="lazy"/>:<Icon name="dumbbell" size={24}/>}{position!==undefined&&<b>{position}</b>}</span>
    <span className="builder-workout-copy"><strong>{name}</strong><small>{item.sets} × {repsLabel(item.reps)}{item.unit==='seconds'?' сек':' повт.'} · отдых {formatRest(item.rest_seconds)}{item.planned_weights?.some(w=>w!==null)?` · вес: ${item.planned_weights.map(w=>w===null?'—':w).join(' / ')} кг`:''}</small></span><Chevron dir="right"/>
  </button>
}
function WorkoutCards({items,exercises,onEdit}:{items:DraftExercise[];exercises:ExerciseOption[];onEdit:(i:number)=>void}){
  return <div className="builder-workout-list"><h2 className="builder-block-title">Состав <em>тренировки</em></h2>{exerciseBlocks(items).map((block,index)=>{
    const position=index+1
    const card=(i:number)=><ExerciseCard key={i} item={items[i]} exercise={exercises.find(e=>e.id===items[i].exercise_id)} position={block.superset?undefined:position} onEdit={()=>onEdit(i)}/>
    return block.superset?<div className="builder-superset-block" role="group" aria-label={`Позиция ${position}. Суперсет`} key={`s-${block.superset}`}><SupersetHeading position={position} count={block.indices.length}/>{block.indices.map(card)}</div>:card(block.indices[0])
  })}</div>
}
export default function ProgramBuilder({ exercises, initial, onSave, onCancel, onCreateExercise, onArchive, activeProgram = false }: {
  exercises: ExerciseOption[]; initial?: Program; onSave: (draft: ProgramDraft) => Promise<void>; onCancel: () => void; onCreateExercise?: (name: string) => Promise<ExerciseOption>; onArchive?: () => Promise<void>; activeProgram?: boolean
}) {
  const [draft, setDraft] = useState<ProgramDraft>(() => initial ? {
    name: initial.name, days: initial.days.map(d => ({ id: d.id, name: d.day_name, exercises: d.exercises.map(e => ({ exercise_id: e.exercise_id, sets: e.sets, reps: e.reps, rest_seconds: e.rest_seconds, unit: e.unit, notes:e.notes, superset: e.superset, planned_weights: e.planned_weights })) }))
  } : { name: '', days: [] })
  const [stage, setStage] = useState<'name' | 'days' | 'day' | 'preview'>(initial ? 'days' : 'name')
  const [editingItem, setEditingItem] = useState<number | null>(null)
  const [notice, setNotice] = useState(false)
  const [activeDay, setActiveDay] = useState(0)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [archiveOpen,setArchiveOpen] = useState(false)
  const [archiveError,setArchiveError] = useState('')
  const [archiveBusy,setArchiveBusy] = useState(false)
  const canArchive=Boolean(initial?.is_personal && initial.goal==='Своя программа' && onArchive)
  const closeArchive=()=>{if(!archiveBusy){setArchiveOpen(false);setArchiveError('')}}
  async function archive(){if(!canArchive||!onArchive||archiveBusy)return;setArchiveBusy(true);setArchiveError('');try{await onArchive();setArchiveOpen(false)}catch{setArchiveError('Не удалось убрать программу. Повтори попытку.')}finally{setArchiveBusy(false)}}
  const [equipmentFilter, setEquipmentFilter] = useState('Все')
  const [searches, setSearches] = useState<Record<string, string>>({})
  const goBack=()=>{
    if(archiveOpen){closeArchive();return}
    setError('')
    if(Object.keys(searches).length){setSearches({});return}
    if(stage==='preview')setStage('day')
    else if(stage==='day'&&editingItem!==null){setEditingItem(null)}
    else if(stage==='day'){setStage('days')}
    else if(stage==='days')setStage('name')
    else onCancel()
  }
  useBack(goBack)
  useEffect(()=>{window.scrollTo(0,0)},[stage,editingItem])
  const closePicker = (key: string) => setSearches(current => { const next = { ...current }; delete next[key]; return next })
  const updateDay = (i: number, patch: Partial<ProgramDraft['days'][number]>) => setDraft(d => ({ ...d, days: d.days.map((day, n) => n === i ? { ...day, ...patch } : day) }))
  const updateExercise = (di: number, ei: number, patch: Partial<ProgramDraft['days'][number]['exercises'][number]>) => {
    const day = draft.days[di]
    updateDay(di, { exercises: day.exercises.map((e, n) => n === ei ? { ...e, ...patch } : e) })
  }
  function removeExercise(di:number,ei:number){
    const group=draft.days[di].exercises[ei].superset
    let items=draft.days[di].exercises.filter((_,i)=>i!==ei)
    // A one-movement superset becomes a regular exercise, preserving its load.
    if(group&&items.filter(e=>e.superset===group).length===1)items=items.map(e=>e.superset===group?{...e,superset:null}:e)
    setSearches({});setEditingItem(null);updateDay(di,{exercises:items})
  }
  async function save() {
    if (Object.keys(searches).length) {
      setError('Выбери упражнение из списка или добавь своё.')
      return
    }
    if (!draft.name.trim() || !draft.days.length || draft.days.some(d => !d.name.trim() || !d.exercises.length || d.exercises.some(e => !e.reps.trim() || e.sets < 1 || e.sets > 50 || e.rest_seconds < 0 || e.rest_seconds > 3600 || (e.superset && d.exercises.filter(x => x.superset === e.superset).length < 2)))) {
      setError('Заполни название, добавь упражнения и проверь параметры.')
      return
    }
    setBusy(true); setError('')
    try { await onSave({ ...draft, days: draft.days.map(day => ({ ...day, exercises: day.exercises.map(item => usesWeight({...(exercises.find(e => e.id === item.exercise_id) ?? { name: '' }), planned_weights:item.planned_weights}) ? item : { ...item, planned_weights: null }) })) }) } catch { setError('Не удалось сохранить программу. Попробуй ещё раз.') } finally { setBusy(false) }
  }
  const dayCount=draft.days.length
  const currentDay=draft.days[activeDay]
  const currentCount=exerciseBlocks(currentDay?.exercises??[]).length
  const currentHasSuperset=currentDay?.exercises.some(e=>e.superset)
  const currentSets=currentDay?.exercises.reduce((sum,e)=>sum+e.sets,0)??0
  const totalExercises=draft.days.reduce((sum,day)=>sum+exerciseBlocks(day.exercises).length,0)
  const hasSuperset=draft.days.some(day=>day.exercises.some(e=>e.superset))
  return <div className="program-builder builder-poster" data-stage={stage}>
    <div className="builder-poster-top"><span>NEXTLY / КОНСТРУКТОР</span><button className="link" type="button" onClick={goBack}>{stage==='name'?'Отмена':'Назад'}</button></div>
    {stage==='name'?<header className="builder-main-poster"><div><span>СВОЙ ПЛАН</span><h1>Новая <em>программа</em></h1></div><span className="builder-poster-nex"><Mascot decorative emotion="encouraging"/></span></header>
    :stage==='days'?<header className="builder-section-poster"><span className="builder-poster-kicker">МОЯ ПРОГРАММА</span><h1>{draft.name}</h1><div className="builder-metrics"><span><b>{dayCount}</b> {plural(dayCount,'тренировка','тренировки','тренировок')}</span><span><b>{totalExercises}</b> {hasSuperset?plural(totalExercises,'позиция','позиции','позиций'):plural(totalExercises,'упражнение','упражнения','упражнений')}</span></div></header>
    :<header className="builder-section-poster"><span className="builder-poster-kicker">{editingItem!==null?'ПАРАМЕТРЫ НАГРУЗКИ':stage==='preview'?'ПРОСМОТР ТРЕНИРОВКИ':'РЕДАКТОР ТРЕНИРОВКИ'}</span><h1>{editingItem!==null?'Упражнение':currentDay?.name||'Тренировка'}</h1>{editingItem===null&&<div className="builder-metrics"><span><b>{currentCount}</b> {currentHasSuperset?plural(currentCount,'позиция','позиции','позиций'):plural(currentCount,'упражнение','упражнения','упражнений')}</span><span><b>{currentSets}</b> {plural(currentSets,'подход','подхода','подходов')}</span></div>}</header>}
    {stage === 'name' && <div className="builder-name-content"><label className="builder-name">Название программы<input aria-label="Название программы" placeholder="Например, тренировки дома" value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} /></label><button className="btn" onClick={() => { if (draft.name.trim()) { setError(''); setStage('days') } else setError('Введи название программы') }}>Продолжить</button></div>}
    {stage === 'days' && <><h2 className="builder-block-title">Твои <em>тренировки</em></h2>{draft.days.map((d, i) => <button className="builder-day-entry" key={i} onClick={() => { setActiveDay(i); setStage('day') }}><span className="builder-day-number" aria-hidden="true">{i+1}.</span><span className="builder-day-title"><strong>{d.name}</strong><small>{positionLabel(d.exercises)}</small></span><span className="builder-day-arrow" aria-hidden="true"><Chevron dir="right" /></span></button>)}<button className="btn btn-ghost builder-add-day" onClick={() => { setActiveDay(draft.days.length); setDraft(d => ({ ...d, days: [...d.days, { name: `Тренировка ${d.days.length + 1}`, exercises: [] }] })); setStage('day') }}>+ Добавить тренировку</button>{draft.days.some(d => d.exercises.length > 0) && <button className="btn" disabled={busy} onClick={save}>Сохранить программу</button>}{canArchive&&<button type="button" className="builder-archive-action" disabled={busy} onClick={()=>setArchiveOpen(true)}>Удалить программу</button>}</>}
    {stage === 'day' && draft.days.map((day, di) => di === activeDay && <section className={editingItem !== null ? "builder-day builder-day-editing" : "builder-day"} key={di}>
      {editingItem === null && <div className="builder-day-head"><label>Название<input aria-label={`Название тренировки ${di + 1}`} value={day.name} onChange={e => updateDay(di, { name: e.target.value })} /></label>
      {draft.days.length > 1 && <button className="link" onClick={() => { setSearches({}); setDraft(d => ({ ...d, days: d.days.filter((_, n) => n !== di) }));setStage('days');setActiveDay(0) }}>Удалить</button>}</div>}
      {editingItem!==null&&exerciseBlocks(day.exercises).map((block,index)=>{
        if(!block.indices.includes(editingItem))return null
        const position=index+1
        return <div key={position} className={block.superset?'builder-superset-editor':'builder-single-editor'} role={block.superset?'group':undefined} aria-label={block.superset?`Позиция ${position}. Суперсет`:undefined}>
        {block.superset&&<SupersetHeading position={position} count={block.indices.length}/>}
        {block.indices.map((ei,memberIndex)=>{const item=day.exercises[ei];return <div className="builder-exercise" key={ei}>
        <div className="builder-exercise-head">{block.superset?<span className="builder-member-label">Упражнение {memberIndex+1} из {block.indices.length}</span>:<span className="builder-edit-number">{position}.</span>}<button className="link" onClick={()=>removeExercise(di,ei)}>Удалить</button></div>
        <div className="builder-picker">
          <label>Название упражнения<input aria-label={`Упражнение ${ei + 1}`} placeholder="Выбери или введи название" value={searches[`${di}-${ei}`] ?? exercises.find(ex => ex.id === item.exercise_id)?.name ?? ''} onFocus={() => setSearches({ [`${di}-${ei}`]: '' })} onChange={e => setSearches({ [`${di}-${ei}`]: e.target.value })} onKeyDown={e => { if (e.key === 'Escape') closePicker(`${di}-${ei}`) }} /></label>
          {Object.hasOwn(searches, `${di}-${ei}`) && <div className="builder-options">
            <label className="builder-equipment-filter">Оборудование<select aria-label="Фильтр оборудования" value={equipmentFilter} onChange={e => setEquipmentFilter(e.target.value)}><option>Все</option><option>Собственный вес</option><option>Штанга</option><option>Гантели</option><option>Гиря</option><option>Турник</option></select></label>
            {exercises.filter(ex => (equipmentFilter === 'Все' || (equipmentFilter === 'Собственный вес' ? ex.is_bodyweight : ex.equipment?.includes(equipmentFilter)))).filter(ex => matchesExercise(ex, searches[`${di}-${ei}`])).map(ex => <button key={ex.id} type="button" onClick={() => { updateExercise(di, ei, { exercise_id: ex.id }); closePicker(`${di}-${ei}`); setError('') }}>{ex.name}</button>)}
            {onCreateExercise && searches[`${di}-${ei}`].trim() && !exercises.some(ex => ex.name.trim().toLocaleLowerCase('ru-RU').replaceAll('ё','е') === searches[`${di}-${ei}`].trim().toLocaleLowerCase('ru-RU').replaceAll('ё','е')) && <button type="button" className="builder-create" onClick={async () => { try { const ex = await onCreateExercise(searches[`${di}-${ei}`].trim()); updateExercise(di, ei, { exercise_id: ex.id }); closePicker(`${di}-${ei}`); setError('') } catch { setError('Не удалось добавить упражнение.') } }}>+ Добавить «{searches[`${di}-${ei}`].trim()}»</button>}
          </div>}
        </div>
        <div className="builder-params"><label>Подходы<input aria-label={`Подходы ${ei + 1}`} type="number" min="1" max="50" value={item.sets} onChange={e => updateExercise(di, ei, { sets: Number(e.target.value), ...(item.planned_weights ? { planned_weights: Array.from({ length: Math.max(0, Math.min(50, Number(e.target.value) || 0)) }, (_, i) => item.planned_weights?.[i] ?? null) } : {}) })} /></label>
        <label>{item.unit==='seconds'?'Время, с':'Повторения'}<input aria-label={`${item.unit === 'seconds' ? 'Время' : 'Повторения'} ${ei + 1}`} value={item.reps} onChange={e => updateExercise(di, ei, { reps: e.target.value })} /></label>
        <label>Единица<select aria-label={`Тип нагрузки ${ei + 1}`} value={item.unit ?? 'reps'} onChange={e => updateExercise(di, ei, { unit: e.target.value as 'reps' | 'seconds' })}><option value="reps">Повт.</option><option value="seconds">Сек.</option></select></label>
        <label>Отдых, с<input aria-label={`Отдых ${ei + 1}`} type="number" min="0" max="3600" value={item.rest_seconds} onChange={e => updateExercise(di, ei, { rest_seconds: Number(e.target.value) })} />{item.rest_seconds >= 60 && <small className="rest-display">{formatRest(item.rest_seconds)}</small>}</label></div>
        {usesWeight({...(exercises.find(e => e.id === item.exercise_id) ?? { name: '' }), planned_weights:item.planned_weights}) && <details className="planned-weights"><summary>{item.planned_weights?.some(w => w !== null) ? `Вес по подходам: ${item.planned_weights.map(w => w === null ? "—" : w).join(" / ")} кг` : "Указать вес по подходам"}</summary><div className="planned-weights-grid">{Array.from({ length: Math.max(0, Math.min(50, item.sets)) }, (_, si) => <label key={si}>Подход {si + 1}<input aria-label={`Упражнение ${ei + 1}, вес подхода ${si + 1}`} type="number" min="0" max="500" step="0.5" placeholder="—" value={item.planned_weights?.[si] ?? ''} onChange={e => { const weights = Array.from({ length: item.sets }, (_, n) => item.planned_weights?.[n] ?? null); weights[si] = e.target.value === '' ? null : Number(e.target.value); updateExercise(di, ei, { planned_weights: weights }) }} /></label>)}</div></details>}
        </div>})}
        {block.superset&&<button className="link builder-add-superset-member" disabled={!exercises.length} onClick={()=>{const last=block.indices[block.indices.length-1];if(Object.keys(searches).length){setError('Выбери упражнение из списка или добавь своё.');return}updateDay(di,{exercises:[...day.exercises.slice(0,last+1),{exercise_id:exercises[0].id,sets:3,reps:'10',rest_seconds:60,superset:block.superset},...day.exercises.slice(last+1)]})}}><span aria-hidden="true">+ </span>Добавить упражнение в суперсет</button>}
        </div>
      })}
      {editingItem===null&&day.exercises.length>0&&<WorkoutCards items={day.exercises} exercises={exercises} onEdit={setEditingItem}/>}
      {editingItem !== null && <button className="btn" onClick={() => { if (Object.keys(searches).length) { setError('Выбери упражнение из списка или добавь своё.'); return } const group = day.exercises.filter((e, i) => i === editingItem || (!!e.superset && e.superset === day.exercises[editingItem]?.superset)); if (group.some(e => !e.reps.trim() || e.sets < 1 || e.sets > 50 || e.rest_seconds < 0 || e.rest_seconds > 3600 || e.planned_weights?.some(w => w !== null && (!Number.isFinite(w) || w < 0 || w > 500)))) { setError('Проверь параметры упражнения.'); return } setError(''); setEditingItem(null); setNotice(true); window.setTimeout(() => setNotice(false), 1600) }}>Добавить</button>}
      {notice && <div className="builder-added" role="status">✓ Добавлено</div>}
      {editingItem === null && <div className="builder-actions"><button className="link" disabled={!exercises.length} onClick={() => { setEditingItem(day.exercises.length); updateDay(di, { exercises: [...day.exercises, { exercise_id: exercises[0].id, sets: 3, reps: '10', rest_seconds: 60 }] }) }}><span aria-hidden="true">+ </span>Добавить упражнение</button>
      <button className="link" disabled={!exercises.length} onClick={() => { const group = Math.max(0, ...day.exercises.map(e => e.superset ?? 0)) + 1; setEditingItem(day.exercises.length); updateDay(di, { exercises: [...day.exercises, ...[1, 2].map(() => ({ exercise_id: exercises[0].id, sets: 3, reps: '10', rest_seconds: 60, superset: group }))] }) }}><span aria-hidden="true">+ </span>Добавить суперсет</button></div>}
    </section>)}
    {stage === 'day' && editingItem === null && (draft.days[activeDay]?.exercises.length ?? 0) > 0 && <button className="btn" onClick={() => { if (Object.keys(searches).length) { setError('Выбери упражнение из списка или добавь своё.'); return } if (!draft.days[activeDay]?.exercises.length) { setError('Добавь хотя бы одно упражнение.'); return } setError(''); setStage('preview') }}>Готово</button>}
    {stage === 'preview' && currentDay && <><WorkoutCards items={currentDay.exercises} exercises={exercises} onEdit={i=>{setEditingItem(i);setStage('day')}}/><div className="builder-footer-actions"><button className="btn btn-ghost" onClick={()=>setStage('day')}>Редактировать</button><button className="btn" onClick={()=>setStage('days')}>Сохранить</button></div></>}
    {error && <p className="error" role="alert">{error}</p>}
    {archiveOpen&&<Sheet title="Убрать программу в архив?" className="program-archive-sheet" onClose={closeArchive}>
      <p className="archive-explanation"><strong>«{initial?.name}»</strong><span>История тренировок останется. Программу можно вернуть в разделе «Архив программ».</span>{activeProgram&&<span>Выбранная программа будет снята. Другой план ты сможешь выбрать сам.</span>}<span>Несохранённые изменения не попадут в архив.</span></p>
      {archiveError&&<p role="alert" className="error">{archiveError}</p>}
      <button className="btn btn-ghost archive-confirm" type="button" disabled={archiveBusy} onClick={()=>void archive()}>{archiveBusy?'Перемещаем…':'Переместить в архив'}</button>
      <button className="link archive-cancel" disabled={archiveBusy} onClick={closeArchive}>Отмена</button>
    </Sheet>}
  </div>
}
