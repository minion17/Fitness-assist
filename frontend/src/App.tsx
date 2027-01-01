import { activateEconomy, type EconomyState } from "./Economy"
import RewardsHub from "./RewardsHub"
import ProfileHubPoster from "./ProfileHubPoster"
import Academy, { AcademyEntry, type AcademyFaqEntry } from "./Academy"
import { Icon, NavIcon } from './icons'
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { demoAchievements, demoFoodDay, demoMeasurements, profile } from './demo'
const demoPrograms = () => import('./demoPrograms').then((m) => m.demoPrograms)
import AiSummary from './AiSummary'
import { CHANGED, enqueue, flush, pending, pendingFoodEntries, pendingFoodUndoIds, hasUnownedQueue, rejectedFood, dismissRejectedFood, unreachable, submitBulkFood, submitBulkUndo, submitWater, rejectedWater, dismissRejectedWater } from './offline'
import {makeFoodRequest,mergeProvisionalFood} from './foodRequest'
import {accountOwner,readPrivate,writePrivate,removePrivate} from './accountCache'
import { confirmClosing, keepAwake } from './device'
import HomeScreenOffer from './HomeScreenOffer'
import UpdateNotice from './UpdateNotice'
import { scheduleMobileWarm } from './mobilePerf'
import MascotSettings, { Mascot } from './Mascot'
import { plural } from './plural'
import { nameStyle } from './nameStyle'
import { avatarChoice, readAvatarPick } from './mascotSkins'
import BodyFigure from './BodyFigure'
import { BodySex, targetAvatar } from './bodyShape'
import { known, syncCatalog } from './catalog'
import Body, { QuickWeight, type MeasurementInput } from './Body'
import Food from './Food'
import Home, { type FoodIntent, type Water, type WeekDay } from './Home'
import Reminders from './Reminders'
import { primeFasting, type FastingStatus } from './Fasting'
import Confetti from './Confetti'
import Quests, { type QuestWeek } from './Quests'
import Faq, { FaqEntry } from './Faq'
import Habits, { habitReceipt, overlayHabitChecks, type Habit, type HabitReceipt } from './Habits'
import HealthPreview from './HealthPreview'
import { isLocalSleepDev } from './SleepDiary'
import { markAppSleepPrompt } from './sleepPromptWindow'
import { animate, morph, tabSwitch } from './motion'
import { useBack } from './back'
import Consent, { PrivacyCard, type ConsentState } from './Consent'
import FeedbackCard from './Feedback'
import EnergyCard from './Energy'
import IntakeSheet from './Intake'
import './Settings.css'
import './personalPlanVisual.css'
import NextlyPro, { SubscriptionSettingsEntry } from './NextlyPro'
import ReportCard from './Report'
import { CoachAccess, CoachClients } from './Coach'
import { canStory, shareStory } from './story'
import { loadSnapshot, saveSnapshot } from './snapshot'
import { prefetchStats } from './stats'
import Progress, { type Achievement } from './Progress'
import Reward, { AchievementUnlocked, AchievementPreview, LevelPreview } from './Reward'
import { ACCENTS, LIGHT, THEMES, resolveTheme, useTheme, type ThemePref, type ThemeSettings } from './theme'
import { prefetchThemeWind, switchThemeWithMotion } from './themeTransition'
import Questionnaire from './Questionnaire'
import ProfilePoster from './ProfilePoster'
import { GOALS, YEAR, calculateTargets, type ProfileData, type Recommendation } from './profile'
import { trainingGoalTitle } from './trainingGoals'
import { api, apiBlob, initTelegram, postJson, publicGet, putJson, tg, tgUser } from './telegram'
import { MEALS, mealNow, type FoodDay, type FoodItem, type MealType, type Measurement, type Program, type WorkoutLog } from './types'
import { Bar, Chevron, Sheet, Skeletons } from './ui'
import { ACTIVE_EVENT, loadActive } from './activeWorkout'
import { markRecapSeen, recapDue } from './recap'
import { weightChange } from './weekRecapData'
import { haptic, hapticsOn, restSoundOn, setHaptics, setRestSound, setSounds, sound, soundsOn } from './haptics'
const Shop = lazy(() => import('./Shop'))
const WeekRecap = lazy(() => import('./WeekRecap'))
const Workouts = lazy(() => import('./Workouts'))

type Tab = 'home' | 'food' | 'workouts' | 'progress' | 'profile'

const TABS: { id: Tab; label: string }[] = [
  { id: 'home', label: 'Главная' },
  { id: 'food', label: 'Питание' },
  { id: 'workouts', label: 'Тренировки' },
  { id: 'progress', label: 'Прогресс' },
  { id: 'profile', label: 'Профиль' },
]

const TAB_ORDER = TABS.map((t) => t.id)
const consentOf = (b: Bootstrap): ConsentState | null =>
  b.auth.settings.consent === undefined ? null : { ok: b.auth.settings.consent, health: Boolean(b.auth.settings.health_consent), ai: Boolean(b.auth.settings.ai_consent), docs: Boolean(b.auth.settings.documents), version: b.auth.settings.documents_version ?? null, url: b.auth.settings.privacy_url ?? null }

const name = tgUser?.first_name ?? 'Гость'
const PROGRAM_KEY = 'fa.programId'

type Progress = { xp: number; level: number; level_xp: number; level_xp_needed: number; available?: number; style?: string | null }
type Bootstrap = {
  auth: { id: number; economy_preview?:boolean; academy_preview?:boolean; progress: Progress; profile: ProfileData | null; recommended_program: Recommendation | null
    settings: ThemeSettings & { program_id: number | null; boost_until?: string | null; consent?: boolean; health_consent?: boolean; ai_consent?: boolean; documents?: boolean; documents_version?: string | null; privacy_url?: string | null } }
  food_day: FoodDay; water: Water; week: { streak: number; days: WeekDay[] }; workout_logs: WorkoutLog[]; measurements: Measurement[]
  achievements: { items: Achievement[]; new: Achievement[]; freezes: number }; ai: { enabled: boolean } | null
  programs: Program[] | null; quests: QuestWeek | null; habits?: Habit[]; habit_reward_xp?:number
  yesterday?: { date: string; meals: Partial<Record<MealType, { kcal: number; items: number }>> }
  fasting?: FastingStatus; usual?: Usual | null // what Home would ask for right after (meal_type in the query)
  invites?: Invites
}
type Invites = { teams: number; challenges: number; duels: number }
/** Today in the phone's timezone as YYYY-MM-DD (same as the server's day for this user). */
type Usual = { meal_type: MealType; title: string; kcal: number; items: { product_id: number; amount_g: number; unit: string | null; qty: number | null }[] }
/** The same day with another list of entries, totals recounted. */
function withItems(d: FoodDay, items: FoodItem[]): FoodDay {
  const sum = (k: 'kcal' | 'protein_g' | 'fat_g' | 'carbs_g') => items.reduce((n, i) => n + i[k], 0)
  return { ...d, items, totals: { kcal: sum('kcal'), protein_g: sum('protein_g'), fat_g: sum('fat_g'), carbs_g: sum('carbs_g') } }
}
const localDay = () => new Date().toLocaleDateString('sv-SE')
/** A kept answer from an earlier day still has the right profile, programs and history, but not today's food and water. */
const fresh = (b: Bootstrap): Bootstrap => b.food_day.date === localDay() ? { ...b, quests: b.quests && { ...b.quests, xp_awarded: 0, norm_xp: 0 } } : {
  ...b, food_day: { date: '', items: [], totals: { kcal: 0, protein_g: 0, fat_g: 0, carbs_g: 0 } }, water: { ml: 0, goal_ml: b.water.goal_ml }, yesterday: undefined,
  habits: b.habits?.map((h) => ({ ...h, done: false })), habit_reward_xp:0,
  quests: b.quests && { ...b.quests, xp_awarded: 0, norm_xp: 0 },
}
const NEW_USER: Progress = { xp: 0, level: 1, level_xp: 0, level_xp_needed: 100 }

function LevelCard({ p, onShop }: { p: Progress; onShop?: () => void }) {
  return (
    <section className="card profile-level">
      <div className="card-head">
        <h2>Уровень {p.level}</h2>
      </div>
      <Bar value={p.level_xp} goal={p.level_xp_needed} />
      <span className="sub">{p.level_xp.toLocaleString('ru-RU')} / {p.level_xp_needed.toLocaleString('ru-RU')} XP до уровня {p.level + 1}</span>
      {onShop && p.available !== undefined && <button className="medals" onClick={onShop} aria-label="Магазин">
        <span className="profile-award-label"><Icon name="sparkles" size={19} />Магазин</span>
        <span className="medals-more">{p.available.toLocaleString('ru-RU')} XP <Chevron dir="right" /></span>
      </button>}
    </section>
  )
}

function ThemeCard({ t }: { t: ReturnType<typeof useTheme> }) {
  useEffect(prefetchThemeWind,[])
  return (
    <section className="card theme-card">
      <h2>Оформление</h2>
      <div className="seg">
        {(Object.keys(THEMES) as ThemePref[]).map((p) => (
          <button key={p} aria-pressed={t.pref === p} onClick={(e) => switchThemeWithMotion(e.currentTarget, () => t.setPref(p), t.theme !== resolveTheme(p), resolveTheme(p) === 'light' ? 'ltr' : 'rtl')}>{THEMES[p]}</button>
        ))}
      </div>
      {t.theme !== 'green' && (
        <div className="swatches" role="group" aria-label="Акцентный цвет">
          {ACCENTS.map((a) => (
            <button key={a} aria-label={`Акцент ${a}`} aria-pressed={t.accent === a} style={{ background: t.theme === 'light' ? LIGHT[a].fill : a }} onClick={() => t.setAccent(a)} />
          ))}
        </div>
      )}
      <FeelSwitches />
    </section>
  )
}

/** Vibration and the end-of-rest signal (on by default), the click of a saved set (off). */
function FeelSwitches() {
  const [vib, setVib] = useState(hapticsOn)
  const [rest, setRest] = useState(restSoundOn)
  const [snd, setSnd] = useState(soundsOn)
  return (
    <div className="feel">
      <div className="row"><div className="row-main"><div className="row-title">Вибрация</div><div className="row-sub">Сохранение, рекорд, конец отдыха</div></div>
        <button role="switch" className="switch" aria-checked={vib} aria-label="Вибрация" onClick={() => { setHaptics(!vib); setVib(!vib); if (!vib) haptic('save') }}><i /></button></div>
      <div className="row"><div className="row-main"><div className="row-title">Сигнал отдыха</div><div className="row-sub">Отсчёт «3, 2, 1» и звук в конце. В беззвучном режиме не слышен</div></div>
        <button role="switch" className="switch" aria-checked={rest} aria-label="Сигнал отдыха" onClick={() => { setRestSound(!rest); setRest(!rest); if (!rest) sound('chime') }}><i /></button></div>
      <div className="row"><div className="row-main"><div className="row-title">Щелчок подхода</div><div className="row-sub">Когда подход сохранён</div></div>
        <button role="switch" className="switch" aria-checked={snd} aria-label="Щелчок подхода" onClick={() => { setRestSound(rest); setSounds(!snd); setSnd(!snd); if (!snd) sound('click') }}><i /></button></div>
    </div>
  )
}

