import './trainingIntentPreview.css'
import './personalPlanVisual.css'
import {Icon} from './icons'

export const PRIORITIES = [
  ['none','Без дополнительной цели'], ['bench','Увеличить жим'], ['squat','Увеличить присед'],
  ['deadlift','Увеличить становую'], ['powerlifting','Троеборье'],
  ['first_pullup','Первое подтягивание'], ['pullups','Больше подтягиваться'],
  ['pushups','Больше отжиматься'], ['dips','Прогресс на брусьях'], ['streetlifting','Стритлифтинг'],
] as const

const NAMES = { bench:'Жим лёжа', squat:'Присед', deadlift:'Становая тяга',
  pullups:'Подтягивания', pushups:'Отжимания', dips:'Брусья' } as const
type Movement = keyof typeof NAMES
type Mode = 'bodyweight' | 'weighted' | 'band' | 'wall' | 'incline'
type Benchmark = { reps?: number; weight_kg?: number; mode?: Mode }
export const LOAD_ACTIVITIES = [
  ['running','Тяжёлый бег, раз в неделю','Бег'],
  ['combat','Тяжёлые единоборства, раз в неделю','Единоборства'],
  ['physical_work','Тяжёлая физическая работа, смен в неделю','Физ. работа'],
  ['other','Другой тяжёлый спорт, раз в неделю','Другой спорт'],
] as const
type Activity = (typeof LOAD_ACTIVITIES)[number][0]
export type AthleteLoad = {
  hard_sessions?: Partial<Record<Activity,number>>
  recent_strength_days?: number | null
  recent_working_sets?: number | null
}
export type TrainingIntake = {
  priority: (typeof PRIORITIES)[number][0]
  benchmarks: Partial<Record<Movement, Benchmark>>
  target_reps?: number | null
  target_weight_kg?: number | null
  athlete_load?: AthleteLoad | null
}
export const EMPTY_FOCUS: TrainingIntake = { priority:'none', benchmarks:{} }
const has = (key: string): key is Movement => Object.hasOwn(NAMES, key)
function movements(priority: TrainingIntake['priority']): Movement[] {
  if (priority === 'none' || priority === 'powerlifting') return ['squat','bench','deadlift']
  if (priority === 'streetlifting') return ['pullups','dips']
  if (priority === 'first_pullup') return ['pullups']
  return has(priority) ? [priority] : []
}
function barbell(m: Movement) { return m === 'bench' || m === 'squat' || m === 'deadlift' }
export function checkTrainingFocus(v: TrainingIntake): string | null {
  const load=v.athlete_load
  const valid=(n:number|null|undefined,max:number)=>n==null || (Number.isInteger(n)&&n>=0&&n<=max)
  if(load && (!valid(load.recent_strength_days,7)||!valid(load.recent_working_sets,200)||
      Object.values(load.hard_sessions??{}).some(n=>!valid(n,7)) ||
      (load.recent_strength_days===0 && (load.recent_working_sets??0)>0) ||
      (load.recent_working_sets===0 && (load.recent_strength_days??0)>0))) {
    return 'Проверь силовые занятия, рабочие подходы и тяжёлые занятия за неделю'
  }
  for (const m of movements(v.priority)) {
    const b = v.benchmarks[m]
    if (!b || (b.reps == null && b.weight_kg == null)) continue
    const needsKg = barbell(m) || b.mode === 'weighted'
    if (b.reps == null || !Number.isInteger(b.reps) || b.reps < (barbell(m) ? 1 : 0) || b.reps > 100 ||
        (needsKg && (b.weight_kg == null || b.weight_kg <= 0 || b.weight_kg > 500))) {
      return `${NAMES[m]}: укажи результат целиком или оставь поля пустыми`
    }
  }
  const kgGoal = has(v.priority) && (barbell(v.priority) || (['pullups','dips'].includes(v.priority)&&v.benchmarks[v.priority]?.mode==='weighted'))
  if ((v.target_reps != null || v.target_weight_kg != null) &&
      (!v.target_reps || !Number.isInteger(v.target_reps) || v.target_reps > 30 || v.target_reps < 1 ||
       (kgGoal && (!v.target_weight_kg || v.target_weight_kg <= 0 || v.target_weight_kg > 500)))) {
    return 'Укажи цель целиком или оставь поля пустыми'
  }
  return null
}
export function trainingPayload(v: TrainingIntake): TrainingIntake {
  const {athlete_load:load,...rest}=v
  const hard_sessions=Object.fromEntries(Object.entries(load?.hard_sessions??{}).filter(([,n])=>n!=null))
  const hasLoad=Object.keys(hard_sessions).length>0 || load?.recent_strength_days!=null || load?.recent_working_sets!=null
  return { ...rest, ...(hasLoad?{athlete_load:{hard_sessions,
      ...(load?.recent_strength_days!=null?{recent_strength_days:load.recent_strength_days}:{}),
      ...(load?.recent_working_sets!=null?{recent_working_sets:load.recent_working_sets}:{})}}:{}), benchmarks:Object.fromEntries(movements(v.priority).flatMap(m => {
    const b = v.benchmarks[m]
    return b?.reps == null ? [] : [[m, b]]
  })) }
}
const numeric = (v: string) => v === '' ? undefined : Number(v)

