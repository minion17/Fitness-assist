import SpeechOutline from './SpeechOutline'
import { plural } from './plural'
// Daily overview with compact food and workout summaries.
import Checkin from './Checkin'
import { Mascot } from './Mascot'
import { NexSpot, NexInsight } from './NexNote'
import { dayMascotEmotion, isNightHour } from './mascotSkins'
import Fasting from './Fasting'
import { DayPlan, type PlanPart } from './DayPlan'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { Targets } from './profile'
import { Sheet, Chevron } from './ui'
import { useCountUp } from './motion'
import { Moment, useMoment } from './Moment'
import { StreakSheet, type StreakDayState } from './StreakSheet'
import { nextDay, type FoodDay, type Program, type WorkoutLog } from './types'
import { Icon, type IconName } from './icons'
import { haptic } from './haptics'
import { tgUser } from './telegram'
import { SupplementTodayPage } from './SupplementToday'
import type { Habit } from './Habits'
import { isSupplementHabitTitle, useHealthPreview } from './healthPreviewState'

export type Water = { ml: number; goal_ml: number }
export type WeekDay = { date: string; kcal: number; water_ml: number; workouts: number; goal?: number; streak_state?: StreakDayState } // goal: that day's norm
export type FoodIntent = 'photo' | 'text' | 'search'

const fmt = (n: number) => Math.round(n).toLocaleString('ru-RU')
const liters = (ml: number) => (ml / 1000).toLocaleString('ru-RU', { maximumFractionDigits: 2 })

const PORTIONS = [150, 250, 330, 500]

/** A glass that fills up to the day's goal, with a slow wave on top. */
function Glass({ frac }: { frac: number }) {
  const level = useCountUp(Math.max(0, Math.min(1, frac)))
  const top = 6 + (1 - level) * 54  // water surface: y=60 empty .. y=6 full
  return (
    <svg className="glass" width="46" height="64" viewBox="0 0 46 64" aria-hidden="true">
      <defs><clipPath id="glass-in"><path d="M5 4h36l-4 54a4 4 0 0 1-4 4H13a4 4 0 0 1-4-4z" /></clipPath></defs>
      <g clipPath="url(#glass-in)">
        <rect x="0" y="0" width="46" height="64" fill="var(--water-soft)" />
        {level > 0.01 && (
          <g style={{ transform: `translateY(${top}px)` }} className="glass-water">
            <path className="glass-wave" d="M-46 3 q5.75 -4 11.5 0 t11.5 0 t11.5 0 t11.5 0 t11.5 0 t11.5 0 t11.5 0 t11.5 0 V70 H-46z" fill="var(--water)" />
          </g>
        )}
      </g>
      <path d="M5 4h36l-4 54a4 4 0 0 1-4 4H13a4 4 0 0 1-4-4z" fill="none" stroke="color-mix(in srgb, var(--water) 55%, transparent)" strokeWidth="2" />
    </svg>
  )
}

const PORTION_KEY = 'setly-water-portion' // the quick button pours what the user picked last (a 330 ml can, a 500 ml bottle)
const savedPortion = () => { try { const n = Number(localStorage.getItem(PORTION_KEY)); return n >= 50 && n <= 1000 ? n : 250 } catch { return 250 } }