const AVATAR_KEY = 'setly-avatar'

/** Telegram's photo, fetched by the bot through our own server (Telegram's photo_url may be missing, or blocked on the
 * phone's network like telegram.org); photo_url is only the fallback. Kept on the phone for the next open. */
function Avatar() {
  const nex = avatarChoice(readAvatarPick())
  const [owner]=useState(accountOwner)
  const [src, setSrc] = useState<string | null>(()=>readPrivate(AVATAR_KEY,null,owner))
  useEffect(() => {
    let stale = false
    apiBlob('/api/me/photo').then((b) => {
      if(stale||accountOwner()!==owner)return
      if (!b) { if (tgUser?.photo_url) setSrc((s) => s ?? tgUser!.photo_url!); return }
      const r = new FileReader()
      r.onload = () => {
        const url = String(r.result)
        if(stale||accountOwner()!==owner)return
        setSrc(url);writePrivate(AVATAR_KEY,url,owner)
      }
      r.readAsDataURL(b)
    }).catch(() => { if (!stale && accountOwner()===owner && tgUser?.photo_url) setSrc((s) => s ?? tgUser!.photo_url!) })
    return () => { stale = true }
  }, [])
  if (nex) return <div className="avatar avatar-nex"><img src={nex.src} alt="" /></div>
  return <div className="avatar">{src ? <img src={src} alt="" onError={() => setSrc(null)} /> : name[0]}</div>
}

/** «Мои данные»: where the person is and where they are heading: the body now and the body they chose, and the weight between. */
export function GoalPath({ data, weights }: { data: ProfileData; weights: number[] }) {
  // The server records the weight when the goal is set and updates current weight after each weigh-in.
  // Legacy cached profiles can still show the recorded history until the new server fields arrive.
  const knownStart=data.weight_goal_start_kg
  const now = knownStart!=null ? data.weight_kg : weights.at(-1) ?? data.weight_kg
  const start = knownStart ?? weights[0] ?? data.weight_kg
  const goal = data.target_weight_kg
  const bodies = data.body_now != null && data.body_target != null
  if (!bodies && goal==null) return null
  const span=goal==null?0:goal-start
  const maintenance=Math.abs(span)<0.05
  const done=goal==null||maintenance?0:Math.max(0,Math.min(1,(now-start)/span))
  const pct=done>=1?100:Math.min(99,Math.round(done*100))
  const fmtKg=(n:number)=>n.toLocaleString('ru-RU',{maximumFractionDigits:1})
  const delta=goal==null?0:now-goal
  const atGoal=Math.abs(delta)<0.05
  const status=atGoal?'Целевой вес':maintenance?`Отклонение ${fmtKg(Math.abs(delta))} кг`:done>=1?`Цель пройдена · ${fmtKg(Math.abs(delta))} кг`:`Осталось ${fmtKg(Math.abs(delta))} кг`
  return <div className="goal-path" aria-label="Путь к цели">
    {bodies&&<div className="goal-path-bodies">
      <figure><div className="goal-figure-crop"><BodyFigure sex={data.sex} level={data.body_now!} label="Сейчас"/></div><figcaption>Сейчас</figcaption></figure>
      <span className="goal-path-arrow" aria-hidden="true"><Chevron dir="right"/><Chevron dir="right"/><Chevron dir="right"/></span>
      <figure className="is-target"><div className="goal-figure-crop"><BodyFigure sex={data.sex} level={targetAvatar(data.body_target!)} label="Цель"/></div><figcaption>Цель</figcaption></figure>
    </div>}
    {goal!=null&&<div className="goal-path-weight">
      <div className="goal-path-progress-head"><span>{maintenance?'Поддержание веса':'Прогресс по весу'}</span><strong>{maintenance?(atGoal?'В цели':'Вне цели'):`${pct}%`}</strong></div>
      <div className="goal-weight-comparison" role="img" aria-label="Сравнение текущего и целевого веса" aria-description={`Сейчас ${fmtKg(now)} кг, цель ${fmtKg(goal)} кг`}>
        <div><span>Сейчас</span><b>{fmtKg(now)} <small>кг</small></b><i style={{width:`${Math.max(0,now/Math.max(now,goal,1)*100)}%`}}/></div>
        <div className="is-target"><span>Цель</span><b>{fmtKg(goal)} <small>кг</small></b><i style={{width:`${Math.max(0,goal/Math.max(now,goal,1)*100)}%`}}/></div>
      </div>
      <p className="goal-start-data">Старт: {fmtKg(start)} кг</p>
      {maintenance?<div className="goal-path-track" aria-hidden="true"><i style={{width:atGoal?'100%':'0%'}}/></div>:<div className="goal-path-track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Путь к цели по весу"><i style={{width:`${done*100}%`}}/></div>}
      <p className="goal-path-status">{status}</p>
    </div>}
    {bodies&&<p className="goal-figure-caption">Иллюстрация цели, не прогноз изменений тела.</p>}
  </div>
}

function ShareProgress() {
  const [panel, setPanel] = useState<'coach' | 'report' | null>(null)
  const [intake, setIntake] = useState(false)
  return (
    <section className="card settings-share" aria-label="Поделиться прогрессом">
      <h2>Поделиться <em>прогрессом</em></h2>
      <button className="share-action" aria-expanded={panel === 'coach'} aria-controls="share-coach"
        onClick={() => setPanel(panel === 'coach' ? null : 'coach')}>
        <Icon name="profile" />Тренер<Chevron dir="right" />
      </button>
      <div id="share-coach" hidden={panel !== 'coach'}><CoachAccess /></div>
      <button className="share-action" aria-haspopup="dialog" onClick={() => setIntake(true)}>
        <Icon name="list" />Анкета для тренера<Chevron dir="right" />
      </button>
      <button className="share-action" aria-expanded={panel === 'report'} aria-controls="share-report"
        onClick={() => setPanel(panel === 'report' ? null : 'report')}>
        <Icon name="progress" />Отчёт для врача или тренера<Chevron dir="right" />
      </button>
      <div id="share-report" hidden={panel !== 'report'}><ReportCard /></div>
      {intake && <IntakeSheet onClose={() => setIntake(false)} />}
    </section>
  )
}

const kg = (n: number) => n.toLocaleString('ru-RU', { maximumFractionDigits: 1 })
const age = (d: ProfileData) => { const n = YEAR - d.birth_year; return `${n} ${plural(n, 'год', 'года', 'лет')}` }

/** «Прогресс» → «Тело»: the person's numbers, the way to the goal, the daily norm; the questionnaire opens from here. */
function MyData({ data, weights, onEdit, onGoal, activeGoal, onHealth }: {
  data: ProfileData | null; weights: number[]; onEdit: () => void; onGoal?: () => void; activeGoal?: string; onHealth?:()=>void // recorded weights, oldest first
}) {
  const norm = data?.targets_base ?? data?.targets // the plain norm, not today's training / rest version
  const shown = data
    ? { age: YEAR - data.birth_year, height: data.height_cm, weight: data.weight_kg, goal: GOALS[data.goal] }
    : profile
  return (
    <section className="card profile-overview">
      <div className="card-head"><h2>Мои <em>данные</em></h2><button className="link" aria-label={data ? 'Изменить анкету' : 'Заполнить анкету'} onClick={onEdit}>{data ? 'Моя анкета' : 'Заполнить'}</button></div>
    <div className="profile-metrics profile-facts" role="group" aria-label="Основные данные">
      <section className="profile-fact"><span className="sub">Возраст</span><div className="stat">{shown.age}<small>лет</small></div></section>
      <section className="profile-fact"><span className="sub">Рост</span><div className="stat">{shown.height}<small>см</small></div></section>
      <section className="profile-fact"><span className="sub">Вес</span><div className="stat">{Number(shown.weight).toLocaleString("ru-RU", { maximumFractionDigits: 1 })}<small>кг</small></div></section>
      {data && onGoal
        ? <button type="button" className="profile-goal profile-goal-link" onClick={onGoal} aria-label={'Моя цель: '+(activeGoal ?? shown.goal)}><span className="sub"><Icon name="target" size={21} /> Моя цель</span><span className="row-title">{activeGoal ?? shown.goal}<Chevron dir="right" /></span></button>
        : <section className="profile-goal"><span className="sub"><Icon name="target" size={21} /> Моя цель</span><div className="row-title">{shown.goal}</div></section>}
    </div>
    {data&&(data.target_weight_kg!=null||(data.body_now!=null&&data.body_target!=null))&&<details className="mydata-disclosure"><summary>Путь к цели <Chevron/></summary><GoalPath data={data} weights={weights}/></details>}
    {norm && <div className="mydata-norm" role="group" aria-label="Дневная норма КБЖУ">
      <div className="mydata-norm-head"><h3>Дневная норма</h3><span className="sub">{data?.kcal_override ? 'по твоим данным' : 'по формуле'}</span></div>
      <div className="mydata-norm-number"><b>{norm.calories.toLocaleString('ru-RU')}</b><small>ккал в день</small></div>
      <details className="mydata-disclosure"><summary>Белки, жиры, углеводы <Chevron/></summary><div className="profile-norm profile-norm-schematic">
        <div className="profile-norm-band" aria-hidden="true">{[norm.protein*4,norm.fat*9,norm.carbs*4].map((v,i)=><i key={i} style={{flex:Math.max(0,v)}} data-macro={i}/>)}</div>
        <div className="profile-norm-macro"><small>Белки</small><b>{norm.protein}<small> г</small></b></div>
        <div className="profile-norm-macro"><small>Жиры</small><b>{norm.fat}<small> г</small></b></div>
        <div className="profile-norm-macro"><small>Углеводы</small><b>{norm.carbs}<small> г</small></b></div>
      </div></details>
      {data?.targets?.day && data.targets.calories !== norm.calories && <p className="sub">
        {data.targets.day === 'training' ? 'Сегодня день тренировки' : 'Сегодня день отдыха'}: {data.targets.calories.toLocaleString('ru-RU')} ккал,
        углеводы {data.targets.carbs} г — это норма в «Питании» на сегодня.</p>}
    </div>}
    {onHealth&&<button type="button" className="profile-health-row" onClick={onHealth}><Icon name="heart" size={23}/><span><b>Моё здоровье</b><small className="sub">Анализы и БАДы</small></span><Chevron dir="right"/></button>}
    </section>
  )
}

function ProfileSettingsBack({onBack}:{onBack:()=>void}) { useBack(onBack); return null }

