import core from '../../content/recipes/meal_catalog_core.json'
import {foodCoverage, mealProduceGrams, produceGap, PRODUCE_GUIDE_G} from './mealFoodQuality'
import { INGREDIENTS, MEAL_CATALOG_VERSION, packOf, packWeightBasis, RECIPES, SHOP_NAME, toBuy, type Appliance, type Shop } from './mealCatalog'

type Nutrients = { kcal: number; protein_g: number; fat_g: number; carbs_g: number }
type Macros = Omit<Nutrients, 'kcal'>
export type PlanInput = {
  days: number
  calories: number
  allergies: string
  disliked: string
  liked: string
  budget?: number | null // Weekly budget in rubles
  macros?: Macros
  dietary?: Dietary
  persons?: number
  children?: number // of the persons; a child's portion is CHILD of an adult's
  sharedMeals?: readonly Slot[]
  selectedMeals?: readonly Slot[]
  likedRecipeIds?: string[]
  dislikedRecipeIds?: string[]
  cookingMode?: CookingFrequency
  batchDays?: 2 | 7
  goalLabel?: string
  quick?: boolean // only dishes up to QUICK minutes
  proteinSnacks?: boolean // priority of verified protein snacks in the eligible snack slot
  foodQuality?: 'produce_v1' // opt-in engine version; legacy snapshots retain historical selection
  snackPolicy?: 'auto' | 'selected_only' // old clients default to the historical automatic snack
  shop?: Shop // whose prices cost the plan; magnit by default
  dayCarbShifts?: number[] // exact gram shifts from the same rule as the profile's day norm
  targetGoal?: import('./profile').Goal
  targetSex?: 'male'|'female'
  targetMode?: 'profile'|'manual'
  dayFactors?: number[] // per plan day: how much bigger its portions are (training days), see trainingFactors
  kitchen?: readonly Appliance[] // what there is to cook with; unset: everything
}
export const QUICK = 30
const slots = ['breakfast', 'lunch', 'snack', 'dinner'] as const // the order of a day
const MAIN = ['breakfast', 'lunch', 'dinner'] as const
/** From this many calories three meals would need oversized plates: a snack takes a share. */
export const SNACK_FROM = 2400
const isMain = (slot: string) => slot === 'lunch' || slot === 'dinner'
export type Slot = typeof slots[number]
export type CookingFrequency = 'daily' | 'batch' | 'varied'
export type Dietary = 'omnivore' | 'pescatarian' | 'vegetarian' | 'vegan'
export type Meal = {
  id: string; name: string; meal: Slot; instructions: string; tags: string[]
  ingredients: { product: string; productId: string; grams: number }[]
  nutrition: Nutrients; costRub: number | null; portions: number
  minutes?: number
  repeat?: boolean // cooked earlier: last night's dinner for lunch, or a dish from this batch
  children?: number // of the people it's cooked for
  swaps?: { from: string; to: string }[] // ingredients the user swapped, by name: the recipe text still names the old ones
}
/** A child's portion of a shared dish, of an adult's. */
export const CHILD = .6
/** «на 3 чел.» / «на 2 взр. и 1 реб.»; null for a portion for one. */
export const forWhom = (m: Meal) => m.children ? `на ${Math.round(m.portions - m.children * CHILD)} взр. и ${m.children} реб.` : m.portions > 1 ? `на ${m.portions} чел.` : null
type Day = { day: number; meals: Meal[]; totals: Nutrients }
type ShoppingItem = { product: string; productId: string; grams: number; packs: number; packGrams: number; costRub: number | null; packNetGrams?:number; weightBasis?:'drained'; weightVerified?:boolean }
export type MealPlan = {
  days: Day[]; shopping: ShoppingItem[]; warnings: string[]
  persons: number; sharedMeals: readonly Slot[]
  basketCostRub: number | null; portionCostRub: number | null; budgetRub: number | null
  catalogVersion?: string
  quality?:{status:'within_targets'|'best_effort';energyDays:number;macroDays:number;averageMacroMisses:number;budget:'not_set'|'estimated_within'|'estimated_over'|'unknown'}
  costBasis?: 'whole-pack' // older saved baskets used prorated pantry items
}

const normalize = (s: string) => s.toLowerCase().replaceAll('ё', 'е').trim()
// Each expression must match a whole token. A recognized word must never hide an unknown restriction.
const terms:Record<string,RegExp>=Object.fromEntries(Object.entries(core.restrictions.terms).map(([tag,pattern])=>[tag,new RegExp(pattern)]))
/** Foods people often name that none of our dishes has: «клубника» is no reason to refuse a plan. A word that is in
 * neither list (say «казеин», which hides in milk) still stops the plan: guessing is not safe with allergies. */
export const ABSENT = new RegExp(core.restrictions.absent)

/** Quick picks for the questionnaire: every word is one the parser knows; every dislike is in some dish. */
export const ALLERGY_CHIPS = ['орехи', 'арахис', 'глютен', 'молочное', 'яйца', 'рыба', 'морепродукты', 'соя', 'кунжут', 'мёд', 'цитрусы']
export const DISLIKE_CHIPS = ['рыба', 'говядина', 'курица', 'индейка', 'творог', 'бобовые', 'тофу', 'гречка', 'лук', 'чеснок', 'капуста', 'тыква', 'перец', 'печень']
/** What a restriction written as text excludes; throws on a word it doesn't know, like an allergy would. */
export const tagsOf = (text: string) => [...readTags(text, true)]

/** Tags of what's written. Words for foods we never use go to `absent`; for allergies (strict) any other unknown word
 * is an error, for dislikes it is returned in unresolved for a visible warning. */
function readTags(text: string, strict: boolean, absent: string[] = [], unresolved: string[] = []) {
  const tags = new Set<string>()
  const value = normalize(text)
  if (!value || /^(нет|нет аллергии|нет аллергий|нет ограничений|ничего|отсутствует|отсутствуют)$/.test(value)) return tags
  const unknown: string[] = []
  for (const word of value.split(/[\s,;.():/!—-]+/u).filter(Boolean)) {
    if (/^(на|и|или|не|ем|без|аллергия|аллергии|продукты|продуктов|филе|сушеное|замороженная|хлопья)$/.test(word)) continue
    const matches = Object.entries(terms).filter(([, pattern]) => pattern.exec(word)?.[0] === word).map(([tag]) => tag)
    // Also accept exact catalog names and tags, including future additions.
    for (const [id, p] of Object.entries(INGREDIENTS)) {
      if (normalize(id) === word || normalize(p.name) === word) matches.push(id)
      for (const tag of p.tags) if (normalize(tag) === word) matches.push(tag)
    }
    if (matches.length === 0) {
      if (ABSENT.exec(word)?.[0] === word) absent.push(word)
      else unknown.push(word)
    }
    for (const match of matches) tags.add(match)
  }
  unresolved.push(...unknown)
  if (strict && unknown.length) throw new Error(`Не удалось распознать ограничение «${unknown.join(' ')}». Напиши продукт проще, например «молоко» или «орехи».`)
  return tags
}

const macroKeys = ['protein_g', 'fat_g', 'carbs_g'] as const
const nutrientKeys = ['kcal', ...macroKeys] as const
const emptyTotals = (): Nutrients => ({ kcal: 0, protein_g: 0, fat_g: 0, carbs_g: 0 })
const rub = (amount: number) => Math.round(amount * 100) / 100
/** Each slot's share of the day; with a snack the three meals give it 12 %, more on a big target (a plate has its CAP). */
function fractions(withSnack: boolean, calories: number) {
  const snack = !withSnack ? 0 : calories >= 3000 ? .22 : calories >= 2600 ? .17 : .12
  return slots.map(s => s === 'snack' ? snack : ({ breakfast: .30, lunch: .38, dinner: .32 })[s] * (1 - snack))
}
type Recipe = typeof RECIPES[number]
type Weights = Map<string, number> // what to buy (raw, by the shop's product) -> grams
/** Vegetables and herbs keep their amount when a portion grows or shrinks: a smaller plate is less rice and oil, not
 * fewer cucumbers; a bigger one is not 600 g of tomatoes. */
const FIXED = new Set(['tomato', 'cucumber', 'broccoli', 'rawBroccoli', 'carrot', 'rawCarrot', 'pumpkin', 'onion', 'pepper', 'cabbage',
  'dill', 'garlic', 'chili', 'lemon', 'tomatoPaste'])
/** The most of a food one plate holds, grams: a big calorie target is met by grains, oil and a snack, not by six eggs
 * or 450 g of tofu at breakfast. */
const CAP: Record<string, number> = {
  egg: 220, eggWhite: 200, tofu: 350, potato: 450, rawPotato: 450, oats: 120, buckwheat: 130, rice: 130, millet: 100, pasta: 150, bulgur: 120,
  quinoa: 100, pearlBarley: 90, curd: 300, curd5: 300, grainCurd: 300, cheese: 60, mozzarella: 100, adygei: 120, feta: 80, brynza: 80,
  bread: 150, wholeBread: 150, lavash: 150, tortilla: 150, crispbread: 60, milk: 350, kefir: 400, yogurt: 300, greek0: 300, almondMilk: 350,
  soyMilk: 350, oatMilk: 350, edamame: 300, eggplant: 400, banana: 240, apple: 300, peanutPaste: 35, honey: 25, oil: 25, butter: 20, peanut: 40, walnut: 40, almond: 40,
  cashew: 40, chickpeas: 250, beans: 250, lentils: 120, greenLentils: 120, mung: 120, chicken: 250, rawChicken: 300, turkey: 250, rawTurkey: 300,
  beef: 250, pork: 250, porkLoin: 250, mince: 220, turkeyMince: 220, porkBeefMince: 220, chickenThigh: 250, fish: 280, cod: 280, salmon: 250,
  squid: 250, shrimp: 250, liver: 250, beefLiver: 250, irbitYogurt: 350, skyr: 300, proteinDrink: 500, proteinYogurt: 250, proteinCurd: 250, whey:35, soyProtein:35,
}
/** The purchase budget assumes the kitchen is empty, including pantry ingredients.
 * Users can subtract whole packages already at home in the shopping view. */