function WaterCard({ water, canEdit, onWater, onPortion }: { water: Water; canEdit: boolean; onWater: (delta: number) => void; onPortion: (ml: number) => void }) {
  const [remove, setRemove] = useState(false) // "Убрать": the same chips subtract (any amount, not only the last glass)
  const [custom, setCustom] = useState<string | null>(null)
  const ml = Number(custom)
  const sign = remove ? -1 : 1
  const customOk = Number.isInteger(ml) && ml >= 10 && ml <= (remove ? Math.min(1000, water.ml) : 1000)
  const change = (n: number) => {
    onWater(sign * Math.min(n, remove ? water.ml : n))
    if (!remove) onPortion(n)
    setCustom(null)
    if (remove) setRemove(false) // a correction is usually one tap; back to adding
  }

  return (
    <section className={`card water${remove ? ' water-removing' : ''}`}>
      <div className="water-row">
        <Glass frac={water.goal_ml > 0 ? water.ml / water.goal_ml : 0} />
        <div className="row-main water-text">
          <span className="sub">Вода</span>
          <span className="water-amount">{liters(water.ml)} <span className="muted">/ {liters(water.goal_ml)} л</span></span>
          <span className="sub">{water.ml >= water.goal_ml ? 'Норма выполнена' : `ещё ${liters(water.goal_ml - water.ml)} л`}</span>
        </div>
        {water.ml <= 0 && <NexSpot emotion="water" size={76} />}
        {canEdit && water.ml > 0 && (
          <div className="water-mode" role="group" aria-label="Режим">
            <button aria-pressed={!remove} aria-label="Режим: добавлять" onClick={() => { setRemove(false); setCustom(null) }}>+</button>
            <button aria-pressed={remove} aria-label="Режим: убирать" onClick={() => { setRemove(true); setCustom(null) }}>−</button>
          </div>
        )}
      </div>
      {canEdit && (custom === null ? (
        <div className="water-chips">
          {PORTIONS.map((n) => (
            <button key={n} aria-label={`${remove ? 'Убрать' : 'Добавить'} ${n} мл`} disabled={remove && water.ml <= 0} onClick={() => change(n)}>
              {remove ? '−' : '+'}{n}
            </button>
          ))}
          <button aria-label={remove ? 'Убрать свой объём' : 'Свой объём'} onClick={() => setCustom('')}>Своё</button>
        </div>
      ) : (
        <div className="water-chips">
          <div className="input-wrap water-input">
            <input autoFocus inputMode="numeric" aria-label={remove ? 'Убрать, мл' : 'Объём, мл'} placeholder="мл" value={custom}
              onChange={(e) => setCustom(e.target.value.replace(/\D/g, '').slice(0, 4))}
              onKeyDown={(e) => { if (e.key === 'Enter' && customOk) change(ml) }} />
            <i>мл</i>
          </div>
          <button disabled={!customOk} onClick={() => change(ml)}>{remove ? 'Убрать' : 'Добавить'}</button>
          <button className="water-cancel" onClick={() => setCustom(null)}>Отмена</button>
        </div>
      ))}
    </section>
  )
}

function UsualCard({ meal, title, kcal, run }: { meal: string; title: string; kcal: number; run: () => void }) {
  const [busy, setBusy] = useState(false)
  return (
    <button className="home-row usual-card" disabled={busy} aria-busy={busy} onClick={() => { setBusy(true); run() }}>
      <span className="usual-icon" aria-hidden="true"><Icon name="repeat" /></span>
      <span className="step-text"><b>{meal} как обычно</b><span className="sub">{title} · {fmt(kcal)} ккал</span></span>
      {busy ? <span className="sub" aria-hidden="true">…</span> : <Chevron dir="right"/>}
    </button>
  )
}

function DayPanel({ open, children }: { open: boolean; children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null)
  const [mounted, setMounted] = useState(open)
  if (open && !mounted) setMounted(true)

  // Keep the controls in place while closing, then reset their local editing state.
  useLayoutEffect(() => {
    if (open || !mounted) return
    const transitions = panel.current?.getAnimations?.()
    if (!transitions?.length) {
      setMounted(false)
      return
    }
    let cancelled = false
    Promise.allSettled(transitions.map(t => t.finished)).then(() => {
      if (!cancelled) setMounted(false)
    })
    return () => { cancelled = true }
  }, [open, mounted])

  return <div ref={panel} className="day-panel" inert={!open} aria-hidden={!open}>
    <div>{mounted && children}</div>
  </div>
}