function Profile({ synced, progress, data, onEdit, onData, top, share, faq, help, privacy, theme, canEdit, onShopChanged, awards = [], onAwards, streak = 0, economy, onEconomyChanged, academy, onAcademy, rewardsOpen, onRewardsChange }: {
  synced: string; progress: Progress; data: ProfileData | null; onEdit: () => void; onData: () => void // the questionnaire; «Прогресс» → «Тело»
  economy?: EconomyState|null; onEconomyChanged: (p:EconomyState)=>void; academy?:React.ReactNode;onAcademy?:()=>void
  rewardsOpen:boolean;onRewardsChange:(open:boolean)=>void
  streak?: number // days in a row
  top?: React.ReactNode; share?: React.ReactNode; faq?: React.ReactNode; help?: React.ReactNode; privacy?: React.ReactNode // coach board; coach + PDF; feedback; data
  onShopChanged?: () => void
  awards?: Achievement[]; onAwards?: () => void // unlocked badges as medals; the full list opens from the profile
  theme: ReturnType<typeof useTheme>
  canEdit: boolean
}) {
  const [settings, setSettings] = useState(false) // reminders, look, data: a screen of their own, not the profile's tail
  const [mascotSettings, setMascotSettings] = useState(false)
  const [proOpen, setProOpen] = useState(false)
  const [shopOpen, setShopOpen] = useState(false)
  if (proOpen) return <NextlyPro canEdit={canEdit} onBack={()=>setProOpen(false)}/>
  if(rewardsOpen&&economy)return <RewardsHub state={economy} onChanged={onEconomyChanged} onBack={()=>onRewardsChange(false)} onAwards={onAwards} count={`${awards.filter(a=>a.unlocked_at).length} из ${awards.length} получено`}/>
  if (shopOpen) return <Suspense fallback={<Skeletons rows={3} />}><Shop name={name} onChanged={() => onShopChanged?.()} onBack={() => setShopOpen(false)} /></Suspense>
  if (mascotSettings) return <MascotSettings onClose={() => setMascotSettings(false)} backLabel="Профиль" />
  if (settings) return (
    <>
      <ProfileSettingsBack onBack={()=>morph(()=>setSettings(false))}/>
      <div className="card-head settings-heading"><h1>Настройки</h1><button className="link" onClick={() => morph(() => setSettings(false))}>← Профиль</button></div>
      <SubscriptionSettingsEntry canEdit={canEdit} onOpen={()=>setProOpen(true)}/>
      {share}
      {canEdit && <Reminders />}
      <ThemeCard t={theme} />
      {privacy}
      {help}
      <p className="sub credits">Данные о продуктах: <a href="https://world.openfoodfacts.org" target="_blank" rel="noreferrer">Open Food Facts</a> (лицензия ODbL), USDA FoodData и пользователи Nextly.</p>
    </>
  )
  if(economy)return <>
    {top}
    <ProfileHubPoster displayName={<span className={nameStyle(progress.style)}>{name}</span>} username={tgUser?.username} synced={synced}
      avatar={progress.style?<span className={'avatar-ring style-'+progress.style}><Avatar/></span>:<Avatar/>}
      mascot={<div className="profile-nex profile-nex-settings"><Mascot emotion="happy" action={{label:"Настроить NEX",onClick:()=>setMascotSettings(true)}}/><span className="profile-nex-edit" aria-hidden="true"><Icon name="settings" size={14}/></span></div>}
      economy={economy} awards={awards} onRewards={()=>onRewardsChange(true)} onAcademy={onAcademy}
      onData={data?onData:onEdit} hasData={Boolean(data)} onSettings={()=>morph(()=>setSettings(true))} onAwards={onAwards}/>
    {faq}
  </>
  return (
    <>
      {top}
      <section className="card profile-identity">
        <div className="profile-person">
          {progress.style ? <span className={`avatar-ring style-${progress.style}`}><Avatar /></span> : <Avatar />}
          <div className="profile-name">
            <h1>
              <span className="profile-display-name" title={name}><span className={nameStyle(progress.style)}>{name}</span></span>
              {!economy && streak > 0 && <span className="streak-chip" title="Ударные дни подряд" aria-label={`Ударных дней подряд: ${streak}`}><Icon name="flame" size={16} />{streak}</span>}
            </h1>
            {tgUser?.username && <div className="sub profile-meta">@{tgUser.username}</div>}
            {synced && <div className="sub">{synced}</div>}
          </div>
          <div className="profile-nex profile-nex-settings"><Mascot emotion="happy" action={{label:"Настроить NEX",onClick:()=>setMascotSettings(true)}}/><span className="profile-nex-edit" aria-hidden="true"><Icon name="settings" size={14}/></span></div>
        </div>
        {!economy&&<LevelCard p={progress} onShop={canEdit ? () => { setShopOpen(true); window.scrollTo(0, 0) } : undefined} />}
        {!economy&&awards.length > 0 && (
          <button className="medals" onClick={onAwards} aria-label="Все награды">
            <span className="profile-award-label"><Icon name="trophy" size={19} />Награды</span>
            <span className="medals-more">{awards.filter((a) => a.unlocked_at).length} из {awards.length} <Chevron dir="right" /></span>
          </button>
        )}
      </section>
      {academy}
      <button className="card profile-settings-entry profile-support-entry" aria-label={data ? 'Мои данные' : 'Заполнить анкету'} onClick={data ? onData : onEdit}>
        <Icon name="profile" size={23} />
        <span><b>{data ? 'Мои данные' : 'Заполнить анкету'}</b><small className="sub">{data ? `${age(data)}, ${data.height_cm} см, ${kg(data.weight_kg)} кг. Цель и норма` : 'Посчитаем норму и подберём программу'}</small></span><Chevron dir="right" />
      </button>
      {faq}
      <button className="card profile-settings-entry" onClick={() => morph(() => setSettings(true))}>
        <Icon name="settings" size={23} />
        <span><b>Настройки</b><small className="sub">{share ? 'Тренер, отчёт врачу, напоминания, NEX, оформление и данные' : 'Напоминания, NEX, оформление, данные и конфиденциальность'}</small></span><Chevron dir="right" />
      </button>
    </>
  )
}

export default function App() {
  const preview = new URLSearchParams(window.location.search).get('preview')
  return preview === 'achievement' ? <AchievementPreview /> : preview === 'level' ? <LevelPreview /> : <NextlyApp />
}