// Concentrated ingredients should not automatically scale with plate size.
const ABSOLUTE_CAP=new Set(['egg','eggWhite','oil','butter','honey','peanutPaste','peanut','walnut','almond','cashew','whey','soyProtein'])
const capFor=(id:string,plate:number,fallback=Infinity)=> (CAP[id]??fallback)*(ABSOLUTE_CAP.has(id)?1:plate)
const buyGrams = (g:number) => Math.ceil(Math.max(0,g)-1e-9)
function packCost(id: string, grams: number, whole: boolean, shop?: Shop) {
  const [packGrams, packRub] = packOf(id, shop)
  if (!(packGrams > 0 && packRub > 0 && Number.isFinite(packRub) && Number.isFinite(packGrams))) return null
  return (whole ? Math.ceil(grams / packGrams - 1e-9) : grams / packGrams) * packRub
}
function sumKnown(items: (number | null)[]) {
  let sum = 0
  for (const item of items) {
    if (item === null) return null
    sum += item
  }
  return rub(sum)
}
/** Ingredient-weight ceiling for one adult serving (not cooked weight). */
const plateLimit = (slot:Slot, plate=1) => Math.round(Math.min(slot==='snack'?650:1000,(slot==='snack'?500:850)*plate))
function limitPlate(ingredients:Meal['ingredients'], limit:number):Meal['ingredients']{
  const sum=ingredients.reduce((n,i)=>n+i.grams,0)
  if(sum<=limit)return ingredients
  const fixed=ingredients.filter(i=>FIXED.has(i.productId)).reduce((n,i)=>n+i.grams,0)
  const scale=Math.max(0,(limit-fixed-ingredients.length)/(sum-fixed))
  return ingredients.map(i=>({...i,grams:Math.max(1,Math.round(FIXED.has(i.productId)?i.grams:i.grams*scale))}))
}
function portion(r: Recipe, slot: number, calories: number, tags: string[], shop?: Shop, plate = 1): Meal {
  const kcal = (fixed: boolean) => r.ingredients.reduce((sum, i) => sum + (FIXED.has(i.product) === fixed ? INGREDIENTS[i.product].kcal * i.grams / 100 : 0), 0)
  const scale = Math.min(2.8, Math.max(.35, (calories - kcal(true)) / Math.max(1, kcal(false))))
  const initialIngredients = r.ingredients.map(({ product: productId, grams: initial }) => {
    const p = INGREDIENTS[productId]
    const grams = Math.max(1, Math.round(FIXED.has(productId) ? initial : Math.min(initial * scale, Math.max(initial, capFor(productId,plate)))))
    return { product: p.name, productId, grams }
  })
  const ingredients=limitPlate(initialIngredients,plateLimit(slots[slot],plate))
  const nutrition=emptyTotals()
  for(const i of ingredients)for(const key of nutrientKeys)nutrition[key]+=INGREDIENTS[i.productId][key]*i.grams/100
  for (const key of nutrientKeys) nutrition[key] = Math.round(nutrition[key])
  return { id: r.id, name: r.name, instructions: r.instructions, meal: slots[slot], tags, ingredients, nutrition, minutes: r.minutes,
    portions: 1, costRub: sumKnown(ingredients.map(i => packCost(...toBuy(i.productId, i.grams), false, shop))) }
}
function addMeal(weights: Weights, meal: Meal) {
  for (const i of meal.ingredients) {
    const [id, grams] = toBuy(i.productId, i.grams * meal.portions)
    weights.set(id, (weights.get(id) ?? 0) + grams)
  }
}
function totals(meals: Meal[]) {
  const sum = emptyTotals()
  for (const m of meals) for (const key of nutrientKeys) sum[key] += m.nutrition[key]
  return sum
}
/** Lunch and dinner cooked together share one dish: `daily` — tonight's dinner in two portions, the second is
 * tomorrow's lunch; `batch` — one dish for the lunches and another for the dinners of N days. null: cooked on its own. */
function groupKey(input: PlanInput, selected: readonly Slot[], dayIndex: number, slot: Slot): string | null {
  if (!isMain(slot)) return null
  if (input.cookingMode === 'batch') return `${slot}:${Math.floor(dayIndex / (input.batchDays ?? 2))}`
  if (input.cookingMode === 'daily' && selected.includes('lunch') && selected.includes('dinner')) {
    if (slot === 'dinner') return `pair:${dayIndex}`
    return dayIndex > 0 ? `pair:${dayIndex - 1}` : null
  }
  return null
}
/** How many breakfasts take turns: nobody cooks a new one every morning. */
/** How many times a week a lunch, dinner or snack is cooked anew: cooked for two meals at once — twice, one at a time — three times. */
const MAX_COOKS: Record<CookingFrequency, number> = { daily: 2, batch: 2, varied: 3 }
const PROTEIN_K = 6 // a fifth short of protein weighs like ~120 ₽ more for one meal
const BREAKFASTS: Record<CookingFrequency, number> = { daily: 3, batch: 2, varied: 7 }
function setup(input: PlanInput) {
  if (![1, 3, 7, 14].includes(input.days)) throw new Error('Выбери срок 1, 3, 7 или 14 дней.')
  const floor=input.targetSex==='male'?1500:1200
  if (!Number.isFinite(input.calories) || input.calories < floor || input.calories > 6000) throw new Error(`Укажи ориентир от ${floor} до 6000 ккал.`)
  if(input.dayFactors && (input.dayFactors.length!==input.days || input.dayFactors.some(v=>!Number.isFinite(v)||v<.9||v>1.1||input.calories*v<floor-1e-8))) throw new Error('Проверь распределение калорий по дням.')
  if (input.budget != null && (!Number.isFinite(input.budget) || input.budget < 0)) throw new Error('Проверь недельный бюджет.')
  if (input.macros && macroKeys.some(k => !(Number.isFinite(input.macros![k]) && input.macros![k] > 0))) throw new Error('Проверь ориентиры БЖУ.')
  if (input.macros && Math.abs(4*input.macros.protein_g+9*input.macros.fat_g+4*input.macros.carbs_g-input.calories)>input.calories*.15) throw new Error('Ориентиры БЖУ не соответствуют дневной калорийности.')
  if (input.dayCarbShifts && (!input.macros || input.dayCarbShifts.length!==input.days || input.dayCarbShifts.some(v=>!Number.isFinite(v)||Math.abs(v)>300||input.macros!.carbs_g+v<=0||input.calories+4*v<floor))) throw new Error('Проверь распределение углеводов по дням.')
  if (input.persons !== undefined && (!Number.isInteger(input.persons) || input.persons < 1 || input.persons > 10)) throw new Error('Укажи от 1 до 10 человек.')
  if (input.children !== undefined && (!Number.isInteger(input.children) || input.children < 0 || input.children >= (input.persons ?? 1))) throw new Error('Детей должно быть меньше, чем всех, кто ест.')
  if(input.foodQuality!==undefined&&input.foodQuality!=='produce_v1')throw new Error('Неизвестная версия оценки состава меню.')
  if (input.snackPolicy !== undefined && !['auto','selected_only'].includes(input.snackPolicy)) throw new Error('Проверь режим перекусов.')
  const chosen = input.selectedMeals ?? MAIN
  if (!chosen.length || chosen.some(s => !slots.includes(s)) || new Set(chosen).size !== chosen.length) throw new Error('Выбери хотя бы один приём пищи.')
  if (input.sharedMeals?.some(s => !slots.includes(s))) throw new Error('Проверь общие приёмы пищи.')
  if (input.cookingMode && !['daily', 'batch', 'varied'].includes(input.cookingMode)) throw new Error('Проверь частоту готовки.')
  if (input.batchDays !== undefined && input.batchDays !== 2 && input.batchDays !== 7) throw new Error('Проверь срок партии.')
  const dietaryTags: Record<Dietary, string[]> = { omnivore: [], pescatarian: ['meat', 'animalCollagen', 'gelatin'], vegetarian: ['meat', 'fish', 'shellfish', 'animalCollagen', 'gelatin'], vegan: ['meat', 'fish', 'shellfish', 'dairy', 'egg', 'honey', 'animalCollagen', 'gelatin'] }
  if (input.dietary && !dietaryTags[input.dietary]) throw new Error('Проверь тип питания.')
  const absent: string[] = []
  const allergyTags = readTags(input.allergies, true, absent)
  const hasAllergy = allergyTags.size > 0 || absent.length > 0
  const unknownDislikes:string[]=[]
  const excluded = new Set([...allergyTags, ...(hasAllergy ? ['labelCheck'] : []), ...readTags(input.disliked, false, absent, unknownDislikes), ...dietaryTags[input.dietary ?? 'omnivore'], 'liver', // concentrated vitamin A: keep liver recipes in the recipe book, not automatic portions
    // protein powder only where plants alone can't make the norm; everyone else gets it from ordinary food
    ...(input.dietary === 'vegan' ? [] : ['proteinPowder'])])
  const liked = readTags(input.liked, false)
  // dishes cooked for two meals may be any lunch or dinner one
  const shared = input.cookingMode === 'batch' || input.cookingMode === 'daily'
  const pick = (withSnack: boolean) => {
    const fr = fractions(withSnack, input.calories)
    return slots.map((slot, index) => RECIPES.flatMap(r => {
      if (input.dislikedRecipeIds?.includes(r.id)) return []
      if (input.quick && r.minutes > QUICK) return []
      if (input.kitchen && !r.needs.every(any => any.some(a => input.kitchen!.includes(a)))) return []
      if (slot === 'snack' ? r.meal !== 'snack' : r.meal === 'snack') return []
      const anyMain = shared && isMain(slot) && r.meal !== 'breakfast'
      if (r.meal !== slot && !(isMain(slot) && r.meal === 'main') && !anyMain) return []
      const tags = [...new Set(r.ingredients.flatMap(i => [i.product, ...INGREDIENTS[i.product].tags]))]
      return tags.some(tag => excluded.has(tag)) ? [] : [portion(r, index, input.calories * fr[index], tags, input.shop, Math.max(1, input.calories / 2600))] // a big eater's plate is bigger
    }))
  }
  // Explicit snacks are planned at their normal share. An optional extra snack may
  // fall back to three meals only when every compatible snack was excluded.
  const explicitSnack = chosen.includes('snack')
  let withSnack = explicitSnack || (input.snackPolicy !== 'selected_only' && (Boolean(input.proteinSnacks) || (MAIN.every(slot=>chosen.includes(slot)) && input.calories >= SNACK_FROM)))
  let choices = pick(withSnack)
  if (withSnack && !explicitSnack && !choices[slots.indexOf('snack')].length) { withSnack = false; choices = pick(false) }
  const selected: Slot[] = slots.filter(s => chosen.includes(s) || (s === 'snack' && withSnack))
  if (choices.some((group, i) => selected.includes(slots[i]) && !group.length)) throw new Error('Не хватает блюд с учётом ограничений. Не удалось заполнить все выбранные приёмы пищи.')
  const fr = fractions(withSnack, input.calories)
  const notes = [...new Set(absent)].map(w => `«${w}» не указан среди ингредиентов нашей базы. Состав готовых продуктов и следы аллергенов проверяй по упаковке.`)
  if(unknownDislikes.length)notes.push(`«${[...new Set(unknownDislikes)].join(', ')}» не распознано в списке «Не ем». Уточни название до использования меню: это ограничение не удалось проверить.`)
  if(input.cookingMode==='batch'&&input.batchDays===7)notes.push('При готовке на неделю порции, которые не съешь в ближайшие 3 дня, сразу после охлаждения заморозь; не храни всю неделю в холодильнике. Соблюдай более строгие сроки для конкретного блюда, в том числе риса.')
  if (hasAllergy) notes.push('При аллергии исключены готовые продукты с непроверенным составом. Проверяй состав и следы аллергенов на упаковке остальных продуктов; это не гарантия безопасности.')
  return { choices, liked, selected, excluded, fr, notes }
}
/** Near-equal dishes take turns instead of the same few winning every plan: a stable pseudo-random 0..1 per dish and per
 * set of answers (different people get different menus, the same answers the same one; «Перемешать» changes `salt`). */
