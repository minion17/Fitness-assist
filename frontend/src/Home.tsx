import SpeechOutline from './SpeechOutline'
// Daily overview with compact food and workout summaries.
import Checkin from './Checkin'
import { Mascot } from './Mascot'
import { dayMascotEmotion } from './mascotSkins'
import Fasting from './Fasting'
import Faq from './Faq'
import { DayPlan, type PlanPart } from './DayPlan'
import { useRef, useState, type ReactNode } from 'react'
import type { Targets } from './profile'
import { Sheet, Chevron } from './ui'
import { useCountUp } from './motion'
import { Moment, useMoment } from './Moment'
import { StreakSheet } from './StreakSheet'
import { nextDay, type FoodDay, type Program, type WorkoutLog } from './types'
import { Icon, type IconName } from './icons'
import { haptic } from './haptics'
import { hello, insight } from './greeting'

export type Water = { ml: number; goal_ml: number }
export type WeekDay = { date: string; kcal: number; water_ml: number; workouts: number; goal?: number } // goal: that day's norm
export type FoodIntent = 'photo' | 'text' | 'search'

const fmt = (n: number) => Math.round(n).toLocaleString('ru-RU')
const liters = (ml: number) => (ml / 1000).toLocaleString('ru-RU', { maximumFractionDigits: 2 })

function posterReply(text: string) {
  const split = text.match(/^(.+?[.!?…])\s+(.+)$/)
  if (split) return <><strong>{split[1]}</strong>{' '}<em>{split[2]}</em></>
  const words = text.split(' ')
  if (words.length < 4) return <strong>{text}</strong>
  return <>{words.slice(0, -2).join(' ')}{' '}<em>{words.slice(-2).join(' ')}</em></>
}

const MASCOT_LINES = [
  { below: 10, text: 'Начнём с малого. Я рядом.' },
  { below: 20, text: 'Первый шаг уже сделан. Продолжим?' },
  { below: 50, text: 'Хороший старт! Двигаемся дальше.' },
  { below: 80, text: 'Половина позади. Отличный темп!' },
  { below: 90, text: 'Почти у цели. Ещё немного!' },
  { below: 100, text: 'Финиш рядом. Ты здорово идёшь!' },
  { below: Infinity, text: 'Молодец! План дня выполнен.' },
]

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
    <button className="card usual-card" disabled={busy} onClick={() => { setBusy(true); run() }}>
      <span className="usual-icon" aria-hidden="true"><Icon name="repeat" /></span>
      <span className="step-text"><b>{meal} как обычно</b><span className="sub">{title} · {fmt(kcal)} ккал</span></span>
      <span className="usual-go">{busy ? '…' : 'Записать'}</span>
    </button>
  )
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