export default function TrainingFocusFields({value, onChange}: {value:TrainingIntake; onChange:(v:TrainingIntake)=>void}) {
  const ms = movements(value.priority)
  const kgTarget = has(value.priority) && (barbell(value.priority) || (['pullups','dips'].includes(value.priority)&&value.benchmarks[value.priority]?.mode==='weighted'))
  const hasTarget = kgTarget || ['pushups','pullups','dips'].includes(value.priority)
  const update = (m: Movement, changes: Benchmark) => onChange({
    ...value, ...(changes.mode && changes.mode!=='weighted' && m===value.priority ? {target_weight_kg:undefined} : {}), benchmarks:{...value.benchmarks, [m]:{...value.benchmarks[m], ...changes}},
  })
  const general=value.priority==='none'
  const load=value.athlete_load??{}
  const updateLoad=(change:Partial<AthleteLoad>)=>onChange({...value,athlete_load:{...load,...change}})
  const fields=ms.map(m => {
      const b = value.benchmarks[m]
      const mode = b?.mode ?? 'bodyweight'
      return <fieldset key={m} className="field focus-benchmark" aria-label={NAMES[m]}><h3>{NAMES[m]}</h3>
        {(m === 'pullups' || m === 'dips' || m === 'pushups') && <label>{NAMES[m]}: вариант
          <select value={mode} onChange={e=>update(m,{mode:e.target.value as Mode, weight_kg:undefined,reps:undefined})}>
            <option value="bodyweight">{m==='pushups'?'От пола':'С собственным весом'}</option>
            {m==='pushups' && <><option value="wall">От стены</option><option value="incline">От устойчивой высокой опоры</option></>}
            {m === 'pullups' && <option value="band">С резиновой петлёй</option>}
            {m!=='pushups' && <option value="weighted">С дополнительным весом</option>}
          </select>
        </label>}
        {(barbell(m) || mode === 'weighted') && <label>{NAMES[m]}: текущий вес, кг
          <input type="number" min="0.01" max="500" step="any" value={b?.weight_kg ?? ''} onChange={e=>update(m,{weight_kg:numeric(e.target.value)})} />
        </label>}
        <label>{NAMES[m]}: текущие повторы<input type="number" min={barbell(m)?1:0} max="100" value={b?.reps ?? ''} onChange={e=>update(m,{reps:numeric(e.target.value)})} /></label>
      </fieldset>
    })
  return <>
    <label className="focus-priority">Силовой приоритет<select value={value.priority} onChange={e => {
      const priority = e.target.value as TrainingIntake['priority']
      onChange({priority, athlete_load:value.athlete_load, benchmarks:Object.fromEntries(movements(priority).map(m=>[m,value.benchmarks[m]]))})
    }}>
      {PRIORITIES.map(([id,label]) => <option key={id} value={id}>{label}</option>)}
    </select></label>
    {general ? <details className="focus-disclosure"><summary><span><Icon name="dumbbell" size={21}/><span>Рабочие веса (необязательно)</span></span><i aria-hidden="true">⌄</i></summary><p className="sub">Если знаешь недавние рабочие результаты, укажи их. Не нужно проходить максимальный тест.</p>{fields}</details> : <>{ms.length>0&&<p className="sub">Укажи недавний рабочий подход, если помнишь. Если не знаешь — оставь пустым: проверять максимум не нужно.</p>}{fields}</>}
    <details className="focus-disclosure"><summary><span><Icon name="progress" size={21}/><span>Другой спорт и текущая нагрузка</span></span><i aria-hidden="true">⌄</i></summary><div className="focus-disclosure-content">
      <p className="sub">Необязательно. Укажи обычную активную неделю. Только действительно тяжёлые занятия и смены вне будущего силового плана; прогулки и лёгкую разминку не считай. Не знаешь — оставь пустым.</p>
      <div className="focus-load-fields">{LOAD_ACTIVITIES.map(([id,label])=><label key={id}>{label}<input type="number" min="0" max="7" step="1"
        value={load.hard_sessions?.[id]??''} onChange={e=>{
          const n=numeric(e.target.value),hard_sessions={...load.hard_sessions}
          if(n==null)delete hard_sessions[id];else hard_sessions[id]=n
          updateLoad({hard_sessions})
        }}/></label>)}</div>
      <p className="sub">Недавние силовые тренировки, которые заменит новый план. Считай рабочие подходы по всем упражнениям, без разминки.</p>
      <div className="focus-load-fields"><label>Силовые занятия, раз в неделю<input type="number" min="0" max="7" step="1" value={load.recent_strength_days??''}
        onChange={e=>updateLoad({recent_strength_days:numeric(e.target.value)})}/></label>
      <label>Рабочие подходы за неделю<input type="number" min="0" max="200" step="1" value={load.recent_working_sets??''}
        onChange={e=>updateLoad({recent_working_sets:numeric(e.target.value)})}/></label></div></div>
    </details>
    {hasTarget && <details className="focus-disclosure"><summary><span><Icon name="target" size={21}/><span>Задать измеримую цель</span></span><i aria-hidden="true">⌄</i></summary><div className="focus-disclosure-content">
      {kgTarget && <label>{has(value.priority)&&barbell(value.priority)?'Целевой вес штанги, кг':'Целевой дополнительный вес, кг'}<input type="number" min="1" max="500" step="any" value={value.target_weight_kg ?? ''} onChange={e=>onChange({...value,target_weight_kg:numeric(e.target.value)})} /></label>}
      <label>Сколько повторов в подходе<input type="number" min="1" max="30" value={value.target_reps ?? ''} onChange={e=>onChange({...value,target_reps:numeric(e.target.value)})} /></label>
      <p className="sub">Цель не используется как стартовая нагрузка. Цель по отжиманиям — строгие от пола; для подтягиваний и брусьев с отягощением укажи дополнительный вес.</p></div>
    </details>}
  </>
}
