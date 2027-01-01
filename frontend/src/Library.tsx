import {accountOwner} from './accountCache'
// Exercise library: ~880 exercises with photos, technique and the muscles they work. Browse by muscle (tap the body map),
// equipment and kind; or "Собрать тренировку": pick muscles, get 4–6 fitting exercises, swap any, save as a program.
import { useEffect, useMemo, useState } from 'react'
import { exerciseMotion, getExerciseGuideImage } from './KettlebellExercise'
import ExerciseMotion from './ExerciseMotion'
import { libraryPhotos, libraryThumb } from './exerciseCards'
import MuscleMap from './MuscleMap'
import { ExerciseMuscles, ExerciseSteps } from './ExercisePoster'
import { MUSCLES, MUSCLE_GROUPS, type Muscle } from './muscles'
import type { ProfileData } from './profile'
import type { ProgramDraft } from './ProgramBuilder'
import { api, publicGet } from './telegram'
import { Sheet,Chevron } from './ui'
import {Icon} from './icons'
import './libraryPlanner.css'
import { availableExercise, matchesExercise, workoutCandidates, pickWorkout, exercisePrescription, similarMovement, EQUIPMENT } from './workoutSelection'

export type LibExercise = {
  id: number; name: string; equipment: string[]; difficulty: string; description: string | null; is_bodyweight: boolean
  primary: string[]; secondary: string[]; images: string[]; category: string | null; mechanic: string | null; mine?: boolean; aliases?: string[]; unit?: 'reps' | 'seconds'
}

const LEVELS: Record<string, string> = { beginner: 'Новичок', intermediate: 'Средний', advanced: 'Продвинутый', expert: 'Продвинутый' }
const KINDS: Record<string, string> = { strength: 'Силовые', stretching: 'Растяжка и мобильность', cardio: 'Кардио', plyometrics: 'Прыжки' }
const KIND_OF = (e: LibExercise) => (e.category === 'plyometrics' || e.category === 'cardio' || e.category === 'stretching' ? e.category : 'strength')
// "what I have" filter -> the equipment labels it covers (ours and the library's)
const GEAR: Record<string, string[]> = {
  none: [], dumbbells: ['Гантели', 'Гантель'], barbell: ['Штанга', 'EZ-гриф', 'Стойки'], bench: ['Скамья', 'Платформа'],
  kettlebell: ['Гиря', 'Гири'], bar: ['Турник', 'Брусья', 'Низкая перекладина'], band: ['Эспандер', 'Резина'],
  machine: ['Тренажёр', 'Блок', 'Римский стул'], ball: ['Фитбол', 'Медбол'], other: ['Петли TRX', 'Тумба', 'Скакалка', 'Ролик'], bike: ['Велосипед'], pool: ['Бассейн'], skates: ['Роликовые коньки'],
}
const GEAR_NAMES: Record<string, string> = {
  bodyweight: 'Без инвентаря', cable_machine: 'Блочный тренажёр', treadmill:'Беговая дорожка',exercise_bike:'Велотренажёр',pullup_bar:'Турник / брусья',
  none: 'Без инвентаря', dumbbells: 'Гантели', barbell: 'Штанга', bench: 'Скамья', kettlebell: 'Гиря', bar: 'Турник / брусья',
  band: 'Резина', machine: 'Тренажёры', ball: 'Мяч', other: 'TRX, тумба, ролик', bike: 'Велосипед', pool: 'Бассейн', skates: 'Роликовые коньки',
}
const FREE = ['Собственный вес', 'Коврик', 'Оборудование не указано']
/** Doable with the chosen equipment: everything it needs is among it ("Без инвентаря" covers exercises needing nothing). */
const doable = (e: LibExercise, gear: string[]) => {
  const need = e.equipment.filter((x) => !FREE.includes(x))
  return need.length ? need.every((x) => gear.some((g) => GEAR[g].includes(x))) : gear.includes('none')
}
const PAGE = 40

const libraryId = (e: LibExercise) => e.images[0]?.split('/')[0]
const photo = (e: LibExercise): string | null => getExerciseGuideImage(e.name) ?? (libraryId(e) ? libraryThumb(libraryId(e)) : null)