export default function Home(props: {
  name: string
  level: number
  loading?: boolean // first open, nothing kept yet: placeholders instead of zeros
  boostUntil?: string | null
  streak: number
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
  habits?: React.ReactNode
  habitsDone?: [number, number] // done, total: they count in the day's ring
  weight?: React.ReactNode // quick weigh-in, below the day's main cards
  repeat?: { title: string; kcal: number; run: () => void } | null
  usual?: { meal: string; title: string; kcal: number; run: () => void } | null // "Как обычно": the usual meal in one tap
}) {
  const { targets, day, water } = props
  const [mascotPulse, setMascotPulse] = useState(0)
  const [why, setWhy] = useState(false) // the ring tapped: Nex says what is left to 100%
  const [waterOpen, setWaterOpen] = useState(false) // the glass with +/- and portions, under the day card
  const [arranging, setArranging] = useState(false)
  const [planOpen, setPlanOpen] = useState(false) // «Подробнее» in the mascot's line: what the day's percent is made of
  const [habitsOpen, setHabitsOpen] = useState(false)
  const [portion, setPortion] = useState(savedPortion)
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const longPressed = useRef(false)
  const choosePortion = (ml: number) => { setPortion(ml); try { localStorage.setItem(PORTION_KEY, String(ml)) } catch { /* private mode */ } }
  const [today] = useState(() => {
    const s = new Date().toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' })
    return s[0].toUpperCase() + s.slice(1)
  })
  const goal = targets?.calories ?? 2000
  const foodRatio = goal > 0 ? Math.max(0, day.totals.kcal / goal) : 0
  const foodProgress = foodRatio < 0.9 ? foodRatio : foodRatio <= 1.1 ? 1 : Math.max(0, 2.1 - foodRatio)
  const waterProgress = water.goal_ml > 0 ? Math.min(1, Math.max(0, water.ml / water.goal_ml)) : 0
  // the day's ring: food (in the norm = full; over it costs), water, habits (if any), a workout done today (rest days don't cost)
  const [hDone, hTotal] = props.habitsDone ?? [0, 0]
  const [todayIso] = useState(() => new Date().toLocaleDateString('sv-SE'))
  const trained = props.logs.some((l) => l.completed_at && new Date(l.completed_at).toLocaleDateString('sv-SE') === todayIso)
  const parts = [
    { label: 'Питание', value: foodProgress },
    { label: 'Вода', value: waterProgress },
    ...(hTotal ? [{ label: 'Привычки', value: hDone / hTotal }] : []),
    ...(trained ? [{ label: 'Тренировка', value: 1 }] : []),
  ]
  const progress = Math.round((parts.reduce((n, p) => n + p.value, 0) / parts.length) * 100)
  const [streakOpen, setStreakOpen] = useState(false)
  const [moment, closeMoment] = useMoment(progress, props.streak, !!props.loading, todayIso)
  const shownProgress = Math.round(useCountUp(props.loading ? 0 : progress))
  const shownKcal = useCountUp(day.totals.kcal)
  const shownWater = useCountUp(water.ml)
  const next = props.program && props.program.cycle?.next_day_id !== null ? nextDay(props.program, props.logs) : undefined
  const schedule = props.program?.schedule
  const scheduledToday = schedule ? schedule.next_date === new Date().toLocaleDateString("sv-SE") : (props.trainingDays ?? []).includes((new Date().getDay()+6)%7)
  const [hour] = useState(() => new Date().getHours())
  const weekStart = (() => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime() })()
  const line = insight({
    hour, streak: props.streak, kcalToday: day.totals.kcal, goal: props.targets?.calories,
    workoutsThisWeek: props.logs.filter((l) => l.completed_at && Date.parse(l.started_at) >= weekStart).length,
    yesterday: props.yesterday, trainingDay: props.program?.cycle?.next_day_id === null ? false : scheduledToday,
  })
  const [weekday] = useState(() => (new Date().getDay() + 6) % 7) // 0 = Mon, as in the questionnaire
  const days = props.trainingDays ?? []
  const restDay = !!next && (schedule ? !scheduledToday : days.length > 0 && !days.includes(weekday)) && !trained
  const mascotEmotion = dayMascotEmotion({ progress, hour, trained, restDay, loading: props.loading || !props.canEdit })
  const left = [
    foodRatio < 0.9 ? `ещё ${fmt(Math.ceil(goal * 0.9 - day.totals.kcal))} ккал` : foodRatio > 1.1 ? `перебор ${fmt(Math.round(day.totals.kcal - goal * 1.1))} ккал` : '',
    waterProgress < 1 ? `ещё ${liters(Math.ceil((water.goal_ml - water.ml) / 50) * 50)} л воды` : '',
    hTotal && hDone < hTotal ? `${hTotal - hDone} ${hTotal - hDone === 1 ? 'привычка' : hTotal - hDone < 5 ? 'привычки' : 'привычек'}` : '',
  ].filter(Boolean)
  const whyLine = progress >= 100 || !left.length ? 'Всё по плану — день закрыт!' : `До 100%: ${left.join(', ')}.`
  const protein = targets?.protein ? Math.round(targets.protein - day.totals.protein_g) : 0
  const plan: PlanPart[] = [
    { label: 'Питание', pct: Math.round(foodProgress * 100), text: `${fmt(day.totals.kcal)} из ${fmt(goal)} ккал`, over: foodRatio > 1.1,
      hint: foodRatio < 0.9 ? `Ещё ${fmt(Math.ceil(goal * 0.9 - day.totals.kcal))} ккал до зоны нормы.${protein > 0 ? ` Белка не хватает ${fmt(protein)} г: подойдут творог, яйца, курица.` : ''}`
        : foodRatio > 1.1 ? `Перебор на ${fmt(Math.round(day.totals.kcal - goal * 1.1))} ккал. Завтра вернёмся в свой ритм.` : 'Калории в норме.' },
    { label: 'Вода', pct: Math.round(waterProgress * 100), text: `${liters(water.ml)} из ${liters(water.goal_ml)} л`,
      hint: waterProgress < 1 ? `Ещё ${liters(Math.ceil((water.goal_ml - water.ml) / 50) * 50)} л, это около ${Math.ceil((water.goal_ml - water.ml) / portion)} порц. по ${portion} мл.` : 'Норма воды выполнена.' },
    ...(hTotal ? [{ label: 'Привычки', pct: Math.round((hDone / hTotal) * 100), text: `${hDone} из ${hTotal}`, hint: hDone < hTotal ? 'Отметь выполненные в блоке привычек на главной.' : 'Все привычки на сегодня отмечены.' }] : []),
    { label: 'Тренировка', pct: trained ? 100 : null, text: trained ? 'выполнена' : restDay ? 'день отдыха' : next ? next.day_name : 'не выбрана',
      hint: trained ? 'Засчитана в процент дня.' : restDay ? 'Сегодня отдых, процент он не снижает.' : 'Появится в расчёте, когда закончишь тренировку.' },
  ]
  const mascotLine = why ? whyLine : mascotEmotion === 'sad' ? 'Я рядом. Завтра продолжим в своём темпе.' : mascotEmotion === 'rest' ? 'Отдых — тоже часть прогресса. Набираемся сил.' : MASCOT_LINES.find(line => progress < line.below)!.text

  return (
    <>
      <header className="home-head">
        <div>
          <p className="hello">{today}</p>
          <h1 className="home-title">{hello(hour, props.name)}</h1>
          {!props.loading && line && <p className="home-insight">{line}</p>}
        </div>
        <div className="home-chips">
          {props.canEdit && <button className="home-arrange" aria-label="Дополнительные действия" title="Дополнительные действия" onClick={() => setArranging(true)}><Icon name="settings" size={21} /></button>}
          {props.boostUntil && ( // the server sends it only while the boost lasts
            <span className="pill pill-boost" title={`Бустер за победу в дуэли: ×1,5 XP до ${new Date(props.boostUntil).toLocaleString('ru-RU', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}`}>
              ×1,5 XP<span className="sr-only">: бустер за победу в дуэли</span>
            </span>
          )}
          <button type="button" className="pill pill-streak" title="Серия дней: подробнее" onClick={() => setStreakOpen(true)} style={props.loading ? { visibility: 'hidden' } : undefined}>
            <svg className={props.streak > 0 ? 'flame lit' : 'flame'} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--streak)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3c1 3 4 4.5 4 8.5A4 4 0 0 1 8 12c0-1.5.7-2.6 1.5-3.5C10 10 11 10.5 11 10.5 11 7 12 3 12 3z" /></svg>
            <span className="bump" key={props.streak}>{props.streak}</span><span className="sr-only"> дней подряд, подробнее</span>
          </button>
        </div>
      </header>

      {planOpen && <DayPlan total={progress} parts={plan} onClose={() => setPlanOpen(false)} />}
      {streakOpen && <StreakSheet onClose={() => setStreakOpen(false)} />}
      {moment && <Moment moment={moment} onClose={closeMoment} />}
      {props.intro}

      {/* The ambassador and daily progress sit above the permanent daily menu. */}
      <section className={!props.loading && progress >= 100 ? 'card day-card day-card-mascot closed' : 'card day-card day-card-mascot'} aria-busy={props.loading}>
        <Mascot progress={progress} emotion={mascotEmotion} onTap={() => setMascotPulse(v => v + 1)} />
        <div className="mascot-speech" role="status" aria-label="Реплика маскота" aria-live="polite" aria-atomic="true">
          <p key={`${props.loading ? 'loading' : mascotLine}-${mascotPulse}`} className="mascot-speech-bubble"><SpeechOutline />{posterReply(props.loading ? 'Готовлю твой день…' : mascotLine)}</p>
          {why && !props.loading && props.canEdit && <button type="button" className="mascot-more" onClick={() => setPlanOpen(true)}>Подробнее</button>}
        </div>
        <button className="daily-progress-ring" aria-expanded={why} disabled={props.loading} aria-label={props.loading ? 'Загрузка' : `Прогресс дня: ${progress}%. Что осталось до 100%`} onClick={() => { haptic('light'); setWhy(v => !v) }}>
          <svg viewBox="0 0 200 200" aria-hidden="true"><circle className="daily-ring-track" cx="100" cy="100" r="86" />{!props.loading && shownProgress > 0 && <circle className={foodRatio > 1.1 ? 'daily-ring-value over' : 'daily-ring-value'} cx="100" cy="100" r="86" pathLength="100" strokeDasharray={`${shownProgress} 100`} />}</svg>
          <div className="daily-progress-center">{props.loading ? <span className="skeleton skeleton-num" /> : <><strong>{shownProgress}%</strong><span className="sub day-why-hint">плана дня</span></>}</div>
        </button>
      </section>

      <section className="card day-menu" aria-label="Прогресс дня" aria-busy={props.loading}>
        <div className="day-menu-head"><span className="day-menu-beacon" aria-hidden="true" /><h2>Прогресс дня</h2></div>
        <DayMenuRow label="Питание" icon="utensils" value={props.loading ? '…' : `${fmt(shownKcal)} / ${fmt(goal)} ккал`} ratio={props.loading ? 0 : foodRatio} over={!props.loading && foodRatio > 1.1} onClick={props.onNutrition}>
          {props.canEdit && <button className="day-menu-quick-add day-menu-food-add" aria-label="Добавить продукты" onClick={() => props.onFood('search')}><span aria-hidden="true">+</span></button>}
        </DayMenuRow>
        <DayMenuRow label="Вода" icon="drop" water expanded={waterOpen} value={props.loading ? '…' : `${liters(Math.round(shownWater / 10) * 10)} / ${liters(water.goal_ml)} л`} ratio={props.loading ? 0 : waterProgress} onClick={() => setWaterOpen(v => !v)}>
          {props.canEdit && <button className="day-menu-quick-add" aria-label={`Добавить воды, ${portion} мл`} title="Зажми, чтобы выбрать порцию"
            onPointerDown={() => { longPressed.current = false; pressTimer.current = setTimeout(() => { longPressed.current = true; haptic('light'); setWaterOpen(true) }, 450) }}
            onPointerUp={() => { if (pressTimer.current) clearTimeout(pressTimer.current) }} onPointerLeave={() => { if (pressTimer.current) clearTimeout(pressTimer.current) }} onPointerCancel={() => { if (pressTimer.current) clearTimeout(pressTimer.current) }}
            onContextMenu={e => e.preventDefault()} onClick={() => { if (!longPressed.current) props.onWater(portion) }}>+{portion}</button>}
        </DayMenuRow>
        {waterOpen && <WaterCard water={water} canEdit={props.canEdit} onWater={props.onWater} onPortion={choosePortion} />}
        <DayMenuRow label="Тренировки" icon="dumbbell" value={props.loading ? '…' : trained ? 'Выполнено' : restDay ? 'День отдыха' : next ? next.day_name : 'Выбрать программу'} onClick={props.onWorkouts} />
        {hTotal > 0 && <DayMenuRow label="Привычки" icon="check" value={`${hDone} / ${hTotal}`} ratio={hDone / hTotal} onClick={() => setHabitsOpen(true)} />}
        <DayMenuRow label="Белок" icon="leaf" value={props.loading ? '…' : `${fmt(day.totals.protein_g)}${targets?.protein ? ` / ${fmt(targets.protein)}` : ''} г`} ratio={targets?.protein ? day.totals.protein_g / targets.protein : undefined} onClick={props.onNutrition} />
      </section>

      {props.canEdit && !props.loading && <Checkin />}
      {props.canEdit && !props.loading && props.tTip && <TestosteroneTip text={props.tTip} />}
      {props.canEdit && !props.loading && <Fasting home refresh={day.totals.kcal} />}
      {props.canEdit && !props.loading && <Faq />}
      {habitsOpen && <Sheet title="Привычки" onClose={() => setHabitsOpen(false)}>{props.habits}</Sheet>}
      {arranging && <Sheet title="Дополнительные действия" onClose={() => setArranging(false)}>
        <div className="home-extra-actions">{props.habits}{props.quests}{props.weight}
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
    <section className="card t-tip" aria-label="Совет">
      <div className="card-head"><h2>Полезно знать</h2>
        <button className="link" aria-label="Скрыть" onClick={() => { try { localStorage.setItem(week, '1') } catch { /* private mode */ } setHidden(true) }}>✕</button></div>
      <p>{text}</p>
    </section>
  )
}
