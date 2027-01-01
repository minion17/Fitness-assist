import { calendarWindow, PERIODS, hasFood, rangeLabel, summarizeNutrition, sliceStats, type Bucket, type Period } from './progressCalendar'
import PeriodCalendar from './PeriodCalendar'
import { accountOwner, readPrivate, writePrivate } from './accountCache'
import './Progress.css'
import SleepProgress from './SleepDiary'
import HabitProgress from './HabitProgress'
import { Icon, type IconName } from './icons'
import { useBack } from './back'
import { forecast, forecastText } from './pace'
import { Offline, NexInsight } from './NexNote'
import AchievementBadge from './AchievementBadge'
import { AchievementUnlocked } from './Reward'
// "Прогресс": period summary, charts (calories, weight, water, macros, exercise records) and achievements.
import { useEffect, useRef, useState } from 'react'
import { insights } from './insights'
import MonthWrap, { wrapMonth } from './MonthWrap'
import { BarChart, LineChart } from './charts'
import Empty from './Empty'
import Friends from './Friends'
import League from './League'
import Month from './Month'
import MuscleWeek from './MuscleWeek'
import StrengthLevels from './StrengthLevels'
import { cachedStats, loadStats, type Day, type Stats } from './stats'
import { Bar, Chevron, Skeletons } from './ui'

export type Achievement = { title_selected?: boolean; holder_percent?: number | null; quote?: string; featured?: boolean; pinned?: boolean; stage?: number; stage_xp?: number; code: string; icon: string; title: string; hint: string; progress: number; target: number; unlocked_at: string | null }

const fmt = (n: number, d = 0) => n.toLocaleString('ru-RU', { maximumFractionDigits: d })

type Part = 'food' | 'body' | 'training' | 'sleep' | 'habits'
const PARTS: [Part, string, IconName][] = [['food', 'Питание','utensils'], ['body', 'Тело','scale'], ['training', 'Тренировки','dumbbell'], ['sleep','Сон','moon'], ['habits','Привычки','check']]
type PickerID = 'view' | 'parts' | 'period'
// Dismissals are private to the current account and browser runtime, not persisted as health data.
// A different interval or changed insight text must be eligible to appear again.
let observationOwner: number | null = null
const dismissedObservations = new Map<string, string>()
function rememberDismissedObservation(owner: number | null, interval: string, signature: string) {
  if (owner === null) return
  if (observationOwner !== owner) { dismissedObservations.clear(); observationOwner = owner }
  dismissedObservations.delete(interval)
  dismissedObservations.set(interval, signature)
  if (dismissedObservations.size > 32) dismissedObservations.delete(dismissedObservations.keys().next().value!)
}