const usesNoGear = (e: LibExercise) => e.is_bodyweight || e.equipment.every((x) => ['Собственный вес', 'Коврик', 'Оборудование не указано'].includes(x))

const RANK: Record<string, number> = { beginner: 0, intermediate: 1, advanced: 2, expert: 2 }
const exotic = (e: LibExercise) => e.equipment.includes('Другое оборудование')
/** The common exercises first: easier, ordinary equipment (not chains or a log), base before isolation, with a photo. */
function byUsefulness(a: LibExercise, b: LibExercise) {
  return (RANK[a.difficulty] ?? 1) - (RANK[b.difficulty] ?? 1) || Number(exotic(a)) - Number(exotic(b))
    || Number(b.mechanic === 'compound') - Number(a.mechanic === 'compound')
    || Number(Boolean(b.images.length || getExerciseGuideImage(b.name))) - Number(Boolean(a.images.length || getExerciseGuideImage(a.name)))
    || a.name.length - b.name.length
}

const cache=new Map<number|'public',LibExercise[]>()
/** All exercises: from the server (with the user's own), or the bundled files outside Telegram. */
async function loadLibrary(canEdit: boolean): Promise<LibExercise[]> {
  const owner=accountOwner(),key=canEdit?owner:'public'
  const hit=key===null?undefined:cache.get(key)
  if(hit)return hit
  const list = canEdit ? await api<LibExercise[]>('/api/exercises') : await publicGet<LibExercise[]>('/api/exercises').catch(() => null)
  if(accountOwner()!==owner)return []
  if(Array.isArray(list)&&list.length){if(key!==null)cache.set(key,list);return list}
  const [ours, lib] = await Promise.all([import('../../content/exercises/exercises.json'), import('../../content/exercises/translated_exercises.json')])
  type Raw = { name: string; equipment?: string[]; difficulty?: string; description?: string | null; is_bodyweight?: boolean
    primary_muscles?: string[]; secondary_muscles?: string[]; images?: string[]; category?: string | null; mechanic?: string | null }
  const bundled=[...(ours.default as Raw[]), ...(lib.default as Raw[])].map((e, i) => ({
    id: -100000 - i, name: e.name, equipment: e.equipment ?? [], difficulty: e.difficulty ?? 'beginner', description: e.description ?? null,
    is_bodyweight: Boolean(e.is_bodyweight), primary: e.primary_muscles ?? [], secondary: e.secondary_muscles ?? [], images: e.images ?? [],
    category: e.category ?? null, mechanic: e.mechanic ?? null,
  }))
  if(accountOwner()!==owner)return []
  if(key!==null)cache.set(key,bundled)
  return bundled
}

/** The same pictures as in a workout; for an exercise without a guide, the library's own. */
const motion = (e: LibExercise) => {
  const guide = exerciseMotion(e.name)
  return guide.frames.length || !libraryId(e) ? guide : { frames: libraryPhotos(libraryId(e)).slice(0, e.images.length) }
}

export function ExerciseCard({ e, onClose, onAdd, onMuscle }: { e: LibExercise; onClose: () => void; onAdd?: () => void; onMuscle?: (m: Muscle) => void }) {
  return (
    <Sheet smooth className="exercise-poster" title={e.name} onClose={onClose}>
      <ExerciseMotion name={e.name} {...motion(e)} />
      {(e.primary.length > 0 || e.secondary.length > 0) && <ExerciseMuscles primary={e.primary} secondary={e.secondary}>
        <div className="lib-tags">
          {[...e.primary, ...e.secondary].map(m => {
            const label = MUSCLES[m as Muscle] ?? m
            const style = e.primary.includes(m) ? 'chip chip-accent' : 'chip'
            return onMuscle
              ? <button key={m} className={style} onClick={() => onMuscle(m as Muscle)}>{label}</button>
              : <span key={m} className={style}>{label}</span>
          })}
        </div>
      </ExerciseMuscles>}
      <p className="sub">{[LEVELS[e.difficulty], usesNoGear(e) ? 'без инвентаря' : e.equipment.filter((x) => x !== 'Оборудование не указано').join(', '),
        e.mechanic === 'compound' ? 'базовое' : e.mechanic === 'isolation' ? 'изолирующее' : ''].filter(Boolean).join(' · ')}</p>
      <ExerciseSteps text={e.description} title="Техника" />
      {onAdd && <button className="btn" onClick={() => { onAdd(); onClose() }}>Добавить в тренировку</button>}
    </Sheet>
  )
}

