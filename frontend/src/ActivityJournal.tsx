import {useCallback, useEffect, useRef, useState, type FormEvent} from 'react'
import {api, postJson, publicGet} from './telegram'
import {accountOwner, readPrivate, writePrivate, removePrivate} from './accountCache'
import {Icon} from './icons'
import {mascotImage,readMascotSkin} from './mascotSkins'
import MovementMediaStage from './MovementMediaStage'
import {Chevron} from './ui'
import {useBack} from './back'
import type {ProfileData} from './profile'
import './activityJournal.css'
import './movementPoster.css'
import './routineEquipment.css'

type Variant = {code:string; met:number; label:string; source_url:string}
type Cardio = {id:string; name:string; location:string; variants:Variant[]; distance_optional:boolean; notes:string}
type Step = {exercise_source_id:string; duration_seconds:number; notes:string; name:string; description:string;technique_override?:string}
type Routine = {id:string; name:string; description:string; duration_seconds:number; steps:Step[];source_url?:string;equipment?:string[]}
type Catalog = {cardio:Cardio[]; routines:Routine[]; routine_safety:string; calorie_note:string}
type Session = {request_id:string; activity_id:string; session_type:'cardio'|'mobility_recovery'; started_at:string; ended_at:string;
  duration_seconds:number; distance_km:number|null; rpe:number|null; variant_code:string|null; weight_kg:number|null; age:number|null}
type Entry = Session & {active_kcal:number|null; gross_kcal:number|null; energy_estimated:boolean}
type Diary = {items:Entry[]; days:number; limited:boolean}

const formatTime = (seconds:number) => `${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`
const localDateTime = () => {const  d=new Date(); return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16)}
/** Format the exact LOCAL input string without converting timezones or changing seconds. */
export function compactLocalDateTime(value:string) {
 const m=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::\d{2})?$/.exec(value)
 return m?`${m[3]}.${m[2]}.${m[1].slice(-2)} ${m[4]}:${m[5]}`:'дд.мм.гг чч:мм'
}
function DateTimeField({title,value,onChange,required}:{title:string;value:string;onChange:(value:string)=>void;required?:boolean}) {
 return <label>{title}<span className="activity-datetime-field">
  <span className="activity-date-display" data-empty={!value||undefined} aria-hidden="true">{compactLocalDateTime(value)}</span>
  <input type="datetime-local" aria-label={title} step="1" required={required} value={value} onChange={e=>onChange(e.target.value)}/>
 </span></label>
}
const effortName = (n:number|null) => n===null?'':n<=3?'Легко':n<=6?'Умеренно':'Тяжело'
const ROUTINE_META:Record<string,{label:string;summary:string}> = {
 morning:{label:'МЯГКОЕ НАЧАЛО ДНЯ',summary:'Сначала ходьба и движения стоя, затем грудной отдел и тазобедренные суставы на полу.'},
 evening:{label:'СПОКОЙНЫЙ ВЕЧЕР',summary:'Очень лёгкое движение и комфортные положения. Не стремись растянуться сильнее.'},
 warmup:{label:'ДО ТРЕНИРОВКИ',summary:'Начни с ходьбы, включи суставы и закончи лёгким движением. Перед силовой работой добавь разминочные подходы.'},
 cooldown:{label:'ПОСЛЕ ТРЕНИРОВКИ',summary:'Постепенно снижай темп, затем по желанию мягкие движения и растяжка.'},
 mobility:{label:'БЕЗ СПЕЦИАЛЬНОГО ИНВЕНТАРЯ',summary:'Комфортная амплитуда и спокойный темп. Не стремись к максимальной растяжке.'},
 fitball_stretch:{label:'С ФИТБОЛОМ',summary:'Подготовь устойчивый мяч. Мягкие повороты, грудь и спина — без рывков.'},
 foam_roller:{label:'С МАССАЖНЫМ РОЛИКОМ',summary:'Небольшое мягкое давление на мышцы ног и ягодиц. Не катай ролик по позвоночнику, костям и суставам.'},
}
const uuid=()=>globalThis.crypto?.randomUUID?.()??'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const n=Math.floor(Math.random()*16);return(c==='x'?n:(n&3)|8).toString(16)})
const PENDING_KEY='nextly-activity-pending'
const statusOf=(e:unknown)=>e instanceof Error?(e as Error&{status?:number}).status:undefined
const errorText=(e:unknown)=>e instanceof Error?e.message:'Не удалось сохранить. Попробуй снова.'