function DayMenuRow({ label, icon, value, ratio, onClick, children, water = false, over = false, expanded }: {
  label: string; icon: IconName; value: ReactNode; ratio?: number; onClick: () => void; children?: ReactNode; water?: boolean; over?: boolean; expanded?: boolean
}) {
  return <div className={`day-menu-row${water ? ' is-water' : ''}${over ? ' is-over' : ratio !== undefined && ratio >= 1 ? ' is-complete' : ''}`}>
    <button className="day-menu-action" aria-label={`${label}: подробнее`} aria-expanded={expanded} onClick={onClick}>
      <span className="day-menu-icon"><Icon name={icon} size={21} /></span>
      <span className="day-menu-content"><span className="day-menu-label">{label}</span><span className="day-menu-value">{value}</span>
        {ratio !== undefined && <span className="day-menu-track" aria-hidden="true"><i style={{ width: `${Math.max(0, Math.min(1, ratio)) * 100}%` }} /></span>}
      </span>
      <Chevron dir={expanded ? 'down' : 'right'} />
    </button>
    {children}
  </div>
}

const STREAK_STATUS: Record<StreakDayState, string> = {
  on: 'День засчитан', frozen: 'Серия сохранена заморозкой', off: 'День пропущен',
  today: 'Сегодня ещё не засчитан', none: 'До начала серии',
}

function HomeStreakWeek({ days, onOpen }: { days: WeekDay[]; onOpen: () => void }) {
  // The backend owns the activity rule; never turn unconfirmed/missing history into a missed day.
  if (days.length !== 7 || days.some(d => !d.streak_state)) return null
  const credited = days.filter(d => d.streak_state === 'on' || d.streak_state === 'frozen').length
  return <button type="button" className="home-streak-week" onClick={onOpen} aria-haspopup="dialog"
    aria-label={`Ударные дни за последние 7 дней: ${credited} из 7 засчитано. Открыть статистику. ${days.map(d=>`${d.date}: ${STREAK_STATUS[d.streak_state!]}`).join('; ')}`}>
    <span className="home-streak-week-head"><span>Последние <em>7 дней</em></span><span className="home-streak-week-summary"><b>{credited} из 7</b><Chevron dir="right"/></span></span>
    <span className="home-streak-week-grid">
      {days.map((day,i)=>{
        const date = new Date(`${day.date}T12:00:00`)
        const state = day.streak_state!
        const weekday = date.toLocaleDateString('ru-RU',{weekday:'short'})
        const current = i === days.length-1
        return <span key={day.date} data-state={state} className="home-streak-week-cell" aria-current={current?'date':undefined}
          title={`${date.toLocaleDateString('ru-RU',{day:'numeric',month:'long'})}: ${STREAK_STATUS[state]}`}>
          <span className="home-streak-week-day">{weekday.charAt(0).toUpperCase()+weekday.slice(1)}</span>
          <span className="home-streak-week-mark">{state==='on'||state==='today'?<Icon name="flame" size={18}/>:state==='frozen'?<span className="home-streak-ice">❄︎</span>:<i/>}</span>
        </span>
      })}
    </span>
  </button>
}