function ExerciseListThumb({src,swap=false}:{src:string|null;swap?:boolean}){
  const [unavailable,setUnavailable]=useState(false)
  const image=src&&!unavailable?<img src={src} alt="" loading="lazy" onError={()=>setUnavailable(true)}/>:null
  return swap?<span className="planner-swap-thumb" aria-hidden="true">{image??<Icon name="dumbbell" size={23}/>}</span>:
    image??<span className="lib-noimg" aria-hidden="true"><Icon name="dumbbell" size={23}/></span>
}

function Row({ e, onOpen, end, subtitle }: { subtitle?: React.ReactNode; e: LibExercise; onOpen: () => void; end?: React.ReactNode }) {
  const img = photo(e)
  return (
    <div className="lib-row">
      <button className="lib-row-main" onClick={onOpen}>
        <ExerciseListThumb key={img??'none'} src={img}/>
        <span className="step-text"><b>{e.name}</b><span className="sub">{subtitle || e.primary.map((m) => MUSCLES[m as Muscle] ?? m).join(', ') || '—'}</span></span>
      </button>
      {end}
    </div>
  )
}

/** The library screen (browse), or the workout picker (build). */
export default function Library({ canEdit, profile, mode, onClose, onSaveWorkout }: {
  canEdit: boolean
  profile: ProfileData | null
  mode: 'browse' | 'build'
  onClose: () => void
  onSaveWorkout: (draft: ProgramDraft, names?: Map<number, string>) => Promise<void>
}) {
  const [all, setAll] = useState<LibExercise[] | null>(()=>{const key=canEdit?accountOwner():'public';return key===null?null:cache.get(key)??null})
  const [error, setError] = useState('')
  const [q, setQ] = useState('')
  const [muscles, setMuscles] = useState<Muscle[]>([])
  const [gear, setGear] = useState<string[]>([])
  const [kind, setKind] = useState<string>('strength')
  const [shown, setShown] = useState(PAGE)
  const [open, setOpen] = useState<LibExercise | null>(null)
  const [plan, setPlan] = useState<LibExercise[] | null>(null)
  useEffect(() => {
    if (all) return
    loadLibrary(canEdit).then(setAll).catch(() => setError('Нет связи. Упражнения загрузим, как только вернётся интернет'))
  }, [all, canEdit])

  const toggleMuscle = (m: Muscle) => { setMuscles((ms) => (ms.includes(m) ? ms.filter((x) => x !== m) : [...ms, m])); setShown(PAGE) }

  const list = useMemo(() => {
    if (!all) return []
    return all.filter((e) => matchesExercise(e, q)
      && (!muscles.length || muscles.some((m) => e.primary.includes(m) || e.secondary.includes(m)))
      && (!gear.length || doable(e, gear))
      && (q || KIND_OF(e) === kind))
      // the chosen muscle as the main one first, then where it helps
      .sort((a, b) => Number(muscles.some((m) => b.primary.includes(m))) - Number(muscles.some((m) => a.primary.includes(m))) || byUsefulness(a, b))
  }, [all, q, muscles, gear, kind])

  if (plan) return <WorkoutPlan plan={plan} all={all ?? []} profile={profile} muscles={muscles} onBack={() => setPlan(null)} onSave={onSaveWorkout} />

  const build = mode === 'build'
  return (
    <div className="library">
      <div className="card-head"><h1>{build ? 'Собрать тренировку' : 'Упражнения'}</h1><button className="link" onClick={onClose}>Назад</button></div>
      {build && <p className="sub">Нажми на мышцы на схеме, и подберём упражнения под твоё оборудование и уровень.</p>}
      <MuscleMap primary={muscles} onPick={toggleMuscle} />
      <div className="lib-chips" role="group" aria-label="Мышцы">
        {MUSCLE_GROUPS.flatMap((g) => g.muscles).map((m) => (
          <button key={m} className="habit-chip" aria-pressed={muscles.includes(m)} onClick={() => toggleMuscle(m)}>{MUSCLES[m]}</button>
        ))}
      </div>
      {build ? (
        <button className="btn" disabled={!muscles.length || !all} onClick={() => setPlan(pickWorkout(all ?? [], muscles, profile))}>
          {muscles.length ? `Подобрать упражнения · ${muscles.map((m) => MUSCLES[m]).join(', ')}` : 'Выбери мышцы'}
        </button>
      ) : (
        <>
          <div className="input-wrap lib-search"><input placeholder="Поиск: жим, выпады, планка…" value={q} onChange={(e) => { setQ(e.target.value); setShown(PAGE) }} aria-label="Поиск упражнений" /></div>
          <div className="lib-chips" role="group" aria-label="Вид">
            {Object.entries(KINDS).map(([k, t]) => <button key={k} className="habit-chip" aria-pressed={!q && kind === k} onClick={() => { setKind(k); setShown(PAGE) }}>{t}</button>)}
          </div>
          <span className="lib-label">Что есть под рукой</span>
          <div className="lib-chips" role="group" aria-label="Оборудование">
            {Object.entries(GEAR_NAMES).filter(([k]) => Object.hasOwn(GEAR, k)).map(([k, t]) => <button key={k} className="habit-chip" aria-pressed={gear.includes(k)}
              onClick={() => { setGear(gear.includes(k) ? gear.filter((g) => g !== k) : [...gear, k]); setShown(PAGE) }}>{t}</button>)}
            {gear.length > 0 && <button className="link" onClick={() => setGear([])}>Сбросить</button>}
          </div>
          {error && <p className="error" role="alert">{error}</p>}
          {!all && !error && <p className="sub">Загружаем упражнения…</p>}
          {all && <p className="sub">{list.length ? `Нашлось: ${list.length}` : 'Ничего не нашлось. Убери часть фильтров'}</p>}
          <div className="lib-list">{list.slice(0, shown).map((e) => <Row key={e.id} e={e} onOpen={() => setOpen(e)} />)}</div>
          {list.length > shown && <button className="btn btn-ghost" onClick={() => setShown(shown + PAGE)}>Показать ещё</button>}
        </>
      )}
      {open && <ExerciseCard e={open} onClose={() => setOpen(null)} onMuscle={(m) => { setOpen(null); setMuscles([m]); setQ('') }} />}
    </div>
  )
}

