import {accountOwner,readPrivate,writePrivate} from './accountCache'
import { Icon } from './icons'
import { useEffect, useMemo, useState } from 'react'
import { animate } from './motion'
import TasteDeck from './TasteDeck'
import { plural } from './plural'
import { api, postJson, putJson } from './telegram'
import { calculateTargets, mealProfileGuard, trainingCarbShifts, type Goal, type ProfileData } from './profile'
import { ALLERGY_CHIPS, budgetRange, CHILD, cookedFor, cookingAmounts, createMealPlan, DISLIKE_CHIPS, factorOf, lockedDishes, lockedPortions, mealBalance, rebuildDay, renewalVariety, reshuffle, replacementOptions, retime, swapIngredient, swapOptions, tagsOf, trainingFactors, type PlanInput, type MealPlan as GeneratedPlan } from './mealPrototype'
import MealRange from './MealRange'
import {foodCoverage} from './mealFoodQuality'
import PlanShopping from './PlanShopping'
import './MealOverview.css'
import './FoodJan01.css'
import { Mascot } from './Mascot'
import MealDay, { labels } from './MealDay'
import DishPhoto from './DishPhoto'
import { INGREDIENTS, pricesAge, RECIPES, shopCoverage, SHOPS, type Shop, APPLIANCES, type Appliance } from './mealCatalog'
import { repeatSaved } from './planDay'
import { mandatoryAllergies, renewRestrictions } from './mealRenewRestrictions'
import { useBack } from './back'
import { Chevron } from './ui'