export function ActivityJournal({canEdit,profile,onBack}:{canEdit:boolean;profile?:ProfileData|null;onBack:()=>void}) {
  const [owner]=useState(accountOwner)
  const [catalog,setCatalog]=useState<Catalog|null>(null)
  const [history,setHistory]=useState<Diary|null>(null)
  const [loadError,setLoadError]=useState('')
  const [failure,setFailure]=useState('')
  const [notice,setNotice]=useState('')
  const [tab,setTab]=useState<'cardio'|'routines'>('cardio')
  const [selected,setSelected]=useState('walking_outdoor')
  const [minutes,setMinutes]=useState('')
  const [end,setEnd]=useState(localDateTime)
  const [begin,setBegin]=useState('')
  const [hasPauses,setHasPauses]=useState(false)
  const [distance,setDistance]=useState('')
  const [rpe,setRpe]=useState('')
  const [variant,setVariant]=useState('')
  const [mass,setMass]=useState('')
  const [age,setAge]=useState('')
  const [routine,setRoutine]=useState<Routine|null>(null)
  const [pending,setPending]=useState<Session|null>(()=>{
    const saved=canEdit?readPrivate<Session|null>(PENDING_KEY,null,owner):null
    return saved&&typeof saved.request_id==='string'&&typeof saved.activity_id==='string'&&Number.isInteger(saved.duration_seconds)?saved:null
  })
  const [busy,setBusy]=useState(false)
  const [deleted,setDeleted]=useState<Entry|null>(null)
  const [deleteTarget,setDeleteTarget]=useState<Entry|null>(null)
  const [days,setDays]=useState(30)
  const inFlight=useRef(false)
  const generation=useRef(0)
  const refreshHistory=useCallback(async()=>{
    if(!canEdit)return
    const id=++generation.current
    try {const d=await api<Diary>(`/api/activity-sessions?days=${days}`);if(id===generation.current&&accountOwner()===owner){setHistory(d);setLoadError('')}}
    catch(e){if(id===generation.current)setLoadError(errorText(e))}
  },[canEdit,days,owner])
  useEffect(()=>{
    let alive=true
    publicGet<Catalog>('/api/activity-catalog').then(d=>{if(alive)setCatalog(d)}).catch(e=>{if(alive)setLoadError(errorText(e))})
    window.scrollTo(0,0)
    return()=>{alive=false;generation.current++}
  },[])
  useEffect(()=>{void refreshHistory()},[refreshHistory])
  useEffect(()=>{const retire=()=>{setPending(null);setHistory(null)};window.addEventListener('nextly-account-retired',retire);return()=>window.removeEventListener('nextly-account-retired',retire)},[])
  const back=()=>{if(inFlight.current)return;if(pending){setFailure('Сначала повтори отправку или проверь журнал.');return}if(routine){setRoutine(null);return} onBack()}
  useBack(back)
  const activity=catalog?.cardio.find(a=>a.id===selected)
  const variantRow=activity?.variants.find(v=>v.code===variant)
  const estimate=variantRow && Number(mass)>=20 && Number(mass)<=350 && Number(age)>=19 && Number(age)<=59 && Number(minutes)>0
    ?Math.round((variantRow.met-1)*Number(mass)*Number(minutes)/60):null

  function clearPending(record:Session) {
    // Do not clear a newer request from another tab by accident.
    if(readPrivate<Session|null>(PENDING_KEY,null,owner)?.request_id===record.request_id)removePrivate(PENDING_KEY,owner)
    setPending(null)
  }
  async function save(record:Session) {
    if(!canEdit||inFlight.current||accountOwner()!==owner)return
    inFlight.current=true;setBusy(true);setPending(record);setFailure('');setNotice('')
    const persisted=writePrivate(PENDING_KEY,record,owner)
    try {
      const row=await api<Entry>('/api/activity-sessions',postJson(record))
      if(accountOwner()!==owner)return
      if(!row||row.request_id!==record.request_id)throw new Error('Не удалось подтвердить запись. Повтори отправку.')
      clearPending(record);setNotice('Запись сохранена');setRoutine(null);setMinutes('');setDistance('');setRpe('');setBegin('');setHasPauses(false);setEnd(localDateTime());setDeleted(null)
      await refreshHistory()
    } catch(e){
      if(accountOwner()!==owner)return
      // A server-side validation error is definitive: allow correcting the
      // original form. Connection loss and other uncertain errors retain UUID.
      if(statusOf(e)===422){clearPending(record);setFailure(errorText(e))}
      else setFailure(errorText(e)+(!persisted?' Не закрывай страницу: запрос не удалось сохранить на устройстве.':''))
    }
    finally{inFlight.current=false;setBusy(false)}
  }
  function submit(e:FormEvent) {
    e.preventDefault()
    if(!canEdit||pending||!activity||!rpe)return
    const seconds=Math.round(Number(minutes)*60), endedAt=new Date(end)
    if(!Number.isFinite(endedAt.getTime())||seconds<1||seconds>86400){setFailure('Проверь время и длительность');return}
    const startedAt=begin?new Date(begin):new Date(endedAt.getTime()-seconds*1000)
    if(!Number.isFinite(startedAt.getTime())||endedAt.getTime()-startedAt.getTime()<seconds*1000){setFailure('Активное время не может быть больше интервала занятия');return}
    void save({request_id:uuid(), activity_id:selected, session_type:'cardio', started_at:startedAt.toISOString(),ended_at:endedAt.toISOString(),
      duration_seconds:seconds,distance_km:activity.distance_optional&&distance?Number(distance):null,rpe:Number(rpe),
      variant_code:variant||null,weight_kg:variant&&mass?Number(mass):null,age:variant&&age?Number(age):null})
  }
  async function discardPending() {
    if(!pending||inFlight.current||accountOwner()!==owner)return
    const record=pending
    inFlight.current=true;setBusy(true);setFailure('')
    try{
      const found=await api<Entry>('/api/activity-sessions/'+record.request_id)
      if(accountOwner()!==owner)return
      if(!found||found.request_id!==record.request_id)throw new Error('Не удалось проверить запись. Повтори проверку или отправку.')
      clearPending(record);setRoutine(null);setNotice('Запись уже была сохранена');await refreshHistory()
    }catch(error){
      if(accountOwner()!==owner)return
      if(statusOf(error)===404&&errorText(error)==='Запись не найдена'){clearPending(record);setRoutine(null);setNotice('Запись на сервере не найдена. Можно внести заново.');await refreshHistory()}
      else setFailure(errorText(error))
    }finally{inFlight.current=false;setBusy(false)}
  }
  async function remove(row:Entry) {
    if(!canEdit||inFlight.current)return
    inFlight.current=true;setBusy(true);setFailure('')
    try {await api('/api/activity-sessions/'+row.request_id,{method:'DELETE'});setDeleted(row);setDeleteTarget(null);setNotice('Запись удалена');await refreshHistory()}
    catch(e){setFailure(errorText(e))}
    finally{inFlight.current=false;setBusy(false)}
  }
  async function undo() {
    if(!deleted)return
    const rest=deleted
    // Pick fields explicitly: the server rejects additional response metadata.
    await save({request_id:uuid(),activity_id:rest.activity_id,session_type:rest.session_type,started_at:rest.started_at,ended_at:rest.ended_at,
      duration_seconds:rest.duration_seconds,distance_km:rest.distance_km,rpe:rest.rpe,variant_code:rest.variant_code,weight_kg:rest.weight_kg,age:rest.age})
  }

  return <section className="activity-workspace" aria-label="Кардио и восстановление">
    <header className="activity-top"><span>NEXTLY / ТРЕНИРОВКИ</span><button type="button" className="link" onClick={back}>Назад</button></header>
    {!routine&&<div className="activity-hero movement-poster"><div className="movement-poster-copy"><span>ТВОЯ АКТИВНОСТЬ</span><h1>Кардио и <em>восстановление</em></h1><p>Двигайся в своём ритме.</p></div><img className="movement-poster-nex" src={mascotImage(readMascotSkin(),"encouraging")} alt="" /></div>}
    {!canEdit&&<p className="sub">Просмотр доступен всем. Чтобы сохранять занятия, войди через Telegram.</p>}
    {loadError&&<p role="alert" className="activity-error">{loadError}</p>}
    {!catalog&&!loadError&&<p className="sub">Загружаем виды активности…</p>}
    {catalog&&<>{!routine&&<nav className="activity-tabs" aria-label="Вид занятия"><button type="button" aria-pressed={tab==='cardio'} disabled={!!pending||!!routine} onClick={()=>{setNotice('');setTab('cardio')}}>Кардио</button><button type="button" aria-pressed={tab==='routines'} disabled={!!pending||!!routine} onClick={()=>{setNotice('');setTab('routines')}}>Мобильность</button></nav>}
      {tab==='cardio'&&<form className="activity-form card" onSubmit={submit}>
        <h2>Записать <em>занятие</em></h2>
        <fieldset disabled={!!pending||busy}>
          <ChoiceField title="Активность" ariaLabel="Выбрать активность" value={selected} items={catalog.cardio.map(a=>({value:a.id,label:a.name}))} onChange={value=>{setSelected(value);setVariant('');setDistance('')}}/>
          {activity&&<CardioGuide activity={activity}/>}
          <CardioStopwatch key={selected} onUse={(seconds,started,ended)=>{setMinutes((seconds/60).toFixed(4));setBegin(started);setEnd(ended);setHasPauses(true)}}/>
          <div className="activity-fields"><label>Активное время, мин<input type="number" inputMode="decimal" min="0.016" max="1440" step="any" required value={minutes} onChange={e=>setMinutes(e.target.value)} placeholder="30"/></label>
          {activity?.distance_optional&&<label>Расстояние, км <span className="activity-optional">необязательно</span><input type="number" inputMode="decimal" min="0.01" max="1000" step="0.01" value={distance} onChange={e=>setDistance(e.target.value)} placeholder="—"/></label>}</div>
          <div className="activity-time-presets" aria-label="Быстрый выбор длительности">{[15,30,45,60].map(n=><button type="button" key={n} aria-pressed={minutes===String(n)} onClick={()=>setMinutes(String(n))}>{n} мин</button>)}</div>
          <div className="activity-time-panel"><DateTimeField title="Дата и время завершения" value={end} required onChange={setEnd}/>
          <button type="button" className="activity-toggle" role="switch" aria-label="Были паузы?" aria-checked={hasPauses} onClick={()=>{setHasPauses(!hasPauses);if(hasPauses)setBegin('')}}><span><b>Были паузы?</b><small>Укажи реальное начало занятия</small></span><i aria-hidden="true"/></button>
          {hasPauses&&<><DateTimeField title="Дата и время начала" value={begin} onChange={setBegin}/><p className="sub">Длительность — только активное время, без отдыха.</p></>}</div>
          <div className="activity-effort" role="group" aria-label="Как ощущалась нагрузка?"><div className="activity-effort-heading"><strong>Как ощущалась нагрузка?</strong><span>{rpe?effortName(Number(rpe))+' · '+rpe+'/10':'Выбери от 1 до 10'}</span></div><div className="activity-effort-scale">{Array.from({length:10},(_,i)=><button type="button" key={i} aria-label={(i+1)+' · '+effortName(i+1)} aria-pressed={rpe===String(i+1)} onClick={()=>setRpe(String(i+1))}>{i+1}</button>)}</div><div className="activity-effort-labels" aria-hidden="true"><span>1–3 · Легко</span><span>4–6 · Умеренно</span><span>7–10 · Тяжело</span></div></div>
          <details className="activity-estimate"><summary>Оценить калории (необязательно)</summary>
            {activity?.variants.length?<><ChoiceField title="Фактический вариант нагрузки" ariaLabel="Выбрать вариант нагрузки" value={variant} onChange={setVariant} items={[{value:"",label:"Не оценивать"},...activity.variants.map(v=>({value:v.code,label:v.label}))]}/>
              {variant&&<><div className="activity-fields"><label>Масса, кг<input type="number" inputMode="decimal" min="20" max="350" step="0.1" value={mass} onChange={e=>setMass(e.target.value)}/></label><label>Возраст на день занятия<input type="number" inputMode="numeric" min="1" max="130" step="1" value={age} onChange={e=>setAge(e.target.value)}/></label></div>
                {profile?.weight_kg&&<button type="button" className="link" onClick={()=>setMass(String(profile.weight_kg))}>Подтвердить вес из анкеты: {profile.weight_kg} кг</button>}
                {estimate!==null&&<p className="activity-kcal">≈ <strong>{estimate}</strong> активных ккал</p>}
                <p className="sub">Оценка доступна только для 19–59 лет. {catalog.calorie_note}</p></>}
              </>:<p className="sub">Для этой активности нет проверенного подходящего справочного MET. Калории не угадываем.</p>}
          </details>
          <button type="submit" className="movement-primary" disabled={!canEdit||busy||!!pending||!rpe}>Сохранить занятие</button>
        </fieldset>
      </form>}
      {tab==='routines'&&!routine&&<div className="activity-routines"><h2>Комплексы <em>движения</em></h2>{catalog.routines.map(r=><button type="button" className="activity-routine" key={r.id} onClick={()=>{setNotice('');setRoutine(r);window.scrollTo(0,0)}}><Icon name="clock" size={26}/><span><strong>{r.name}</strong><small>{ROUTINE_META[r.id]?.label??"КОМПЛЕКС"} · {formatTime(r.duration_seconds)}</small>{r.equipment?.length?<span className="routine-gear-label">Нужен: {r.equipment.join(' · ')}</span>:null}</span><Chevron dir="right"/></button>)}<p className="sub">{catalog.routine_safety}</p></div>}
      {tab==='routines'&&routine&&<RoutinePlayer routine={routine} disabled={!!pending||busy} canEdit={canEdit} onFinish={(started,ended,seconds)=>void save({request_id:uuid(),activity_id:routine.id,session_type:'mobility_recovery',started_at:started,ended_at:ended,duration_seconds:seconds,distance_km:null,rpe:null,variant_code:null,weight_kg:null,age:null})} onClose={()=>setRoutine(null)}/>}
    </>}
    {failure&&<p className="activity-error" role="alert">{failure}</p>}
    {pending&&<div className="activity-pending"><p className="sub">Повтор отправит тот же идентификатор. Дубли не создаются.</p><button className="movement-primary" type="button" disabled={busy} onClick={()=>void save(pending)}>{busy?'Сохраняем…':'Повторить отправку'}</button><button type="button" className="link" disabled={busy} onClick={()=>void discardPending()}>Проверить журнал и закрыть отправку</button></div>}
    {notice&&<p role="status">{notice}{deleted&&<button type="button" className="link" disabled={busy||!!pending} onClick={()=>void undo()}>Отменить удаление</button>}</p>}
    {canEdit&&!routine&&<section className="activity-history"><header><h2>Твоя <em>история</em></h2><div className="movement-period" role="group" aria-label="Период истории">{[[7,"7 дней"],[30,"30 дней"],[365,"Год"]].map(([n,label])=><button type="button" key={n} aria-pressed={days===n} onClick={()=>setDays(Number(n))}>{label}</button>)}</div></header>
      {history?.items.length===0&&<p className="sub">Пока нет записей за этот период.</p>}
      {history?.items.map(row=><article className="activity-log" key={row.request_id}><div><strong>{catalog?.cardio.find(a=>a.id===row.activity_id)?.name??catalog?.routines.find(a=>a.id===row.activity_id)?.name??row.activity_id}</strong><small>{new Date(row.ended_at).toLocaleString('ru-RU',{dateStyle:'short',timeStyle:'short'})}</small><p>{formatTime(row.duration_seconds)}{row.distance_km!==null?` · ${row.distance_km} км`:''}{row.rpe!==null?` · ${effortName(row.rpe)} (${row.rpe}/10)`:''}</p>{row.active_kcal!==null&&<small>≈ {row.active_kcal} активных ккал · оценка</small>}</div>
        {deleteTarget?.request_id===row.request_id?<div><button type="button" className="link" disabled={busy} onClick={()=>void remove(row)}>Удалить запись</button><button type="button" className="link" onClick={()=>setDeleteTarget(null)}>Оставить</button></div>:<button type="button" className="link" aria-label="Удалить занятие" disabled={busy||!!pending} onClick={()=>setDeleteTarget(row)}><Icon name="close"/></button>}
      </article>)}
      {history?.limited&&<p className="sub">Показано 1000 последних записей. Выбери меньший период.</p>}
    </section>}
  </section>
}