function PlannerSearch({label,placeholder,value,onChange}:{label:string;placeholder:string;value:string;onChange:(value:string)=>void}){
 return <div className="planner-search">
   <Icon name="search" size={21}/><input aria-label={label} placeholder={placeholder} value={value} onChange={e=>onChange(e.target.value)}/>
   {value&&<button type="button" aria-label="Очистить поиск" onClick={()=>onChange('')}>×</button>}
 </div>
}
function SwapOption({e,onChoose}:{e:LibExercise;onChoose:()=>void}){
 const img=photo(e)
 return <button type="button" className="planner-swap-option" aria-label={e.name} onClick={onChoose}>
   <ExerciseListThumb key={img??'none'} src={img} swap/>
   <span className="planner-swap-copy"><strong>{e.name}</strong><small>{e.equipment.filter(v=>v!=='Оборудование не указано').join(' · ')||'Инвентарь не указан'}</small></span><Chevron dir="right"/>
 </button>
}
function WorkoutPlan({ plan: initial, all, profile, muscles, onBack, onSave }: {
  plan: LibExercise[]; all: LibExercise[]; profile: ProfileData | null; muscles: Muscle[]; onBack: () => void; onSave: (d: ProgramDraft, names?: Map<number, string>) => Promise<void>
}) {
  const [plan, setPlan] = useState(() => initial.map(e => ({ e, ...exercisePrescription(e, profile) })))
  const [open, setOpen] = useState<LibExercise | null>(null)
  const [catalogOpen, setCatalogOpen] = useState(false)
  const [active, setActive] = useState(muscles[0])
  const [query, setQuery] = useState('')
  const [equipment, setEquipment] = useState<string[] | null>(profile?.equipment ?? ['bodyweight'])
  const [replacement, setReplacement] = useState<number | null>(null)
  const [swapQuery, setSwapQuery] = useState('')
  const [fullGroup, setFullGroup] = useState(false)
  const [pending, setPending] = useState<LibExercise | null>(null)
  const [name, setName] = useState(`Тренировка: ${muscles.map(m => MUSCLES[m]).join(' + ')}`)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [shown, setShown] = useState(PAGE)
  const original = replacement === null ? null : plan[replacement]
  const group = original?.e.primary[0]
  const filtered = all.filter(e => e.primary.includes(active) && (!equipment || availableExercise(e, equipment)) && matchesExercise(e, query))
  const alternatives = original && group ? all.filter(e => e.primary.includes(group) && e.id !== original.e.id
    && !plan.some(item => item.e.id === e.id) && (!equipment || availableExercise(e, equipment))
    && (fullGroup || similarMovement(e, original.e) && workoutCandidates([e], group as Muscle, profile, equipment ?? Object.keys(EQUIPMENT)).length > 0)
    && matchesExercise(e, swapQuery)) : []
  function choose(e: LibExercise) {
    if (replacement === null) return
    const prescription = exercisePrescription(e, profile)
    if (original?.unit !== prescription.unit && pending?.id !== e.id) { setPending(e); return }
    setPlan(items => items.map((item, index) => index === replacement ? { e, ...(item.unit === prescription.unit ? { sets: item.sets, reps: item.reps, rest_seconds: item.rest_seconds, unit: item.unit } : prescription) } : item))
    setReplacement(null); setPending(null)
  }
  async function save() {
    setBusy(true); setError('')
    try {
      await onSave({ name: name.trim() || 'Моя тренировка', days: [{ name: name.trim() || 'Моя тренировка', exercises: [...plan].sort((a, b) => muscles.findIndex(m => a.e.primary.includes(m)) - muscles.findIndex(m => b.e.primary.includes(m))).map(({ e, ...load }) => ({ exercise_id: e.id, ...load })) }] }, new Map(plan.map(({ e }) => [e.id, e.name])))
    } catch { setError('Не сохранилось: нет связи. Попробуй ещё раз'); setBusy(false) }
  }
  return <div className="library workout-planner">
    <div className="card-head"><h1>Твоя тренировка</h1><button className="link" onClick={onBack}>Назад</button></div>
    {muscles.map(m => <section key={m} aria-label={`Рекомендации: ${MUSCLES[m]}`}>
      <h3>{MUSCLES[m]}</h3>
      {!plan.some(item => item.e.primary.includes(m)) && <p className="sub">Нет выбранного упражнения: проверь оборудование или добавь из списка ниже.</p>}
      {plan.map((item, i) => item.e.primary.includes(m) && <div key={item.e.id}>
        <Row e={item.e} subtitle={<> {item.sets} × {item.reps} {item.unit === 'seconds' ? 'сек' : 'повт.'} · отдых {item.rest_seconds} с</>} onOpen={() => setOpen(item.e)} end={<span className="lib-row-actions"><button className="icon-btn" aria-label={`Заменить: ${item.e.name}`} onClick={() => { setReplacement(i); setSwapQuery(''); setFullGroup(false); setPending(null) }}>⇄</button><button className="icon-btn" aria-label={`Убрать: ${item.e.name}`} onClick={() => setPlan(items => items.filter((_, n) => n !== i))}>✕</button></span>} />
      </div>)}
    </section>)}
    <label className="field"><span>Название</span><div className="input-wrap"><input value={name} maxLength={100} onChange={e => setName(e.target.value)} /></div></label>
    {error && <p className="error" role="alert">{error}</p>}
    <button className="btn btn-ghost" disabled={busy || !plan.length} onClick={save}>{busy ? 'Сохраняем…' : 'Сохранить и выбрать'}</button>
    <button className="link planner-add" aria-expanded={catalogOpen} onClick={() => setCatalogOpen(!catalogOpen)}>
      {catalogOpen ? 'Скрыть каталог' : '+ Добавить упражнение'}
    </button>
    {catalogOpen && <>
      <div className="lib-chips" role="tablist" aria-label="Списки мышц">{muscles.map(m => <button key={m} role="tab" aria-selected={active === m} className="habit-chip" onClick={() => { setActive(m); setQuery(''); setShown(PAGE) }}>{MUSCLES[m]}</button>)}</div>
      <div className="planner-filter"><div><strong>{equipment?'Моё оборудование':'Всё оборудование'}</strong>{equipment&&<small>{equipment.map(x=>GEAR_NAMES[x]??x).join(' · ')}</small>}</div><button type="button" className="link" onClick={() => setEquipment(equipment ? null : profile?.equipment ?? ['bodyweight'])}>{equipment ? 'Снять фильтр оборудования' : 'Моё оборудование'}</button></div>
      <div role="tabpanel" aria-label={MUSCLES[active]}>
        <PlannerSearch label={`Поиск: ${MUSCLES[active]}`} placeholder="Название или синоним" value={query} onChange={v=>{setQuery(v);setShown(PAGE)}}/>
        <p className="planner-count" role="status">Найдено <strong>{filtered.length}</strong> · все уровни сложности</p>
        {!filtered.length && <><p>Ничего не найдено для этой мышцы и фильтров.</p><button className="link" onClick={() => { setQuery(''); setEquipment(null) }}>Сбросить поиск и фильтры</button></>}
        {filtered.slice(0, shown).map(e => <Row key={e.id} e={e} onOpen={() => setOpen(e)} end={<button className="icon-btn" disabled={plan.some(item => item.e.id === e.id)} aria-label={`Добавить: ${e.name}`} onClick={() => setPlan(items => [...items, { e, ...exercisePrescription(e, profile) }])}>{plan.some(item => item.e.id === e.id) ? '✓' : '+'}</button>} />)}
        {filtered.length > shown && <button className="link" onClick={() => setShown(n => n + PAGE)}>Показать ещё</button>}
      </div>
    </>}
    {open && <ExerciseCard e={open} onClose={() => setOpen(null)} />}
    {original && <Sheet title={`Заменить: ${original.e.name}`} className="planner-swap-sheet" onClose={() => setReplacement(null)}>
      <div className="planner-swap-filter"><span>Основная мышца</span><strong>{group?MUSCLES[group as Muscle]??group:'Не указана'}</strong><small>{fullGroup?'Вся группа':'Сходные движения'} · {equipment?'моё оборудование':'всё оборудование'}</small></div>
      <PlannerSearch label="Поиск замены" placeholder="Найти упражнение" value={swapQuery} onChange={setSwapQuery}/>
      <button type="button" className="planner-filter-toggle" aria-pressed={fullGroup} onClick={() => setFullGroup(!fullGroup)}>{fullGroup ? 'Сходные движения' : 'Полный список группы'}<Chevron dir="right"/></button>
      <p className="planner-count">Вариантов <strong>{alternatives.length}</strong></p>
      {!alternatives.length && <><p>Совместимых вариантов не найдено.</p><button className="link" onClick={() => { setSwapQuery(''); setFullGroup(true) }}>Сбросить поиск и открыть группу</button></>}
      {alternatives.map(e => <SwapOption key={e.id} e={e} onChoose={()=>choose(e)}/>)}
      {pending && <div role="alert"><p>Тип нагрузки изменится: {exercisePrescription(pending, profile).sets} × {exercisePrescription(pending, profile).reps} {exercisePrescription(pending, profile).unit === 'seconds' ? 'секунд' : 'повторений'}, отдых {exercisePrescription(pending, profile).rest_seconds} с.</p><button className="btn btn-ghost" onClick={() => choose(pending)}>Подтвердить замену</button><button className="link" onClick={() => setPending(null)}>Отмена</button></div>}
    </Sheet>}
  </div>
}