function NextlyApp() {
  // the last server answer kept on this phone: the screen starts from it instead of zeros (see snapshot.ts)
  const [owner]=useState(accountOwner)
  const [accountDeleted,setAccountDeleted]=useState(false)
  const [boot] = useState(() => { const b = loadSnapshot<Bootstrap>(owner); return b && fresh(b) })
  const kcalRef = useRef<number | null>(null) // last known kcal, to notice the moment the norm is reached
  // the bot's buttons open the app on a tab: ?open=workout (today's workout), ?open=food (the diary)
  const [tab, setTab] = useState<Tab>(() => ({ workout: 'workouts', food: 'food', fasting: 'food', plan: 'food', renew: 'food', month: 'progress', progress: 'progress', readiness: 'workouts', coach: 'profile' } as Record<string, Tab>)[new URLSearchParams(window.location.search).get('open') ?? ''] ?? 'home')
  const [synced, setSynced] = useState('Демо-режим')
  // the first load failed: 'saved' — the numbers are from the last visit; 'demo' — nothing saved on this phone, an example
  const [offline, setOffline] = useState<'saved' | 'demo' | null>(null)
  const [xp, setXp] = useState<Progress>(boot?.auth.progress ?? NEW_USER)
  const [economy,setEconomy]=useState<EconomyState|null>(null)
  const [academyEnabled,setAcademyEnabled]=useState(false)
  const [academyOpen,setAcademyOpen]=useState<{course?:string;lesson?:string;faq?:AcademyFaqEntry}|null>(()=>new URLSearchParams(location.search).get("open")==="academy"?{}:null)
  // The wallet is authoritative once loaded. A read that started before
  // a purchase/exam/other later response must not overwrite it on arrival.
  const economyVersion=useRef(0)
  const economyRef=useRef<EconomyState|null>(null)
  const economyChanged=useCallback((p:EconomyState)=>{
    if(accountOwner()!==owner)return
    economyVersion.current++
    economyRef.current=p
    setEconomy(p)
    setXp(old=>({...old,xp:p.xp,level:p.level,level_xp:p.level_xp,level_xp_needed:p.level_xp_needed,style:p.active_nick}))
  },[owner])
  useEffect(()=>{if(economy?.active_theme)document.documentElement.dataset.economyTheme=economy.active_theme;else delete document.documentElement.dataset.economyTheme;if(economy)document.documentElement.dataset.economyActive="true";else delete document.documentElement.dataset.economyActive;return()=>{delete document.documentElement.dataset.economyTheme;delete document.documentElement.dataset.economyActive}},[economy?.active_theme,economy?.enabled])
  const refreshEconomy=useCallback(async(enabled?:boolean)=>{
    if(accountOwner()!==owner)return
    const version=++economyVersion.current
    if(!enabled){economyRef.current=null;setEconomy(null);return}
    const p=await activateEconomy()
    if(p&&accountOwner()===owner&&economyVersion.current===version)economyChanged(p)
  },[economyChanged,owner])
  const [boostUntil, setBoostUntil] = useState<string | null>(boot?.auth.settings.boost_until ?? null) // x2 XP after a duel win
  const [me, setMe] = useState<ProfileData | null>(boot?.auth.profile ?? null)
  const [editing, setEditing] = useState(false)
  const [openProgramsFromProfile,setOpenProgramsFromProfile]=useState(false)
  const [openAdaptiveFromProfile, setOpenAdaptiveFromProfile] = useState<'profile'|'onboarding'|null>(null)
  const [profileResult, setProfileResult] = useState<{ profile: ProfileData; recommendation: Recommendation | null } | null>(null)
  const [canEdit, setCanEdit] = useState(Boolean(boot))
  // The morning window begins at app opening, even if a deep link opens another tab.
  useEffect(()=>{
    const mark=()=>{if(tg?.initData)markAppSleepPrompt()}
    mark();document.addEventListener('visibilitychange',mark);window.addEventListener('focus',mark)
    return()=>{document.removeEventListener('visibilitychange',mark);window.removeEventListener('focus',mark)}
  },[])
  const [foodDay, setFoodDay] = useState<FoodDay>(()=>boot?mergeProvisionalFood(boot.food_day,pendingFoodEntries(localDay()),pendingFoodUndoIds()):demoFoodDay)
  const [programs, setPrograms] = useState<Program[] | null>(boot?.programs ?? null)
  const demoFetch = useRef<Promise<Program[]> | null>(null)
  const [logs, setLogs] = useState<WorkoutLog[]>(boot?.workout_logs ?? [])
  // kept on the account (see /api/settings); localStorage only until the account loads
  const [programId, setProgramId] = useState<number | null>(() => {
    const v=readPrivate<number|null>(PROGRAM_KEY,null,owner);return Number.isSafeInteger(v)&&v!==0?v:null
  })
  const [toast, setToast] = useState<{ id: number; text: string; undo?: () => Promise<void> } | null>(null)
  const [usual, setUsual] = useState<Usual | null>(null) // "Как обычно" on Home
  const [invites, setInvites] = useState<Invites | null>(null) // friends' calls not answered yet
  const [profileRewards,setProfileRewards]=useState(false)
  const awardsFromRewards=useRef(false)
  const [progressView, setProgressView] = useState<'friends' | 'awards' | 'body' | 'month' | undefined>(()=>new URLSearchParams(window.location.search).get('open')==='month'?'month':undefined)
  const usualFor = useRef<number | null>(null) // food entries count the bootstrap brought «Как обычно» for
  const [,refreshRejected]=useState(0)
  const [queued, setQueued] = useState(() => pending().length) // food logged offline, not sent yet
  const [dir, setDir] = useState(0) // the next screen slides in from the side of its tab
  const [xpFloat, setXpFloat] = useState<{ id: number; n: number } | null>(null)
  const knownXp = useRef<number | null>(null)
  const [party, setParty] = useState(0) // >0: confetti on screen (the number restarts it)
  const [measurements, setMeasurements] = useState<Measurement[]>(boot?.measurements ?? [])
  const [aiEnabled, setAiEnabled] = useState(Boolean(boot?.ai?.enabled))
  const [recommended, setRecommended] = useState<Recommendation | null>(boot?.auth.recommended_program ?? null)
  const [water, setWater] = useState<Water>(boot?.water ?? { ml: 0, goal_ml: 2000 })
  const [week, setWeek] = useState<{ streak: number; days: WeekDay[] }>(boot?.week ?? { streak: 0, days: [] })
  const [recapAsked, setRecapAsked] = useState(false)
  const [recapClosed, setRecapClosed] = useState(false)
  // opens by itself once a week; not in unit tests, whose clock may be any day
  const recap = recapAsked || (!recapClosed && canEdit && import.meta.env.MODE !== 'test' && recapDue(week.days))
  const [ach, setAch] = useState<{ items: Achievement[]; new: Achievement[]; freezes: number }>(boot ? { ...boot.achievements, new: [] } : { items: tg?.initData ? [] : demoAchievements, new: [], freezes: 0 })
  const [foodIntent, setFoodIntent] = useState<FoodIntent | null>(null)
  const [foodDate, setFoodDate] = useState('') // a past day open in the diary; '' = today
  const foodDateRef=useRef(foodDate);foodDateRef.current=foodDate
  const [pastDay,setPastDay]=useState<FoodDay|null>(null)
  const [pastUnavailable,setPastUnavailable]=useState(false)
  const [reward, setReward] = useState(false)
  const [loading, setLoading] = useState(!boot && Boolean(tg?.initData)) // no data yet (first open, nothing kept on the phone)
  const [quests, setQuests] = useState<QuestWeek | null>(boot?.quests ?? null)
  const [yesterday, setYesterday] = useState(boot?.yesterday)
  const [faqOpen, setFaqOpen] = useState(false)
  const [healthOpen,setHealthOpen]=useState(false)
  const healthScroll=useRef(0)
  const [habitsOpen, setHabitsOpen] = useState(() => new URLSearchParams(window.location.search).get('open') === 'habits')
  const [habits, setHabits] = useState<Habit[]>(()=>overlayHabitChecks(boot?.habits??[],localDay()))
  const [habitRewardXp,setHabitRewardXp]=useState(boot?.habit_reward_xp??0)
  const [consent, setConsent] = useState<ConsentState | null>(boot ? consentOf(boot) : null)
  // the bot's Sunday summary opens the app with ?open=story: offer the week card for Stories (it needs a tap)
  const [storyOffer, setStoryOffer] = useState(() => new URLSearchParams(window.location.search).get('open') === 'story')
  const theme = useTheme((patch) => api('/api/settings', putJson(patch)).catch(() => {}))
  // latest values for the one-time startup effect (it must not re-run when they change)
  const startup = useRef({ theme, programId, boot, selectProgram: (_id: number | null, _sync?: boolean) => {} })
  useEffect(() => { startup.current = { theme, programId, boot, selectProgram } })
  // Level known before the latest refresh; null until the account is loaded, so the first load never celebrates.
  const knownLevel = useRef<number | null>(null)
  useEffect(() => {
    if (knownLevel.current !== null && xp.level > knownLevel.current) setReward(true)
    // "+N XP" floats up when XP grows after the account is loaded (the first load sets the baseline)
    if (knownLevel.current !== null && knownXp.current !== null && xp.xp > knownXp.current && animate()) setXpFloat({ id: Date.now(), n: xp.xp - knownXp.current })
    if (knownLevel.current !== null) { knownLevel.current = xp.level; knownXp.current = xp.xp }
  }, [xp.level, xp.xp])

  // Everything for the first screen in one request (/api/bootstrap); the last answer is kept on the phone and shown
  // instantly on the next open, so numbers don't flash from 0 while the network catches up.
  // entries shown before the server confirmed them (tempId -> entry and its day): a refresh mid-way must not hide them
  const optimistic = useRef(new Map<number, { item: FoodItem; date: string }>())
  const withOptimistic = useCallback((d: FoodDay, date: string): FoodDay => mergeProvisionalFood(d,[
    ...pendingFoodEntries(date),
    ...[...optimistic.current.values()].filter(o=>o.date===date).map(o=>o.item)
  ],pendingFoodUndoIds()),[])

  const apply = useCallback((b: Bootstrap) => {
    const u = b.auth
    if(!u.economy_preview||!economyRef.current)setXp(u.progress)
    setMe(u.profile); setRecommended(u.recommended_program); setAcademyEnabled(Boolean(u.academy_preview))
    setBoostUntil(u.economy_preview ? null : u.settings.boost_until ?? null)
    setConsent(consentOf(b))
    if (b.ai) setAiEnabled(Boolean(b.ai.enabled))
    setAch(u.economy_preview?{...b.achievements,new:[]}:b.achievements); setWeek(b.week); setLogs(b.workout_logs); setMeasurements(b.measurements)
    if (b.programs) setPrograms(b.programs)
    // calories just came into the norm (90–110%) with this refresh: worth a cheer
    const goal = u.profile?.targets?.calories, before = kcalRef.current, now = b.food_day.totals.kcal
    kcalRef.current = now
    setFoodDay(withOptimistic(b.food_day, localDay())); setWater(b.water); setQuests(b.quests); setYesterday(b.yesterday); setHabits(overlayHabitChecks(b.habits??[],localDay(),owner));setHabitRewardXp(b.habit_reward_xp??0)
    if (b.fasting) primeFasting(b.fasting)
    if (b.invites) setInvites(b.invites)
    if ('usual' in b) { setUsual(b.usual ?? null); usualFor.current = b.food_day.items.length }
    if (b.quests?.xp_awarded) celebrate(`Задание недели выполнено, +${b.quests.xp_awarded} XP`)
    else if (b.quests?.norm_xp) celebrate(`Калории вчера в норме, +${b.quests.norm_xp} XP`)
    else if (goal && before !== null && before < goal * 0.9 && now >= goal * 0.9 && now <= goal * 1.1) celebrate('Калории в норме на сегодня')
  }, [withOptimistic])

  const refreshJournal = useCallback(async () => {
    const b = await api<Bootstrap>(`/api/bootstrap?meal_type=${mealNow()}`, { method: 'POST' })
    if (!b||accountOwner()!==owner)return
    apply(b)
    saveSnapshot(b,owner)
    await refreshEconomy(b.auth.economy_preview)
  }, [apply,refreshEconomy])

  useEffect(() => {
    initTelegram()
    const snap = startup.current.boot
    if (snap) {
      knownLevel.current = snap.auth.progress.level
      knownXp.current = snap.auth.progress.xp
      startup.current.theme.load(snap.auth.settings)
      if (snap.auth.settings.program_id) startup.current.selectProgram(snap.auth.settings.program_id, false)
    }
    if (!tg?.initData) return // guest Home already has local examples; do not wait for programmes
    api<Bootstrap>(`/api/bootstrap?meal_type=${mealNow()}`, { method: 'POST' })
      .then((b) => {
        if (!b||accountOwner()!==owner)return
        const u = b.auth
        setSynced('')
        setCanEdit(true)
        void refreshEconomy(b.auth.economy_preview)
        if (knownLevel.current === null) { knownLevel.current = u.progress.level; knownXp.current = u.progress.xp }
        startup.current.theme.load(u.settings)
        // The authenticated server selection includes an intentional null (e.g. plan archived
        // on another device). Never turn an old local fallback into a new server selection.
        if (u.settings.program_id !== undefined && (!u.settings.documents || u.settings.consent))
          startup.current.selectProgram(u.settings.program_id, false)
        setEditing(!u.profile) // first visit: questionnaire before anything else
        apply(b)
        saveSnapshot(b,owner)
      })
      .catch(() => { setSynced('Нет связи. Показываем сохранённое'); setOffline(snap ? 'saved' : 'demo') })
      .finally(() => setLoading(false))
  }, [apply])

  // Programme browsing is the only place a guest/offline demo needs the catalogue.
  // Fetch public and compact fallback programmes concurrently, share the request across tab changes.
  useEffect(() => {
    if (tab !== 'workouts' || loading || programs !== null || (tg?.initData && offline !== 'demo')) return
    let cancelled = false
    if (!demoFetch.current) demoFetch.current = Promise.all([
      tg?.initData ? Promise.resolve(null) : publicGet<Program[]>('/api/programs').catch(() => null),
      demoPrograms().catch(() => [] as Program[]),
    ]).then(([items, demo]) => items === null ? demo : [...items, ...demo.slice(1).filter(example => !items.some(item => item.name === example.name))])
    void demoFetch.current.then(items => { if (!cancelled && accountOwner() === owner) setPrograms(current => current ?? items) })
    return () => { cancelled = true }
  }, [tab, loading, programs, offline, owner])

  // a workout open (on any tab): the screen stays on and Telegram asks before closing, so sets aren't lost
  useEffect(() => {
    const sync = () => { const on = Boolean(loadActive()); keepAwake(on); confirmClosing(on) }
    sync()
    window.addEventListener(ACTIVE_EVENT, sync)
    return () => { window.removeEventListener(ACTIVE_EVENT, sync); keepAwake(false); confirmClosing(false) }
  }, [])

  // the network is back: start over, so everything on screen is the user's own and editable again
  useEffect(() => {
    if (!offline) return
    const back = () => location.reload()
    window.addEventListener('online', back)
    return () => window.removeEventListener('online', back)
  }, [offline])

  function flash(text: string) {
    flashUndo(text)
  }

  /** A toast; with `undo` it stays 5 s and has "Отменить" (instead of asking "are you sure?" before). */
  function flashUndo(text: string, undo?: () => Promise<void>) {
    const id = Date.now() + Math.random()
    setToast({ id, text, undo })
    setTimeout(() => setToast((t) => (t?.id === id ? null : t)), undo ? 5000 : 2500)
  }

  /** A small win: toast + confetti + a success buzz. */
  function celebrate(text: string) {
    flash(text)
    haptic('success')
    const id = Date.now()
    setParty(id)
    setTimeout(() => setParty((p) => (p === id ? 0 : p)), 2200)
  }

  const bulkRequests=useRef(new Map<string,Promise<unknown>>())
  function bulkOnce<T>(key:string,run:()=>Promise<T>):Promise<T>{
    const active=bulkRequests.current.get(key)
    if(active)return active as Promise<T>
    const task=Promise.resolve().then(run).catch(e=>{
      if(unreachable(e))throw new Error('Связь прервалась. Проверь дневник перед повтором: запись могла сохраниться.')
      throw e
    }).finally(()=>bulkRequests.current.delete(key))
    bulkRequests.current.set(key,task)
    return task
  }
  const loadPast=useCallback(async(d:string)=>{
    try{
      const r=await api<FoodDay>(`/api/food-logs?day=${d}`)
      if(!r)throw new Error('No response')
      if(foodDateRef.current===d){setPastDay(withOptimistic(r,d));setPastUnavailable(false)}
    }catch{if(foodDateRef.current===d)setPastUnavailable(true)}
  },[withOptimistic])
  useEffect(()=>{
    if(!foodDate)return
    setPastDay(withOptimistic({date:foodDate,items:[],totals:{kcal:0,protein_g:0,fat_g:0,carbs_g:0}},foodDate))
    setPastUnavailable(true)
    void loadPast(foodDate)
  },[foodDate,withOptimistic,loadPast])
  async function refreshFood() {
    await refreshJournal()
    if (foodDate) await loadPast(foodDate)
  }
  function openDay(d: string) {
    setPastDay(null);setPastUnavailable(d!==localDay())
    const next=d===localDay()?'':d;foodDateRef.current=next;setFoodDate(next)
  }

  /** The entry shows in the diary at once (if the product is known — it always is from search, recent, favourites);
   * the server confirms in the background. No network: it waits in the offline queue; a refusal takes it back out. */
  /** Returns an undo: takes the entry back wherever it got to (on screen, in the offline queue, on the server). */
  async function addFood(productId:number,grams:number,meal:MealType,slot?:string|null,counted?:{unit:string;qty:number},name=''):Promise<()=>Promise<void>>{
    const date=foodDate||localDay()
    const body=makeFoodRequest(productId,grams,meal,slot,counted,date,localDay(),new Date().toTimeString().slice(0,5))
    const p=known.get(productId)
    const tempId=-Math.round(Date.now()*1000+Math.random()*1000)
    const update=(change:(d:FoodDay)=>FoodDay)=>{
      if(date===localDay())setFoodDay(d=>d.date===date||!d.date?change(d):d)
      else setPastDay(d=>foodDateRef.current===date&&d?.date===date?change(d):d)
    }
    const remove=()=>{optimistic.current.delete(tempId);update(d=>withItems(d,d.items.filter(i=>i.id!==tempId&&i.client_request_id!==body.client_request_id)))}
    let preview:FoodItem|undefined
    if(p){
      const k=grams/100
      preview={id:tempId,client_request_id:body.client_request_id,meal_type:meal,snack_slot:body.snack_slot,amount_g:grams,
        logged_at:new Date().toISOString(),product:p,unit:counted?.unit??null,qty:counted?.qty??null,
        kcal:p.kcal*k,protein_g:p.protein_g*k,fat_g:p.fat_g*k,carbs_g:p.carbs_g*k}
      optimistic.current.set(tempId,{date,item:preview})
      update(d=>mergeProvisionalFood(d,[preview!]))
      haptic('success')
    }
    const dropPath='/api/food-logs/by-request/'+body.client_request_id
    const undo=async()=>{
      const stillQueued=pending().some(j=>j.body?.client_request_id===body.client_request_id)
      if(stillQueued){
        if(!enqueue({path:dropPath,method:'DELETE',kind:'food',name:name||p?.name,foodInfo:{date,grams}}))throw new Error('Не удалось сохранить отмену офлайн')
        setQueued(pending().length);remove();return
      }
      try{await api(dropPath,{method:'DELETE'})}catch(e){
        if(!unreachable(e))throw e
        if(!enqueue({path:dropPath,method:'DELETE',kind:'food',name:name||p?.name,foodInfo:{date,grams}}))throw new Error('Не удалось сохранить отмену офлайн')
        setQueued(pending().length)
      }
      remove()
      await refreshFood().catch(()=>{})
    }
    let r:(FoodItem&{xp_awarded:number})|null
    try{
      r=await api<FoodItem&{xp_awarded:number}>('/api/food-logs',postJson(body))
      if(!r?.id)throw new Error('Нет подтверждения записи')
    }catch(e){
      if(!unreachable(e)){remove();throw e}
      const q=enqueue({path:'/api/food-logs',kind:'food',name:name||p?.name,local:tempId,body,
        ...(preview?{foodPreview:{date,item:preview}}:{})})
      if(!q){remove();throw new Error('Не удалось сохранить запись офлайн')}
      optimistic.current.delete(tempId);setQueued(pending().length)
      flash('Нет связи. Запишем, как только она появится')
      return undo
    }
    optimistic.current.delete(tempId)
    const accepted=r.product?r:preview?{...preview,id:r.id}:null
    if(accepted)update(d=>withItems(d,[...d.items.filter(i=>i.id!==tempId&&i.id!==accepted.id&&i.client_request_id!==body.client_request_id),accepted]))
    if(!p)haptic('success')
    flash(r.xp_awarded?`Добавлено · +${r.xp_awarded} XP`:'Добавлено')
    await refreshFood().catch(()=>{})
    return undo
  }

  function flashBulk(text:string,requestId:string,date:string){
    const owner=accountOwner()
    flashUndo(text,async()=>{
      if(accountOwner()!==owner)throw new Error('Аккаунт изменился')
      const undo=await submitBulkUndo(requestId,date,api)
      if(undo.queued){flash('Отмена ждёт связи · отправим автоматически');return}
      await refreshJournal().catch(()=>{})
      if(foodDateRef.current)await loadPast(foodDateRef.current).catch(()=>{})
      flash('Отменено')
    })
  }

  /** "Повторить вчерашний завтрак": the meal of this hour is empty today and was logged yesterday. */
  function repeatOffer() {
    const meal = mealNow()
    const y = yesterday?.meals[meal]
    if (!yesterday || !y || foodDay.items.some((i) => i.meal_type === meal)) return null
    return { title: `Повторить вчерашний ${MEALS[meal].toLowerCase()}`, kcal: y.kcal, run: () => copyMeal(yesterday.date, meal) }
  }

  async function copyMeal(fromDay: string, meal: MealType) {
    const date=foodDate||localDay()
    return bulkOnce(`copy:${date}:${fromDay}:${meal}`,async()=>{
    const result=await submitBulkFood('/api/food-logs/copy',{from_day:fromDay,meal_type:meal,to_day:date},'Повтор приёма пищи',api)
    if(result.queued){flashBulk('Повтор ждёт связи · отправим автоматически',result.requestId,date);return}
    const r=result.value
    await refreshFood().catch(()=>{})
    flashBulk(r.xp_awarded ? `Повторено · +${r.xp_awarded} XP` : 'Повторено',result.requestId,date)
    })
  }

  async function logSet(setId: number, meal: MealType, slot: string | null) {
    const date=foodDate||localDay()
    return bulkOnce(`set:${date}:${setId}:${meal}:${slot??''}`,async()=>{
    const result=await submitBulkFood(`/api/meal-sets/${setId}/log`,{meal_type:meal,snack_slot:slot,day:date},'Набор продуктов',api)
    if(result.queued){flashBulk('Набор ждёт связи · отправим автоматически',result.requestId,date);return 'queued' as const}
    const r=result.value
    await refreshFood().catch(()=>{})
    flashBulk(r.xp_awarded ? `Набор добавлен · +${r.xp_awarded} XP` : 'Набор добавлен',result.requestId,date)
    })
  }

  async function logBatch(meal: MealType, items: { product_id: number; amount_g: number }[]) {
    const date=foodDate||localDay()
    return bulkOnce(`batch:${date}:${meal}:${JSON.stringify(items)}`,async()=>{
    const result=await submitBulkFood('/api/food-logs/batch',{meal_type:meal,items,day:date},'Блюдо NEX',api)
    if(result.queued){flashBulk('Блюдо ждёт связи · отправим автоматически',result.requestId,date);return}
    const r=result.value
    await refreshFood().catch(()=>{})
    flashBulk(r.xp_awarded ? `Записано · +${r.xp_awarded} XP` : 'Записано',result.requestId,date)
    })
  }

  async function aiMealDone(xpAwarded:number,requestId?:string,queued?:boolean,date=localDay()) {
    if(!queued)await refreshJournal().catch(()=>{})
    const text=queued?'Блюдо ждёт связи · отправим автоматически':xpAwarded?`Добавлено · +${xpAwarded} XP`:'Добавлено'
    if(requestId)flashBulk(text,requestId,date);else flash(text)
  }

  async function changeGrams(id: number, grams: number) {
    await api(`/api/food-logs/${id}`, { ...postJson({ amount_g: grams }), method: 'PATCH' })
    await refreshFood().catch(()=>{})
  }

  async function moveFood(id: number, meal: MealType) {
    await api(`/api/food-logs/${id}`, { ...postJson({ meal_type: meal }), method: 'PATCH' })
    await refreshFood().catch(()=>{})
    flash(`Перенесено в «${MEALS[meal]}»`)
  }

  /** "Скопировать на сегодня" from a past day of the diary. */
  async function copyToToday(item:FoodItem){
    const date=localDay()
    return bulkOnce(`copyItem:${date}:${item.id}`,async()=>{
    const body={...makeFoodRequest(item.product.id,item.amount_g,item.meal_type,item.snack_slot,item.unit&&item.qty?{unit:item.unit,qty:item.qty}:undefined,date,date,new Date().toTimeString().slice(0,5)),copy_from_log_id:item.id}
    try{
      const r=await api<FoodItem&{xp_awarded:number}>('/api/food-logs',postJson(body))
      if(!r?.id)throw new Error('Нет подтверждения записи')
      await refreshJournal().catch(()=>{})
      flash(r.xp_awarded?`Скопировано на сегодня · +${r.xp_awarded} XP`:'Скопировано на сегодня')
    }catch(e){
      if(!unreachable(e))throw e
      const local=-Math.round(Date.now()*1000+Math.random()*1000)
      const preview={...item,id:local,client_request_id:body.client_request_id,snack_slot:body.snack_slot,logged_at:new Date().toISOString()}
      if(!enqueue({path:'/api/food-logs',kind:'food',name:item.product.name,local,body,foodPreview:{date,item:preview}}))throw new Error('Не удалось сохранить копию офлайн')
      setFoodDay(d=>mergeProvisionalFood(d,[preview]));setQueued(pending().length);flash('Нет связи. Копия ждёт отправки')
    }
    })
  }

  /** Deleted at once; "Отменить" puts the same entry back (same meal, snack, day, amount). */
  async function deleteFood(id: number) {
    return bulkOnce(`deleteFood:${id}`,async()=>{
    const item = (foodDate ? pastDay : foodDay)?.items.find((i) => i.id === id)
    const originalDay=foodDate||localDay()
    const drop = (d: FoodDay) => withItems(d, d.items.filter((i) => i.id !== id)) // gone at once; the server follows
    if (foodDate) setPastDay((d) => d && drop(d)); else setFoodDay(drop)
    try{await api(`/api/food-logs/${id}`,{method:'DELETE'})}catch(e){
      if(item){const restore=(d:FoodDay)=>withItems(d,[...d.items.filter(i=>i.id!==id),item]);if(originalDay===localDay())setFoodDay(restore);else setPastDay(d=>d?.date===originalDay?restore(d):d)}
      flash('Не удалось удалить запись. Попробуй ещё раз');throw e
    }finally{void refreshFood().catch(()=>{})}
    if(item)flashUndo(`Удалено: ${item.product.name}. Отмена создаст новую запись по текущим КБЖУ продукта.`,async()=>{
      await api('/api/food-logs',postJson(makeFoodRequest(item.product.id,item.amount_g,item.meal_type,item.snack_slot,item.unit&&item.qty?{unit:item.unit,qty:item.qty}:undefined,originalDay,localDay(),new Date().toTimeString().slice(0,5))))
      await refreshFood()
    })
    })
  }

  useEffect(() => {
    if (!canEdit) return
    const t = setTimeout(() => { syncCatalog().catch(() => {}) }, 2000) // after the first screen: not competing with it
    return () => clearTimeout(t)
  }, [canEdit])

  // offline entries go out when the connection is back (and on every start)
  useEffect(() => {
    if (!canEdit) return
    let busy = false
    const send = async () => {
      if (busy || !pending().length) return
      busy = true
      const owner=accountOwner()
      const beforeRejected=new Set(rejectedFood(owner).map(r=>r.key))
      const beforeRejectedWater=new Set(rejectedWater(owner).map(r=>r.key))
      const before=pending().map(j=>j.queueKey).join('|')
      const confirmed: {date:string;item:FoodItem}[]=[]
      const removed=new Set<string>()
      let habitXp=0
      const n=await flush(async(path,init)=>{
        const r=await api<FoodItem>(path,init)
        if(path.startsWith('/api/habits/')&&habitReceipt(r))habitXp+=r.xp_awarded-r.xp_revoked
        if(path==='/api/food-logs'){if(!r?.id)throw new Error('Нет подтверждения записи');if(r.product){const body=JSON.parse(String(init.body));confirmed.push({date:body.day??localDay(),item:r})}}
        if(path.startsWith('/api/food-logs/by-request/')&&init.method==='DELETE')removed.add(path.split('/').at(-1)!)
        return r
      }).finally(()=>{busy=false})
      if(accountOwner()!==owner)return
      setQueued(pending().length)
      const refused=rejectedFood(owner).filter(r=>!beforeRejected.has(r.key)).length
      const refusedWater=rejectedWater(owner).filter(r=>!beforeRejectedWater.has(r.key)).length
      if(before!==pending().map(j=>j.queueKey).join('|')||n||refused||refusedWater){
        const reconcile=(d:FoodDay)=>{
          const day=d.date||localDay()
          const hidden=new Set([...removed,...pendingFoodUndoIds()])
          let next=withItems(d,d.items.filter(i=>(i.id>=0||optimistic.current.has(i.id))&&(!i.client_request_id||!hidden.has(i.client_request_id))))
          next=mergeProvisionalFood(next,confirmed.filter(x=>x.date===day).map(x=>x.item),hidden)
          return withOptimistic(next,day)
        }
        setFoodDay(reconcile);setPastDay(d=>d&&reconcile(d))
        await refreshJournal().catch(()=>{});if(foodDateRef.current)await loadPast(foodDateRef.current).catch(()=>{})
        if(refused)flash(`Не удалось обработать записей питания: ${refused}. Причины в Питании`)
        else if(refusedWater)flash(`Не удалось обработать записей воды: ${refusedWater}. Причины на Главной`)
        else if(habitXp>0)celebrate(`Все привычки выполнены, +${habitXp} XP`)
        else if(habitXp<0)flash(`Отметка привычки снята · −${-habitXp} XP`)
        else if(n)flash(`Отправлено записей: ${n}`)
      }
    }
    send()
    const count = () => {setQueued(pending().length);refreshRejected(n=>n+1)}
    window.addEventListener(CHANGED, count)
    window.addEventListener('online', send)
    const timer = setInterval(send, 30_000)
    return () => { window.removeEventListener(CHANGED, count); window.removeEventListener('online', send); clearInterval(timer) }
  }, [canEdit, refreshJournal, loadPast, withOptimistic])

  useEffect(() => {
    if (!canEdit || usualFor.current === foodDay.items.length) return // the bootstrap brought it for this day
    let stale = false
    api<Usual | null>(`/api/usual?meal_type=${mealNow()}`).then((r) => { if (!stale) setUsual(r ?? null) }).catch(() => {})
    return () => { stale = true }
  }, [canEdit, foodDay.items.length])

  async function logUsual(u: Usual) {
    const date=localDay()
    return bulkOnce(`usual:${date}:${u.meal_type}:${JSON.stringify(u.items)}`,async()=>{
    const result=await submitBulkFood('/api/food-logs/batch',{meal_type:u.meal_type,items:u.items,day:date},'Обычный приём пищи',api)
    if(result.queued){setUsual(null);flashBulk('Приём пищи ждёт связи · отправим автоматически',result.requestId,date);return}
    const r=result.value
    haptic('success')
    setUsual(null)
    await refreshJournal().catch(()=>{})
    flashBulk(r.xp_awarded ? `Записано · +${r.xp_awarded} XP` : 'Записано',result.requestId,date)
    })
  }

  async function saveMeasurement(m: MeasurementInput) {
    const r = await api<{ xp_awarded: number }>('/api/measurements', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(m),
    })
    await refreshJournal()
    flash(r?.xp_awarded ? `Замер сохранён · +${r.xp_awarded} XP` : 'Замер сохранён')
  }

  async function deleteMeasurement(id: number) {
    const m = measurements.find((x) => x.id === id)
    await api(`/api/measurements/${id}`, { method: 'DELETE' })
    await refreshJournal()
    if (m) flashUndo('Замер удалён', async () => { // the same values on the same day
      const { id: _, ...back } = m
      await api('/api/measurements', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(back) })
      await refreshJournal()
    })
  }

  async function workoutChanged(xpAwarded: number) {
    await refreshJournal()
    if (xpAwarded) flash(`Тренировка завершена · +${xpAwarded} XP`)
  }

  /** Shown at once (the glass fills on tap), the server confirms after; "Отменить" on the toast takes it back. */
  async function changeWater(delta: number, undoable = delta > 0, day = localDay()) {
    if(!delta)return
    haptic('light')
    const before = water
    const optimistic=()=>{if(day===localDay())setWater(w=>({...w,ml:Math.max(0,Math.min(6000,w.ml+delta))}))}
    if(!canEdit){if(!tg?.initData)optimistic();return} // a genuine guest demo remains local-only
    let persisted=false
    try {
      const result=await submitWater(delta,day,(path,init)=>api(path,init),()=>{persisted=true;optimistic()})
      if(accountOwner()!==owner)return
      if(result.queued){flash('Вода ждёт связи · отправим автоматически');return}
      const r=result.value
      if(day!==localDay()){await refreshJournal().catch(()=>{});return}
      // A rapid second tap waits behind the first one; its not-yet-sent delta must stay visible.
      const later=pending().filter(j=>j.kind==='water'&&j.body?.day===day&&!rejectedWater().some(error=>error.key===j.queueKey))
      const ml=later.reduce((value,j)=>Math.max(0,Math.min(6000,value+Number(j.body?.delta_ml??0))),r.ml)
      setWater({...r,ml})
      if (undoable && !(before.ml < r.goal_ml && r.ml >= r.goal_ml)) flashUndo(`+${delta} мл воды`, () => changeWater(-delta, false, day))
      if (before.ml < r.goal_ml && r.ml >= r.goal_ml) celebrate(r.xp_awarded ? `Норма воды выполнена, +${r.xp_awarded} XP` : 'Норма воды выполнена 💧')
      if (r.xp_revoked) flash(`Вода ниже нормы · −${r.xp_revoked} XP`)
      if (r.xp_awarded || r.xp_revoked) await refreshJournal().catch(()=>{})
      else api<{ streak: number; days: WeekDay[] }>('/api/week').then(wk=>wk&&setWeek(wk)).catch(()=>{})
    }catch(e){
      if(accountOwner()!==owner)return
      if(persisted&&day===localDay()){
        setWater(w=>({...w,ml:Math.max(0,Math.min(6000,w.ml-delta))}))
        void refreshJournal().catch(()=>{})
      }
      flash(e instanceof Error&&e.message?e.message:'Вода не отметилась. Попробуй ещё раз')
    }
  }

  function habitsChanged(list: Habit[], receipt?:HabitReceipt) {
    setHabits(receipt?overlayHabitChecks(list,localDay(),owner):list)
    if(!receipt)return // optimistic tick: no XP toast or server refresh yet
    setHabitRewardXp(receipt.reward_xp)
    if(receipt.xp_awarded)celebrate(`Все привычки выполнены, +${receipt.xp_awarded} XP`)
    if(receipt.xp_revoked)flash(`Дневная цель по привычкам не выполнена · −${receipt.xp_revoked} XP`)
    if(receipt.xp_awarded||receipt.xp_revoked)void refreshJournal().catch(()=>{})
    else api<{ streak: number; days: WeekDay[] }>('/api/week').then((wk) => wk && setWeek(wk)).catch(() => {})
  }

  function selectProgram(id: number | null, sync = true) {
    setProgramId(id)
    if (sync) api('/api/settings', putJson({ program_id: id })).catch(() => {})
    if(accountOwner()===owner){if(id)writePrivate(PROGRAM_KEY,id,owner);else removePrivate(PROGRAM_KEY,owner)}
  }

  const program = programs?.find((p) => p.id === programId)
  const unlocked = (code: string) => ach.items.some((a) => a.code === code && a.unlocked_at)

  const go = (t: Tab,openRewards=false) => {
    setProfileRewards(t==='profile'&&openRewards)
    if (faqOpen) setFaqOpen(false)
    if (healthOpen) setHealthOpen(false)
    if (habitsOpen) setHabitsOpen(false)
    if (t === tab) return
    haptic('select')
    const d = Math.sign(TAB_ORDER.indexOf(t) - TAB_ORDER.indexOf(tab))
    tabSwitch(() => {
      setDir(d)
      setFoodIntent(null)
      setFoodDate('')
      setTab(t)
      window.scrollTo(0, 0)
    })
  }
  const warmed = useRef({ workouts: false, stats: false })
  const consentGate = Boolean(canEdit && consent && !consent.ok)
  useEffect(() => {
    if (loading || tab !== 'home' || editing || consentGate) return
    return scheduleMobileWarm(() => {
      // This is optional only: direct navigation always loads its own route regardless of link.
      if (!warmed.current.workouts) { warmed.current.workouts = true; void import('./Workouts').catch(() => {}) }
      if (canEdit && !offline && !warmed.current.stats) { warmed.current.stats = true; prefetchStats() }
    })
  }, [loading, tab, editing, canEdit, offline, consentGate])

  async function saveProfile(p: ProfileData) {
    // Outside Telegram (demo) there is no account: keep answers in memory only.
    const saved = await api<ProfileData>('/api/profile', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(p),
    })
    const resultProfile = saved ?? { ...p, weight_goal_start_kg: p.target_weight_kg==null?null:me?.target_weight_kg===p.target_weight_kg?me?.weight_goal_start_kg??p.weight_kg:p.weight_kg, targets: calculateTargets(p) }
    setMe(resultProfile)
    let recommendation: Recommendation | null = null
    if (saved) {
      try {
        const result = await api<{ recommended_program: Recommendation | null }>('/api/auth', { method: 'POST' })
        recommendation = result?.recommended_program ?? null
        setRecommended(recommendation)
      } catch { setRecommended(null) }
      refreshJournal().catch(() => {})
    }
    setProfileResult({ profile: resultProfile, recommendation })
    setEditing(false)
    window.scrollTo(0, 0)
  }

  useEffect(() => {
    if (tab !== 'workouts' && !profileResult) {setOpenAdaptiveFromProfile(null);setOpenProgramsFromProfile(false)}
  }, [tab, profileResult])

  if(accountDeleted)return <div className="app"><main className="screen"><h1>Аккаунт удалён</h1><p>Данные аккаунта удалены с сервера. Чтобы начать заново, открой NEXTLY из Telegram.</p><button className="btn" onClick={()=>tg?.close?.()}>Закрыть</button></main></div>

  if (profileResult) {
    const targets = profileResult.profile.targets_base ?? profileResult.profile.targets
    const suggestion = programs?.find(p => p.id === profileResult.recommendation?.program_id)
    const p=profileResult.profile
    const minors=YEAR-p.birth_year<=18
    const restricted=minors||Boolean(p.injury)
    const finish = (destination: Tab) => { setProfileResult(null); go(destination) }
    const ready = () => {setOpenAdaptiveFromProfile(null);setOpenProgramsFromProfile(true);finish('workouts')}
    return <div className="app"><main className="screen profile-results basic-results">
      <header><span className="basic-results-kicker">NEXTLY / МОЯ АНКЕТА</span><h1>Твои первые <em>ориентиры</em></h1><p className="sub">Анкета сохранена. Ты сам выбираешь, с чего начать.</p></header>
      <ProfilePoster profile={p} targets={minors?undefined:targets} restricted={restricted} program={suggestion?.name}/>
      {minors&&<p className="sub">Для твоего возраста нужна индивидуальная оценка питания специалистом.</p>}
      <section className="basic-results-training"><h2>Тренировки</h2>

        {suggestion&&!restricted?<><div className="profile-results-program">{suggestion.name}</div><p className="sub">{profileResult.recommendation?.reasons.join(' · ')}</p><p className="sub">Это готовая программа, не индивидуальный план. Посмотри упражнения и выбери её, если подходит.</p></>:<p className="sub">{restricted?'Персональная нагрузка требует оценки специалистом. Готовые программы можно изучить, не начиная занятие.':p.experience?'Выбери готовую программу по уровню и доступному инвентарю. Точный план можно составить позже.':'Начать можно с готовых программ для новичков. Уточнять силовые показатели сейчас не нужно.'}</p>}
      </section>
      <button className="btn" onClick={ready}>Посмотреть готовые программы</button>
      <button className="btn btn-ghost" onClick={() => finish('food')}>Перейти к питанию</button>
      {canEdit&&!restricted&&<section className="basic-results-personal"><h2>Хочешь точнее?</h2><p className="sub">Персональный план учитывает инвентарь, силовую цель, расписание и прогресс. Можно настроить позже в разделе «Моя цель».</p><button className="link" onClick={()=>{setOpenProgramsFromProfile(false);setOpenAdaptiveFromProfile('onboarding');finish('workouts')}}>Настроить персональный план →</button></section>}
      <button className="link profile-results-close" onClick={() => finish('profile')}>Вернуться в профиль</button>
    </main></div>
  }

  if (canEdit && consent && !consent.ok) {
    return <div className="app"><Consent key={consent.version ?? "legacy"} url={consent.url} docs={consent.docs} version={consent.version} hadHealth={consent.health} onDone={async (health, ai) => {
      if (!consent.docs) { setConsent({ ...consent, ok: true, health, ai }); return }
      // A stale account receives a blank consent-only bootstrap. Load the real records
      // before continuing, rather than treating an existing user as a new profile.
      const b = await api<Bootstrap>(`/api/bootstrap?meal_type=${mealNow()}`, { method: 'POST' })
      if (!b || accountOwner() !== owner || !b.auth.settings.consent) throw new Error('Consent refresh failed')
      knownLevel.current = b.auth.progress.level; knownXp.current = b.auth.progress.xp
      if (b.auth.settings.program_id !== undefined) selectProgram(b.auth.settings.program_id, false)
      setEditing(!b.auth.profile)
      apply(b); saveSnapshot(b,owner);void refreshEconomy(b.auth.economy_preview)
    }} /></div>
  }

  if (editing) {
    return (
      <div className="app">
        <Questionnaire initial={me} health={consent?.health ?? !canEdit} onSave={saveProfile} onCancel={me ? () => setEditing(false) : undefined} />
      </div>
    )
  }

  const academyAvailable=academyEnabled&&Boolean(economy)&&canEdit&&!offline
  const academyVisible=Boolean(academyAvailable&&academyOpen)
  const localHealth=canEdit&&isLocalSleepDev()&&Boolean(tgUser)
  const openAcademyFaq=(topic:string,questionId?:number)=>setAcademyOpen({faq:{topic,questionId,contextual:true}})
  const openHealth=()=>{healthScroll.current=window.scrollY;setProgressView('body');setHealthOpen(true);window.scrollTo(0,0)}
  const closeHealth=()=>{setHealthOpen(false);setProgressView('body');requestAnimationFrame(()=>window.scrollTo(0,healthScroll.current))}
  const academyEntry=(title:string,detail:string,course?:string,lesson?:string,compact=false)=>academyAvailable?<AcademyEntry title={title} detail={detail} compact={compact} onClick={()=>setAcademyOpen({course,lesson})}/>:undefined
  return (
    <div className="app">
      <main inert={academyVisible} aria-hidden={academyVisible||undefined} className="screen" data-screen={tab} key={tab} style={{ '--dir': dir } as React.CSSProperties}>
        {!tg?.initData&&!offline&&<p className="demo-banner" role="status">Демо-режим · пример данных</p>}
        {offline && <div className="offline-banner" role="alert">
          <span>{offline === 'demo' ? 'Нет связи. Это пример — твои данные появятся, когда вернётся интернет.' : 'Нет связи. Показываем данные с прошлого входа, изменить их пока нельзя.'}</span>
          <button className="link" onClick={() => location.reload()}>Повторить</button>
        </div>}
        {tab === 'home' && canEdit && rejectedWater().length>0 && <section className="card" role="alert">
          <h3>Не удалось записать воду</h3>
          {rejectedWater().map(r=><div key={r.key} className="offline-banner">
            <span>{r.day??'Дата неизвестна'} · {r.deltaMl>0?'+':''}{r.deltaMl} мл<br/>{r.reason}</span>
            <button type="button" className="link" aria-label="Убрать сообщение о воде" onClick={()=>{if(!dismissRejectedWater(r.key))flash('Не удалось убрать сообщение')}}>Убрать</button>
          </div>)}
        </section>}
        {tab === 'home' && habitsOpen && canEdit && (
          <Habits onAcademyFaq={academyAvailable?openAcademyFaq:undefined} habits={habits} rewardXp={habitRewardXp} targetXp={economy?15:20} onChange={habitsChanged} onQueued={() => setQueued(pending().length)} onBack={() => setHabitsOpen(false)} />
        )}
        {tab === 'profile' && faqOpen && <Faq onBack={() => { setFaqOpen(false); window.scrollTo(0, 0) }} />}
        {tab === 'home' && !(habitsOpen && canEdit) && <UpdateNotice />}
        {tab === 'home' && !(habitsOpen && canEdit) && (
          <Home loading={loading} name={name} level={xp.level} boostUntil={boostUntil} streak={week.streak} targets={me?.targets} day={foodDay} program={program} trainingDays={me?.training_days} yesterday={week.days.length > 1 ? week.days[week.days.length - 2] : null} logs={logs}
            water={water} onCheckin={economy?()=>{void refreshJournal().catch(()=>{})}:undefined} aiEnabled={aiEnabled} canEdit={canEdit} tTip={me?.t_tip}
            onFood={(i) => { go('food'); setFoodIntent(i) }} onNutrition={() => go('food')} onWorkouts={() => go('workouts')} onWater={changeWater}
            quests={canEdit && !economy && quests && <Quests week={quests} />}
            onHabits={canEdit ? () => { setHabitsOpen(true); window.scrollTo(0, 0) } : undefined} habitsDone={[habits.filter((h) => h.done).length, habits.length]} habits={habits}
            weight={canEdit && <QuickWeight measurements={measurements} onSave={saveMeasurement} goal={me?.target_weight_kg} />}
            repeat={canEdit && !usual ? repeatOffer() : null}
            usual={canEdit && usual ? { meal: MEALS[usual.meal_type], title: usual.title, kcal: usual.kcal, run: () => logUsual(usual).catch(() => flash('Не записалось. Попробуй ещё раз')) } : null}
            firstSteps={canEdit ? [
              { key: 'meal', title: 'Запиши первый приём пищи', hint: aiEnabled ? 'Можно просто сфотографировать тарелку' : 'Найди продукт или блюдо в поиске',
                done: unlocked('first_meal') || foodDay.items.length > 0, action: () => { go('food'); setFoodIntent(aiEnabled ? 'photo' : 'search') } },
              { key: 'water', title: 'Отметь стакан воды', hint: 'Нажми — добавим 250 мл',
                done: water.ml > 0 || week.days.some((d) => d.water_ml > 0), action: () => changeWater(250) },
              { key: 'program', title: 'Выбери программу', hint: recommended ? 'Подобрали подходящую по анкете' : 'Готовую или свою',
                done: programId !== null, action: () => go('workouts') },
              { key: 'workout', title: 'Проведи первую тренировку', hint: 'Отмечай подходы прямо во время занятия',
                done: unlocked('first_workout') || logs.some((l) => l.completed_at), action: () => go('workouts') },
            ] : []}
            intro={canEdit && <><HomeScreenOffer />{invites && invites.teams + invites.challenges + invites.duels > 0 && (
              <button className="card invite-card" onClick={() => { setInvites(null); setProgressView('friends'); go('progress') }}>
                <b>Друзья ждут ответа</b>
                <span className="sub">{[invites.teams && `в команду: ${invites.teams}`, invites.challenges && `в челлендж: ${invites.challenges}`, invites.duels && `на дуэль: ${invites.duels}`].filter(Boolean).join(', ')}</span>
              </button>)}
            </>} />
        )}
        {tab === 'food' && <Food day={foodDate ? pastDay ?? { date: foodDate, items: [], totals: { kcal: 0, protein_g: 0, fat_g: 0, carbs_g: 0 } } : foodDay}
          academy={academyEntry("Как понимать этикетки?","Осознанное питание · Академия NEX","nutrition",undefined,true)} date={foodDate || localDay()} onDate={openDay} queued={queued} legacyQueued={canEdit&&hasUnownedQueue()} pastIncomplete={!!foodDate&&pastUnavailable} rejected={canEdit?rejectedFood():[]} onDismissRejected={dismissRejectedFood} onMove={moveFood} onCopyToday={copyToToday} targets={me?.targets} canEdit={canEdit} healthConsent={consent?.health} profile={me} onAdd={addFood} onDelete={deleteFood} onGrams={changeGrams} aiEnabled={aiEnabled} onAiDone={aiMealDone} intent={foodIntent} onCopy={copyMeal} onLogSet={logSet} onSaved={flash} onLogBatch={logBatch} onPlanLogged={refreshJournal} />}
        {tab === 'workouts' && (
          <Suspense fallback={<Skeletons rows={3} />}>
          <BodySex value={me?.sex ?? 'male'}><Workouts programs={programs} logs={logs} programId={programId} onSelectProgram={selectProgram} recommended={recommended}
            academy={academyEntry("Как выбрать рабочий вес?","Разумная нагрузка · Академия NEX","training","training.effort",true)}
            academyRecovery={academyEntry("Как понять готовность мышц?","Баланс · Академия NEX","recovery","recovery.signals",true)}
            onAcademyFaq={academyAvailable?openAcademyFaq:undefined}
            onAcademyTraining={academyAvailable?()=>setAcademyOpen({course:'training',lesson:'training.effort'}):undefined}
            canEdit={canEdit} profile={me} onChanged={workoutChanged} onProgramsChange={setPrograms} onRecord={(t) => { celebrate(t); refreshJournal().catch(() => {}) }}
            openAdaptiveOnEntry={openAdaptiveFromProfile}
            openProgramsOnEntry={openProgramsFromProfile}
            onAdaptiveEntryClose={returnToProfile=>{setOpenAdaptiveFromProfile(null);if(returnToProfile){setProgressView('body');go('progress')}}}
            onTrainingIntake={training_intake => { setMe(p => p ? {...p, training_intake} : p) }}
            onMinimize={() => go('home')} /></BodySex>
          </Suspense>
        )}
        {tab === 'progress' && healthOpen&&localHealth&&tgUser&&<HealthPreview devId={tgUser.id} backLabel="Мои данные" onBack={closeHealth}/>}
        {tab === 'progress' && !(healthOpen&&localHealth) && (
          <Progress start={progressView} onAwardsClose={() => {setProgressView(undefined);go('profile',awardsFromRewards.current&&Boolean(economy));awardsFromRewards.current=false}} onTitle={async code => {
            await api('/api/achievements/title', putJson({ code }))
            setAch(a => ({ ...a, items: a.items.map(i => ({ ...i, title_selected: i.code === code })) }))
          }} onShowcase={async (codes, pinned) => {
            await api('/api/achievements/showcase', putJson({ showcase: codes, pinned }))
            setAch(a => ({ ...a, items: a.items.map(i => ({ ...i, pinned: i.code === pinned, featured: codes.includes(i.code) })) }))
          }} canEdit={canEdit} achievements={ach.items} freezes={ach.freezes}
            weightGoal={me?.target_weight_kg}
            onRecap={canEdit && week.days.length===7 ? () => setRecapAsked(true) : undefined}
            top={aiEnabled && <AiSummary /> }
            aboutMe={<MyData data={me} weights={[...measurements].filter(m => m.weight_kg != null).sort((a, b) => a.measured_on.localeCompare(b.measured_on)).map(m => m.weight_kg as number)} onEdit={() => setEditing(true)}
              onHealth={localHealth?openHealth:undefined}
              activeGoal={me ? trainingGoalTitle(me.goal,program?.training_context?.request?.goal) : undefined}
              onGoal={me?()=>{setOpenAdaptiveFromProfile('profile');go('workouts')}:undefined} />}
            bodyTop={canEdit && me && <EnergyCard compact calories={(me.targets_base ?? me.targets)?.calories} onNormChanged={() => {
              void refreshJournal().catch(()=>api<ProfileData>('/api/profile').then(p=>p&&setMe(p)).catch(()=>{}))
            }} />}
            body={<Body sex={me?.sex??'male'} measurements={canEdit ? measurements : demoMeasurements} canEdit={canEdit} hideWeight={canEdit} onSave={saveMeasurement} onDelete={deleteMeasurement} />} />
        )}
        {tab === 'profile' && !faqOpen && (
          <Profile academy={academyEntry("Академия NEX","Три основы и коллекция знаков")} onAcademy={academyAvailable?()=>setAcademyOpen({}):undefined} economy={economy} onEconomyChanged={economyChanged} synced={synced} progress={xp} onShopChanged={() => { refreshJournal().catch(() => {}) }} data={me} streak={week.streak}
            onEdit={() => setEditing(true)} onData={() => { setProgressView('body'); go('progress') }} theme={theme} canEdit={canEdit}
            awards={ach.items} rewardsOpen={profileRewards} onRewardsChange={open=>{setProfileRewards(open);window.scrollTo(0,0)}} onAwards={() => { awardsFromRewards.current=Boolean(economy&&profileRewards);setProgressView('awards'); go('progress') }}
            top={canEdit && <CoachClients />} share={canEdit && <ShareProgress />} faq={canEdit&&!academyAvailable && <FaqEntry onOpen={() => { setFaqOpen(true); window.scrollTo(0, 0) }} />} help={canEdit && <FeedbackCard />}
            privacy={canEdit && consent && <PrivacyCard consent={consent} onAi={(ai) => setConsent({ ...consent, ai })} onDeleted={()=>{setCanEdit(false);setAccountDeleted(true);setQueued(0)}} onHealth={(health) => {
              setConsent({ ...consent, health })
              if (!health && me) setMe({ ...me, allergies: [], injury: null })
            }} />} />
        )}
      </main>
      {!academyVisible && tab !== 'workouts' && <ActiveWorkoutBar onOpen={() => go('workouts')} />}
      {queued > 0 && tab !== 'food' && <p className="queued offline-bar" role="status">Ждут связи: {queued} — отправим автоматически</p>}
      {!academyVisible && recap && week.days.length > 0 && (
        <Suspense fallback={null}>
          <WeekRecap days={week.days} goal={(me?.targets_base ?? me?.targets)?.calories ?? null} streak={week.streak} weightDelta={weightChange(measurements,week.days[0].date,week.days.at(-1)!.date)}
            onClose={() => { markRecapSeen(); setRecapClosed(true); setRecapAsked(false) }} />
        </Suspense>
      )}
      <nav inert={academyVisible} aria-hidden={academyVisible||undefined} className="nav" aria-label="Основная навигация">
        <div className="nav-inner">
          {TABS.map((t) => (
            <button key={t.id} aria-label={t.label} title={t.label} onClick={() => { setProgressView(undefined); go(t.id) }} aria-current={tab === t.id ? 'page' : undefined}>
              <NavIcon tab={t.id} />
            </button>
          ))}
        </div>
      </nav>
      {toast && (
        <div className={toast.undo ? 'toast toast-undo' : 'toast'} role="status" key={toast.id}>
          <span>{toast.text}</span>
          {toast.undo && <button onClick={() => { const undo = toast.undo!; setToast(null); undo().catch(() => flash('Не получилось отменить. Попробуй ещё раз')) }}>Отменить</button>}
        </div>
      )}
      {xpFloat && <div className="xp-float" key={xpFloat.id} aria-hidden="true" onAnimationEnd={() => setXpFloat(null)}>+{xpFloat.n} XP</div>}
      {party > 0 && <Confetti key={party} />}
      {storyOffer && canEdit && canStory() && (
        <Sheet title="Неделя для истории" onClose={() => setStoryOffer(false)}>
          <p className="sub">Карточка с твоей серией, XP и тренировками за неделю — с твоей ссылкой-приглашением в подписи.</p>
          <button className="btn" onClick={() => { setStoryOffer(false); shareStory({ kind: 'week' }).catch(() => flash('Не получилось открыть истории')) }}>Опубликовать в истории</button>
        </Sheet>
      )}
      {!academyVisible && !reward && !recap && ach.new.length > 0 && ( // one window at a time: the badge waits for the recap to close
        <AchievementUnlocked {...ach.new[0]} more={ach.new.length - 1} onClose={() => {
          setAch((a) => ({ ...a, new: [] }))
          api('/api/achievements/seen', { method: 'POST' }).catch(() => {})
          refreshJournal().catch(() => {}) // +25 XP may have raised the level
        }} />
      )}
      {!academyVisible && reward && !recap && <Reward level={xp.level} levelXp={xp.level_xp} needed={xp.level_xp_needed} streak={week.streak} onClose={() => setReward(false)} />}
      {academyVisible&&academyOpen&&<Academy entryCourse={academyOpen.course} entryLesson={academyOpen.lesson} entryFaq={academyOpen.faq} onBack={()=>setAcademyOpen(null)} onEconomyChanged={economyChanged} onApply={target=>{setAcademyOpen(null);if(target==='food'||target==='workouts'||target==='home')go(target)}}/>}
    </div>
  )
}

/** Above the tab bar while a workout is left open: its name, the time since the start (or the rest left), back in one tap. */
function ActiveWorkoutBar({ onOpen }: { onOpen: () => void }) {
  const [a, setA] = useState(()=>loadActive())
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const sync = () => setA(loadActive())
    window.addEventListener(ACTIVE_EVENT, sync)
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => { window.removeEventListener(ACTIVE_EVENT, sync); clearInterval(t) }
  }, [])
  if (!a) return null
  const clock = (ms: number) => { const sec = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}` }
  const restEnd = Math.max(a.rest?.until ?? 0, a.restClock?.end ?? 0)
  const resting = restEnd > now
  return (
    <button className="active-workout" onClick={onOpen} aria-label={`Вернуться к тренировке «${a.title}»`}>
      <span className="active-workout-dot" aria-hidden="true" />
      <span className="step-text"><b>{a.title}</b><span className="sub">{resting ? `Отдых ${clock(restEnd - now)}` : `Идёт ${clock(now - a.startedAt)}`}</span></span>
      <span className="active-workout-go">Вернуться</span>
    </button>
  )
}