type Preferences = { days: 1 | 3 | 7 | 14; goal: 'weight_loss' | 'maintenance' | 'mass_gain'; allergies: string; liked: string; disliked: string; budget: number | null; current_spend: number | null }
const DAYS: Record<number, string> = { 1: '1 день', 3: '3 дня', 7: '7 дней', 14: '14 дней' }
const GOALS: Record<Preferences['goal'], string> = { weight_loss: 'Снизить вес', maintenance: 'Поддерживать вес', mass_gain: 'Набрать вес' }
type Slot = 'breakfast' | 'lunch' | 'snack' | 'dinner'
const MAIN_MEALS:Slot[]=['breakfast','lunch','dinner']
type Diet = 'omnivore' | 'pescatarian' | 'vegetarian' | 'vegan'
const MEALS: { id: Slot; label: string }[] = [{ id: 'breakfast', label: 'Завтрак' }, { id: 'lunch', label: 'Обед' }, { id:'snack',label:'Перекус' }, { id: 'dinner', label: 'Ужин' }]
const DIETS: { id: Diet; label: string; description: string }[] = [{ id: 'omnivore', label: 'Всеядное', description: 'Ем разные продукты' }, { id: 'pescatarian', label: 'Пескетарианство', description: 'Ем рыбу и морепродукты' }, { id: 'vegetarian', label: 'Вегетарианство', description: 'Без мяса и рыбы' }, { id: 'vegan', label: 'Веганство', description: 'Только растительная пища' }]
const COOKING = [
  ['daily', 'Готовить раз в день', 'Ужин на 2 порции: вторая — обед на завтра. Завтраки по кругу'],
  ['batch', 'На несколько дней', 'Два блюда за раз: одно на обеды, другое на ужины'],
  ['varied', 'Разные блюда', 'Каждый приём — новое блюдо. Готовить чаще'],
] as const
const dayOptions = Object.values(DAYS)
const goalOptions = Object.values(GOALS)
const rub = (n: number) => `${Math.round(n).toLocaleString('ru-RU')} ₽`
const iso = (d: Date) => d.toLocaleDateString('sv-SE')
const shift = (day: string, n: number) => { const d = new Date(`${day}T12:00`); d.setDate(d.getDate() + n); return iso(d) }
const dayName = (day: string) => new Date(`${day}T12:00`).toLocaleDateString('ru-RU', { weekday: 'short', day: 'numeric', month: 'long' })
const PANTRY_KEY = 'nextly-pantry'
const SHOP_OF: Record<Shop, string> = { magnit: 'Магнита', auchan: 'Ашана', vkusvill: 'ВкусВилла' }
type Saved = { input: PlanInput; plan: GeneratedPlan; restrictions_changed?:boolean; start?: string | null; next_start?: string | null }
function AnswerGroup({ title, entries }: { title: string; entries: string[][] }) {
  return <section className="answer-group"><h2>{title}</h2><dl>
    {entries.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
  </dl></section>
}
const FORBIDDEN: Record<Diet, string[]> = { omnivore: [], pescatarian: ['meat', 'animalCollagen', 'gelatin'], vegetarian: ['meat', 'fish', 'shellfish', 'animalCollagen', 'gelatin'], vegan: ['meat', 'fish', 'shellfish', 'dairy', 'egg', 'honey', 'animalCollagen', 'gelatin'] }
/** Only dishes the chosen diet allows are offered to like: no goulash for a vegan. */
const fitsDiet = (r: typeof RECIPES[number], diet: Diet) => !r.ingredients.some(i => INGREDIENTS[i.product].tags.some((t: string) => FORBIDDEN[diet].includes(t)))
// what the profile already knows is not asked again: it's on the review screen, where it can be changed
/** The plan's sum without a chosen shop: one big chain's regular prices, said plainly to be a market average. */
const AVERAGE_PRICES = `Смета по справочным ценам (база от ${pricesAge().date} и оценочные значения), без онлайн-проверки наличия и стоимости в твоём магазине.`
const goalForLabel=(label:string|undefined,profileGoal:Goal):Goal=>label===GOALS.weight_loss?(profileGoal==='fat_loss'?'fat_loss':'weight_loss'):label===GOALS.mass_gain?(profileGoal==='muscle_gain'?'muscle_gain':'mass_gain'):label===GOALS.maintenance?'maintenance':profileGoal
const ALL_KITCHEN: Appliance[] = ['oven', 'blender', 'microwave']
type StepId = 'days' | 'goal' | 'persons' | 'meals' | 'cooking' | 'kitchen' | 'budget' | 'sex' | 'diet' | 'tastes' | 'limits'

export default function MealPlan({ onClose, showSaved = false, renew = false, canEdit = false, healthConsent = true, profile = null, onRequirePro }: {
  onClose: () => void; showSaved?: boolean; renew?: boolean; canEdit?: boolean; healthConsent?: boolean; profile?: ProfileData | null; onRequirePro?: (action: () => void) => void
}) {
  useBack(onClose)
  const withPro = (action: () => void) => onRequirePro ? onRequirePro(action) : action()
  const [view, setView] = useState<'form' | 'review' | 'result' | 'loading' | 'stale'>(showSaved || renew ? 'loading' : 'form')
  const [step, setStep] = useState(0)
  const [dayIndex, setDayIndex] = useState<number | null>(null)
  const [days, setDays] = useState('7 дней')
  const [goal, setGoal] = useState(profile?.goal === 'weight_loss' || profile?.goal === 'fat_loss' ? GOALS.weight_loss : profile?.goal === 'muscle_gain' || profile?.goal === 'mass_gain' ? GOALS.mass_gain : GOALS.maintenance)
  const [allergies, setAllergies] = useState(mandatoryAllergies('',profile,healthConsent))
  const [liked, setLiked] = useState('')
  const [disliked, setDisliked] = useState('')
  const [budget, setBudget] = useState('')
  const [budgetLimits, setBudgetLimits] = useState([30000, 30000])
  const [currentSpend, setCurrentSpend] = useState('')
  const [cookingMode, setCookingMode] = useState<'daily' | 'batch' | 'varied'>('daily')
  const [batchDays, setBatchDays] = useState<2 | 7>(2)
  const [persons, setPersons] = useState(1)
  const [children, setChildren] = useState(0) // of the persons
  const [selectedMeals, setSelectedMeals] = useState<Slot[]>(profile?.meals_per_day&&profile.meals_per_day>=4?['breakfast','lunch','snack','dinner']:MAIN_MEALS)
  const [snackPolicy,setSnackPolicy]=useState<'auto'|'selected_only'>(profile?.meals_per_day?'selected_only':'auto')
  const [sharedMeals, setSharedMeals] = useState<Slot[]>([])
  const [sex, setSex] = useState<'male' | 'female' | null>(profile?.sex ?? null)
  const [diet, setDiet] = useState<Diet>('omnivore')
  const [likedRecipes, setLikedRecipes] = useState<string[]>([])
  const [dislikedRecipes, setDislikedRecipes] = useState<string[]>([])
  const [loading, setLoading] = useState(canEdit)
  const [loadFailed, setLoadFailed] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const [noAllergies, setNoAllergies] = useState(false)
  const [plan, setPlan] = useState<GeneratedPlan | null>(null)
  const [planInput, setPlanInput] = useState<PlanInput | null>(null)
  const balances = useMemo(() => {
    if(!plan||!planInput)return []
    try { return mealBalance(planInput,plan) } catch { return [] }
  },[plan,planInput])
  const [savedPlan, setSavedPlan] = useState<Saved | null>(null)
  const [quick, setQuick] = useState(false)
  const [kitchen, setKitchen] = useState<Appliance[]>(ALL_KITCHEN)
  const [proteinSnacks, setProteinSnacks] = useState(false)
  const [shop, setShop] = useState<Shop>('magnit')
  const [start, setStart] = useState('') // the first day of the plan being saved; '' = today
  const [isSaved, setIsSaved] = useState(false) // the plan on screen is the saved one
  const [planMessage, setPlanMessage] = useState('')
  const [savingPlan, setSavingPlan] = useState(false)
  const [renewing,setRenewing]=useState(false)
  const [calorieOverride, setCalorieOverride] = useState('')
  const [locks, setLocks] = useState<Set<string>>(new Set()) // "dayIndex:slot": dishes «Перемешать» keeps
  const [previous, setPrevious] = useState<{ plan: GeneratedPlan; input: PlanInput } | null>(null) // «Вернуть как было»
  const [variantNote, setVariantNote] = useState('')
  const [building, setBuilding] = useState(-1) // the build animation's line on screen; -1: not building
  const [allTastes, setAllTastes] = useState(false)
  const [today] = useState(() => iso(new Date()))
  const baseTargets = profile ? (profile.targets_base ?? calculateTargets(profile)) : null
  /** Use the same planned carb allocation as the daily profile; older/manual plans retain the historical scale. */
  const scheduleFor=(first:string,input:PlanInput):Pick<PlanInput,'dayFactors'|'dayCarbShifts'>=>{
    const weekdays=Array.from({length:input.days},(_,i)=>(new Date(`${shift(first,i)}T12:00`).getDay()+6)%7)
    if(profile&&input.macros){
      const m=input.macros
      return {dayFactors:undefined,dayCarbShifts:trainingCarbShifts({calories:input.calories,protein:m.protein_g,fat:m.fat_g,carbs:m.carbs_g},profile.height_cm,profile.weight_kg,weekdays,profile.training_days??[],(input.targetSex??profile.sex)==='male'?1500:1200)}
    }
    const factors=trainingFactors(weekdays,profile?.training_days??[])
    const floor=(input.targetSex??profile?.sex)==='male'?1500:1200
    const down=factors?1-Math.min(...factors):0
    const scale=down>0?Math.max(0,Math.min(1,(1-floor/input.calories)/down)):1
    return {dayFactors:factors&&scale>0?factors.map(f=>1+(f-1)*scale):undefined,dayCarbShifts:undefined}
  }
  const normFor=(g:Goal,s:'male'|'female'|null)=>profile ? (g===profile.goal&&(!s||s===profile.sex)?baseTargets:calculateTargets({...profile,sex:s??profile.sex},g)):null
  // products already at home, ticked in the shopping list; kept on this device for the next plans too
  const [owner]=useState(accountOwner)
  const [home, setHome] = useState<Set<string>>(()=>{const items=readPrivate<string[]>(PANTRY_KEY,[],owner);return new Set(Array.isArray(items)?items:[])})
  const toggleHome = (id: string) => setHome(prev => {
    const next = new Set(prev)
    if (!next.delete(id)) next.add(id)
    writePrivate(PANTRY_KEY,[...next],owner)
    return next
  })

  // the budget comes after sex and diet: what a week costs depends on both
  const flow: StepId[] = ['days', ...(profile?.goal ? [] : ['goal' as const]), 'persons', ...(persons > 1 ? ['meals' as const] : []),
    'cooking', 'kitchen', ...(profile?.sex ? [] : ['sex' as const]), 'diet', 'budget', 'tastes', 'limits']
  const current = flow[Math.min(step, flow.length - 1)]

  useEffect(() => {
    if (!canEdit) return
    let active = true
    api<Saved>('/api/meal-plan').then(value => {
      if (!active) return
      if (value?.plan?.days && value.input) {
        setSavedPlan(value)
        if (showSaved || renew) openSavedPlan(value, renew)
      } else if (showSaved || renew) setPlanMessage('Сохранённый рацион не найден.')
    }).catch(() => { if (active) setPlanMessage('Не удалось загрузить сохранённый рацион.') })
    return () => { active = false }
  }, [canEdit, healthConsent, showSaved, renew])
  const savePlan = async () => {
    if (!plan || !planInput || savingPlan) return
    setSavingPlan(true); setPlanMessage('')
    try {
      const first = start || today
      const result = await api<Saved>('/api/meal-plan', putJson({ input: planInput, plan, ...(first !== today ? { start: first } : {}) }))
      if (!result) throw new Error()
      setSavedPlan(result); setPlanMessage(first === today ? 'Рацион сохранён в твоём профиле.' : `Рацион сохранён и начнётся ${dayName(first)}.`); onClose()
    } catch (e) { setPlanMessage((e as {status?:number})?.status===422?'Рацион не прошёл проверку расчётов. Пересобери его по актуальной базе и попробуй снова.':'Не удалось сохранить рацион. Проверь подключение и согласие в профиле.') }
    finally { setSavingPlan(false) }
  }
  /** The same dishes once more, right after this plan (a week that worked, without making a new one). */
  const repeat = async () => {
    if (!savedPlan || savingPlan) return
    setSavingPlan(true); setPlanMessage('')
    try {
      const first = await repeatSaved(savedPlan, today)
      setSavedPlan({ ...savedPlan, next_start: first > today ? first : null })
      setPlanMessage(first > today ? `Те же блюда пойдут снова: ${dayName(first)}. Список покупок тот же.` : 'Рацион начат заново с сегодняшнего дня.')
    } catch (e) { setPlanMessage((e as {status?:number})?.status===422?'Рацион изменился или требует новой проверки. Открой его заново или пересобери по актуальной базе.':'Не удалось повторить рацион. Проверь подключение.') }
    finally { setSavingPlan(false) }
  }
  /** The same answers, new dishes first: for when the current plan has run out. */
  const nextPlan = async (input: PlanInput, previous: GeneratedPlan) => {
    if(renewing)return
    setRenewing(true);setError('')
    try {
      // New plan takes the current profile norm, not a hidden weight-triggered correction.
      const latest=canEdit?await api<Preferences & {dietary_type?:Diet;liked_recipe_ids?:string[];disliked_recipe_ids?:string[]}>('/api/meal-preferences'):null
      const restrictions=renewRestrictions(input,latest,profile,healthConsent)
      const savedGoal=input.targetGoal??goalForLabel(input.goalLabel,profile?.goal??'maintenance')
      const savedSex=input.targetSex??profile?.sex??null
      const guard=profile&&mealProfileGuard(profile,savedGoal)
      if(guard)throw new Error(guard)
      const norm=input.macros&&input.targetMode!=='manual'&&normFor(savedGoal,savedSex)
      const revised:PlanInput={...input,...restrictions,foodQuality:'produce_v1',...(norm?{calories:norm.calories,macros:{protein_g:norm.protein,fat_g:norm.fat,carbs_g:norm.carbs},targetMode:'profile',targetGoal:savedGoal,...(savedSex?{targetSex:savedSex}:{})}:{})}
      const fresh:PlanInput={...revised,...scheduleFor(start||today,revised)}
      const prior=previous.days.flatMap(d => d.meals.map(m => m.id))
      const next=createMealPlan(fresh,prior), novelty=renewalVariety(next,prior)
      setPlan(next); setPlanInput(fresh); setCalorieOverride(fresh.targetMode==='profile'?'':String(fresh.calories))
      setIsSaved(false);setView('result')
      const intro=fresh.calories!==input.calories?`Ориентир профиля изменился: ${input.calories} → ${fresh.calories} ккал в день.`:'Новый рацион с теми же настройками.'
      const delta=next.basketCostRub===null||previous.basketCostRub===null?null:next.basketCostRub-previous.basketCostRub
      const estimate=delta!==null&&Number.isFinite(delta)&&Math.abs(delta)>=50?` Смета корзины: ${delta>0?'+':'−'}${rub(Math.abs(delta))} к прошлому рациону.`:''
      setError('');setPlanMessage(`${intro} ${noveltyText(novelty)}${estimate} Сохрани, чтобы он появился в дневнике.`)
    } catch (e) { setError(e instanceof Error ? e.message : 'Не удалось подобрать блюда.') }
    finally {setRenewing(false)}
  }
  const openSavedPlan = (saved: Saved, next = false) => {
    setPlan(saved.plan); setPlanInput(saved.input); setIsSaved(true); setQuick(Boolean(saved.input.quick)); setProteinSnacks(Boolean(saved.input.proteinSnacks))
    setDays(DAYS[saved.input.days] ?? `${saved.input.days} ${plural(saved.input.days, 'день', 'дня', 'дней')}`)
    setDiet(saved.input.dietary ?? 'omnivore')
    setAllergies(mandatoryAllergies(saved.input.allergies,profile,healthConsent))
    setNoAllergies(!saved.input.allergies.trim())
    setDisliked(saved.input.disliked); setLiked(saved.input.liked)
    setCookingMode(saved.input.cookingMode ?? 'daily'); setKitchen([...(saved.input.kitchen ?? ALL_KITCHEN)]); setBatchDays(saved.input.batchDays ?? 2); setShop(saved.input.shop ?? 'magnit')
    setPersons(saved.input.persons ?? 1); setChildren(saved.input.children ?? 0); setSelectedMeals([...(saved.input.selectedMeals ?? MAIN_MEALS)]); setSnackPolicy(saved.input.snackPolicy??'auto'); setSharedMeals([...(saved.input.sharedMeals ?? [])])
    setLikedRecipes(saved.input.likedRecipeIds ?? []); setDislikedRecipes(saved.input.dislikedRecipeIds ?? [])
    setCalorieOverride(saved.input.targetMode==='profile'?'':String(saved.input.calories))
    if (saved.input.goalLabel && Object.values(GOALS).includes(saved.input.goalLabel)) setGoal(saved.input.goalLabel)
    setPlanMessage(''); setView(saved.restrictions_changed?'stale':'result')
    if (next) nextPlan(saved.input, saved.plan)
  }
  useEffect(() => {
    if (!canEdit) return
    let active = true
    api<Preferences>('/api/meal-preferences').then(data => {
      if (!active || !data) return
      setBudgetLimits([data.budget, data.current_spend].map(n => Math.max(30000, Math.ceil((n ?? 0) / 100) * 100)))
      setBudget(data.budget == null ? '' : String(data.budget)); setCurrentSpend(data.current_spend == null ? '' : String(data.current_spend))
      const extra = data as Preferences & { persons?: number; children?: number; selected_meals?: Slot[]; shared_meals?: Slot[]; sex?: 'male' | 'female' | null; dietary_type?: Diet; shop?: Shop; cooking_mode?: 'daily' | 'batch' | 'varied'; batch_days?: 2 | 7; liked_recipe_ids?: string[]; disliked_recipe_ids?: string[]; quick?: boolean; protein_snacks?: boolean; snack_policy?: 'auto'|'selected_only'; kitchen?: Appliance[] }
      setSex(extra.sex ?? profile?.sex ?? null)
      if (showSaved || renew) return
      setDays(DAYS[data.days]); setGoal(GOALS[data.goal]); setAllergies(mandatoryAllergies(data.allergies,profile,healthConsent))
      setPersons(extra.persons ?? 1); setChildren(extra.children ?? 0); setSelectedMeals(extra.selected_meals ?? (profile?.meals_per_day&&profile.meals_per_day>=4?['breakfast','lunch','snack','dinner']:MAIN_MEALS)); setSnackPolicy(extra.snack_policy??(profile?.meals_per_day?'selected_only':'auto')); setSharedMeals(extra.shared_meals ?? [])
      setCookingMode(extra.cooking_mode ?? 'daily'); setKitchen(extra.kitchen ?? ALL_KITCHEN); setBatchDays(extra.batch_days ?? 2); setQuick(Boolean(extra.quick)); setProteinSnacks(Boolean(extra.protein_snacks)); setShop(extra.shop ?? 'magnit'); setDiet(extra.dietary_type ?? 'omnivore'); setLikedRecipes(extra.liked_recipe_ids ?? []); setDislikedRecipes(extra.disliked_recipe_ids ?? [])
      setLiked(data.liked); setDisliked(data.disliked)
    }).catch(() => { if (active) { setLoadFailed(true); setError('Не удалось загрузить сохранённые ответы. Попробуй открыть анкету позже.') } }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [canEdit, healthConsent])
  const save = async () => {
    if (loadFailed) return
    const asNumber = (v: string) => v.trim() === '' ? null : Number(v)
    if (!selectedMeals.some(m=>m!=='snack')) {setError('Выбери хотя бы один основной приём пищи.');return}
    const body = { days: Number.parseInt(days), goal: Object.entries(GOALS).find(([, label]) => label === goal)?.[0], allergies: mandatoryAllergies(allergies,profile,healthConsent), liked, disliked, budget: asNumber(budget), current_spend: asNumber(currentSpend), persons, children: persons > 1 ? children : 0, selected_meals: selectedMeals, shared_meals: persons > 1 ? sharedMeals : [], sex, dietary_type: diet, cooking_mode: cookingMode, batch_days: batchDays, quick, protein_snacks: proteinSnacks, snack_policy: snackPolicy, shop, kitchen, liked_recipe_ids: likedRecipes, disliked_recipe_ids: dislikedRecipes }
    if ([body.budget, body.current_spend].some(n => n !== null && (!Number.isInteger(n) || n < 0 || n > 10000000))) { setError('Укажи бюджет целым числом от 0 до 10 000 000 ₽.'); return }
    setError(''); setSaved(false)
    try { const result = await api('/api/meal-preferences', putJson(body)); if (result === null) throw new Error(); setSaved(true) }
    catch { setError('Не удалось сохранить ответы. Проверь подключение и попробуй ещё раз.') }
  }
  const selectedGoal:Goal=goalForLabel(goal,profile?.goal??'maintenance')
  const targets=normFor(selectedGoal,sex)
  const defaultCalories = targets?.calories ?? (goal === GOALS.weight_loss ? 1800 : goal === GOALS.mass_gain ? 2200 : 2000)
  const inputFor = (override: number | null): PlanInput => { const input:PlanInput = ({ days: Number.parseInt(days), calories: override ?? defaultCalories, allergies:mandatoryAllergies(allergies,profile,healthConsent), disliked, liked, goalLabel: goal, cookingMode, batchDays, ...(quick ? { quick } : {}), ...(proteinSnacks && diet !== 'vegan' ? { proteinSnacks } : {}), persons, ...(persons > 1 && children ? { children } : {}), selectedMeals, snackPolicy, foodQuality:'produce_v1', sharedMeals: persons > 1 ? sharedMeals : [], dietary: diet, likedRecipeIds: likedRecipes, dislikedRecipeIds: dislikedRecipes, budget: budget.trim() ? Number(budget) : null, ...(shop !== 'magnit' ? { shop } : {}), ...(kitchen.length < ALL_KITCHEN.length ? { kitchen } : {}), ...(targets && override === null ? { macros: { protein_g: targets.protein, fat_g: targets.fat, carbs_g: targets.carbs },targetMode:'profile',targetGoal:selectedGoal,...((sex??profile?.sex)?{targetSex:sex??profile?.sex}:{}) } : {targetMode:'manual',targetGoal:selectedGoal,...((sex??profile?.sex)?{targetSex:sex??profile?.sex}:{})}) }); return {...input,...scheduleFor(start||today,input)} }
  // what a week of these answers costs, for the budget step; the key leaves out the budget, so dragging doesn't recount
  const draftKey = view === 'form' && current === 'budget' ? JSON.stringify({ ...inputFor(calorieOverride.trim() ? Number(calorieOverride) : null), budget: null }) : ''
  const range = useMemo(() => { try { return draftKey ? budgetRange(JSON.parse(draftKey)) : null } catch { return null } }, [draftKey])
  // what these answers make right now: every answer changes the dishes and the sum at once
  const previewKey = view === 'form' && current !== 'days' ? JSON.stringify(inputFor(calorieOverride.trim() ? Number(calorieOverride) : null)) : ''
  const preview = useMemo(() => { try { return previewKey ? createMealPlan(JSON.parse(previewKey)) : null } catch { return null } }, [previewKey])
  useEffect(() => {
    if (building < 0) return
    const id = setTimeout(() => setBuilding(b => b >= BUILD_LINES - 1 ? -1 : b + 1), 420)
    return () => clearTimeout(id)
  }, [building])
  const next = () => {
    if (current === 'meals' && !selectedMeals.some(m=>m!=='snack')) { setError('Выбери хотя бы один приём пищи.'); return }
    if (current === 'limits' && healthConsent) {
      if (!allergies.trim() && !noAllergies) { setError('Отметь аллергию или подтверди, что её нет.'); return }
      try { tagsOf(allergies) } catch (e) { setError(e instanceof Error ? e.message : 'Не удалось распознать аллергию.'); return }
    }
    if (current === 'persons' && persons === 1) setSharedMeals([])
    setError('')
    if (step >= flow.length - 1) setView('review'); else setStep(s => s + 1)
  }
  const toggleMeal = (id: Slot) => {
    setSnackPolicy('selected_only')
    if(id==='snack'&&selectedMeals.includes('snack'))setProteinSnacks(false)
    setSelectedMeals(prev => prev.includes(id) ? prev.filter(m => m !== id) : [...prev, id])
    setSharedMeals(prev => prev.filter(m => m !== id))
  }
  const toggleShared = (id: Slot) => setSharedMeals(prev => prev.includes(id) ? prev.filter(m => m !== id) : [...prev, id])
  /** A tap marks a dish as liked (and takes it off the old "не моё" list); a second tap unmarks it. */
  const toggleLike = (id: string) => {
    setLikedRecipes(prev => prev.includes(id) ? prev.filter(v => v !== id) : [...prev, id])
    setDislikedRecipes(prev => prev.filter(v => v !== id))
  }
  const generate = () => {
    if(!selectedMeals.some(m=>m!=='snack')){setError('Выбери хотя бы один основной приём пищи.');return}
    if (healthConsent && !allergies.trim() && !noAllergies) { setError('Укажи аллергию или подтверди, что её нет.'); return }
    try {
      const guard=profile&&mealProfileGuard(profile,selectedGoal)
      if(guard)throw new Error(guard)
      const override = calorieOverride.trim() ? Number(calorieOverride) : null
      const minimum=(sex??profile?.sex)==='male'?1500:1200
      if (override !== null && (!Number.isInteger(override) || override < minimum || override > 6000)) { setError(`Укажи целое значение от ${minimum} до 6000 ккал.`); return }
      const input = inputFor(override)
      setPlan(createMealPlan(input))
      setPlanInput(input); setIsSaved(false); setLocks(new Set()); setPrevious(null); setVariantNote('')
      setPlanMessage(''); setError(''); setView('result')
      if (animate()) setBuilding(0)
    } catch (e) { setError(e instanceof Error ? e.message : 'Не удалось подобрать блюда.') }
  }
  /** A plan with a leaning (cheaper, more protein, quicker) or reshuffled; locked dishes stay. What changed is said in a line. */
  const rework = (kind: 'cheaper' | 'protein' | 'quick' | 'shuffle') => {
    if (!plan || !planInput) return
    const kcal = planInput.calories
    const m = planInput.macros ?? { protein_g: Math.round(kcal * .2 / 4), fat_g: Math.round(kcal * .3 / 9), carbs_g: Math.round(kcal * .5 / 4) }
    const week = plan.basketCostRub == null ? null : plan.basketCostRub / plan.days.length * 7
    const proteinExtra=Math.min(Math.round(m.protein_g*.25),Math.max(0,m.carbs_g-60))
    let input: PlanInput = kind === 'cheaper' ? { ...planInput, budget: week ? Math.floor(week * .85 / 100) * 100 : planInput.budget }
      : kind === 'protein' ? { ...planInput, targetMode:'manual', macros: { ...m, protein_g: m.protein_g+proteinExtra, carbs_g: m.carbs_g-proteinExtra } }
      : kind === 'quick' ? { ...planInput, quick: true } : planInput
    input={...input,foodQuality:'produce_v1'}
    if(kind==='protein')input={...input,...scheduleFor(start||savedPlan?.start||today,input)}
    try {
      const nextPlan = kind === 'shuffle' ? reshuffle(input, plan, locks) : createMealPlan(input, [], lockedDishes(plan, locks), lockedPortions(input,plan,locks))
      setVariantNote(changes(plan, nextPlan, kind))
      setPrevious({ plan, input: planInput }); setPlan(nextPlan); setPlanInput(input); setIsSaved(false); setError('')
    } catch (e) { setError(e instanceof Error ? e.message : 'Не удалось пересобрать.') }
  }
  const undo = () => { if (previous) { setPlan(previous.plan); setPlanInput(previous.input); setPrevious(null); setVariantNote('') } }
  const toggleLock = (key: string) => setLocks(prev => { const next = new Set(prev); if (!next.delete(key)) next.add(key); return next })
  const back = () => {
    setError('')
    if (view === 'form') return step === 0 ? onClose() : setStep(s => s - 1)
    if (view === 'review') return setView('form')
    if (view === 'result' && (showSaved || renew)) return onClose()
    setView('review')
  }
  if (view === 'loading') return <section className="meal-plan"><div className="meal-plan-heading"><h1>Весь рацион</h1><button className="link" onClick={onClose}>Назад</button></div>
    <p role="status">{planMessage || 'Открываем меню…'}</p></section>
  if(view==='stale'&&plan&&planInput)return <section className="meal-plan">
    <div className="meal-plan-heading"><h1>Проверим ограничения</h1><button className="link" onClick={onClose}>Назад</button></div>
    <div className="card meal-plan-card"><p role="status">Ограничения изменились. Старое меню больше не предлагаем. Сохранённые записи о питании не изменились.</p>
    {error&&<p role="alert" className="error">{error}</p>}
    <button className="btn meal-plan-next jan-food-primary" disabled={renewing} onClick={()=>withPro(()=>void nextPlan(planInput,plan))}>{renewing?'Проверяем ограничения…':'Пересобрать рацион'}</button>
    <button className="link" onClick={onClose}>Вернуться в дневник</button></div>
  </section>
  if (view === 'result' && dayIndex !== null && plan?.days[dayIndex] && planInput) {
    return <MealDay day={plan.days[dayIndex]} batch={planInput.cookingMode === 'batch'} error={error} input={planInput}
      locked={slot => locks.has(`${dayIndex}:${slot}`)} onLock={slot => toggleLock(`${dayIndex}:${slot}`)}
      onBack={() => { setDayIndex(null); setError('') }}
      options={index => replacementOptions(planInput, plan, dayIndex, index)}
      onPick={p => withPro(() => { setPlan(p); setIsSaved(false); setPlanMessage('') })} onClearError={() => setError('')}
      onRebuild={() => withPro(() => { try { setPlan(rebuildDay(planInput, plan, dayIndex)); setIsSaved(false) } catch (e) { setError(e instanceof Error ? e.message : 'Не удалось пересобрать день.') } })}
      amounts={index=>cookingAmounts(plan,dayIndex,index,planInput)}
      cooking={plan.days[dayIndex].meals.flatMap((m, i) => m.repeat ? [] : [{ name: m.name, minutes: m.minutes, meals: cookedFor(plan,dayIndex,i,planInput).length }])}
      swaps={id => { try { return swapOptions(planInput, id) } catch { return [] } }}
      onSwap={(index, from, to) => { try { setPlan(swapIngredient(planInput, plan, dayIndex, index, from, to)); setIsSaved(false); setPlanMessage('') } catch (e) { setError(e instanceof Error ? e.message : 'Не удалось заменить.') } }} />
  }
  /** Another first day moves the training days: their portions are rescaled, the dishes stay. */
  const pickStart = (day: string) => {
    setStart(day)
    if (!plan || !planInput) return
    const timing=scheduleFor(day,planInput)
    if(JSON.stringify(timing.dayFactors)===JSON.stringify(planInput.dayFactors)&&JSON.stringify(timing.dayCarbShifts)===JSON.stringify(planInput.dayCarbShifts))return
    const moved=retime(planInput,plan,timing.dayFactors,timing.dayCarbShifts)
    setPlan(moved.plan); setPlanInput(moved.input)
  }
  const homeRub = plan?.shopping.reduce((sum, i) => sum + (home.has(i.productId) ? i.costRub ?? 0 : 0), 0) ?? 0
  const snack = plan?.days.some(d => d.meals.some(m => m.meal === 'snack'))
  const coverage=plan?.catalogVersion?foodCoverage(plan):null
  // Weekly current spend is a household figure; a single day of whole packages,
  // or only some meals for the family, is not comparable to that figure.
  const canCompareWeekly=Boolean(plan&&planInput&&plan.costBasis==='whole-pack'&&plan.days.length>=7&&plan.days.every(d=>['breakfast','lunch','dinner'].every(slot=>d.meals.some(m=>m.meal===slot))&&((plan.persons??planInput.persons??1)===1||d.meals.every(m=>(plan.sharedMeals??planInput.sharedMeals??[]).includes(m.meal)))))
  // the current plan still runs: the new one can follow it, so the last days are not lost
  const currentEnd = savedPlan?.start && !savedPlan.next_start ? shift(savedPlan.start, savedPlan.plan.days.length - 1) : null
  const monday = shift(today, ((8 - new Date(`${today}T12:00`).getDay()) % 7) || 7)
  const startOptions: [string, string][] = [
    ...(currentEnd && currentEnd >= today ? [[shift(currentEnd, 1), `После текущего, ${dayName(shift(currentEnd, 1))}`] as [string, string]] : []),
    [today, 'Сегодня'], [shift(today, 1), 'Завтра'], ...(monday !== shift(today, 1) ? [[monday, 'С понедельника'] as [string, string]] : []),
  ]
  if (building >= 0 && plan && planInput) return <div className="meal-plan plan-building" role="status">
    <h1>Собираю рацион</h1>
    <ul>{buildLines(plan, planInput).slice(0, building + 1).map(line => <li key={line}>{line}</li>)}</ul>
    <button className="link" onClick={() => setBuilding(-1)}>Показать сразу</button>
  </div>
  const left = flow.length - step
  return <div className="meal-plan">
    <div className="meal-plan-heading"><div>{view === 'form' && <span className="sub">{left === 1 ? 'Последний вопрос' : `Осталось ${left} ${plural(left, 'вопрос', 'вопроса', 'вопросов')}`}</span>}<h1>{view === 'result' ? 'Рацион' : view === 'review' ? 'Проверь ответы' : 'Подбор рациона'}</h1></div><button className="link" onClick={back}>Назад</button></div>
    {view === 'form' && <div className="meal-plan-progress" aria-hidden="true"><span style={{ width: `${(step + 1) * (100 / flow.length)}%` }} /></div>}
    <section className={view === 'result' ? 'meal-plan-result' : view === 'review' ? 'meal-review-page' : 'card meal-plan-card'}>
      {view === 'form' && current === 'days' && <><img src="/images/meal-planning.jpg" className="meal-q-food-image" alt="Пример сервировки блюд" />{savedPlan && <button className="btn btn-ghost meal-plan-next" onClick={() => openSavedPlan(savedPlan)}>Открыть сохранённый рацион</button>}<h2>На сколько дней составить рацион?</h2><div className="meal-q-range-card"><strong className="meal-q-budget-value">{days}</strong>
        <MealRange label="Срок рациона" min={0} max={dayOptions.length - 1} step={1} value={dayOptions.indexOf(days)} valueText={days} onChange={i => setDays(dayOptions[i])} />
        <div className="meal-q-range-labels">{dayOptions.map(v => <button key={v} type="button" className={days === v ? 'selected' : ''} aria-pressed={days === v} onClick={() => setDays(v)}>{v}</button>)}</div></div></>}
      {view === 'form' && current === 'goal' && <><h2>Какая у тебя цель?</h2><p className="sub">От неё зависит калорийность.</p><GoalPicker goal={goal} onGoal={setGoal} /></>}
      {view === 'form' && current === 'persons' && <><h2>Кто будет есть?</h2><p className="sub">Укажи общее число людей, включая тебя.</p><div className="meal-q-range-card"><strong className="meal-q-budget-value">{persons} {plural(persons, 'человек', 'человека', 'человек')}</strong><MealRange label="Количество человек" min={1} max={10} step={1} value={persons} onChange={n => { setPersons(n); setChildren(c => Math.min(c, n - 1)) }} /><div className="meal-q-range-ends"><span>1</span><span>10</span></div></div>
        {persons > 1 && <div className="meal-q-range-card meal-q-children"><strong className="meal-q-budget-value">{children ? `Из них детей: ${children}` : 'Детей нет'}</strong><MealRange label="Из них детей" min={0} max={persons - 1} step={1} value={children} onChange={setChildren} /><p className="sub">Детская порция общего блюда — около {Math.round(CHILD * 100)}% взрослой: меньше продуктов и трат.</p></div>}</>}
      {view === 'form' && current === 'meals' && <><h2>Какие приёмы пищи включить?</h2><p className="sub">Общие готовим сразу на всех, остальное — одной порцией для тебя.</p><div className="meal-q-meals">{MEALS.map(m => <div key={m.id}><button className="meal-q-meal" aria-pressed={selectedMeals.includes(m.id)} onClick={() => toggleMeal(m.id)}>{m.label}</button>{selectedMeals.includes(m.id) && <button className="meal-q-meal" aria-pressed={sharedMeals.includes(m.id)} onClick={() => toggleShared(m.id)}>Для всей семьи</button>}</div>)}</div></>}
      {view === 'form' && current === 'cooking' && <><h2>Как тебе удобнее готовить?</h2><p className="sub">Учтём это при выборе блюд и продуктов.</p><div className="meal-q-cooking">{COOKING.map(([id, title, hint]) => <button key={id} className="meal-q-option" aria-pressed={cookingMode === id} onClick={() => setCookingMode(id)}><span><strong>{title}</strong><small>{hint}</small></span></button>)}</div>{cookingMode === 'batch' && <><div className="meal-q-options">{([2, 7] as const).map(n => <button key={n} className="meal-plan-option" aria-pressed={batchDays === n} onClick={() => setBatchDays(n)}>На {n} {plural(n, 'день', 'дня', 'дней')}</button>)}</div><p className="sub">Готовишь два блюда сразу на {batchDays} {plural(batchDays, 'день', 'дня', 'дней')}: одно на обеды, другое на ужины.{batchDays === 7 ? ' Порции после первых 3 дней заморозь сразу после охлаждения; всю неделю в холодильнике не храни. Для риса и отдельных блюд действуют более строгие сроки.' : ''}</p></>}
        <label className="meal-plan-confirm"><input type="checkbox" checked={quick} onChange={e => setQuick(e.target.checked)} /> Только быстрые блюда, до 30 минут</label></>}
      {view === 'form' && current === 'kitchen' && <><h2>Что есть на кухне?</h2><p className="sub">Плита есть у всех. Блюда, для которых нужна техника, которой нет, в меню не попадут.</p><div className="meal-q-meals">{APPLIANCES.map(([id, label]) => <button key={id} className="meal-q-meal" aria-pressed={kitchen.includes(id)} onClick={() => setKitchen(k => k.includes(id) ? k.filter(x => x !== id) : [...k, id])}>{label}</button>)}</div></>}
      {view === 'form' && current === 'budget' && <BudgetStep range={range} shop={shop} onShop={setShop} persons={persons} budget={budget} currentSpend={currentSpend} limits={budgetLimits} onBudget={setBudget} onCurrent={setCurrentSpend} />}
      {view === 'form' && current === 'sex' && <><h2>Твой пол</h2><p className="sub">Нужен для расчёта нормы. Остальные данные можно заполнить в профиле.</p><div className="meal-q-options">{([{ id: 'female', label: 'Женский' }, { id: 'male', label: 'Мужской' }] as const).map(v => <button className="meal-q-option" aria-pressed={sex === v.id} key={v.id} onClick={() => setSex(v.id)}><strong>{v.label}</strong></button>)}</div></>}
      {view === 'form' && current === 'diet' && <><h2>Какой у тебя тип питания?</h2><p className="sub">Подберём подходящие блюда.</p><div className="meal-q-options">{DIETS.map(v => <button className="meal-q-option" aria-pressed={diet === v.id} key={v.id} onClick={() => setDiet(v.id)}><img className="meal-q-diet-photo" src={`/images/diets/${v.id}.jpg`} alt="" /><span><strong>{v.label}</strong><small>{v.description}</small></span></button>)}</div>
        {diet !== 'vegan' && <label className="meal-plan-confirm"><input type="checkbox" checked={proteinSnacks} onChange={e => {setProteinSnacks(e.target.checked);if(e.target.checked)setSelectedMeals(prev=>prev.includes('snack')?prev:[...prev,'snack'])}} /> Протеиновый перекус каждый день: батончики, йогурты, пудинги</label>}</>}
      {view === 'form' && current === 'tastes' && <><h2>Что тебе нравится?</h2><p className="sub">Смахни вправо — хочу чаще, влево — не моё. Можно пропустить.</p>
        <TasteDeck recipes={RECIPES.filter(r => fitsDiet(r, diet))} liked={likedRecipes} disliked={dislikedRecipes}
          onVote={(id, vote) => { setLikedRecipes(prev => [...prev.filter(v => v !== id), ...(vote === 'like' ? [id] : [])]); setDislikedRecipes(prev => [...prev.filter(v => v !== id), ...(vote === 'dislike' ? [id] : [])]) }} />
        <button className="link taste-all" aria-expanded={allTastes} onClick={() => setAllTastes(!allTastes)}>{allTastes ? 'Скрыть список' : 'Все блюда списком'}</button>
        {allTastes && ([['Завтраки', 'breakfast'], ['Обеды и ужины', 'main'], ['Перекусы', 'snack']] as const).map(([title, kind]) => (
          <section className="taste-group" key={title}><h3>{title}</h3>
            <div className="taste-row">{RECIPES.filter(r => fitsDiet(r, diet) && (kind === 'main' ? r.meal !== 'breakfast' && r.meal !== 'snack' : r.meal === kind)).map(r => {
              const on = likedRecipes.includes(r.id)
              return <button type="button" key={r.id} className="taste-tile" title={r.name} aria-pressed={on} onClick={() => toggleLike(r.id)}>
                <DishPhoto id={r.id} name={r.name} alt={`Пример блюда: ${r.name}`} />
                <span>{r.name}</span>{on && <i aria-hidden="true">✓</i>}
              </button>
            })}</div>
          </section>
        ))}
        {(likedRecipes.length > 0 || dislikedRecipes.length > 0) && <p className="sub taste-count" role="status">Хочу: {likedRecipes.length} · не моё: {dislikedRecipes.length}</p>}
      </>}
      {view === 'form' && current === 'limits' && <><h2>Аллергии и что не ешь</h2><p className="sub">Отметь всё, чего не должно быть в меню.</p>
        {healthConsent ? <>
          <ChipField title="Аллергия" chips={ALLERGY_CHIPS} value={allergies} onChange={v => { setAllergies(mandatoryAllergies(v,profile,healthConsent)); setError('') }} other="Другая аллергия" />
          {!allergies.trim() && <label className="meal-plan-confirm"><input type="checkbox" checked={noAllergies} onChange={e => { setNoAllergies(e.target.checked); setError('') }} /> У меня нет пищевой аллергии</label>}
        </> : <p className="sub">Чтобы указать аллергии, включи обработку данных о здоровье в профиле.</p>}
        <ChipField title="Не ем" chips={DISLIKE_CHIPS} value={disliked} onChange={setDisliked} other="Что ещё не ешь" />
      </>}
      {view === 'review' && <>
        <section className="calorie-choice">
          <h2>Дневной ориентир</h2>
          <p className="calorie-number">{Number(calorieOverride || defaultCalories).toLocaleString('ru-RU')} <small>ккал</small></p>
          <MealRange label="Свой дневной ориентир, ккал" min={1200} max={6000} step={1}
            value={Number(calorieOverride || defaultCalories)} valueText={`${calorieOverride || defaultCalories} ккал`}
            onChange={n => setCalorieOverride(String(n))} />
          <div className="meal-q-range-ends"><span>1 200</span><span>6 000</span></div>
          <p className="sub">{targets ? `Дневной ориентир по профилю — ${targets.calories} ккал` : 'Примерный ориентир. Для личного расчёта заполни профиль.'}</p>
          {calorieOverride && <button className="link" onClick={() => setCalorieOverride('')}>Вернуть исходное значение</button>}
        </section>
        <section className="answer-group"><h2>Цель</h2><GoalPicker goal={goal} onGoal={g => { setGoal(g); setCalorieOverride('') }} /></section>
        <AnswerGroup title="Твой план" entries={[
          ['Срок', days], ['Человек', persons > 1 && children ? `${persons}, из них детей ${children}` : String(persons)], ['Готовка', (cookingMode === 'daily' ? 'Раз в день' : cookingMode === 'batch' ? `На ${batchDays} ${plural(batchDays, 'день', 'дня', 'дней')}` : 'Разные блюда') + (quick ? ', быстрые блюда' : '')],
          ['Техника', kitchen.length ? APPLIANCES.filter(([id]) => kitchen.includes(id)).map(([, l]) => l).join(', ') : 'только плита'],
          ...(persons > 1 ? [['Общие с семьёй', MEALS.filter(m => sharedMeals.includes(m.id)).map(m => m.label).join(', ') || 'Нет']] : []),
        ]} />
        <section className="answer-group" role="group" aria-label="Личный режим приёмов пищи">
          <h2>Приёмы пищи</h2>
          <p className="sub">Выбери, какие блюда составить. Не вошедшие в план приёмы остаются на твоё усмотрение; их калории не перераспределяем автоматически.</p>
          <div className="meal-q-options">{MEALS.map(m=><button key={m.id} type="button" className="meal-q-meal" aria-pressed={selectedMeals.includes(m.id)} onClick={()=>toggleMeal(m.id)}>{m.label}</button>)}</div>
          <label className="meal-plan-confirm"><input type="checkbox" checked={snackPolicy==='auto'} onChange={e=>setSnackPolicy(e.target.checked?'auto':'selected_only')}/> Добавлять перекус автоматически при большой калорийности</label>
          <p className="sub meal-personal-safety">Для здоровых взрослых. При беременности, кормлении грудью, расстройстве пищевого поведения или назначенной диете согласуй рацион со специалистом.</p>
          {profile?.meals_per_day===5&&<p className="sub">В анкете 5 приёмов. Сейчас планировщик поддерживает до 4; дополнительный приём можно записать в дневник.</p>}
        </section>
        <AnswerGroup title="Вкусы" entries={[
          ['Тип питания', (DIETS.find(d => d.id === diet)?.label ?? '') + (proteinSnacks && diet !== 'vegan' ? ', протеиновые перекусы' : '')], ['Любимые блюда', likedRecipes.length ? `${likedRecipes.length} отмечено` : 'Не отмечены'],
          ...(liked ? [['Нравится', liked]] : []),
        ]} />
        <AnswerGroup title="Ограничения" entries={[
          ...(healthConsent ? [['Аллергия', allergies || (noAllergies ? 'Нет' : 'Не указана')]] : []), ['Не ешь', disliked || 'Ничего'],
        ]} />
        <AnswerGroup title="Расходы в неделю" entries={[
          ['Бюджет', budget ? `${budget} ₽` : 'Без лимита'], ['Сейчас', currentSpend ? `${currentSpend} ₽ в неделю` : 'Не указано'],
        ]} />
        <p className="sub">{persons > 1 && `Общие блюда рассчитываются порциями по твоей норме${children ? ', детские — меньше' : ''}. `}{canEdit ? 'Ответы можно сохранить.' : 'В деморежиме ответы не сохраняются.'}</p>
        {saved && <p role="status">Ответы сохранены</p>}</>}
      {view === 'result' && plan && <>
        <section className="meal-result-intro jan-food-summary" aria-label="Обзор рациона">
          <header className="jan-food-poster">
            <div className="jan-food-poster-copy">
              <span className="jan-food-kicker"><Icon name="utensils" size={15}/> NEXTLY / ПИТАНИЕ</span>
              <h2>Рацион на <em><span className="plan-value">{plan.days.length}</span> {plural(plan.days.length,'день','дня','дней')}</em></h2>
              {planInput?.goalLabel&&<p>{planInput.goalLabel}</p>}
              <p>{isSaved?'Сохранённое меню':'Подобранное меню'}</p>
            </div>
            <div className="jan-food-poster-art"><Mascot emotion="eating" decorative startupReady={false}/></div>
          </header>
          <div className="jan-food-figures" role="group" aria-label="Показатели рациона">
            <div><span>Ориентир</span><strong className="plan-value">{planInput?.calories ?? '—'}</strong><small>ккал в день</small></div>
            <div><span>Продукты</span><strong className="plan-value">{plan.basketCostRub!=null?`≈ ${rub(plan.basketCostRub)}`:'—'}</strong><small>{plan.basketCostRub!=null?'на весь срок':'нет полной сметы'}</small></div>
          </div>
          <div className="jan-food-cost-notes">
            {plan.basketCostRub != null && homeRub > 0 && <p className="jan-food-cost-home"><Icon name="wallet" size={20}/><span>Докупить <strong>≈ {rub(Math.max(0,plan.basketCostRub - homeRub))}</strong><small>Часть продуктов есть дома</small></span></p>}
            {plan.costBasis==='whole-pack'&&plan.budgetRub!=null&&<p>Бюджет на выбранный срок ≈ {rub(plan.budgetRub)}.{plan.basketCostRub!=null&&plan.basketCostRub<=plan.budgetRub&&<span className="jan-food-budget-match"><Icon name="tick" size={18}/> В рамках бюджета по оценке</span>}</p>}
            {plan.basketCostRub!=null&&canCompareWeekly&&plan.days.length>7&&<p>≈ {rub(plan.basketCostRub / 2)} в неделю на весь рацион.</p>}
            {plan.basketCostRub!=null&&canCompareWeekly&&Number(currentSpend)>plan.basketCostRub/plan.days.length*7&&<p>По оценке на {rub(Number(currentSpend) - plan.basketCostRub / plan.days.length * 7)} в неделю меньше, чем сейчас.</p>}
            {plan.costBasis==='whole-pack'&&plan.portionCostRub!=null&&plan.basketCostRub!=null&&plan.basketCostRub-plan.portionCostRub>100&&<p>Использовано продуктов примерно на <strong>{rub(plan.portionCostRub)}</strong>.</p>}
          </div>
          <p className="jan-food-caveat">Цены приблизительные. При аллергии проверяй состав и следы аллергенов. При беременности, кормлении грудью или назначенной диете согласуй рацион со специалистом.</p>
          {children>0&&<p className="jan-food-caveat">Детские порции здесь только для расчёта закупки, не норма детского питания.</p>}
          <details className="jan-food-details">
            <summary><strong>Подробнее о расчёте</strong><Chevron/></summary>
            <div className="jan-food-details-content">
              <p>{planInput?.shop && planInput.shop !== 'magnit'
                ? <>Смета по справочным ценам сети «{SHOPS[planInput.shop]}» на {pricesAge(planInput.shop).date} для {Math.round(shopCoverage(planInput.shop,plan.shopping.map(i=>i.productId))*100)}% позиций этой корзины; по остальным — ориентир из общей базы; отдельные позиции уточнены 27 декабря 2026 г.{pricesAge(planInput.shop).stale ? '. С тех пор цены могли вырасти, держи запас 10–15%' : ''}; в твоём магазине могут отличаться.</>
                : <>{AVERAGE_PRICES}{pricesAge().stale ? ' С тех пор цены могли вырасти, держи запас 10–15%.' : ''}</>}</p>
              <p>{plan.costBasis==='whole-pack'?'Считаем целыми упаковками, для консервов — массу продукта без заливки (если не проверена, используем оценку); отметки «дома» уменьшают сумму.':'Сохранённая ранее оценка может не включать целые упаковки масла, муки и других продуктов длительного хранения; пересобери рацион для полной сметы.'}</p>
              {plan.costBasis==='whole-pack'&&plan.days.length<7&&<p>Короткий рацион учитывает покупку целых упаковок; остатки упаковок можно использовать в следующие дни.</p>}
              {persons>1&&<p>Общие блюда рассчитаны на порции по твоей норме{children ? `, детские — около ${Math.round(CHILD * 100)}% взрослой только для расчёта закупки, не детская норма питания` : ''}.</p>}
              <p>Учитываем калории и БЖУ, но не гарантируем клетчатку, витамины, минералы или медицинскую пригодность. Это ориентир для здорового взрослого, не лечебная диета; при беременности, грудном вскармливании и назначенной диете согласуй рацион со специалистом.</p>
            </div>
          </details>
        </section>
        <div className="jan-food-variant-head"><h2>Подстрой <em>под себя</em></h2><p>Открой день и закрепи любимое блюдо замком, чтобы не менять его при перемешивании.</p></div>
        <div className="plan-variants" role="group" aria-label="Пересобрать рацион">
          <button className="chip" onClick={() => withPro(() => rework('cheaper'))}><Icon name="wallet" size={16} /> Дешевле</button>
          <button className="chip" onClick={() => withPro(() => rework('protein'))}><Icon name="dumbbell" size={16} /> Больше белка</button>
          <button className="chip" disabled={Boolean(planInput?.quick)} onClick={() => withPro(() => rework('quick'))}><Icon name="bolt" size={16} /> Быстрее</button>
          <button className="chip" onClick={() => withPro(() => rework('shuffle'))}><Icon name="shuffle" size={16} /> Перемешать{locks.size ? <> · <Icon name="lock" size={14} /> {locks.size}</> : ''}</button>
        </div>
        {variantNote ? <p className="sub plan-variant-note" role="status">{variantNote}{previous && <> <button className="link" onClick={undo}>Вернуть как было</button></>}</p>
          : null}
        {planInput?.dayCarbShifts?.some(v=>v>0) ? <p className="sub">В дни тренировок ориентир углеводов выше на {Math.max(...planInput.dayCarbShifts)} г; белок и жир не меняются. За полную неделю общий ориентир почти тот же из-за округления. Фактическое КБЖУ зависит от блюд.</p> : planInput?.dayFactors?.some(f => f > 1) && <p className="sub">В дни тренировок порции на {Math.round((Math.max(...planInput.dayFactors) - 1) * 100)}% больше, в остальные — чуть меньше: ориентир за полную неделю остаётся тем же; фактическое КБЖУ зависит от блюд.</p>}
        {snack && !planInput?.selectedMeals?.includes('snack') && <p className="sub">Добавили перекус: при {planInput?.calories} ккал три тарелки вышли бы слишком большими.</p>}
        {diet === 'vegan' && <p className="sub">Белок в растительном меню — из тофу, нута, чечевицы, маша, орехов и соевого протеина. Если протеин не нужен, напиши «протеин» в «Что не ешь».</p>}
        {(!plan.catalogVersion || !plan.quality) && <p className="sub">Старый рацион: расчёты ещё не проверены по актуальной базе. Существующий рацион и записи остаются доступны; пересобери рацион для новой проверки.</p>}
        {plan.quality?.status==='best_effort'&&<div className="meal-result-disclaimer">
          <strong>Ближайший вариант, не точное соответствие ориентирам.</strong>
          {plan.quality.energyDays > 0 && <p>Отклонение калорий более 10%: {plan.quality.energyDays} из {plan.days.length} дней.</p>}
          {plan.quality.macroDays > 0 && <p>Отклонение одного или нескольких БЖУ более 25%: {plan.quality.macroDays} из {plan.days.length} дней.</p>}
          {plan.quality.averageMacroMisses > 0 && <p>Среднее за период отличается от ориентира более чем на 15% по {plan.quality.averageMacroMisses} из 3 БЖУ.</p>}
          {plan.quality.budget==='estimated_over' && plan.basketCostRub != null && plan.budgetRub != null && <p>Смета выше заданного бюджета примерно на {rub(Math.max(1,Math.ceil(plan.basketCostRub-plan.budgetRub)))} за выбранный срок.</p>}
          {plan.quality.budget==='unknown' && <p>Полная стоимость корзины неизвестна.</p>}
        </div>}
        {coverage && <section className="meal-food-coverage" aria-label="Овощи и фрукты по меню">
          <h2>Овощи и фрукты по меню</h2>
          <div className="meal-food-coverage-grid"><div><strong>{coverage.averageGrams}<small> г</small></strong><span>в день на твою порцию</span></div>
            <div><strong>{coverage.completeDay?`${coverage.daysAt400}/${plan.days.length}`:coverage.distinctProduce}</strong><span>{coverage.completeDay?'дней по ориентиру ВОЗ 400 г':'разных видов за срок'}</span></div></div>
          {coverage.completeDay?<p>{coverage.distinctProduce} {plural(coverage.distinctProduce,'вид','вида','видов')} овощей и фруктов за срок.</p>:<p>Вклад выбранных приёмов, не оценка всего дня.</p>}
          <small>Приблизительно по весам известных ингредиентов. Клетчатка, соль и витамины не рассчитаны.</small>
        </section>}
        {plan.warnings.map(w => <p className="sub" key={w}>{w}</p>)}
        <div className="meal-result-section-head"><h2>Меню по дням</h2><span><b className="plan-value">{plan.days.length}</b> {plural(plan.days.length, 'день', 'дня', 'дней')}</span></div>
        <div className="meal-result-days plan-days-list">{plan.days.map((day, index) => {
          // the dish that's new this day: with cooking for several days lunch repeats, and every row would show the same photo
          const before = plan.days[index - 1]?.meals.map(m => m.id) ?? []
          const featured = [day.meals.find(m => m.meal === 'lunch'), ...day.meals].find(m => m && !before.includes(m.id)) ?? day.meals.find(m => m.meal === 'lunch') ?? day.meals[0]
          const balance=balances[index]
          const deviations=balance?([
            ['kcal','ккал',.10],['protein_g','Б',.25],['fat_g','Ж',.25],['carbs_g','У',.25],
          ] as const).filter(([k,_,threshold])=>Math.abs(balance.off[k])>threshold)
            .map(([k,label])=>({label,value:`${balance.off[k]>0?'+':''}${Math.round(balance.off[k]*100)}%`})):[]

          return <button type="button" key={day.day} className="plan-day-link jan-food-day" aria-label={`Открыть день ${day.day}`} onClick={() => setDayIndex(index)}>
            <span className="jan-food-day-head">
              {featured && <DishPhoto id={featured.id} name={featured.name} />}
              <span className="jan-food-day-title"><strong><span className="plan-accent-label">День</span> <span className="plan-value">{day.day}</span></strong>{planInput && factorOf(planInput,index) > 1 && <span className="plan-day-tag"><Icon name="dumbbell" size={14}/> тренировка</span>}</span>
              <span className="plan-day-energy"><strong><span className="plan-approx">≈</span> <span className="plan-value">{day.totals.kcal}</span></strong><small>ккал</small></span>
              <span className="plan-arrow" aria-hidden="true"><Chevron dir="right" /></span>
            </span>
            <span className="plan-day-copy">
              {day.meals.map(m => <small key={m.meal} className="plan-day-meal"><span className="plan-accent-label">{labels[m.meal]}:</span> <span>{m.name}</span></small>)}
            </span>
            <span className="jan-food-day-macros" aria-label={`Белки ${day.totals.protein_g} г, жиры ${day.totals.fat_g} г, углеводы ${day.totals.carbs_g} г`}>
              <span><span className="plan-accent-label">Б</span> <b className="plan-value">{day.totals.protein_g}</b> г</span><span><span className="plan-accent-label">Ж</span> <b className="plan-value">{day.totals.fat_g}</b> г</span><span><span className="plan-accent-label">У</span> <b className="plan-value">{day.totals.carbs_g}</b> г</span>
            </span>
            {balance&&<span className="plan-day-target"><span className="plan-accent-label">Ориентир:</span> <span className="plan-value">{Math.round(balance.target.kcal)}</span> ккал{planInput&&<> · <span className="plan-accent-label">Б</span> <span className="plan-value">{Math.round(balance.target.protein_g)}</span> / <span className="plan-accent-label">Ж</span> <span className="plan-value">{Math.round(balance.target.fat_g)}</span> / <span className="plan-accent-label">У</span> <span className="plan-value">{Math.round(balance.target.carbs_g)}</span> г</>}</span>}
            {deviations.length>0&&<span className="plan-day-deviation">Отклонение: {deviations.map((item,n)=><span key={item.label}>{n>0?' · ':''}{item.label} <b className="plan-value">{item.value}</b></span>)}</span>}
          </button>
        })}</div>
        <PlanShopping items={plan.shopping} canShare={canEdit} days={plan.days.length} home={home} onHome={toggleHome} shop={planInput?.shop} />
      </>}
    </section>
    {error && <p role="alert">{error}</p>}
    {planMessage && <p role="status">{planMessage}</p>}
    {view === 'result' && plan && <section className="jan-food-actions" aria-label="Действия с рационом">
      <h2>Что <em>дальше?</em></h2>
      {canEdit && !isSaved && <><div className="plan-start" role="radiogroup" aria-label="Начать рацион">
        <span className="sub">Начать</span>
        {startOptions.map(([day, label]) => <button key={day} className="chip" role="radio" aria-checked={(start || today) === day} onClick={() => pickStart(day)}>{label}</button>)}
      </div><button className="btn meal-plan-next jan-food-primary" disabled={savingPlan} onClick={() => withPro(() => void savePlan())}>{savingPlan ? 'Сохраняем…' : 'Сохранить и использовать рацион'}</button></>}
      {canEdit && isSaved && planInput && <button className="btn meal-plan-next jan-food-primary" disabled={renewing} onClick={() => withPro(() => void nextPlan(planInput, plan))}>{renewing?'Проверяем ограничения…':'Составить следующий рацион'}</button>}
      {canEdit && isSaved && savedPlan && !savedPlan.next_start && <button className="jan-food-action-row" disabled={savingPlan} onClick={() => withPro(() => void repeat())}><Icon name="repeat" size={19}/><span>Повторить эти блюда</span><Chevron dir="right"/></button>}
      {canEdit && <AskFamily plan={plan} />}
      {!canEdit && <p className="sub">В деморежиме рацион доступен до закрытия страницы. Чтобы сохранить, открой Nextly в своём аккаунте.</p>}
      <button className="jan-food-action-row" onClick={() => withPro(() => setView('review'))}><Icon name="settings" size={19}/><span>К ответам</span><Chevron dir="right"/></button>
    </section>}
    {view === 'form' && preview && <Preview plan={preview} />}
    {view === 'form' && step < flow.length - 1 && current !== 'days' && <button className="link plan-skip" onClick={() => { setError(''); setStep(flow.length - 1) }}>Остальное по умолчанию</button>}
    {view === 'form' ? <button className="btn meal-plan-next" disabled={loading} onClick={next}>{step >= flow.length - 1 ? 'Посмотреть ответы' : 'Продолжить'}</button>
      : view === 'review' ? <><button className="btn meal-plan-next" onClick={() => withPro(generate)}>Составить рацион</button>{canEdit && <button className="btn btn-ghost meal-plan-next" disabled={loadFailed} onClick={save}>Сохранить ответы</button>}<button className="btn btn-ghost meal-plan-next" onClick={() => withPro(() => { setSaved(false); setStep(0); setView('form') })}>Изменить ответы</button></>
      : null}
  </div>
}

function GoalPicker({ goal, onGoal }: { goal: string; onGoal: (g: string) => void }) {
  return <div className="meal-q-range-card meal-q-goal"><strong className="meal-q-budget-value">{goal}</strong>
    <MealRange label="Цель" min={0} max={2} step={1} value={goalOptions.indexOf(goal)} valueText={goal} onChange={i => onGoal(goalOptions[i])} />
    <div className="meal-q-range-labels">{goalOptions.map(v => <button key={v} type="button" className={goal === v ? 'selected' : ''} aria-pressed={goal === v} onClick={() => onGoal(v)}>{v}</button>)}</div></div>
}

/** Per person per week: quick picks, the slider fine-tunes. */
const BUDGET_PRESETS = [{ label: 'Экономно', per: 2000 }, { label: 'Средне', per: 3500 }, { label: 'Свободно', per: 5500 }]

type Range = NonNullable<ReturnType<typeof budgetRange>>
const up = (n: number) => Math.ceil(n / 100) * 100

function BudgetStep({ range, shop, onShop, persons, budget, currentSpend, limits, onBudget, onCurrent }: {
  range: Range | null; shop: Shop; onShop: (s: Shop) => void; persons: number; budget: string; currentSpend: string; limits: number[]
  onBudget: (v: string) => void; onCurrent: (v: string) => void
}) {
  // the scale follows the household: 10 000 ₽ a week per person, more if a saved answer was bigger
  const max = (i: number) => Math.max(persons * 10000, Math.min(limits[i], Math.ceil(Number(i ? currentSpend : budget) / 1000) * 1000))
  const b = Number(budget)
  // presets from what menus for these answers really cost; the fixed ones if a price is unknown
  // a preset equal to «Сбалансированно» is left out: the cheapest menu may already keep the protein
  const presets = range ? ([['Минимум', up(range.cheapest)], ['Сбалансированно', up(range.balanced)], ['Свободно', up(range.full)]] as [string, number][])
    .filter(([label, sum]) => label === 'Сбалансированно' || sum !== up(range.balanced))
    : BUDGET_PRESETS.map(p => [p.label, p.per * persons] as [string, number])
  const note = !range ? null : !budget ? `Меню без лимита выходит ≈ ${rub(range.full)} в неделю.`
    : b < range.cheapest ? `В проверенных вариантах минимум ≈ ${rub(range.cheapest)}. Подберём самый доступный, но возможен выход за бюджет.`
    : b < range.balanced ? `Более доступный вариант может не добрать белок. Ориентир по смете — от ≈ ${rub(up(range.balanced))}.`
    : !range.proteinEstimate?'Даже в проверенных вариантах белок может быть ниже ориентира.':b < range.full ? 'Найдены варианты близко к ориентиру по белку; точные КБЖУ будут в рационе.' : 'Бюджет покрывает проверенные варианты по справочным ценам.'
  return <>
    <h2>Бюджет на неделю</h2>
    <div className="shop-pick" role="radiogroup" aria-label="Где покупаешь продукты">
      {(Object.keys(SHOPS) as Shop[]).map(s => <button type="button" key={s} role="radio" aria-checked={shop === s} onClick={() => onShop(s)}>{SHOPS[s]}</button>)}
    </div>
    <p className="sub">{persons > 1 ? `На всех, ${persons} чел.: подберём` : 'Подберём'} блюда под эту сумму {shop === 'magnit' ? `по справочным ценам на ${pricesAge().date}` : `по справочным ценам «${SHOP_OF[shop]}» на ${pricesAge(shop).date}`}{pricesAge(shop).stale ? ' (цены могли вырасти)' : ''}. Можно пропустить.</p>
    <div className="budget-presets" role="group" aria-label="Готовые варианты">
      {presets.map(([label, sum]) => <button type="button" key={label} aria-pressed={b === sum} onClick={() => onBudget(String(sum))}><b>{label}</b><small>{rub(sum)}</small></button>)}
      <button type="button" aria-pressed={!budget} onClick={() => onBudget('')}><b>Без лимита</b><small>не важно</small></button>
    </div>
    <div className="meal-q-budget">
      <div className="budget-head">
        <b className="meal-q-budget-value">{budget ? rub(b) : 'Без лимита'}</b>
        {budget && <span className="sub">≈ {rub(Math.round(b / persons / 7 / 10) * 10)} в день{persons > 1 ? ' на человека' : ''}</span>}
      </div>
      <MealRange label="Желаемый бюджет" min={0} max={max(0)} step={100} value={b} valueText={budget ? `${budget} рублей` : 'Без лимита'} onChange={(n) => onBudget(n ? String(n) : '')} />
      <div className="q-slider-ends"><span>0 ₽</span><span>{rub(max(0))}</span></div>
      {note && <p className={`sub budget-note${budget && range && b < range.balanced ? ' low' : ''}`} role="status">{note}</p>}
    </div>
    <details className="budget-current" open={!!currentSpend || undefined}>
      <summary>Сколько тратишь сейчас? <small>необязательно: покажем, сколько сэкономишь</small></summary>
      <div className="budget-head"><b>{currentSpend ? rub(Number(currentSpend)) : 'Не указано'}</b></div>
      <MealRange label="Сколько тратишь сейчас" min={0} max={max(1)} step={100} value={Number(currentSpend)} valueText={currentSpend ? `${currentSpend} рублей` : 'Не указано'} onChange={(n) => onCurrent(n ? String(n) : '')} />
    </details>
  </>
}

/** Quick picks plus a field for the rest; the value stays one comma-separated line, as the planner reads it. */
function ChipField({ title, chips, value, onChange, other }: { title: string; chips: string[]; value: string; onChange: (v: string) => void; other: string }) {
  const same = (a: string, b: string) => a.toLowerCase().replaceAll('ё', 'е') === b.toLowerCase().replaceAll('ё', 'е')
  const list = value.split(',').map(w => w.trim()).filter(Boolean)
  const picked = list.filter(w => chips.some(c => same(c, w)))
  const [extra, setExtra] = useState(() => list.filter(w => !chips.some(c => same(c, w))).join(', '))
  const set = (chosen: string[], text: string) => onChange([...chosen, text.trim()].filter(Boolean).join(', '))
  return <section className="limit-group"><h3>{title}</h3>
    <div className="limit-chips" role="group" aria-label={title}>{chips.map(c => {
      const on = picked.some(w => same(w, c))
      return <button type="button" key={c} aria-pressed={on} onClick={() => set(on ? picked.filter(w => !same(w, c)) : [...picked, c], extra)}>{c[0].toUpperCase() + c.slice(1)}</button>
    })}</div>
    <label className="meal-plan-label">{other}<input value={extra} onChange={e => { setExtra(e.target.value); set(picked, e.target.value) }} placeholder="Через запятую" /></label>
  </section>
}

const BUILD_LINES = 4
/** The build animation's lines: what the planner weighed, in this plan's numbers. */
function buildLines(plan: GeneratedPlan, input: PlanInput): string[] {
  const meals = new Set(plan.days.flatMap(d => d.meals.map(m => m.id))).size
  const protein = Math.round(plan.days.reduce((n, d) => n + d.totals.protein_g, 0) / plan.days.length)
  return [`Подбираю блюда под ${input.calories.toLocaleString('ru-RU')} ккал в день…`, `Добираю белок: ${protein} г в день…`,
    input.shop && input.shop !== 'magnit' ? `Считаю покупки по ценам ${SHOP_OF[input.shop]}…` : 'Считаю покупки по средним ценам…', `Готово: ${meals} ${plural(meals, 'блюдо', 'блюда', 'блюд')} на ${plan.days.length} ${plural(plan.days.length, 'день', 'дня', 'дней')}`]
}

/** Count unique recipe IDs, not leftovers or moved portions. Never claim
 * novelty if all compatible choices in this result appeared last period. */
function noveltyText(novelty:ReturnType<typeof renewalVariety>):string {
  return novelty.newRecipes>0?`Новые блюда: ${novelty.newRecipes} из ${novelty.distinctRecipes}.${novelty.newRecipes<novelty.distinctRecipes?' Остальные уже были в прошлом рационе.':''}`:
    'В этом варианте новых блюд нет. Ограничения питания не ослаблялись.'
}

/** What a rework changed: the sum, the protein a day, the minutes at the stove. */
function changes(before: GeneratedPlan, after: GeneratedPlan, kind: 'cheaper' | 'protein' | 'quick' | 'shuffle'): string {
  const perDay = (p: GeneratedPlan, f: (d: GeneratedPlan['days'][number]) => number) => p.days.reduce((n, d) => n + f(d), 0) / p.days.length
  const cooking = (d: GeneratedPlan['days'][number]) => d.meals.reduce((n, m) => n + (m.repeat ? 0 : m.minutes ?? 0), 0)
  const cost = (after.basketCostRub ?? 0) - (before.basketCostRub ?? 0)
  const protein = Math.round(perDay(after, d => d.totals.protein_g) - perDay(before, d => d.totals.protein_g))
  const minutes = Math.round(perDay(after, cooking) - perDay(before, cooking))
  const parts = [
    Math.abs(cost) >= 50 && `${cost < 0 ? 'дешевле' : 'дороже'} на ${rub(Math.abs(cost))}`,
    Math.abs(protein) >= 3 && `белок ${protein > 0 ? '+' : '−'}${Math.abs(protein)} г в день`,
    Math.abs(minutes) >= 5 && `у плиты ${minutes > 0 ? '+' : '−'}${Math.abs(minutes)} мин в день`,
  ].filter(Boolean)
  if (kind === 'shuffle') return noveltyText(renewalVariety(after,before.days.flatMap(d=>d.meals.map(m=>m.id))))+(parts.length?' '+parts.join(', ')+'.':'')
  return parts.length ? `Готово: ${parts.join(', ')}.` : 'С твоими ответами лучше уже не собрать: рацион почти не изменился.'
}

/** The strip under the questions: what these answers make right now. */
function Preview({ plan }: { plan: GeneratedPlan }) {
  const dishes = [...new Map(plan.days.flatMap(d => d.meals).map(m => [m.id, m])).values()].slice(0, 3)
  const kcal = Math.round(plan.days.reduce((n, d) => n + d.totals.kcal, 0) / plan.days.length)
  const protein = Math.round(plan.days.reduce((n, d) => n + d.totals.protein_g, 0) / plan.days.length)
  return <section className="plan-preview" aria-label="Что выходит сейчас">
    <div className="plan-preview-dishes">{dishes.map(m => <DishPhoto key={m.id} id={m.id} name={m.name} />)}</div>
    <span><b>{plan.basketCostRub != null ? `≈ ${rub(plan.basketCostRub / plan.days.length * 7)} в неделю` : 'Сейчас выходит'}</b>
      <small>{kcal.toLocaleString('ru-RU')} ккал · белок {protein} г в день · {dishes.map(m => m.name).join(', ')}</small></span>
  </section>
}

/** The menu to the family chat as a vote: everyone taps 👍 or 👎 under each dish; the next plan follows the answer. */
function AskFamily({ plan }: { plan: GeneratedPlan }) {
  const [chats, setChats] = useState<{ id: number; title: string }[] | null>(null)
  const [state, setState] = useState('')
  const dishes = [...new Map(plan.days.flatMap(d => d.meals).filter(m => !m.repeat).map(m => [m.id, { id: m.id, name: m.name }])).values()].slice(0, 30)
  const send = (groupId: number) => api('/api/meal-plan/poll', postJson({ group_id: groupId, dishes }))
    .then(() => setState('Меню отправлено: голоса семьи учтём в следующем рационе.')).catch(() => setState('Не отправилось. Попробуй ещё раз'))
  if (state) return <p className="sub" role="status">{state}</p>
  if (!chats) return <button className="jan-food-action-row" onClick={() => api<{ id: number; title: string }[]>('/api/shopping/chats').then(r => setChats(r ?? [])).catch(() => setState('Нет связи. Попробуй ещё раз'))}><Icon name="profile" size={19}/><span>Спросить семью</span><Chevron dir="right"/></button>
  return <div className="share-list-to">
    <p className="sub">В какой чат отправить? Каждый проголосует 👍 или 👎 за блюда.</p>
    {chats.map(c => <button key={c.id} className="btn btn-ghost" onClick={() => send(c.id)}>{c.title}</button>)}
    {!chats.length && <p className="sub">Добавь Nextly в семейный чат (команда /group в боте) и нажмите там «Участвую» — тогда меню можно будет отправить на голосование.</p>}
  </div>
}