function jitter(id: string, salt: string) {
  let h = 2166136261
  for (const c of `${salt}|${id}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return ((h >>> 0) % 10007) / 10007
}
const VARIETY = .65 // tie-breaker, not a substitute for meeting nutritional targets
const goalOf = (input: PlanInput): Nutrients => ({
  kcal: input.calories, ...(input.macros ?? {
    protein_g: input.calories * .20 / 4, fat_g: input.calories * .30 / 9, carbs_g: input.calories * .50 / 4 }),
})
function quality(input: PlanInput, meal: Meal, target: Nutrients, liked: Set<string>, uses: Map<string, number>) {
  const full = goalOf(input)
  // Normalize by the original day's target, not a nearly-zero remainder.
  const share = Math.max(.10, target.kcal / full.kcal)
  const err = (k: keyof Nutrients) => Math.abs(meal.nutrition[k] - target[k]) / Math.max(5, full[k] * share)
  const short = Math.max(0, target.protein_g - meal.nutrition.protein_g) / Math.max(5, full.protein_g * share)
  return err('kcal') * 5 + macroKeys.reduce((n,k)=>n+err(k)*2.1,0) + short * 2.4 + short*short*2.5
    + Math.min(7, uses.get(meal.id) ?? 0) * 2.65 - meal.tags.filter(t => liked.has(t)).length * .25
    - (input.proteinSnacks && meal.tags.includes('proteinSnack') ? 3 : 0)
    + (input.foodQuality==='produce_v1'&&MAIN.every(s=>(input.selectedMeals??MAIN).includes(s)) ? .9*Math.max(0,1-mealProduceGrams(meal)/Math.max(25,PRODUCE_GUIDE_G*share))**2 : 0)
}
function legacyQuality(input: PlanInput, meal: Meal, target: Nutrients, liked: Set<string>, uses: Map<string, number>) {
  const err = (k: keyof Nutrients) => Math.abs(meal.nutrition[k] - target[k]) / Math.max(5, target[k])
  const short = Math.max(0, target.protein_g - meal.nutrition.protein_g) / Math.max(5, target.protein_g)
  return err('kcal') * 4 + macroKeys.reduce((n,k)=>n+err(k)*.45,0) + short * 3.5
    + (uses.get(meal.id) ?? 0) * 1.6 - meal.tags.filter(t => liked.has(t)).length * .55
    - (input.proteinSnacks && meal.tags.includes('proteinSnack') ? 2 : 0)
}
type Ctx = { selected: readonly Slot[]; fr: number[]; notes: string[] }
const selectedShare = (ctx: Ctx) => slots.reduce((sum, s, i) => sum + (ctx.selected.includes(s) ? ctx.fr[i] : 0), 0)
function targetFor(input: PlanInput, ctx: Ctx, previous: Meal[], share: number, dayIndex=0) {
  const total = totals(previous), goal = dayGoal(input,dayIndex)
  for (const key of nutrientKeys) goal[key] = Math.max(1, (goal[key] * selectedShare(ctx) - total[key]) * share)
  return goal
}
function addedCost(weights: Weights, meal: Meal, shop?: Shop) {
  let delta = 0
  const increment:Weights = new Map()
  addMeal(increment,meal)
  for (const [id, grams] of increment) {
    const old = weights.get(id) ?? 0
    const after = packCost(id, buyGrams(old + grams), true, shop)
    const before = packCost(id, buyGrams(old), true, shop)
    if (after === null || before === null) return null
    delta += after - before
  }
  return rub(delta)
}
function compile(input: PlanInput, ctx: Ctx, days: Day[]): MealPlan {
  // Recompute all current-version values, including old meals retained when
  // a saved plan is reshuffled or moved to other dates.
  days=days.map(d=>{const meals=d.meals.map(m=>recalculateMeal(m,m.ingredients,input.shop));return {...d,meals,totals:totals(meals)}})
  const weights: Weights = new Map()
  const meals = days.flatMap(d => d.meals)
  meals.forEach(m => addMeal(weights, m))
  const shopping = Array.from(weights, ([productId, raw]) => {
    const grams = buyGrams(raw)
    const { name } = INGREDIENTS[productId]
    const [packGrams] = packOf(productId, input.shop)
    return { productId, product: SHOP_NAME[productId] ?? name, grams, packGrams, ...packWeightBasis(productId,input.shop), packs: Math.ceil(grams / packGrams), costRub: packCost(productId, grams, true, input.shop) }
  }).sort((a, b) => a.product.localeCompare(b.product, 'ru'))
  const basketCostRub = sumKnown(shopping.map(i => i.costRub))
  const portionCostRub = sumKnown(meals.map(m => m.costRub === null ? null : m.costRub*m.portions))
  const budgetRub = input.budget == null ? null : rub(input.budget * input.days / 7)
  const warnings: string[] = [...ctx.notes]
  if (basketCostRub === null) warnings.push('Для части продуктов цена неизвестна. Стоимость корзины и соответствие бюджету не определены.')
  else if (budgetRub !== null && basketCostRub > budgetRub) warnings.push(`Подобранная корзина превышает бюджет на ${rub(basketCostRub - budgetRub)} ₽. Учтены целые упаковки на выбранный срок.`)
  const share = selectedShare(ctx)
  const goal = (d: Day) => dayGoal(input,d.day-1)
  if (days.some(d => Math.abs(d.totals.kcal - goal(d).kcal * share) > goal(d).kcal * share * .10)) warnings.push('В отдельные дни калорийность отличается от твоего ориентира более чем на 10%.')
  // macros over the whole plan, not each day: a fatter Tuesday and a leaner Wednesday even out, a menu short of protein doesn't
  const MACRO_NAME = { protein_g: 'Белка', fat_g: 'Жиров', carbs_g: 'Углеводов' }
  let averageMacroMisses=0
  for (const k of macroKeys) {
    const want = days.reduce((sum, d) => sum + goal(d)[k] * share, 0)
    const off = days.reduce((sum, d) => sum + d.totals[k], 0) / want - 1
    if (Math.abs(off) > .15){averageMacroMisses++;warnings.push(`${MACRO_NAME[k]} в среднем на ${Math.round(Math.abs(off) * 100)}% ${off < 0 ? 'меньше' : 'больше'} ориентира.`)}
  }
  if (input.macros) {
    const macroDays=days.filter(d=>macroKeys.some(k=>Math.abs(d.totals[k]-goal(d)[k]*share)>goal(d)[k]*share*.25))
    if(macroDays.length)warnings.push(`БЖУ по дням: в ${macroDays.length} из ${days.length} дней хотя бы один показатель отличается от ориентира более чем на 25%. Смотри фактические отклонения у каждого дня.`)
  }
  const energyDays=days.filter(d=>Math.abs(d.totals.kcal-goal(d).kcal*share)>goal(d).kcal*share*.10).length
  const macroDays=days.filter(d=>macroKeys.some(k=>Math.abs(d.totals[k]-goal(d)[k]*share)>goal(d)[k]*share*.25)).length
  const budgetState=budgetRub===null?'not_set':basketCostRub===null?'unknown':basketCostRub>budgetRub?'estimated_over':'estimated_within'
  if(input.foodQuality==='produce_v1'){const coverage=foodCoverage({days});if(coverage.completeDay&&coverage.daysAt400!==days.length)warnings.push(`Овощи и фрукты: ориентир ВОЗ 400 г в день набирается по учтённым ингредиентам не во все дни (≈ ${coverage.averageGrams} г/день). Учитывай фактическое питание; клетчатка и микронутриенты не рассчитаны.`)}
  const quality:MealPlan['quality']={status:energyDays||macroDays||averageMacroMisses||basketCostRub===null||budgetState==='estimated_over'||budgetState==='unknown'?'best_effort':'within_targets',energyDays,macroDays,averageMacroMisses,budget:budgetState}
  return { days, shopping, warnings, quality, budgetRub, basketCostRub, portionCostRub, costBasis:'whole-pack', catalogVersion:MEAL_CATALOG_VERSION, persons: input.persons ?? 1, sharedMeals: input.sharedMeals ?? [] }
}
export const factorOf = (input: PlanInput, dayIndex: number) => input.dayCarbShifts ? 1 + (input.dayCarbShifts[dayIndex] ?? 0)*4/input.calories : input.dayFactors?.[dayIndex] ?? 1
export function dayGoal(input:PlanInput,dayIndex:number):Nutrients {
  const goal=goalOf(input)
  if(input.dayCarbShifts){
    const shift=input.dayCarbShifts[dayIndex]??0
    return {...goal,kcal:goal.kcal+shift*4,carbs_g:goal.carbs_g+shift}
  }
  return Object.fromEntries(nutrientKeys.map(k=>[k,goal[k]*factorOf(input,dayIndex)])) as Nutrients
}
/** A portion f times as big: what fills the plate grows, vegetables and herbs stay (see FIXED). */
function scaleMeal(meal: Meal, f: number, shop?: Shop, plate=1): Meal {
  if (Math.abs(f - 1) < 1e-6) return meal
  const scaled = meal.ingredients.map(i => {
    const grams = FIXED.has(i.productId) ? i.grams : Math.max(1, Math.round(Math.min(i.grams * f, Math.max(i.grams, capFor(i.productId,plate)))))
    return { ...i, grams }
  })
  const ingredients=limitPlate(scaled,plateLimit(meal.meal,plate))
  const nutrition=emptyTotals()
  for(const i of ingredients)for(const key of nutrientKeys)nutrition[key]+=INGREDIENTS[i.productId][key]*i.grams/100
  for (const key of nutrientKeys) nutrition[key] = Math.round(nutrition[key])
  return { ...meal, ingredients, nutrition, costRub: sumKnown(ingredients.map(i => packCost(...toBuy(i.productId, i.grams), false, shop))) }
}
const scaleDay = (day: Day, f: number, shop?: Shop, plate=1): Day => { const meals = day.meals.map(m => scaleMeal(m, f, shop,plate)); return { ...day, meals, totals: totals(meals) } }
/** Training days eat up to TRAINING times more; rest days give that energy back, never going below 90%.
 * `weekdays`: of each plan day, 0 = Mon; `training`: the training weekdays. */
export const TRAINING = 1.1
export function trainingFactors(weekdays: number[], training: readonly number[]): number[] | undefined {
  const t = new Set(training).size
  if (!t || t >= 7) return undefined
  const extra = Math.min(TRAINING - 1, .1 * (7 - t) / t)
  const rest = 1 - extra * t / (7 - t)
  return weekdays.map(w => training.includes(w) ? 1 + extra : rest)
}
/** The same plan moved to other dates: each day's portions rescaled from its old factor to the new one. */
export function retime(input: PlanInput, plan: MealPlan, dayFactors: number[] | undefined, dayCarbShifts?:number[]): { input: PlanInput; plan: MealPlan } {
  const next: PlanInput = { ...input, dayFactors, dayCarbShifts }
  const { selected, fr, notes } = setup(next)
  const days = plan.days.map((d, i) => scaleDay(d, factorOf(next, i) / factorOf(input, i), next.shop,Math.max(1,input.calories/2600)))
  const ctx={selected,fr,notes}
  return { input: next, plan: balancePortions(next,ctx,compile(next,ctx,days)) }
}
function distinct(pool: Meal[], others: Meal[]) {
  const alternatives = pool.filter(m => others.every(other => m.id !== other.id))
  return alternatives.length ? alternatives : pool
}
/** Portions of a dish for this slot: everyone at a shared meal, a child's plate smaller. */
function portionsOf(input: PlanInput, slot: Slot): Pick<Meal, 'portions' | 'children'> {
  if (!input.sharedMeals?.includes(slot)) return { portions: 1 }
  const persons = input.persons ?? 1, children = input.children ?? 0
  return children ? { portions: Math.round((persons - children + children * CHILD) * 10) / 10, children } : { portions: persons }
}
/** Actual vs intended for the meals the user chose, not a fictional whole day. */
export function mealBalance(input: PlanInput, plan: MealPlan) {
  const { selected, fr } = setup(input)
  const share = selectedShare({selected,fr,notes:[]})
  return plan.days.map(d => {
    const goal = dayGoal(input,d.day-1)
    const target = Object.fromEntries(nutrientKeys.map(k => [k, goal[k] * share])) as Nutrients
    const off = Object.fromEntries(nutrientKeys.map(k => [k, (d.totals[k]-target[k])/target[k]])) as Nutrients
    return { day: d.day, target, actual: d.totals, off }
  })
}
function balanceError(actual: Nutrients, target: Nutrients) {
  return nutrientKeys.reduce((sum,k) => {
    const d = Math.abs(actual[k] - target[k]) / Math.max(1,target[k])
    const tail=Math.max(0,d-(k==='kcal'?.075:.20))
    const short = k==='protein_g' && actual[k]<target[k] ? 1.35 : 1
    return sum + (k === 'kcal' ? 8*(d*d+.08*d)+80*tail**2 : short*(d*d+.08*d+12*tail**2))
  },0)
}
function recalculateMeal(meal:Meal, ingredients:Meal['ingredients'], shop?:Shop): Meal {
  const nutrition = emptyTotals()
  for (const i of ingredients) for (const k of nutrientKeys) nutrition[k] += INGREDIENTS[i.productId][k] * i.grams / 100
  for (const k of nutrientKeys) nutrition[k] = Math.round(nutrition[k])
  return {...meal,ingredients,nutrition,costRub:sumKnown(ingredients.map(i=>packCost(...toBuy(i.productId,i.grams),false,shop)))}
}
/** Refine quantities of existing recipe ingredients only. Fixed vegetables, cooking
 * groups, and locked dishes remain intact; no ingredients are added or replaced. */
function balancePortions(input:PlanInput, ctx:Ctx, plan:MealPlan, locked?:ReadonlyMap<string,string>, onlyGroup?:ReadonlySet<string>):MealPlan {
  if (plan.basketCostRub===null) return plan
  const days = plan.days.map(d=>({...d,meals:[...d.meals]}))
  const share = selectedShare(ctx)
  const targets = days.map((_d,i)=>{const goal=dayGoal(input,i);return Object.fromEntries(nutrientKeys.map(k=>[k,goal[k]*share])) as Nutrients})
  const groups = new Map<string,[number,number][]>()
  for (const [d,day] of days.entries()) for (const [m,meal] of day.meals.entries()) {
    const key = groupKey(input,ctx.selected,d,meal.meal) ?? `single:${d}:${m}`
    if (!groups.has(key)) groups.set(key,[])
    groups.get(key)!.push([d,m])
  }
  const weights:Weights = new Map()
  days.flatMap(d=>d.meals).forEach(m=>addMeal(weights,m))
  let cost=plan.basketCostRub
  // Do not turn a feasible basket into an over-budget one.
  const baselineCost=cost
  const ceiling = plan.budgetRub == null ? cost*1.10 : Math.max(cost,plan.budgetRub)
  const budgetPenalty=(price:number)=>.03*Math.max(0,price-baselineCost)/Math.max(1,baselineCost)+(plan.budgetRub==null?0:Math.max(0,price-plan.budgetRub)/Math.max(1,plan.budgetRub,baselineCost))
  const variables = [...groups.entries()].flatMap(([key,cells])=>{
    if (onlyGroup&&!onlyGroup.has(key)) return []
    if (cells.some(([d,m])=>locked?.has(`${d}:${days[d].meals[m].meal}`))) return []
    const first = days[cells[0][0]].meals[cells[0][1]]
    if (cells.some(([d,m])=>days[d].meals[m].id!==first.id)) return []
    return first.ingredients.flatMap((item,i)=>{
      if (FIXED.has(item.productId)||item.grams<5||INGREDIENTS[item.productId].kcal<55) return []
      const base = cells.map(([d,m])=>days[d].meals[m].ingredients[i]?.grams)
      if (base.some((g,j)=>!g||days[cells[j][0]].meals[cells[j][1]].ingredients[i].productId!==item.productId)) return []
      // Preserve recipes whose batter/binding ingredient ratios matter.
      if (['flour','riceFlour','buckwheatFlour','starch','egg','eggWhite'].includes(item.productId)
          || /тесто|сырник|олад|блин|запекан/i.test(first.name)) return []
      return [{cells,i,base,productId:item.productId}]
    })
  })
  for (const [pass,step] of [.35,.20,.10,.10,.05,.05].entries()) for (const v of (pass%2?[...variables].reverse():variables)) {
    const before = v.cells.map(([d,m])=>days[d].meals[m])
    const affected = [...new Set(v.cells.map(([d])=>d))]
    const oldError=affected.reduce((n,d)=>n+balanceError(days[d].totals,targets[d]),0)+budgetPenalty(cost)
    const raw=toBuy(v.productId,1)[0], oldWeight=weights.get(raw)??0
    const oldCost=packCost(raw,buyGrams(oldWeight),true,input.shop)!
    let best:{meals:Meal[];rawWeight:number;cost:number;updates:Map<number,Nutrients>;error:number}|undefined
    for (const direction of [-1,1]) {
      const proposed=before.map((meal,j)=>{
        const i=meal.ingredients[v.i], base=v.base[j]!
        const cap=Math.max(base, capFor(v.productId,Math.max(1,input.calories/2600),base*1.7))
        const g=Math.max(1,Math.round(Math.min(base*1.7,cap,Math.max(base*.50,i.grams+direction*Math.max(1,base*step)))))
        return g===i.grams ? meal : recalculateMeal(meal,meal.ingredients.map((x,k)=>k===v.i?{...x,grams:g}:x),input.shop)
      })
      if(proposed.every((m,j)=>m===before[j]))continue
      if(proposed.some((m,j)=> m.nutrition.kcal<before[j].nutrition.kcal*.75 || m.nutrition.kcal>before[j].nutrition.kcal*1.25 || m.ingredients.reduce((n,i)=>n+i.grams,0)>plateLimit(m.meal,Math.max(1,input.calories/2600))))continue
      const newWeight=oldWeight+proposed.reduce((n,m,j)=>n+toBuy(v.productId,(m.ingredients[v.i].grams-before[j].ingredients[v.i].grams)*m.portions)[1],0)
      const newCost=cost+(packCost(raw,buyGrams(newWeight),true,input.shop)??Infinity)-oldCost
      if(newCost>ceiling+1e-6)continue
      const updates=new Map<number,Nutrients>()
      for(const [j,[d]] of v.cells.entries()){
        const t=updates.get(d)??{...days[d].totals}
        for(const k of nutrientKeys)t[k]+=proposed[j].nutrition[k]-before[j].nutrition[k]
        updates.set(d,t)
      }
      const error=affected.reduce((n,d)=>n+balanceError(updates.get(d)??days[d].totals,targets[d]),0)+budgetPenalty(newCost)
      if(error<(best?.error??oldError)-1e-6)best={meals:proposed,rawWeight:newWeight,cost:newCost,updates,error}
    }
    if(!best)continue
    for(const [j,[d,m]] of v.cells.entries())days[d].meals[m]=best.meals[j]
    for(const[d,t]of best.updates)days[d].totals=t
    weights.set(raw,best.rawWeight);cost=best.cost
  }
  const result=compile(input,ctx,days)
  return result.basketCostRub!==null&&result.basketCostRub<=ceiling+.05 ? result : plan
}
/** Correct rare high-energy misses without changing a cooking group or a locked
 * dish. Search only already-eligible snack recipes; accept a substitution if the
 * whole basket remains feasible, energy improves and daily macro tails do not grow. */
function repairEnergyTails(input:PlanInput, plan:MealPlan, locked?:ReadonlyMap<string,string>):MealPlan {
  const before=mealBalance(input,plan)
  const ceiling=plan.basketCostRub===null?null:Math.max(plan.basketCostRub,plan.budgetRub??plan.basketCostRub)
  if(ceiling===null)return plan
  for(const [d,b] of before.entries()) {
    if(Math.abs(b.off.kcal)<=.10||locked?.has(`${d}:snack`))continue
    const m=plan.days[d].meals.findIndex(meal=>meal.meal==='snack')
    if(m<0)continue
    const adjacent=[plan.days[d-1],plan.days[d+1]].flatMap(day=>day?.meals.filter(meal=>meal.meal==='snack').map(meal=>meal.id)??[])
    let choices:ReturnType<typeof replacementOptions>
    try{choices=replacementOptions(input,plan,d,m)}catch{continue}
    const tailCount=(n:Nutrients,target:Nutrients)=>macroKeys.filter(k=>Math.abs(n[k]-target[k])/target[k]>.25).length
    const old=plan.days[d].totals, oldTail=tailCount(old,b.target)
    const option=choices.find(({meal,plan:next})=>next.basketCostRub!==null&&next.basketCostRub<=ceiling+.01&&!adjacent.includes(meal.id)
      && Math.abs(next.days[d].totals.kcal-b.target.kcal)/b.target.kcal<=.10
      && tailCount(next.days[d].totals,b.target)<=oldTail
      && balanceError(next.days[d].totals,b.target)<balanceError(old,b.target))
    if(option)plan=option.plan
  }
  return plan
}
/** A bounded repair of a near-budget whole-pack basket. Never fix price by
 * introducing a new day outside the existing energy/macro tolerances, changing
 * a locked cooking group, or weakening the user's restrictions. */
function repairBudget(input:PlanInput, plan:MealPlan, locked?:ReadonlyMap<string,string>, avoid:readonly string[]=[]):MealPlan {
  if(plan.budgetRub===null||plan.budgetRub<=0||plan.basketCostRub===null||plan.basketCostRub<=plan.budgetRub)return plan
  // On distant budgets keep the transparent best-effort result rather than
  // spending a large amount of time on an inevitably limited local search.
  if(plan.basketCostRub-plan.budgetRub>500&&plan.basketCostRub>plan.budgetRub*1.5)return plan
  const misses=(p:MealPlan)=>mealBalance(input,p).map(b=>nutrientKeys.map(k=>Math.abs(b.off[k])>(k==='kcal'?.10:.25)))
  const baseMisses=misses(plan)
  const avgOff=(p:MealPlan)=>{const b=mealBalance(input,p);return macroKeys.map(k=>b.reduce((n,d)=>n+d.actual[k],0)/b.reduce((n,d)=>n+d.target[k],0)-1)}
  const average=avgOff(plan)
  const baseAverage=plan.quality?.averageMacroMisses??0
  const baseBalance=mealBalance(input,plan)
  const duplicateCount=(p:MealPlan)=>p.days.reduce((n,d)=>n+d.meals.length-new Set(d.meals.map(m=>m.id)).size,0)
  const adjacentCount=(p:MealPlan)=>p.days.reduce((n,d,i)=>n+(i?d.meals.filter(m=>!m.repeat&&p.days[i-1].meals.some(prev=>prev.meal===m.meal&&prev.id===m.id)).length:0),0)
  const baseDup=duplicateCount(plan),baseAdjacent=adjacentCount(plan)
  const prior=new Set(avoid)
  const repeatsPrior=(p:MealPlan)=>p.days.reduce((n,d)=>n+d.meals.filter(m=>!m.repeat&&prior.has(m.id)).length,0)
  const basePrior=repeatsPrior(plan)
  const compare=(a:MealPlan,b:MealPlan)=>{
    const af=a.basketCostRub!<=a.budgetRub!,bf=b.basketCostRub!<=b.budgetRub!
    if(af!==bf)return af?-1:1
    // Within budget prefer the nutritionally closer and more varied solution,
    // not a cheaper menu at the cost of quality.
    if(af){
      const error=(p:MealPlan)=>mealBalance(input,p).reduce((n,x)=>n+balanceError(x.actual,x.target),0)
      return adjacentCount(a)-adjacentCount(b)||repeatsPrior(a)-repeatsPrior(b)||error(a)-error(b)||a.basketCostRub!-b.basketCostRub!
    }
    return a.basketCostRub!-b.basketCostRub!
  }
  for(let pass=0;pass<2;pass++){
    const current=plan, weights:Weights=new Map()
    current.days.flatMap(d=>d.meals).forEach(m=>addMeal(weights,m))
    const groups=new Map<string,[number,number][]>()
    const {selected}=setup(input)
    for(const [d,day] of current.days.entries())for(const [m,meal] of day.meals.entries()){
      const key=groupKey(input,selected,d,meal.meal)??`single:${d}:${m}`
      if(!groups.has(key))groups.set(key,[])
      groups.get(key)!.push([d,m])
    }
    const ranked=[...groups.values()].filter(cells=>!cells.some(([d,m])=>locked?.has(`${d}:${current.days[d].meals[m].meal}`))).map(cells=>{
      const remove:Weights=new Map()
      cells.forEach(([d,m])=>addMeal(remove,current.days[d].meals[m]))
      const marginal=[...remove].reduce((n,[id,g])=>n+(packCost(id,buyGrams(weights.get(id)??0),true,input.shop)??0)-(packCost(id,buyGrams((weights.get(id)??0)-g),true,input.shop)??0),0)
      return {cells,marginal}
    }).sort((a,b)=>b.marginal-a.marginal)
    let best:MealPlan|undefined
    for(const {cells} of ranked.slice(0,4)){
      const [d,m]=cells[0]
      let choices:ReturnType<typeof replacementOptions>
      try{choices=replacementOptions(input,current,d,m)}catch{continue}
      for(const {plan:next} of choices){
        const nextCost=next.basketCostRub
        if(nextCost===null||nextCost>=current.basketCostRub!-.01)continue
        if(input.foodQuality==='produce_v1'&&produceGap(next)>produceGap(current)+.04)continue
        if((next.quality?.averageMacroMisses??0)>baseAverage||duplicateCount(next)>baseDup||adjacentCount(next)>baseAdjacent||repeatsPrior(next)>basePrior)continue
        if(misses(next).some((row,i)=>row.some((bad,k)=>bad&&!baseMisses[i][k])))continue
        const nextAverage=avgOff(next)
        // Do not fill the basket by turning a new macro into a period-level
        // miss or by making an already marked protein shortage worse.
        if(nextAverage.some((off,k)=>Math.abs(off)>.15&&Math.abs(average[k])<=.15)
          || nextAverage[0]<Math.min(-.15,average[0])-1e-8
          ||mealBalance(input,next).some((day,i)=>baseBalance[i].off.protein_g<-.25&&day.off.protein_g<baseBalance[i].off.protein_g-.005))continue
        if(!best||compare(next,best)<0)best=next
      }
      if(best&&best.basketCostRub!<=current.budgetRub!)break
    }
    if(!best)break
    plan=best
    if(plan.basketCostRub!<=plan.budgetRub!)break
  }
  return plan
}
/** `avoid`: dishes of the previous plan, so the next one (the same answers) brings new ones first. */
/** `locked`: "dayIndex:slot" -> dish kept in its place (🔒 before «Перемешать»). */
export function createMealPlan(input: PlanInput, avoid: readonly string[] = [], locked?: ReadonlyMap<string, string>, lockedMeals?:ReadonlyMap<string,Meal>): MealPlan {
  const baseline=createMealPlanReference(input,avoid,locked,lockedMeals)
  // Renewal / reshuffle explicitly asks for a different menu. Preserve the
  // existing validated result unless another eligible basket has fewer prior
  // dishes and meets the same affordability and nutrition safeguards.
  if(input.foodQuality!=='produce_v1'||!avoid.length)return baseline
  return improveRenewalVariety(input,baseline,avoid,locked,lockedMeals)
}
function createMealPlanReference(input: PlanInput, avoid:readonly string[],locked?:ReadonlyMap<string,string>,lockedMeals?:ReadonlyMap<string,Meal>):MealPlan {
  if(input.foodQuality!=='produce_v1')return createMealPlanCore(input,avoid,locked,lockedMeals)
  // Keep a real, independently generated reference plan. Only promote a
  // produce-aware candidate if it improves this measured food-group gap
  // without degrading macro/energy tolerances, preferences or affordability.
  const referenceInput={...input,foodQuality:undefined}
  const baseline=createMealPlanCore(referenceInput,avoid,locked,lockedMeals)
  const {selected,fr,notes,liked:likedTags}=setup(input),ctx={selected,fr,notes}
  const fallback=()=>compile(input,ctx,baseline.days)
  if(produceGap(baseline)<=.02)return fallback()
  const candidate=createMealPlanCore(input,avoid,locked,lockedMeals)
  const b=mealBalance(input,baseline), c=mealBalance(input,candidate)
  const allowed=(k:keyof Nutrients,old:number,now:number)=>{
    const tolerance=k==='kcal'?.10:.25
    return Math.abs(now)<=tolerance+1e-8 || (Math.abs(old)>tolerance&&Math.abs(now)<=Math.abs(old)+1e-8)
  }
  if(c.some((d,i)=>nutrientKeys.some(k=>!allowed(k,b[i].off[k],d.off[k]))))return fallback()
  const averageOff=(data:typeof b,k:keyof Nutrients)=>data.reduce((n,d)=>n+d.actual[k],0)/data.reduce((n,d)=>n+d.target[k],0)-1
  if(macroKeys.some(k=>Math.abs(averageOff(c,k))>.15+1e-8&&Math.abs(averageOff(c,k))>Math.abs(averageOff(b,k))+1e-8))return fallback()
  if((candidate.quality?.averageMacroMisses??0)>(baseline.quality?.averageMacroMisses??0))return fallback()
  const proteinAverage=(p:typeof b)=>p.reduce((n,d)=>n+d.actual.protein_g,0)/p.reduce((n,d)=>n+d.target.protein_g,0)
  if(proteinAverage(c)<Math.min(.90,proteinAverage(b))-1e-8)return fallback()
  const count=(p:MealPlan,f:(m:Meal)=>boolean)=>p.days.flatMap(d=>d.meals).filter(f).length
  if(input.proteinSnacks&&count(candidate,m=>m.meal==='snack'&&m.tags.includes('proteinSnack'))<count(baseline,m=>m.meal==='snack'&&m.tags.includes('proteinSnack')))return fallback()
  const liked=(m:Meal)=>Boolean(input.likedRecipeIds?.includes(m.id))
  if(count(candidate,liked)<count(baseline,liked)||count(candidate,m=>m.tags.some(t=>likedTags.has(t)))<count(baseline,m=>m.tags.some(t=>likedTags.has(t))))return fallback()
  const priorIds=new Set(avoid)
  if(count(candidate,m=>!m.repeat&&priorIds.has(m.id))>count(baseline,m=>!m.repeat&&priorIds.has(m.id)))return fallback()
  const repeats=(p:MealPlan)=>p.days.reduce((n,d,i)=>n+(i?d.meals.filter(m=>!m.repeat&&p.days[i-1].meals.some(prev=>prev.meal===m.meal&&prev.id===m.id)).length:0),0)
  if(repeats(candidate)>repeats(baseline))return fallback()
  if(candidate.basketCostRub===null||baseline.basketCostRub===null)return fallback()
  if(candidate.basketCostRub>Math.max(baseline.basketCostRub,baseline.budgetRub??baseline.basketCostRub)+.01)return fallback()
  const duplicates=(p:MealPlan)=>p.days.reduce((n,d)=>n+d.meals.length-new Set(d.meals.map(m=>m.id)).size,0)
  if(duplicates(candidate)>duplicates(baseline))return fallback()
  return produceGap(candidate)<produceGap(baseline)-1e-8?candidate:fallback()
}
/** A comparison of recipe exposure, not a claim about dietary diversity or
 * micronutrients. Planned batch leftovers are separate from newly cooked dishes. */
export function renewalVariety(plan:MealPlan,prior:readonly string[]) {
  const previous=new Set(prior),meals=plan.days.flatMap(d=>d.meals)
  return { meals:meals.length, priorMeals:meals.filter(m=>previous.has(m.id)).length,
    newMeals:meals.filter(m=>!previous.has(m.id)).length,newRecipes:new Set(meals.filter(m=>!previous.has(m.id)).map(m=>m.id)).size,
    priorCooks:meals.filter(m=>!m.repeat&&previous.has(m.id)).length,
    distinctRecipes:new Set(meals.map(m=>m.id)).size }
}
function improveRenewalVariety(input:PlanInput,baseline:MealPlan,avoid:readonly string[],locked?:ReadonlyMap<string,string>,lockedMeals?:ReadonlyMap<string,Meal>):MealPlan {
  const base=renewalVariety(baseline,avoid)
  if(!base.priorMeals||baseline.basketCostRub===null)return baseline
  const prepared=setup(input)
  const ceiling=Math.max(baseline.basketCostRub,baseline.budgetRub??baseline.basketCostRub)
  const balance=mealBalance(input,baseline)
  const averageOff=(data:typeof balance,k:keyof Nutrients)=>data.reduce((n,d)=>n+d.actual[k],0)/data.reduce((n,d)=>n+d.target[k],0)-1
  const count=(p:MealPlan,f:(m:Meal)=>boolean)=>p.days.flatMap(d=>d.meals).filter(f).length
  const liked=(m:Meal)=>Boolean(input.likedRecipeIds?.includes(m.id))
  const likedTag=(m:Meal)=>m.tags.some(t=>prepared.liked.has(t))
  const snacks=(m:Meal)=>m.meal==='snack'&&m.tags.includes('proteinSnack')
  const adjacent=(p:MealPlan)=>p.days.reduce((n,d,i)=>n+(i?d.meals.filter(m=>!m.repeat&&p.days[i-1].meals.some(prev=>prev.meal===m.meal&&prev.id===m.id)).length:0),0)
  const duplicates=(p:MealPlan)=>p.days.reduce((n,d)=>n+d.meals.length-new Set(d.meals.map(m=>m.id)).size,0)
  const coverage=foodCoverage(baseline)
  const allowed=(candidate:MealPlan)=>{
    const v=renewalVariety(candidate,avoid)
    if(v.priorMeals>=base.priorMeals||v.priorCooks>base.priorCooks||v.distinctRecipes<base.distinctRecipes)return false
    if(candidate.basketCostRub===null||candidate.basketCostRub>ceiling+.01)return false
    if(adjacent(candidate)>adjacent(baseline)||duplicates(candidate)>duplicates(baseline))return false
    if(count(candidate,liked)<count(baseline,liked)||count(candidate,likedTag)<count(baseline,likedTag)||(input.proteinSnacks&&count(candidate,snacks)<count(baseline,snacks)))return false
    if(produceGap(candidate)>produceGap(baseline)+1e-8||(foodCoverage(candidate).daysAt400??0)<(coverage.daysAt400??0))return false
    const next=mealBalance(input,candidate)
    const valid=(old:number,now:number,tolerance:number)=>Math.abs(now)<=tolerance+1e-8||Math.abs(now)<=Math.abs(old)+1e-8
    if(next.some((d,i)=>nutrientKeys.some(k=>!valid(balance[i].off[k],d.off[k],k==='kcal'?.10:.25))))return false
    if(macroKeys.some(k=>!valid(averageOff(balance,k),averageOff(next,k),.15))
      ||(candidate.quality?.averageMacroMisses??0)>(baseline.quality?.averageMacroMisses??0))return false
    if(averageOff(next,'protein_g')<Math.min(-.10,averageOff(balance,'protein_g'))-1e-8
      ||next.some((day,i)=>balance[i].off.protein_g<-.25&&day.off.protein_g<balance[i].off.protein_g-1e-8))return false
    return true
  }
  let best=baseline,bestStats=base
  const prior=new Set(avoid)
  // Start from the already feasible basket, not an entirely new one. Replace
  // at most a few compatible cooking groups; leftover portions move together.
  // Never touch a locked member of a group.
  const groups=new Map<string,[number,number][]>()
  for(const [d,day] of baseline.days.entries())for(const [m,meal] of day.meals.entries()){
    if(!prior.has(meal.id))continue
    const key=groupKey(input,prepared.selected,d,meal.meal)??`single:${d}:${m}`
    const cells=groups.get(key)??[]
    cells.push([d,m]);groups.set(key,cells)
  }
  const eligible=[...groups.values()].filter(cells=>!cells.some(([d,m])=>{const key=`${d}:${baseline.days[d].meals[m].meal}`;return locked?.has(key)||lockedMeals?.has(key)}))
    .sort((a,b)=>b.length-a.length)
  for(const cells of eligible.slice(0,6)){
    if(bestStats.priorMeals===0)break
    const [day,meal]=cells[0]
    if(!prior.has(best.days[day].meals[meal].id))continue
    const excludedIds=new Set([...avoid,...best.days.flatMap(d=>d.meals.map(m=>m.id))])
    let options:ReturnType<typeof replacementOptions>
    try{options=replacementOptions(input,best,day,meal,{excludedIds,ceiling,limit:8})}catch{continue}
    const candidate=options.map(o=>o.plan).find(p=>allowed(p)&&renewalVariety(p,avoid).priorMeals<bestStats.priorMeals)
    if(candidate){best=candidate;bestStats=renewalVariety(best,avoid)}
  }
  return best
}
function createMealPlanCore(input: PlanInput, avoid: readonly string[] = [], locked?: ReadonlyMap<string, string>, lockedMeals?:ReadonlyMap<string,Meal>): MealPlan {
  // Return the least expensive attempt with a warning if none fits.
  const prepared=setup(input),{selected,fr,notes}=prepared
  const ctx={selected,fr,notes}
  let cheapest: MealPlan | undefined, best:MealPlan|undefined
  let checked=0
  // A bounded quality-first search: don't choose the first price-feasible menu
  // if it still has avoidable nutrition tails. This isn't a feasibility proof.
  const avoidableRepeats=(plan:MealPlan)=>plan.days.reduce((n,day,i)=>n+(i>0?day.meals.filter(m=>!m.repeat&&plan.days[i-1].meals.some(p=>p.meal===m.meal&&p.id===m.id)).length:0),0)
  const rank=(plan:MealPlan)=>{
    const balances=mealBalance(input,plan)
    const miss=balances.reduce((n,b)=>n+ (Math.abs(b.off.kcal)>.10?4:0)+macroKeys.reduce((x,k)=>x+(Math.abs(b.off[k])>.25?(k==='protein_g'&&b.off[k]<0?3:1):0),0),0)
    return miss*100+(plan.quality?.averageMacroMisses??0)*30+balances.reduce((n,b)=>n+balanceError(b.actual,b.target),0)+(input.foodQuality==='produce_v1'?2*produceGap(plan):0)
  }
  const refine=(p:MealPlan)=>repairEnergyTails(input,balancePortions(input,ctx,p,locked),locked)
  for(const plan of attempts(input,avoid,locked,prepared,lockedMeals)){
    const fits=plan.budgetRub===null||(plan.basketCostRub!==null&&plan.basketCostRub<=plan.budgetRub)
    if(!cheapest||(plan.basketCostRub??Infinity)<(cheapest.basketCostRub??Infinity))cheapest=plan
    if(!fits){if(best&&++checked>=5)break;continue}
    const candidate=refine(plan)
    const noTails=candidate.quality?.status==='within_targets'
    // Extra search may not turn a diverse menu into a repeated one.
    if(!best||(((candidate.quality?.energyDays??0)<(best.quality?.energyDays??0)||avoidableRepeats(candidate)<=avoidableRepeats(best))&&rank(candidate)<rank(best)-1e-8))best=candidate
    if((noTails&&best===candidate&&(input.foodQuality!=='produce_v1'||produceGap(candidate)<=.02||checked>=2))||++checked>=5)break
  }
  return best??repairBudget(input,refine(cheapest!),locked,avoid)
}
/** What a week costs for these answers, in rubles: the cheapest menu, the cheapest one that still keeps 90 % of the
 * protein target, and the menu with no budget. null when a price is unknown. */
export function budgetRange(input: PlanInput): { cheapest: number; balanced: number; full: number; proteinEstimate:boolean } | null {
  const week = { ...input, days: 7, budget: null, dayFactors:undefined, dayCarbShifts:undefined }
  const protein = (input.macros?.protein_g ?? input.calories * .20 / 4) * 7
  const prepared=setup(week),plans = [...attempts(week,[],undefined,prepared)]
  if (plans.some(p => p.basketCostRub === null)) return null
  const cost = (p: MealPlan) => p.basketCostRub!
  const {selected,fr,notes}=prepared,ctx={selected,fr,notes}
  const share=selectedShare(ctx)
  const cheapestRaw=plans.reduce((a,b)=>cost(a)<=cost(b)?a:b)
  const cheapest=cost(balancePortions({...week,budget:0},ctx,{...cheapestRaw,budgetRub:0}))
  const full=cost(balancePortions(week,ctx,plans[0]))
  const enough=plans.filter(p=>p.days.reduce((sum,d)=>sum+d.totals.protein_g,0)>=protein*share*.9)
  const balanced=Math.min(full, Math.min(...(enough.length?enough:plans.slice(0,1)).map(cost)))
  return {cheapest, balanced:Math.max(cheapest,balanced), full:Math.max(full,cheapest),proteinEstimate:enough.some(p=>cost(p)<=full)}

}
/** One plan per price weight. Price always counts a little: fewer half-used packs and a shorter list. Over budget, it counts more. */
function* attempts(input:PlanInput,avoid:readonly string[],locked?:ReadonlyMap<string,string>,prepared=setup(input),lockedMeals?:ReadonlyMap<string,Meal>): Generator<MealPlan> {
  const { choices, liked, selected, fr, notes } = prepared
  const ctx: Ctx = { selected, fr, notes }
  const breakfasts = BREAKFASTS[input.cookingMode ?? 'varied']
  const salt = `${input.calories}:${input.dietary ?? ''}:${input.days}:${avoid.join(',')}`
  // A lock on a later repeat belongs to the entire cooking group. Resolve it
  // before choosing that group's first meal, not after cooking has been assigned.
  const groupLocks = new Map<string,string>()
  for (const [cell,id] of locked ?? []) {
    const [day,slot] = cell.split(':') as [string,Slot]
    const d = Number(day), index=slots.indexOf(slot)
    if (!Number.isInteger(d)||d<0||d>=input.days||index<0||!selected.includes(slot)||!choices[index].some(m=>m.id===id)) continue
    const group=groupKey(input,selected,d,slot)
    if (group===null) continue
    const prior=groupLocks.get(group)
    if (prior&&prior!==id) throw new Error('В одной партии закреплены разные блюда. Сними один замок.')
    groupLocks.set(group,id)
  }
  // Scale each pool only once per distinct factor. Candidate nutrition and pack
  // costs must match what will actually be saved on that training/rest day.
  const plate=Math.max(1,input.calories/2600),scaledPools=new Map<number,Meal[][]>()
  const choicesFor=(factor:number)=>{
    let scaled=scaledPools.get(factor)
    if(!scaled){scaled=factor===1?choices:choices.map(pool=>pool.map(meal=>scaleMeal(meal,factor,input.shop,plate)));scaledPools.set(factor,scaled)}
    return scaled
  }
  for (const legacy of [false,true]) for (const priceWeight of [.15, .3, .5, .8, 1.2, 2, 4, 12]) {
    const weights: Weights = new Map()
    const uses = new Map<string, number>(avoid.map(id => [id, 1]))
    const assigned = new Map<string, string>() // cooking group -> its dish
    const morning = new Set<string>()
    const cooked = new Map<string, number>() // dish -> times cooked (not eaten): a cheap menu must not be two soups all week
    const days: Day[] = []
    for (let day = 1; day <= input.days; day++) {
      const meals: Meal[] = [],factor=factorOf(input,day-1),dayChoices=choicesFor(factor)
      for (let s = 0; s < slots.length; s++) {
        const slot = slots[s]
        if (!selected.includes(slot)) continue
        const key = groupKey(input, selected, day - 1, slot)
        const forced = key ? assigned.get(key) : undefined
        const lock = (key ? groupLocks.get(key) : undefined) ?? locked?.get(`${day - 1}:${slot}`)
        const fixed = lock && dayChoices[s].some(m => m.id === lock) ? lock : undefined // a locked dish the answers still allow
        let pool = dayChoices[s]
        if (fixed || forced) pool = pool.filter(m => m.id === (fixed ?? forced))
        else {
          pool = distinct(pool, meals)
          // breakfasts take turns, each up to its share of the days; others up to MAX_COOKS times a week
          const cap = slot === 'breakfast' ? Math.max(2, Math.ceil(input.days / breakfasts)) : MAX_COOKS[input.cookingMode ?? 'varied'] * Math.ceil(input.days / 7)
          const fresh = pool.filter(m => (cooked.get(m.id) ?? 0) < cap)
          const turn = slot === 'breakfast' && morning.size >= breakfasts ? fresh.filter(m => morning.has(m.id)) : fresh
          pool = turn.length ? turn : fresh.length ? fresh : slot === 'breakfast' && morning.size >= breakfasts ? pool.filter(m => morning.has(m.id)) : pool
        }
        if (!pool.length) throw new Error('Не удалось подобрать блюда для выбранной частоты готовки с учётом ограничений.')
        const target = targetFor(input, ctx, meals, fr[s] / fr.slice(s).reduce((a, b, i) => a + (selected.includes(slots[s + i]) ? b : 0), 0),day-1)
        let bestMeal = pool[0]
        let bestScore = Infinity
        if (!forced && !fixed) for (const m of pool) {
          const candidate = { ...m, ...portionsOf(input, slot) }
          const delta = addedCost(weights, candidate, input.shop)
          const costScore = delta === null || m.costRub === null ? 10000 : (delta + m.costRub * .6) / 100
          const previousDay=days.at(-1)?.meals.some(previous=>previous.id===m.id)
          const consecutiveSlot=days.at(-1)?.meals?.find(previous=>previous.meal===slot)?.id===m.id
          // saving money must not cost protein: its shortfall weighs as much more as the price does
          const short = Math.max(0, target.protein_g - m.nutrition.protein_g) / Math.max(5, target.protein_g)
          const score = (legacy ? legacyQuality : quality)(input, m, target, liked, uses) - (input.likedRecipeIds?.includes(m.id) ? 1 : 0) + (previousDay ? legacy?2:3.5 : 0) + (consecutiveSlot?3:0) + jitter(m.id, salt) * (legacy?1:VARIETY) + priceWeight * (costScore + short * PROTEIN_K)
          if (score < bestScore) { bestScore = score; bestMeal = m }
        }
        const old=lockedMeals?.get(`${day-1}:${slot}`)
        // Keep the user's actual portion/substitutions, not just the recipe ID.
        // If a changed restriction makes it ineligible the regular pool wins.
        if(old&&old.id===bestMeal.id&&old.ingredients.every(i=>![i.productId,...INGREDIENTS[i.productId].tags].some(t=>prepared.excluded.has(t))))bestMeal=old
        const repeat = Boolean(forced) && (!fixed || fixed === forced)
        bestMeal = { ...bestMeal, ...portionsOf(input, slot), ...(repeat ? { repeat: true } : {}) }
        meals.push(bestMeal)
        if (key && !forced) assigned.set(key, bestMeal.id)
        if (!repeat) cooked.set(bestMeal.id, (cooked.get(bestMeal.id) ?? 0) + 1)
        if (slot === 'breakfast') morning.add(bestMeal.id)
        uses.set(bestMeal.id, (uses.get(bestMeal.id) ?? 0) + 1)
        addMeal(weights, bestMeal)
      }
      days.push({ day, meals, totals: totals(meals) })
    }
    yield compile(input, ctx, days)
  }
}
/** «Перемешать»: new dishes everywhere but the locked meals ("dayIndex:slot"), which stay as they are. */
export function reshuffle(input: PlanInput, plan: MealPlan, locks: ReadonlySet<string>): MealPlan {
  const preserved=lockedPortions(input,plan,locks)
  const kept=new Map([...preserved].map(([key,m])=>[key,m.id]))
  return createMealPlan(input, plan.days.flatMap(d => d.meals.map(m => m.id)).filter(id => ![...kept.values()].includes(id)), kept,preserved)
}
export function lockedPortions(input:PlanInput,plan:MealPlan,locks:ReadonlySet<string>):Map<string,Meal> {
  const kept=new Map<string,Meal>()
  plan.days.forEach((day,d)=>day.meals.forEach((meal,m)=>{
    if(!locks.has(`${d}:${meal.meal}`))return
    for(const [dd,mm] of cookedFor(plan,d,m,input)) {const old=plan.days[dd].meals[mm];kept.set(`${dd}:${old.meal}`,old)}
  }))
  return kept
}
/** The locked meals of a plan as createMealPlan takes them: "dayIndex:slot" -> dish. */
export function lockedDishes(plan: MealPlan, locks: ReadonlySet<string>): Map<string, string> {
  const kept = new Map<string, string>()
  plan.days.forEach((d, i) => d.meals.forEach(m => { if (locks.has(`${i}:${m.meal}`)) kept.set(`${i}:${m.meal}`, m.id) }))
  return kept
}
/** Why a dish is in the plan, in a few words each: shown under it so the menu isn't a black box. */
export function whyDish(meal: Meal, input: PlanInput | null): string[] {
  if (meal.repeat) return []
  const out: string[] = []
  if (input?.likedRecipeIds?.includes(meal.id)) out.push('❤️ ты его отметил')
  if (input?.proteinSnacks && meal.tags.includes('proteinSnack')) out.push('протеиновый перекус')
  // protein-dense, not just big: a quarter of the dish's calories or more
  if (meal.nutrition.protein_g >= 25 && meal.nutrition.protein_g * 4 >= meal.nutrition.kcal * .25) out.push(`много белка: ${meal.nutrition.protein_g} г`)
  if ((meal.minutes ?? 99) <= 15) out.push(`быстро: ${meal.minutes} мин`)
  if (meal.costRub !== null && meal.costRub <= 70) out.push(`недорого: ≈ ${Math.round(meal.costRub)} ₽`)
  return out.slice(0, 2)
}
/** Other dishes for one meal of the plan, best first, each with the plan it would make. A dish cooked for several meals
 * (tonight's dinner and tomorrow's lunch, a batch) changes in all of them. */
export function replacementOptions(input: PlanInput, plan: MealPlan, dayIndex: number, mealIndex: number, search?:{excludedIds:ReadonlySet<string>;ceiling:number;limit:number}): { meal: Meal; plan: MealPlan }[] {
  const { choices, liked, selected, excluded, fr, notes } = setup(input)
  const ctx: Ctx = { selected, fr, notes }
  const allowedSavedMeal = (meal: Meal) => selected.includes(meal.meal)
    && !input.dislikedRecipeIds?.includes(meal.id)
    && meal.ingredients.every(i => {
      const ingredient = INGREDIENTS[i.productId]
      return ingredient && ![i.productId, ...ingredient.tags].some(tag => excluded.has(tag))
    })
  const day = plan.days[dayIndex]
  if (plan.days.length !== input.days || !day?.meals[mealIndex]) throw new Error('Выбранное блюдо не найдено.')
  const slot = day.meals[mealIndex].meal
  if (!selected.includes(slot)) throw new Error('Приёмы пищи изменились. Составь рацион заново.')
  const key = groupKey(input, selected, dayIndex, slot)
  const cells = key ? plan.days.flatMap((d, di) => d.meals.flatMap((m, mi) => groupKey(input, selected, di, m.meal) === key ? [[di, mi] as const] : []))
    : [[dayIndex, mealIndex] as const]
  const inGroup = (di: number, mi: number) => cells.some(([d, m]) => d === di && m === mi)
  const weights: Weights = new Map()
  const uses = new Map<string, number>()
  for (const [d, current] of plan.days.entries()) for (const [m, meal] of current.meals.entries()) {
    if (!allowedSavedMeal(meal)) throw new Error('Ограничения изменились. Составь рацион заново.')
    if (inGroup(d, m)) continue
    addMeal(weights, meal)
    uses.set(meal.id, (uses.get(meal.id) ?? 0) + 1)
  }
  const others = day.meals.filter((_, i) => !inGroup(dayIndex, i))
  let pool = distinct(choices[slots.indexOf(slot)].filter(m => m.id !== day.meals[mealIndex].id), others)
  if(search){
    // Cheap, exact whole-pack pre-screen of eligible alternatives. The final
    // replacements are still independently recalculated and validated below.
    const share=selectedShare(ctx)
    pool=pool.filter(m=>!search.excludedIds.has(m.id)).flatMap(candidate=>{
      const added:Weights=new Map()
      let residual=0,produceLoss=0
      for(const [d,m] of cells){
        const old=plan.days[d].meals[m]
        const replacement=choices[slots.indexOf(old.meal)].find(x=>x.id===candidate.id)
        if(!replacement)return []
        const fresh=scaleMeal({...replacement,...portionsOf(input,old.meal)},factorOf(input,d),input.shop,Math.max(1,input.calories/2600))
        addMeal(added,fresh)
        const target=dayGoal(input,d)
        for(const k of nutrientKeys)target[k]*=share
        const after={...plan.days[d].totals}
        for(const k of nutrientKeys)after[k]+=fresh.nutrition[k]-old.nutrition[k]
        residual+=balanceError(after,target)
        produceLoss+=Math.max(0,mealProduceGrams(old)-mealProduceGrams(fresh))
      }
      const basket=new Map(weights)
      for(const [id,g] of added)basket.set(id,(basket.get(id)??0)+g)
      const cost=sumKnown([...basket].map(([id,g])=>packCost(id,buyGrams(g),true,input.shop)))
      if(cost===null||cost>search.ceiling+.01)return []
      return [{candidate,score:residual*12/cells.length+produceLoss/400+(cost-search.ceiling)/Math.max(1,search.ceiling)}]
    }).sort((a,b)=>a.score-b.score).slice(0,search.limit).map(x=>x.candidate)
  }
  if (!pool.length) throw new Error('С учётом ограничений другой вариант для этого приёма пищи не найден.')
  const baseCost = sumKnown(Array.from(weights, ([id, g]) => packCost(id,buyGrams(g),true,input.shop)))
  const budget = input.budget == null ? Infinity : rub(input.budget * input.days / 7)
  return pool.flatMap(candidate => {
    let score = 0
    let ok = true
    const days = plan.days.map((current, d) => {
      if (!current.meals.some((_, m) => inGroup(d, m))) return current
      const meals = current.meals.map((old, m) => {
        if (!inGroup(d, m)) return old
        const replacement = choices[slots.indexOf(old.meal)].find(x => x.id === candidate.id)
        if (!replacement) { ok = false; return old }
        const first = cells[0][0] === d && cells[0][1] === m
        const base: Meal = { ...replacement, ...portionsOf(input, old.meal), ...(first ? {} : { repeat: true }) }
        const factor=factorOf(input,d)
        const meal = scaleMeal(base, factor, input.shop,Math.max(1,input.calories/2600))
        score += quality(input,meal,targetFor(input,ctx,current.meals.filter((_,i)=>!inGroup(d,i)),1,d),liked,uses)
        return meal
      })
      return { ...current, meals, totals: totals(meals) }
    })
    if (!ok) return []
    const next = balancePortions(input,ctx,compile(input,ctx,days),undefined,new Set([key??`single:${dayIndex}:${mealIndex}`]))
    const affected=[...new Set(cells.map(([d])=>d))]
    const share=selectedShare(ctx)
    const residual=affected.reduce((n,d)=>{
      const goal=dayGoal(input,d)
      const target=Object.fromEntries(nutrientKeys.map(k=>[k,goal[k]*share])) as Nutrients
      return n+balanceError(next.days[d].totals,target)
    },0)/affected.length
    const excess = baseCost === null || next.basketCostRub === null ? Infinity : Math.max(0,next.basketCostRub-budget)
    return [{ meal: next.days[dayIndex].meals[mealIndex], plan: next, excess, score: residual*12 + score / cells.length*.25 + (uses.get(candidate.id) ?? 0)*.7 - (input.likedRecipeIds?.includes(candidate.id) ? .6 : 0) }]
  }).sort((a, b) => a.excess - b.excess || a.score - b.score).map(({ meal, plan }) => ({ meal, plan }))
}

/** The best other dish for one meal. */
export const replaceMeal = (input: PlanInput, plan: MealPlan, dayIndex: number, mealIndex: number): MealPlan =>
  replacementOptions(input, plan, dayIndex, mealIndex)[0].plan

/** «Пересобрать день»: every meal of the day swapped for its best other dish (dishes shared with other days change there too). */
export function rebuildDay(input: PlanInput, plan: MealPlan, dayIndex: number): MealPlan {
  let next = plan
  for (let i = 0; i < plan.days[dayIndex].meals.length; i++) {
    const options = replacementOptions(input, next, dayIndex, i)
    if (options.length) next = options[0].plan
  }
  return next
}

/** Ingredients that stand in for each other in a dish, same grams: a group is one kind of food. */
export const SWAPS = [['chicken', 'turkey'], ['rawChicken', 'rawTurkey', 'chickenThigh', 'pork'], ['fish', 'cod'], ['pollock', 'rawCod'],
  ['rice', 'buckwheat', 'millet', 'bulgur', 'quinoa'], ['milk', 'soyMilk', 'oatMilk', 'almondMilk'], ['apple', 'banana'], ['peanut', 'walnut', 'almond'],
  ['curd', 'curd5', 'grainCurd'], ['yogurt', 'greek0'], ['tuna', 'salmonTin'], ['pasta', 'eggNoodles'], ['zucchini', 'eggplant'], ['cauliflower', 'rawBroccoli']]
/** What can replace this ingredient, given the answers (no allergen or disliked food). */
export function swapOptions(input: PlanInput, productId: string): { id: string; name: string }[] {
  const { excluded } = setup(input)
  return (SWAPS.find(g => g.includes(productId)) ?? []).filter(id => id !== productId && INGREDIENTS[id]
    && ![id, ...INGREDIENTS[id].tags].some(t => excluded.has(t))).map(id => ({ id, name: INGREDIENTS[id].name }))
}
/** Where one cooking of the dish at (day, meal) is eaten: that meal and the portions kept from it (repeats), in order. */
export function cookedFor(plan: MealPlan, dayIndex: number, mealIndex: number, input?:PlanInput): [number, number][] {
  const target=plan.days[dayIndex]?.meals[mealIndex]
  if (!target) throw new Error('Выбранное блюдо не найдено.')
  const id = target.id
  if(input){
    const selected=plan.days[dayIndex].meals.map(m=>m.meal),key=groupKey(input,selected,dayIndex,target.meal)
    if(key===null)return [[dayIndex,mealIndex]]
    const cells:[number,number][]=plan.days.flatMap((day,d)=>day.meals.flatMap((meal,m)=>meal.id===id&&groupKey(input,selected,d,meal.meal)===key?[[d,m] as [number,number]]:[]))
    return cells
  }
  // Compatibility for callers without the questionnaire. Locate the original
  // cooking before walking its repeats forwards.
  if(target.repeat) outer: for(let d=dayIndex;d>=0;d--)for(let m=d===dayIndex?mealIndex-1:plan.days[d].meals.length-1;m>=0;m--){
    const item=plan.days[d].meals[m]
    if(item.id===id&&!item.repeat){dayIndex=d;mealIndex=m;break outer}
  }
  const cells: [number, number][] = [[dayIndex, mealIndex]]
  for (let d = dayIndex; d < plan.days.length; d++) {
    for (let m = d === dayIndex ? mealIndex + 1 : 0; m < plan.days[d].meals.length; m++) {
      const meal = plan.days[d].meals[m]
      if (meal.id !== id) continue
      if (!meal.repeat) return cells
      cells.push([d, m])
    }
  }
  return cells
}
/** Ingredient amounts actually needed for this cooking (all people and meals),
 * in recipe weight state; the separate shopping list converts to store weight. */
export function cookingAmounts(plan:MealPlan,dayIndex:number,mealIndex:number,input:PlanInput){
  const cells=cookedFor(plan,dayIndex,mealIndex,input), ingredients=new Map<string,Meal['ingredients'][number]>()
  let portions=0
  for(const [d,m] of cells){const meal=plan.days[d].meals[m];portions+=meal.portions
    for(const i of meal.ingredients){const current=ingredients.get(i.productId)
      ingredients.set(i.productId,{...i,grams:(current?.grams??0)+i.grams*meal.portions})}
  }
  return {meals:cells.length,portions:Math.round(portions*10)/10,ingredients:[...ingredients.values()].map(i=>({...i,grams:buyGrams(i.grams)}))}
}
/** One ingredient of a dish swapped for another everywhere this cooking of it is eaten. */
export function swapIngredient(input: PlanInput, plan: MealPlan, dayIndex: number, mealIndex: number, from: string, to: string): MealPlan {
  if (!swapOptions(input, from).some(o => o.id === to)) throw new Error('Эту замену сделать нельзя.')
  const cells = cookedFor(plan, dayIndex, mealIndex,input)
  if(cells.some(([d,m])=>plan.days[d].meals[m].ingredients.some(i=>i.productId===to)))throw new Error('Этот продукт уже есть в блюде. Выбери другой вариант.')
  if(!cells.every(([d,m])=>plan.days[d].meals[m].ingredients.some(i=>i.productId===from)))throw new Error('Ингредиент не найден в каждой порции партии.')
  const days = plan.days.map((day, d) => {
    if (!cells.some(([cd]) => cd === d)) return day
    const meals = day.meals.map((meal, m) => {
      if (!cells.some(([cd, cm]) => cd === d && cm === m)) return meal
      const nutrition = emptyTotals()
      const ingredients = meal.ingredients.map(i => {
        const productId = i.productId === from ? to : i.productId
        for (const key of nutrientKeys) nutrition[key] += INGREDIENTS[productId][key] * i.grams / 100
        return { ...i, productId, product: INGREDIENTS[productId].name }
      })
      for (const key of nutrientKeys) nutrition[key] = Math.round(nutrition[key])
      const prev = meal.swaps?.find(w => w.to === INGREDIENTS[from].name) // swapped before: keep what the recipe text names
      const swaps = [...(meal.swaps ?? []).filter(w => w !== prev), { from: prev?.from ?? INGREDIENTS[from].name, to: INGREDIENTS[to].name }]
        .filter(w => w.from !== w.to)
      return { ...meal, ingredients, nutrition, swaps, tags: [...new Set(ingredients.flatMap(i => [i.productId, ...INGREDIENTS[i.productId].tags]))],
        costRub: sumKnown(ingredients.map(i => packCost(...toBuy(i.productId, i.grams), false, input.shop))) }
    })
    return { ...day, meals, totals: totals(meals) }
  })
  const { selected, fr, notes } = setup(input)
  return compile(input, { selected, fr, notes }, days)
}