function PickerDismiss({ id, onClose, onOutside }: { id: PickerID; onClose: () => void; onOutside: () => void }) {
  useBack(onClose)
  useEffect(() => {
    const outside = (e: PointerEvent) => {
      if (e.target instanceof Element && !e.target.closest(`[data-progress-picker="${id}"]`)) onOutside()
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [id, onOutside])
  return null
}

function ProgressPicker<T extends string | number>({ id, label, value, options, open, onToggle, onClose, onChoose }: {
  id: PickerID; label: string; value: T; options: ReadonlyArray<readonly [T, string, IconName]>;
  open: boolean; onToggle: () => void; onClose: () => void; onChoose: (value: T) => void
}) {
  const trigger = useRef<HTMLButtonElement>(null)
  const current = options.find(([key]) => key === value)
  const close = () => { trigger.current?.focus(); onClose() }
  return <div className={`progress-picker${id === 'view' ? ' progress-section-picker' : ''}`} data-progress-picker={id} role="group" aria-label={label}>
    {open && <PickerDismiss id={id} onClose={close} onOutside={onClose}/>}
    <button ref={trigger} type="button" className="progress-picker-current" aria-expanded={open} aria-controls={`progress-${id}-menu`} onClick={onToggle}>
      {current && <><Icon name={current[2]} size={19}/><span>{current[1]}</span></>}<Chevron/>
    </button>
    <div className="progress-picker-options" id={`progress-${id}-menu`} data-open={open} aria-hidden={!open} inert={!open}>
      {options.filter(([key])=>key!==value).map(([key,title,icon])=><button type="button" key={key} onClick={()=>{onChoose(key);close()}}><Icon name={icon} size={19}/><span>{title}</span></button>)}
    </div>
  </div>
}

function AwardsPageBack({onBack}:{onBack:()=>void}){useBack(onBack);return null}

export default function Progress({ canEdit, achievements, freezes, body, top, aboutMe, bodyTop, weightGoal, onShowcase, onTitle, start, onRecap, onAwardsClose }: {
  canEdit: boolean; achievements: Achievement[]; freezes: number; body: React.ReactNode
  start?: 'friends' | 'awards' | 'body' | 'month' // explicit entry from Home/Profile or the initial bot link
  aboutMe?: React.ReactNode // the person's numbers, goal and norm: the «Тело» part
  onAwardsClose?: () => void
  top?: React.ReactNode // this week + the AI summary: the «Питание» part
  bodyTop?: React.ReactNode // real expenditure: the «Тело» part
  onTitle?: (code: string | null) => Promise<void>
  onShowcase?: (codes: string[], pinned: string | null) => Promise<void>
  weightGoal?: number | null
  onRecap?: () => void
}) {
  // one part at a time: the screen had grown to ten blocks in a row
  const [wrapOpen, setWrapOpen] = useState<string|null>(null)
  const [reportPart, setPart] = useState<Part>(() => { if (start === 'body') return 'body'; try { const saved=sessionStorage.getItem('setly-progress-part') as Part; return PARTS.some(([p])=>p===saved) && (canEdit||!['sleep','habits'].includes(saved)) ? saved : 'food' } catch { return 'food' } })
  const awardsOnly = start === 'awards'
  const part = awardsOnly ? 'awards' : reportPart
  const choosePart = (p: Part) => { setPart(p); try { sessionStorage.setItem('setly-progress-part', p) } catch { /* private mode */ } }
  const [selectedAward, setSelectedAward] = useState<Achievement | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const featured = achievements.filter(a => a.featured).map(a => a.code)
  const pinned = achievements.find(a => a.pinned)?.code ?? null
  async function saveDisplay(codes: string[], pin: string | null) {
    setSaving(true); setSaveError('')
    try { await onShowcase?.(codes, pin) }
    catch { setSaveError('Не удалось сохранить. Попробуй ещё раз.') }
    finally { setSaving(false) }
  }
  const [picker, setPicker] = useState<PickerID|null>(null)
  const togglePicker = (id: PickerID) => setPicker(current=>current===id?null:id)
  const closePicker = () => setPicker(null)
  const [days, setDays] = useState<Period>(30)
  const win=calendarWindow(days)
  const [selection,setSelection]=useState<Bucket|null>(null)
  const selected=selection && win.buckets.some(b=>b.start===selection.start)?selection:null
  const [response,setResponse]=useState<{days:number;value:Stats|null}>(()=>({days:win.requestDays,value:cachedStats(win.requestDays)}))
  const source=response.days===win.requestDays?response.value:cachedStats(win.requestDays)
  const full=source?sliceStats(source,win.start,win.elapsedEnd):null
  const s=full&&selected?sliceStats(full,selected.start,selected.end):full
  const periodLabel=selected?rangeLabel(selected.start,selected.end):PERIODS.find(([n])=>n===days)?.[1]??''
  const found = s && part === 'food' ? insights(s.days) : [] // patterns only inside the selected interval
  const owner = accountOwner()
  const observationInterval = `${days}:${selected?.start ?? win.start}:${selected?.end ?? win.end}`
  const observationSignature = JSON.stringify(found)
  const [closedObservation, setClosedObservation] = useState<{owner: number | null; interval: string; signature: string} | null>(null)
  // Read only dismissals for the current account, including when returning from another tab.
  const observationClosed = (closedObservation?.owner === owner && closedObservation.interval === observationInterval && closedObservation.signature === observationSignature)
    || (owner !== null && observationOwner === owner && dismissedObservations.get(observationInterval) === observationSignature)
  useEffect(() => {
    if (observationOwner !== owner) { dismissedObservations.clear(); observationOwner = owner }
  }, [owner])
  const closeObservation = () => {
    rememberDismissedObservation(owner, observationInterval, observationSignature)
    setClosedObservation({owner, interval: observationInterval, signature: observationSignature})
  }
  const [error, setError] = useState('')
  const [ex, setEx] = useState<number | null>(null)
  const [chart, setChart] = useState<'calories' | 'water'>('calories')
  // App consumes the bot's initial month link once; explicit later entries take precedence.
  type View='me'|'friends'|'league'|'month'
  const [view, setView] = useState<View>(() => start === 'friends' ? 'friends' : start === 'month' ? 'month' : 'me')
  const views:[View,string,IconName][]=[['me','Мой прогресс','progress'],['month','Челлендж','flag'],['league','Лига','trophy'],['friends','Друзья','profile']]
  const periodOptions: [Period,string,IconName][] = PERIODS.map(([n,title])=>[n,title,'clock'])
  const now=new Date(), wrapLabel=now.getDate()<=7?`Итоги: ${wrapMonth(now)}`:`Твой ${wrapMonth(now)}`
  const wrapDate=new Date(now.getFullYear(),now.getMonth()-(now.getDate()<=7?1:0),1)
  const wrapKey=`nextly-wrap-seen-${wrapDate.getFullYear()}-${wrapDate.getMonth()+1}`
  const [wrapSeen,setWrapSeen]=useState(()=>readPrivate(wrapKey,false))
  const isoMonth=(d:Date)=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`
  const openWrap=(month=isoMonth(wrapDate))=>{closePicker();setWrapOpen(month);if(month===isoMonth(wrapDate)){setWrapSeen(true);writePrivate(wrapKey,true)}}
  const selectBucket=(b:Bucket|null)=>{setSelection(b);if(b&&days>=90)openWrap(b.start.slice(0,7))}
  const visibleMonth=days===30?win.start.slice(0,7):days>=90&&selected?selected.start.slice(0,7):null

  useEffect(() => {
    if (!canEdit) return
    let stale = false
    setError('')
    loadStats(win.requestDays)
      .then((r) => { if (!stale && r) { setResponse({days:win.requestDays,value:r}); setError('') } })
      .catch(() => !stale && setError('Нет связи. Графики появятся, как только вернётся интернет'))
    return () => { stale = true }
  }, [canEdit, win.requestDays])

  const logged = s?.days.filter(hasFood) ?? []
  const chartDays = s?.days ?? []
  const chartGroups = selected ? chartDays.map(d=>({start:d.date,end:d.date,label:undefined})) : win.buckets.filter(b=>!b.future)
  const chartRows = chartGroups.map(b=>{const rows=chartDays.filter(d=>d.date>=b.start&&d.date<=b.end);const result=summarizeNutrition(rows,s?.goal?.calories);return {date:b.start,label:b.label,kcal:result.averageKcal,percent:result.percent,water:result.waterAverage}})
  const avg = (k: keyof Day) => (logged.length ? logged.reduce((a, d) => a + (d[k] as number), 0) / logged.length : 0)
  const goalOf = (d: Day) => d.goal ?? s?.goal?.calories ?? 0
  const hasTargets = logged.length>0 && logged.every(d => goalOf(d)>0)
  const inNorm = logged.filter(d=>goalOf(d)>0 && Math.abs(d.kcal-goalOf(d))<=.1*goalOf(d)).length
  const goals = new Set(logged.map(goalOf)) // differs on training / rest days: the average of the days' own norms
  const avgGoal = logged.length ? logged.reduce((a, d) => a + goalOf(d), 0) / logged.length : s?.goal?.calories ?? 0
  const waterDays = s?.days.filter((d) => d.water_ml > 0) ?? []
  const workouts = s?.days.reduce((a, d) => a + d.workouts, 0) ?? 0
  const w = s?.weight ?? []
  const delta = w.length > 1 ? w[w.length - 1].kg - w[0].kg : null
  const exercise = s?.exercises.find((e) => e.id === ex) ?? s?.exercises[0]
  const unlocked = achievements.filter((a) => a.unlocked_at).length

  return (
    <>
      {awardsOnly&&onAwardsClose&&!selectedAward&&<AwardsPageBack onBack={onAwardsClose}/>}
      <div className="progress-header"><h1 className="progress-title">{awardsOnly ? 'Награды' : 'Прогресс'}</h1>
        {awardsOnly && onAwardsClose && <button className="link" onClick={onAwardsClose}>Назад</button>}
        {!awardsOnly&&canEdit&&<button className={`progress-wrap-short${wrapSeen?' is-seen':''}`} aria-label={wrapLabel} onClick={()=>openWrap()}><Icon name="sparkles" size={20}/>{!wrapSeen&&<span>{wrapLabel}</span>}</button>}
      </div>
      {wrapOpen && <MonthWrap key={wrapOpen} month={wrapOpen} onClose={() => setWrapOpen(null)} />}
      {!awardsOnly&&canEdit&&<ProgressPicker id="view" label="Раздел" value={view} options={views} open={picker==='view'} onToggle={()=>togglePicker('view')} onClose={closePicker} onChoose={setView}/>}
      {!awardsOnly && view === 'friends' ? <Friends/> : !awardsOnly && view==='league' ? <League/> : !awardsOnly && view === 'month' ? <Month /> : <>
      {!awardsOnly && !canEdit && <p className="sub">Демо-режим: графики появятся, когда откроешь приложение из Telegram и начнёшь вести дневник.</p>}
      {!awardsOnly && <div className="progress-filters">
        <ProgressPicker id="parts" label="Что смотреть" value={reportPart} options={PARTS.filter(([p])=>canEdit||!['sleep','habits'].includes(p))} open={picker==='parts'} onToggle={()=>togglePicker('parts')} onClose={closePicker} onChoose={choosePart}/>
        {canEdit && reportPart !== 'sleep' &&
          <ProgressPicker id="period" label="Период" value={days} options={periodOptions} open={picker==='period'} onToggle={()=>togglePicker('period')} onClose={closePicker} onChoose={n=>{setDays(n);setSelection(null);setError('')}}/>}
      </div>}
      {!awardsOnly && error && <Offline text={error} />}
      {canEdit && part!=='awards'&&part!=='sleep'&&<PeriodCalendar period={days} window={win} stats={full} part={part} selected={selected} onSelect={selectBucket} onRecap={onRecap}/>}
      {canEdit&&!awardsOnly&&view==='me'&&part!=='sleep'&&visibleMonth&&<button className="progress-month-story-entry" type="button" onClick={()=>openWrap(visibleMonth)}><Icon name="sparkles" size={22}/><span>История месяца<small>{new Date(visibleMonth+'-01T12:00:00').toLocaleDateString('ru-RU',{month:'long',year:'numeric'})}</small></span><Chevron/></button>}
      {part === 'food' && found.length > 0 && !observationClosed && <NexInsight title="Замечено" kind="НАБЛЮДЕНИЯ" items={found} closeLabel="Скрыть наблюдения" onClose={closeObservation}/>}

      {canEdit && part === 'sleep' && <SleepProgress days={days}/>}
      {canEdit && part === 'habits' && <HabitProgress days={win.requestDays} range={{start:selected?.start??win.start,end:selected?.end??win.elapsedEnd}}/>}
      {part === 'food' && <>
        {!s && <Skeletons rows={2} tall />}
        {!selected&&s?.plan && <section className="card plan-adherence" aria-label="Рацион">
          <div className="plan-adherence-line"><span className="plan-adherence-title">Текущий рацион</span><Bar value={s.plan.done} goal={s.plan.planned} />
            <b>{s.plan.percent}%</b><span className="sub">{s.plan.done} из {s.plan.planned}</span></div>
          {s.plan.percent < 50 && s.plan.planned >= 6 && <span className="sub">Блюда не подходят? Отметь их 👎 — в следующем рационе их не будет.</span>}
        </section>}
        {s && !logged.length && !waterDays.length && <Empty title="Здесь появится твоё питание по дням"
          text="Три дня с дневником, и здесь появятся средние калории и дни в норме." />}
        {s && (logged.length > 0 || waterDays.length > 0) && <>
          <section className="card progress-overview">
            <div className="card-head"><h2>Итоги <em>периода</em></h2><span className="sub">{periodLabel}</span></div>
            <div className="grid2 progress-summary">
              <section className="card tile-stat">
                <span className="sub">Калории в среднем</span>
                <div className="stat">{logged.length?fmt(avg('kcal')):'—'}<small>ккал</small></div>
                {s.goal && <span className="sub">{goals.size > 1 ? 'норма в среднем' : 'норма'} {fmt(avgGoal)}</span>}
              </section>
              <section className="card tile-stat">
                <span className="sub">Дней в норме</span>
                <div className="stat">{inNorm}<small>из {logged.length}</small></div>
                <span className="sub">±10% от нормы</span>
              </section>
            </div>
            {s.goal && logged.length > 0 && ([['Белки', 'protein', 'var(--protein)'], ['Жиры', 'fat', 'var(--fat)'], ['Углеводы', 'carbs', 'var(--carbs)']] as const).map(([label, k, color]) => (
              <div key={k}>
                <div className="macro-row"><span>{label} в среднем</span><span>{fmt(avg(k))} / {s.goal![k]} г</span></div>
                <Bar value={avg(k)} goal={s.goal![k]} color={color} />
              </div>
            ))}
          </section>
          <section className="card progress-chart">
            <h2>Калории и вода <em>{selected||days===7?'по дням':days===30?'по неделям':'по месяцам'}</em></h2>
            <div className="seg seg-row progress-chart-tabs" role="group" aria-label="Показатель графика">
              <button aria-pressed={chart === 'calories'} onClick={() => setChart('calories')}>Калории</button>
              <button aria-pressed={chart === 'water'} onClick={() => setChart('water')}>Вода</button>
            </div>
            {chart === 'calories' && <BarChart key={`food-${days}-${selected?.start??'all'}`} data={chartRows.map(d=>({date:d.date,label:d.label,value:(hasTargets?d.percent:d.kcal)??0,empty:d.kcal===null}))} color="var(--accent)" goal={hasTargets ? 100 : undefined} unit={hasTargets ? '% нормы' : 'ккал/день'} height={150} />}
            {chart === 'water' && <BarChart key={`water-${days}-${selected?.start??'all'}`} data={chartRows.map(d=>({date:d.date,label:d.label,value:d.water??0,empty:d.water===null}))} color="var(--water)" goal={s.goal?.water_ml} unit="мл/день" height={150} />}
            {chart === 'water' && <p className="sub">В среднем ≈ {fmt((waterDays.reduce((a, d) => a + d.water_ml, 0) / Math.max(1, waterDays.length)) / 1000, 1)} л в день</p>}
          </section>
        </>}
        {!selected&&top}
      </>}

      {part === 'body' && <>
        {!selected&&aboutMe}
        {!s && <Skeletons rows={2} tall />}
        {s && (
          <section className="card progress-weight">
            <div className="card-head"><h2>Вес</h2>
              {delta !== null && <span className={delta <= 0 ? 'sub pos' : 'sub'}>{delta > 0 ? '+' : ''}{fmt(delta, 1)} кг за {periodLabel.toLowerCase()}</span>}</div>
            {w.length
              ? <LineChart key={`body-${days}-${selected?.start??'all'}`} points={w.map((p) => ({ date: p.date, value: p.kg }))} color="var(--accent)" unit="кг" height={170} goal={weightGoal} />
              : <Empty nex="encouraging" title="Пока нет записей веса" text="Запиши вес на главной, и здесь появится график." />}
            {(() => { const f = forecast(w, weightGoal); return f && weightGoal ? <p className="sub forecast">{forecastText(f, weightGoal)}</p> : null })()}
          </section>
        )}
        {!selected&&bodyTop}
        {!selected&&body}
      </>}

      {part === 'training' && s && <>
        {workouts > 0 && <section className="card progress-overview">
          <div className="grid2 progress-summary">
            <section className="card tile-stat">
              <span className="sub">Тренировок</span>
              <div className="stat">{workouts}</div>
              <span className="sub">за {periodLabel.toLowerCase()}</span>
            </section>
            <section className="card tile-stat">
              <span className="sub">Упражнений с весами</span>
              <div className="stat">{s.exercises.length}</div>
              <span className="sub">прогресс ниже</span>
            </section>
          </div>
        </section>}
        {canEdit && !selected && <StrengthLevels />}
        {canEdit && !selected && days===7 && <MuscleWeek />}
        {exercise ? (
          <section className="card">
            <h2>Рабочие <em>веса</em></h2>
            <div className="chips-scroll" role="group" aria-label="Упражнение">
              {s.exercises.map((e) => (
                <button key={e.id} className="chip" aria-pressed={e.id === exercise.id} onClick={() => setEx(e.id)}>{e.name}</button>
              ))}
            </div>
            {exercise.load_mode==='added' && exercise.points.some(p=>p.kg>0) && <p className="sub">На графике дополнительный вес, а не суммарная нагрузка. {exercise.points.at(-1)?.total_kg!=null?`Последняя запись: ${fmt(exercise.points.at(-1)!.total_kg!,1)} кг суммарно × ${exercise.points.at(-1)!.reps} повт.`:'Для суммарной нагрузки нужен замер веса тела в день тренировки.'}</p>}
            {exercise.points.some((p) => p.kg > 0)
              ? <LineChart key={`exercise-${exercise.id}-${days}-${selected?.start??'all'}`} points={exercise.points.map((p) => ({ date: p.date, value: p.kg }))} color="var(--accent)" unit={exercise.load_mode==='added'?'кг доп.':'кг'} height={140} />
              : <p className="sub">Упражнение с собственным весом: лучший подход — {Math.max(...exercise.points.map((p) => p.reps))} повт.</p>}
          </section>
        ) : <Empty nex="workout-done" title="Пока нет тренировок за период" text="После первой тренировки здесь появятся рабочие веса и нагрузка на мышцы." />}
      </>}

      {part === 'awards' && (
        <section className="card">
          <div className="card-head"><h2>Достижения</h2><span className="sub">{unlocked} из {achievements.length}</span></div>
          <p className="sub">Заморозок серии: {freezes} из 2 — даются за каждые 7 дней подряд и спасают серию, если день пропущен.</p>
          <div className={canEdit ? 'badges' : 'badges badges-preview'}>
            {achievements.map((a) => (
              <button type="button" key={a.code} onClick={() => setSelectedAward(a)} aria-label={`Открыть достижение: ${a.title}`} className={a.unlocked_at ? 'badge-item on' : 'badge-item'} title={a.hint}>
                <span data-stage={a.stage} className="badge-icon" aria-hidden="true"><AchievementBadge code={a.code} fallback={a.icon} /></span>
                <b>{a.title}</b>
                {a.stage !== undefined && <span className="sub">Ступень {a.stage} / 5</span>}
                {a.unlocked_at
                  ? <span className="sub">{new Date(a.unlocked_at).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })}</span>
                  : <>
                    <span className="sub">{a.hint}</span>
                    {a.target > 1 && <Bar value={a.progress} goal={a.target} />}
                  </>}
              </button>
            ))}
          </div>
        </section>
      )}
      </>}
      {selectedAward && <AchievementUnlocked {...selectedAward} more={0} viewing hint={selectedAward.stage !== undefined ? `${selectedAward.hint}. Ступень ${selectedAward.stage} из 5. ${selectedAward.stage === 5 ? "Все ступени получены." : `Прогресс ${selectedAward.progress} из ${selectedAward.target}, +${selectedAward.stage_xp} XP за ступень.`}` : selectedAward.unlocked_at ? selectedAward.hint : `Пока не получено. ${selectedAward.hint}`} extra={canEdit && onShowcase && <div className="award-actions">
        <button className="btn" disabled={!selectedAward.unlocked_at || saving || (!featured.includes(selectedAward.code) && featured.length >= 3)}
          onClick={() => saveDisplay(featured.includes(selectedAward.code) ? featured.filter(c => c !== selectedAward.code) : [...featured, selectedAward.code], pinned)}>
          {featured.includes(selectedAward.code) ? 'Убрать с профиля' : 'На профиль'}
        </button>
        <button className="btn btn-ghost" disabled={!selectedAward.unlocked_at || saving}
          onClick={() => saveDisplay(featured, pinned === selectedAward.code ? null : selectedAward.code)}>
          {pinned === selectedAward.code ? 'Убрать у имени' : 'Закрепить с именем'}
        </button>
        <span role="status">{!selectedAward.unlocked_at ? 'Получи награду, чтобы закрепить её в профиле.' : featured.length === 3 && !featured.includes(selectedAward.code) ? 'Витрина заполнена. Сними один из трёх значков.' : `На витрине: ${featured.length} из 3`}</span>
        {selectedAward.unlocked_at && onTitle && <button className="btn btn-ghost" disabled={saving} onClick={async () => {
          setSaving(true); setSaveError('')
          try { await onTitle(selectedAward.title_selected ? null : selectedAward.code); setSelectedAward({ ...selectedAward, title_selected: !selectedAward.title_selected }) }
          catch { setSaveError('Не удалось сохранить. Попробуй ещё раз.') }
          finally { setSaving(false) }
        }}>{selectedAward.title_selected ? 'Убрать титул' : 'Выбрать титул'}</button>}
        {saveError && <span role="alert">{saveError}</span>}
      </div>} actionLabel="Закрыть" onClose={() => setSelectedAward(null)} />}
    </>
  )
}