export default function Home(props: {
  name: string
  level: number
  loading?: boolean // first open, nothing kept yet: placeholders instead of zeros
  boostUntil?: string | null
  streak: number
  weekDays?: WeekDay[]
  targets?: Targets
  day: FoodDay
  program?: Program
  trainingDays?: number[] | null // from the questionnaire: other days are rest days
  yesterday?: { kcal: number } | null // for the line under the greeting
  logs: WorkoutLog[]
  water: Water
  aiEnabled: boolean
  canEdit: boolean
  onFood: (intent: FoodIntent) => void
  onNutrition: () => void
  onWorkouts: () => void
  onWater: (delta: number) => void
  tTip?: string | null
  intro?: React.ReactNode
  quests?: React.ReactNode
  onHabits?: () => void
  habitsDone?: [number, number] // done, total: they count in the day's ring
  habits?: Habit[] // allows local-only derived habit to replace a legacy manual duplicate
  weight?: React.ReactNode // quick weigh-in, below the day's main cards
  repeat?: { title: string; kcal: number; run: () => void } | null
  usual?: { meal: string; title: string; kcal: number; run: () => void } | null // "Как обычно": the usual meal in one tap
}) {
  const { targets, day, water } = props

  const [waterOpen, setWaterOpen] = useState(false) // the glass with +/- and portions, under the day card
  const [arranging, setArranging] = useState(false)
  const [planOpen, setPlanOpen] = useState(false)
  const [portion, setPortion] = useState(savedPortion)
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const longPressed = useRef(false)
  const choosePortion = (ml: number) => { setPortion(ml); try { localStorage.setItem(PORTION_KEY, String(ml)) } catch { /* private mode */ } }
  const goal = targets?.calories ?? 2000
  const foodRatio = goal > 0 ? Math.max(0, day.totals.kcal / goal) : 0
  const foodProgress = foodRatio < 0.9 ? foodRatio : foodRatio <= 1.1 ? 1 : Math.max(0, 2.1 - foodRatio)
  const waterProgress = water.goal_ml > 0 ? Math.min(1, Math.max(0, water.ml / water.goal_ml)) : 0
  // the day's ring: food (in the norm = full; over it costs), water, habits (if any), a workout done today (rest days don't cost)
  const [realHabitsDone, realHabitsTotal] = props.habitsDone ?? [0, 0]
  const supplementDevId = props.canEdit ? tgUser?.id : undefined
  const supplement = useHealthPreview(supplementDevId)
  const [supplementOpen, setSupplementOpen] = useState(false)
  useEffect(()=>{if(supplement.ready&&!supplement.total)setSupplementOpen(false)},[supplement.ready,supplement.total])
  const displayedHabits = supplement.total > 0 && props.habits ? props.habits.filter(h=>!isSupplementHabitTitle(h.title)) : null
  const hDone = (displayedHabits?displayedHabits.filter(h=>h.done).length:realHabitsDone) + (supplement.habitDone ? 1 : 0)
  const hTotal = (displayedHabits?displayedHabits.length:realHabitsTotal) + (supplement.total > 0 ? 1 : 0)
  const [todayIso] = useState(() => new Date().toLocaleDateString('sv-SE'))
  const trained = props.logs.some((l) => l.completed_at && new Date(l.completed_at).toLocaleDateString('sv-SE') === todayIso)
  const parts = [
    { label: 'Питание', value: foodProgress },
    { label: 'Вода', value: waterProgress },
    ...(hTotal ? [{ label: 'Привычки', value: hDone / hTotal }] : []),
    ...(trained ? [{ label: 'Тренировка', value: 1 }] : []),
  ]
  const progress = Math.round((parts.reduce((n, p) => n + p.value, 0) / parts.length) * 100)
  const [streakOpen, setStreakOpen] = useState(() => new URLSearchParams(window.location.search).get('open') === 'streak') // the bot's «Моя серия»
  // The demo habit participates in the screen's preview ring only. Do not write
  // local milestone state or trigger a real celebration because of mock health records.
  const realParts = parts.filter(p=>p.label!=='Привычки').concat(realHabitsTotal?[{label:'Привычки',value:realHabitsDone/realHabitsTotal}]:[])
  const realProgress = Math.round(realParts.reduce((n,p)=>n+p.value,0)/realParts.length*100)
  const [moment, closeMoment] = useMoment(realProgress, props.streak, !!props.loading, todayIso)
  const shownProgress = Math.round(useCountUp(props.loading ? 0 : progress))
  const shownKcal = useCountUp(day.totals.kcal)
  const shownWater = useCountUp(water.ml)
  const next = props.program && props.program.cycle?.next_day_id !== null ? nextDay(props.program, props.logs) : undefined
  const schedule = props.program?.schedule
  const missedAssignment=schedule?.assignment?.status==='missed'
  const planTrained=schedule?.assignment?.performed_today??trained
  const scheduledToday = schedule ? schedule.next_date === new Date().toLocaleDateString("sv-SE") : (props.trainingDays ?? []).includes((new Date().getDay()+6)%7)
  const [hour, setHour] = useState(() => new Date().getHours())
  // Keep the night presentation correct even when the mini app stays open or wakes from the background.
  useEffect(() => {
    const update = () => setHour(new Date().getHours())
    const timer = window.setInterval(update, 15000)
    window.addEventListener('focus',update)
    document.addEventListener('visibilitychange',update)
    return () => { window.clearInterval(timer); window.removeEventListener('focus',update); document.removeEventListener('visibilitychange',update) }
  }, [])
  const night = isNightHour(hour)
  const [weekday] = useState(() => (new Date().getDay() + 6) % 7) // 0 = Mon, as in the questionnaire
  const days = props.trainingDays ?? []
  const restDay = !!next && (schedule ? !scheduledToday : days.length > 0 && !days.includes(weekday)) && !trained
  const mascotEmotion = dayMascotEmotion({ progress, hour, trained, restDay, loading: props.loading || !props.canEdit })
  const protein = targets?.protein ? Math.round(targets.protein - day.totals.protein_g) : 0
  const plan: PlanPart[] = [
    { label: 'Питание', pct: Math.round(foodProgress * 100), text: `${fmt(day.totals.kcal)} из ${fmt(goal)} ккал`, over: foodRatio > 1.1,
      hint: foodRatio < 0.9 ? `Ещё ${fmt(Math.ceil(goal * 0.9 - day.totals.kcal))} ккал до зоны нормы.${protein > 0 ? ` Белка не хватает ${fmt(protein)} г: подойдут творог, яйца, курица.` : ''}`
        : foodRatio > 1.1 ? `Перебор на ${fmt(Math.round(day.totals.kcal - goal * 1.1))} ккал. Завтра вернёмся в свой ритм.` : 'Калории в норме.' },
    { label: 'Вода', pct: Math.round(waterProgress * 100), text: `${liters(water.ml)} из ${liters(water.goal_ml)} л`,
      hint: waterProgress < 1 ? `Ещё ${liters(Math.ceil((water.goal_ml - water.ml) / 50) * 50)} л, это около ${Math.ceil((water.goal_ml - water.ml) / portion)} порц. по ${portion} мл.` : 'Норма воды выполнена.' },
    ...(hTotal ? [{ label: 'Привычки', pct: Math.round((hDone / hTotal) * 100), text: `${hDone} из ${hTotal}`, hint: hDone < hTotal ? (supplement.total>0&&!supplement.habitDone ? 'БАДы отмечай по приёмам на главной. Остальные привычки — в разделе «Мои привычки».' : 'Отметь выполненные в разделе «Мои привычки».') : 'Все привычки на сегодня отмечены.' }] : []),
    { label: 'Тренировка', pct: planTrained ? 100 : null, text: missedAssignment ? 'пропущена дата' : planTrained ? 'выполнена' : trained ? 'занятие записано, назначение открыто' : restDay ? 'день отдыха' : next ? next.day_name : 'не выбрана',
      hint: missedAssignment ? 'Незавершённое назначение осталось в плане. Продолжи его или перенеси дату в тренировках.' : planTrained ? 'Засчитана в процент дня.' : trained ? 'Фактическая активность записана; плановое назначение остаётся открытым.' : restDay ? 'Сегодня отдых, процент он не снижает.' : 'Появится в расчёте, когда закончишь тренировку.' },
  ]
  const openStreak = () => setStreakOpen(true)
  if(supplementOpen&&supplementDevId!==undefined)return <SupplementTodayPage devId={supplementDevId} onBack={()=>setSupplementOpen(false)}/>

  return (
    <>
      {planOpen && <DayPlan total={progress} parts={plan} onClose={() => setPlanOpen(false)} />}
      {streakOpen && <StreakSheet onClose={() => setStreakOpen(false)} />}
      {moment && <Moment moment={moment} onClose={closeMoment} />}
      {props.intro}

      {/* The ambassador and daily progress sit above the permanent daily menu. */}
      <section className={!props.loading && progress >= 100 ? 'card day-card day-card-mascot closed' : 'card day-card day-card-mascot'} aria-busy={props.loading}>
        <header className="home-head">
          <h1 className="home-title">
            <button type="button" className={night ? "home-streak is-night" : "home-streak"} title="Серия дней: подробнее" onClick={openStreak} aria-haspopup="dialog" disabled={props.loading}>
              <SpeechOutline tail="bottom" />
              {props.loading ? <span className="skeleton skeleton-num" /> : <>
                <span>{night ? <>{hour >= 23 ? 'Завтра' : 'Утром'} продолжим <em>ударную серию</em></> : props.streak > 0 ? <>Уже <em>{props.streak} {plural(props.streak, 'день', 'дня', 'дней')}</em> <span className="streak-mode">в ударном режиме</span></> : <>Начни <em>ударную серию</em></>}</span>
                <Icon name={night ? "moon" : "flame"} size={28} />
              </>}
            </button>
          </h1>
          <div className="home-chips">
            {props.canEdit && <button className="home-arrange" aria-label="Дополнительные действия" title="Дополнительные действия" onClick={() => setArranging(true)}><Icon name="settings" size={21} /></button>}
            {props.boostUntil && ( // the server sends it only while the boost lasts
              <span className="pill pill-boost" title={`Бустер за победу в дуэли: ×1,5 XP до ${new Date(props.boostUntil).toLocaleString('ru-RU', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}`}>
                ×1,5 XP<span className="sr-only">: бустер за победу в дуэли</span>
              </span>
            )}
          </div>
        </header>
        <Mascot progress={progress} emotion={mascotEmotion} action={{ label: 'Некс: открыть ударный режим', onClick: openStreak }} />
        <button className="daily-progress-ring" aria-haspopup="dialog" disabled={props.loading} aria-label={props.loading ? 'Загрузка' : `Прогресс дня: ${progress}%. Что осталось до 100%`} onClick={() => { haptic('light'); setPlanOpen(true) }}>
          <svg viewBox="0 0 200 200" aria-hidden="true"><circle className="daily-ring-track" cx="100" cy="100" r="86" />{!props.loading && shownProgress > 0 && <circle className={foodRatio > 1.1 ? 'daily-ring-value over' : 'daily-ring-value'} cx="100" cy="100" r="86" pathLength="100" strokeDasharray={`${shownProgress} 100`} />}</svg>
          <div className="daily-progress-center">{props.loading ? <span className="skeleton skeleton-num" /> : <><strong>{shownProgress}%</strong><span className="sub day-why-hint">плана дня</span></>}</div>
        </button>
        {!props.loading && <HomeStreakWeek days={props.weekDays ?? []} onOpen={openStreak}/>}
      </section>

      <section className="card day-menu" aria-label="Прогресс дня" aria-busy={props.loading}>
        <div className="day-menu-head"><h2>Прогресс <em>дня</em></h2></div>
        <DayMenuRow label="Питание" icon="utensils" value={props.loading ? '…' : <><b>{fmt(shownKcal)}</b> / {fmt(goal)} ккал</>} ratio={props.loading ? 0 : foodRatio} over={!props.loading && foodRatio > 1.1} onClick={props.onNutrition}>
          {props.canEdit && <button className="day-menu-quick-add day-menu-food-add" aria-label="Добавить продукты" onClick={() => props.onFood('search')}><span aria-hidden="true">+</span></button>}
        </DayMenuRow>
        <DayMenuRow label="Вода" icon="drop" water expanded={waterOpen} value={props.loading ? '…' : <><b>{liters(Math.round(shownWater / 10) * 10)}</b> / {liters(water.goal_ml)} л</>} ratio={props.loading ? 0 : waterProgress} onClick={() => setWaterOpen(v => !v)}>
          {props.canEdit && <button className="day-menu-quick-add" aria-label={`Добавить воды, ${portion} мл`} title="Зажми, чтобы выбрать порцию"
            onPointerDown={() => { longPressed.current = false; pressTimer.current = setTimeout(() => { longPressed.current = true; haptic('light'); setWaterOpen(true) }, 450) }}
            onPointerUp={() => { if (pressTimer.current) clearTimeout(pressTimer.current) }} onPointerLeave={() => { if (pressTimer.current) clearTimeout(pressTimer.current) }} onPointerCancel={() => { if (pressTimer.current) clearTimeout(pressTimer.current) }}
            onContextMenu={e => e.preventDefault()} onClick={() => { if (!longPressed.current) props.onWater(portion) }}>+{portion}</button>}
        </DayMenuRow>
        <DayPanel open={waterOpen}><WaterCard water={water} canEdit={props.canEdit} onWater={props.onWater} onPortion={choosePortion} /></DayPanel>
        <DayMenuRow label="Тренировки" icon="dumbbell" value={props.loading ? '…' : missedAssignment ? 'Пропущена дата' : planTrained ? 'Выполнено' : trained ? 'Назначение открыто' : restDay ? 'День отдыха' : next ? next.day_name : 'Выбрать программу'} onClick={props.onWorkouts} />
        {supplement.total > 0 && <DayMenuRow label="БАДы" icon="heart" value={<b>{supplement.done} / {supplement.total}</b>} ratio={supplement.done / supplement.total} onClick={()=>setSupplementOpen(true)} />}
        {props.onHabits && <DayMenuRow label="Привычки" icon="check" value={hTotal ? <b>{hDone} / {hTotal}</b> : 'Добавить'} ratio={hTotal ? hDone / hTotal : undefined} onClick={props.onHabits} />}
      </section>

      {props.canEdit && !props.loading && <Checkin />}
      {props.canEdit && !props.loading && props.tTip && <TestosteroneTip text={props.tTip} />}
      {props.canEdit && !props.loading && <Fasting home refresh={day.totals.kcal} />}
      {arranging && <Sheet smooth className="home-actions-sheet" title="Дополнительные действия" heading={<>Дополнительные <em>действия</em></>} onClose={() => setArranging(false)}>
        <div className="home-extra-actions">
          {props.onHabits && <button className="home-row" onClick={props.onHabits}>
            <span className="home-row-icon"><Icon name="check" /></span>
            <span className="step-text"><b>Мои привычки</b>
              <span className="sub">{hTotal ? `Сегодня выполнено ${hDone} из ${hTotal}` : 'Выбрать привычки'}</span>
            </span><Chevron dir="right" />
          </button>}
          {props.quests}{props.weight}
          {props.usual && <UsualCard {...props.usual} />}
          {props.repeat && <button className="btn btn-ghost" onClick={props.repeat.run}>↻ {props.repeat.title.toLowerCase()} · {fmt(props.repeat.kcal)} ккал</button>}
        </div>
      </Sheet>}

    </>
  )
}

/** The weight fact (men: testosterone, women: hormonal balance, cycle, bones) once a week: closed, it comes back next week (and changes with the weight). */
function TestosteroneTip({ text }: { text: string }) {
  const week = `t-tip:${Math.floor(Date.now() / 604_800_000)}`
  const [hidden, setHidden] = useState(() => { try { return localStorage.getItem(week) === '1' } catch { return false } })
  if (hidden) return null
  return (
    <NexInsight title="Полезно знать" kind="ЗАМЕТКА" items={[text]} regionLabel="Совет"
      onClose={() => { try { localStorage.setItem(week, '1') } catch { /* private mode */ } setHidden(true) }}/>
  )
}