const timestampLocal=(d:Date)=>new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,19)
function CardioStopwatch({onUse}:{onUse:(sec:number,start:string,end:string)=>void}){
 const [open,setOpen]=useState(false),[running,setRunning]=useState(false),[seconds,setSeconds]=useState(0)
 const anchor=useRef<number|null>(null),base=useRef(0),start=useRef<Date|null>(null)
 const current=()=>Math.min(86400,base.current+(anchor.current===null?0:Math.floor((performance.now()-anchor.current)/1000)))
 function pause(){base.current=current();anchor.current=null;setSeconds(base.current);setRunning(false)}
 function play(){if(!start.current)start.current=new Date();anchor.current=performance.now();setRunning(true)}
 useEffect(()=>{if(!running)return;const t=window.setInterval(()=>{setSeconds(current());if(current()>=86400)pause()},250);const hide=()=>{if(document.hidden)pause()};document.addEventListener('visibilitychange',hide);return()=>{window.clearInterval(t);document.removeEventListener('visibilitychange',hide)}},[running])
 function apply(){const sec=current(),started=start.current;if(!started||sec<1)return;pause();onUse(sec,timestampLocal(started),timestampLocal(new Date()));setOpen(false);start.current=null;base.current=0;setSeconds(0)}
 return <div className="cardio-stopwatch"><button type="button" className="activity-watch-trigger" aria-expanded={open} onClick={()=>{if(open)pause();setOpen(!open)}}><Icon name="clock" size={20}/><span><b>Секундомер</b><small>Запиши фактическое время автоматически</small></span><Chevron dir="down"/></button>{open&&<div className="activity-watch-body"><strong role="timer" aria-label="Активное время секундомера">{formatTime(seconds)}</strong><div><button type="button" className="movement-primary" onClick={running?pause:play}>{running?'Пауза':start.current?'Продолжить':'Начать'}</button><button type="button" className="movement-secondary" disabled={seconds<1} onClick={apply}>Внести время</button></div><p className="sub">Данные не сохраняются, пока ты не нажмёшь «Сохранить занятие».</p></div>}</div>
}
function ChoiceField({title,ariaLabel,value,items,onChange}:{title:string;ariaLabel:string;value:string;items:{value:string;label:string}[];onChange:(value:string)=>void}){
 const [open,setOpen]=useState(false)
 return <div className="activity-choice"><span className="activity-field-title">{title}</span><button type="button" className="activity-choice-trigger" aria-label={ariaLabel} aria-expanded={open} onClick={()=>setOpen(!open)}><span>{items.find(i=>i.value===value)?.label??'Выбрать'}</span><Chevron dir="down"/></button>{open&&<div className="activity-choice-list">{items.map(i=><button key={i.value} type="button" aria-pressed={i.value===value} onClick={()=>{onChange(i.value);setOpen(false)}}>{i.label}<span aria-hidden="true">{i.value===value?'✓':''}</span></button>)}</div>}</div>
}
const CARDIO_GUIDE:Record<string,{id?:string;tip:string}>={
 walking_outdoor:{tip:'Выбирай комфортный темп. Дыши естественно, снизь скорость при необычной одышке.'},
 running_outdoor:{tip:'Начни с лёгкого темпа и постепенно ускоряйся. Не беги через боль.'},
 walking_treadmill:{id:'Walking_Treadmill',tip:'Начинай на низкой скорости, используй аварийный ключ. Увеличивай темп постепенно.'},
 running_treadmill:{id:'Running_Treadmill',tip:'Начинай с ходьбы, затем увеличивай скорость постепенно. Используй аварийный ключ.'},
 cycling_outdoor:{id:'Bicycling',tip:'Настрой высоту седла, соблюдай правила дорожного движения и используй защиту.'},
 cycling_indoor:{id:'Bicycling_Stationary',tip:'Настрой седло: колено остаётся слегка согнутым в нижней точке. Крути плавно.'},
 elliptical:{id:'Elliptical_Trainer',tip:'Сохраняй устойчивую опору, двигайся плавно и выбирай комфортное сопротивление.'},
 rowing_indoor:{id:'Rowing_Stationary',tip:'Толчок ногами, затем корпус и руки. Возврат в обратном порядке. Не округляй поясницу.'},
 stairs_machine:{id:'Stairmaster',tip:'Выбери устойчивый темп, используй поручни для равновесия, не наваливайся на них.'},
 swimming_pool:{tip:'Выбирай знакомый стиль и безопасные условия, дыши естественно и отдыхай по необходимости.'},
 stepper:{tip:'Держись устойчиво, не увеличивай темп резко. Не продолжай через боль.'},
 jump_rope:{tip:'Мягко приземляйся, держи локти ближе к телу. Начни с коротких интервалов.'},
 trail:{tip:'Учитывай рельеф, видимость и скользкие участки. Сбавляй темп на сложном покрытии.'}
}
function CardioGuide({activity}:{activity:Cardio}){
 const guide=CARDIO_GUIDE[activity.id]
 if(!guide)return null
 return <details className="activity-guide"><summary><Icon name="book" size={18}/><span>Техника выполнения</span><Chevron dir="down"/></summary><MovementMediaStage assetKey={guide.id??activity.id} name={activity.name}/><p>{guide.tip}</p></details>
}
function RoutinePlayer({routine,canEdit,disabled,onFinish,onClose}:{routine:Routine;canEdit:boolean;disabled:boolean;onFinish:(start:string,end:string,seconds:number)=>void;onClose:()=>void}) {
  const [step,setStep]=useState(0),[remaining,setRemaining]=useState(routine.steps[0].duration_seconds),[running,setRunning]=useState(false)
  const [actual,setActual]=useState(0),[hasStarted,setHasStarted]=useState(false)
  const [gearConfirmed,setGearConfirmed]=useState(false)
  const needsGear=Boolean(routine.equipment?.length)
  const canPlay=!needsGear||gearConfirmed
  const start=useRef<string|null>(null)
  const tickAt=useRef<number|null>(null)
  const remainingRef=useRef(remaining)
  const actualRef=useRef(0)
  const stepInfo=routine.steps[step]
  function tick() {
    if(tickAt.current===null)return
    const now=performance.now(), elapsed=Math.min(remainingRef.current,Math.floor((now-tickAt.current)/1000))
    if(elapsed<=0)return
    tickAt.current+=elapsed*1000;remainingRef.current-=elapsed;actualRef.current+=elapsed
    setRemaining(remainingRef.current);setActual(actualRef.current)
    if(remainingRef.current===0){tickAt.current=null;setRunning(false)}
  }
  function pause(){tick();tickAt.current=null;setRunning(false)}
  function play(){if(!remainingRef.current||disabled||!canPlay)return;if(!start.current){start.current=new Date().toISOString();setHasStarted(true)}tickAt.current=performance.now();setRunning(true)}
  useEffect(()=>{
    if(!running)return
    const interval=window.setInterval(tick,200)
    const hide=()=>{if(document.hidden)pause()}
    document.addEventListener('visibilitychange',hide)
    return()=>{window.clearInterval(interval);document.removeEventListener('visibilitychange',hide)}
  },[running])
  function next(){pause();if(step>=routine.steps.length-1)return;const nextStep=step+1;remainingRef.current=routine.steps[nextStep].duration_seconds;setStep(nextStep);setRemaining(remainingRef.current)}
  function finish(){pause();if(!start.current||actualRef.current<=0||disabled)return;onFinish(start.current,new Date().toISOString(),actualRef.current)}
  return <section className="activity-player"><header className="movement-poster routine-hero" data-routine={routine.id}><div className="movement-poster-copy"><span>{ROUTINE_META[routine.id]?.label??"КОМПЛЕКС ДВИЖЕНИЯ"}</span><h1>{routine.name}</h1><p><b>{formatTime(routine.duration_seconds)}</b> · {routine.steps.length} движений</p></div><img className="movement-poster-nex" src={mascotImage(readMascotSkin(),routine.id==="evening"||routine.id==="cooldown"?"calm":"encouraging")} alt=""/></header>
    <p className="routine-description">{ROUTINE_META[routine.id]?.summary??routine.description}</p>
    {needsGear&&<label className="routine-gear-check"><span><strong>Подготовь инвентарь</strong><small>{routine.equipment!.join(' · ')} · отметь, если готов</small></span><input type="checkbox" aria-label={`У меня есть ${routine.equipment!.join(' · ')}`} checked={gearConfirmed} disabled={disabled} onChange={e=>{if(!e.target.checked)pause();setGearConfirmed(e.target.checked)}}/></label>}
    <div className="routine-progress"><span>ДВИЖЕНИЕ {step+1} ИЗ {routine.steps.length}</span><div>{routine.steps.map((_,i)=><i key={i} data-active={i<=step||undefined}/>)}</div></div>
    <section className="routine-session"><header><h2>{stepInfo.name}</h2><span>{formatTime(stepInfo.duration_seconds)}</span></header><MovementMediaStage key={stepInfo.exercise_source_id} assetKey={stepInfo.exercise_source_id} name={stepInfo.name} running={running}/>
    <details className="activity-guide" key={'guide-'+step}><summary><Icon name="book" size={18}/><span>Техника выполнения</span><Chevron dir="down"/></summary><p>{stepInfo.notes}</p>{(stepInfo.technique_override||stepInfo.description)&&<p>{stepInfo.technique_override||stepInfo.description}</p>}</details>
    <div className="activity-clock" aria-label="Оставшееся время">{formatTime(remaining)}</div>
    <p className="routine-actual">Активное время <b>{formatTime(actual)}</b> · без пауз</p>
    <div className="activity-player-actions"><button type="button" className="movement-primary" disabled={disabled||remaining===0||!canPlay} onClick={running?pause:play}>{running?'Пауза':hasStarted?'Продолжить':'Начать'}</button>
      <button type="button" className="movement-secondary" disabled={disabled||step===routine.steps.length-1} onClick={next}>{remaining===0?'Следующее движение':'Пропустить движение'}</button></div>
    </section><details className="routine-plan"><summary>Порядок движений</summary><ol>{routine.steps.map((item,i)=><li key={i}><span>{i+1}. {item.name}</span><b>{formatTime(item.duration_seconds)}</b></li>)}</ol><p className="sub">{routine.description}</p>{routine.source_url&&<a className="routine-source" href={routine.source_url} target="_blank" rel="noreferrer noopener">На чём основан комплекс ↗</a>}</details>
    <button type="button" className="movement-primary" disabled={!canEdit||disabled||actual===0} onClick={finish}>Завершить и записать {formatTime(actual)}</button>
    <button className="link" type="button" disabled={disabled} onClick={onClose}>Закрыть</button></section>
}
