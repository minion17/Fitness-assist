import { describe, expect, it } from 'vitest'
import { ABSENT, ALLERGY_CHIPS, budgetRange, CHILD, cookedFor, cookingAmounts, createMealPlan, whyDish, forWhom, DISLIKE_CHIPS, rebuildDay, replaceMeal, reshuffle, replacementOptions, retime, SNACK_FROM, swapIngredient, swapOptions, tagsOf, trainingFactors, type MealPlan } from './mealPrototype'
import { BUY, INGREDIENTS, packOf, RECIPES, toBuy } from './mealCatalog'

describe('подбор блюд', () => {
  it('создаёт выбранное количество дней и суммирует покупки', () => {
    const result = createMealPlan({ days: 3, calories: 2000, allergies: '', disliked: '', liked: '' })
    expect(result.days).toHaveLength(3)
    expect(result.days.every(day => day.meals.length === 3 && day.totals.kcal > 1200)).toBe(true)
    expect(result.shopping.length).toBeGreaterThan(0)
    expect(result.shopping.every(item => item.grams > 0)).toBe(true)
  })
  it('исключает молочные продукты и не принимает неизвестную аллергию', () => {
    const result = createMealPlan({ days: 1, calories: 2000, allergies: 'молоко', disliked: '', liked: '' })
    expect(result.days.flatMap(day => day.meals).every(meal => !meal.tags.includes('dairy'))).toBe(true)
    expect(() => createMealPlan({ days: 1, calories: 2000, allergies: 'редкий аллерген', disliked: '', liked: '' })).toThrow(/не удалось распознать/i)
    // a food none of our dishes has is not a reason to refuse: the plan says it's not there
    const berry = createMealPlan({ days: 1, calories: 2000, allergies: 'молоко и клубника', disliked: '', liked: '' })
    expect(berry.warnings).toContain('«клубника» не указан среди ингредиентов нашей базы. Состав готовых продуктов и следы аллергенов проверяй по упаковке.')
    expect(() => createMealPlan({ days: 1, calories: 2000, allergies: 'неизвестный', disliked: '', liked: '' })).toThrow(/не удалось распознать/i)
  })
  it('не включает исключённый пользователем продукт', () => {
    const result = createMealPlan({ days: 1, calories: 2000, allergies: '', disliked: 'курица', liked: '' })
    expect(result.days.flatMap(day => day.meals).every(meal => !meal.tags.includes('chicken'))).toBe(true)
  })
  it('распознаёт несколько продуктов через пробел и не скрывает неизвестные', () => {
    expect(() => createMealPlan({ days: 1, calories: 2000, allergies: '', disliked: 'греча макароны', liked: '' })).not.toThrow()
    expect(() => createMealPlan({ days: 1, calories: 2000, allergies: 'греча неизвестный', disliked: '', liked: '' })).toThrow(/не удалось распознать/i)
    expect(() => createMealPlan({ days: 1, calories: 2000, allergies: '', disliked: 'греча казеин', liked: '' })).not.toThrow() // a dislike is no danger
  })
})

it.each([{ calories: 3000 }, { calories: 2000, proteinSnacks: true }])('исключает ржаные хлебцы при аллергии на глютен: %j', options => {
  const input = { days: 7, allergies: 'глютен', disliked: '', liked: '', ...options }
  const plan = createMealPlan(input)
  expect(plan.days.flatMap(d => d.meals).flatMap(m => m.ingredients).some(i => i.productId === 'crispbread')).toBe(false)
  const alternatives = replacementOptions(input, plan, 0, 0)
  expect(alternatives.length).toBeGreaterThan(0)
  expect(alternatives.every(o => o.meal.ingredients.every(i => i.productId !== 'crispbread'))).toBe(true)
})

it.each([
  { cookingMode: 'varied' as const },
  { cookingMode: 'varied' as const, budget: 0 },
  { cookingMode: 'daily' as const },
  { cookingMode: 'batch' as const },
])('режим только быстрых блюд соблюдает 30 минут: %j', options => {
  const plan = createMealPlan({ days: 7, calories: 2000, allergies: '', disliked: '', liked: '', quick: true, ...options })
  for (const meal of plan.days.flatMap(d => d.meals)) expect(meal.minutes, meal.id).toBeLessThanOrEqual(30)
})

it('предлагает только быстрые замены и не оставляет закреплённый долгий рецепт', () => {
  const input = { days: 1, calories: 2000, allergies: '', disliked: '', liked: '', quick: true }
  const plan = createMealPlan(input, [], new Map([['0:lunch', 'pea-soup']]))
  expect(plan.days[0].meals.every(m => m.minutes! <= 30)).toBe(true)
  const alternatives = replacementOptions(input, plan, 0, 1)
  expect(alternatives.length).toBeGreaterThan(0)
  expect(alternatives.every(o => o.meal.minutes! <= 30)).toBe(true)
})

it('не ослабляет ограничение скорости, когда быстрые рецепты исключены', () => {
  const input = { days: 1, calories: 2000, allergies: '', disliked: '', liked: '', quick: true,
    dislikedRecipeIds: RECIPES.filter(r => r.minutes <= 30).map(r => r.id) }
  expect(() => createMealPlan(input)).toThrow(/не хватает блюд/i)
})

it('учитывает выбранные приёмы и общие порции', () => {
  for (const days of [1, 7, 14]) {
    const input = { days, calories: 2000, allergies: '', disliked: '', liked: '', selectedMeals: ['breakfast'] as const, sharedMeals: ['breakfast'] as const, persons: 3 }
    const plan = createMealPlan(input)
    expect(plan.days.every(d => d.meals.length === 1 && d.meals[0].portions === 3)).toBe(true)
    for (const item of plan.shopping) expect(item.grams).toBe(bought(plan, item.productId))
  }
})
it('соблюдает тип питания и исключённые рецепты', () => {
  const base = { days: 1, calories: 2000, allergies: '', disliked: '', liked: '' }
  const plan = createMealPlan({ ...base, dietary: 'pescatarian', dislikedRecipeIds: ['fish-rice'] })
  expect(plan.days[0].meals.every(m => !m.tags.includes('meat') && m.id !== 'fish-rice')).toBe(true)
  const vegan = createMealPlan({ ...base, dietary: 'vegan' })
  expect(vegan.days[0].meals).toHaveLength(3)
  expect(vegan.days[0].meals.every(m => !m.tags.some(t => ['meat', 'fish', 'dairy', 'egg'].includes(t)))).toBe(true)
})

it('заменяет выбранный приём с учётом ограничений и общих порций', () => {
  const input = { days: 1, calories: 2000, allergies: '', disliked: '', liked: '', selectedMeals: ['dinner'] as const, sharedMeals: ['dinner'] as const, persons: 2, dietary: 'vegetarian' as const }
  const original = createMealPlan(input)
  const changed = replaceMeal(input, original, 0, 0)
  expect(changed.days[0].meals[0].id).not.toBe(original.days[0].meals[0].id)
  expect(changed.days[0].meals[0].portions).toBe(2)
  expect(changed.days[0].meals[0].tags).not.toContain('meat')
  expect(changed.days[0].meals[0].tags).not.toContain('fish')
})

it('сохраняет долю дневной цели для выбранных приёмов без ложного предупреждения', () => {
  const base = { days: 1, calories: 2000, allergies: '', disliked: '', liked: '' }
  const onlyDinner = createMealPlan({ ...base, selectedMeals: ['dinner'] })
  const two = createMealPlan({ ...base, selectedMeals: ['breakfast', 'dinner'] })
  expect(onlyDinner.days[0].totals.kcal).toBeLessThan(1000)
  expect(two.days[0].totals.kcal).toBeLessThan(1600)
  expect(onlyDinner.warnings.some(w => w.includes('калорийность'))).toBe(false)
})

const mains = (day: MealPlan['days'][number], slot: string) => day.meals.filter(m => m.meal === slot).map(m => m.id)
/** What the shopping list should say for a product: every portion's grams, turned into what's bought. */
const bought = (plan: MealPlan, id: string) => Math.ceil(plan.days.flatMap(d => d.meals).reduce((sum, m) => sum + m.ingredients.reduce((n, i) => {
  const [to, grams] = toBuy(i.productId, i.grams * m.portions)
  return n + (to === id ? grams : 0)
}, 0), 0)-1e-9)

it('при готовке каждый день ужин готовится на две порции: вторая — обед на завтра', () => {
  for (const days of [3, 7, 14]) {
    const plan = createMealPlan({ days, calories: 2000, allergies: '', disliked: '', liked: '', cookingMode: 'daily' })
    for (let d = 1; d < days; d++) {
      const lunch = plan.days[d].meals.find(m => m.meal === 'lunch')!
      expect(lunch.id).toBe(mains(plan.days[d - 1], 'dinner')[0])
      expect(lunch.repeat).toBe(true)
      expect(mains(plan.days[d], 'dinner')[0]).not.toBe(lunch.id)
    }
    expect(plan.days[0].meals.some(m => m.repeat)).toBe(false)
    expect(new Set(plan.days.map(d => d.meals[0].id)).size).toBeLessThanOrEqual(3) // breakfasts take turns
  }
})

it('при готовке на несколько дней одно блюдо на обеды и другое на ужины, покупки по порциям', () => {
  for (const days of [1, 7, 14]) {
    const plan = createMealPlan({ days, calories: 2000, allergies: 'молоко', disliked: 'курица', liked: '', cookingMode: 'batch', persons: 2, sharedMeals: ['dinner'] })
    for (let d = 0; d < days; d += 2) {
      const batch = plan.days.slice(d, d + 2)
      expect(new Set(batch.flatMap(day => mains(day, 'lunch'))).size).toBe(1)
      expect(new Set(batch.flatMap(day => mains(day, 'dinner'))).size).toBe(1)
      expect(mains(batch[0], 'lunch')[0]).not.toBe(mains(batch[0], 'dinner')[0])
      expect(batch.flatMap(day => day.meals).every(m => !m.tags.includes('dairy') && !m.tags.includes('chicken'))).toBe(true)
    }
    for (const item of plan.shopping) expect(item.grams).toBe(bought(plan, item.productId))
  }
})

it('в списке покупок сырые продукты, а не варёные', () => {
  const plan = createMealPlan({ days: 7, calories: 2200, allergies: '', disliked: '', liked: '', likedRecipeIds: ['chicken-rice', 'chicken-broccoli', 'fish-potato'] })
  expect(plan.shopping.some(i => /отварн|запеч|варён|на пару|в мундире/i.test(i.product))).toBe(false)
  const cooked = plan.days.flatMap(d => d.meals).flatMap(m => m.ingredients).filter(i => i.productId === 'chicken').reduce((n, i) => n + i.grams, 0)
  if (cooked) expect(plan.shopping.find(i => i.productId === 'rawChicken')!.grams).toBeGreaterThan(cooked * 1.3)
})

it('порция растёт и уменьшается за счёт крупы, масла и белка, а не овощей', () => {
  const small = createMealPlan({ days: 1, calories: 1400, allergies: '', disliked: '', liked: '', selectedMeals: ['dinner'], likedRecipeIds: ['chicken-broccoli'] })
  const big = createMealPlan({ days: 1, calories: 3600, allergies: '', disliked: '', liked: '', selectedMeals: ['dinner'], likedRecipeIds: ['chicken-broccoli'] })
  const broccoli = (p: MealPlan) => p.days[0].meals[0].ingredients.find(i => i.productId === 'broccoli')?.grams
  if (small.days[0].meals[0].id === big.days[0].meals[0].id && broccoli(small)) expect(broccoli(big)).toBe(broccoli(small))
  for (const p of [small, big]) for (const m of p.days[0].meals) for (const i of m.ingredients) if (['tomato', 'cucumber', 'broccoli'].includes(i.productId)) expect(i.grams).toBeLessThanOrEqual(250)
})

it('соблюдает веганские ограничения и исключения рецептов при готовке на несколько дней', () => {
  const input = { days: 7, calories: 2000, allergies: '', disliked: '', liked: '', dietary: 'vegan' as const, cookingMode: 'batch' as const, dislikedRecipeIds: ['lentil-rice'] }
  const plan = createMealPlan(input)
  expect(plan.days.flatMap(d => d.meals).every(m => m.id !== 'lentil-rice' && !m.tags.some(t => ['meat', 'fish', 'dairy', 'egg'].includes(t)))).toBe(true)
})

it('замена меняет блюдо там, где оно приготовлено заранее, и не трогает остальное', () => {
  const base = { days: 7, calories: 2000, allergies: '', disliked: '', liked: '' }
  const daily = { ...base, cookingMode: 'daily' as const }
  const before = createMealPlan(daily)
  const dinner = before.days[2].meals.findIndex(m => m.meal === 'dinner')
  const after = replaceMeal(daily, before, 2, dinner)
  const newDish = after.days[2].meals[dinner].id
  expect(newDish).not.toBe(before.days[2].meals[dinner].id)
  expect(mains(after.days[3], 'lunch')[0]).toBe(newDish) // tomorrow's lunch is the same pot
  expect(after.days.slice(0, 2)).toEqual(before.days.slice(0, 2))
  expect(after.days.slice(4)).toEqual(before.days.slice(4))
  const batch = { ...base, cookingMode: 'batch' as const }
  const batchPlan = createMealPlan(batch)
  const batchChanged = replaceMeal(batch, batchPlan, 0, 1)
  expect(batchChanged.days.slice(2)).toEqual(batchPlan.days.slice(2))
  expect(new Set(batchChanged.days.slice(0, 2).flatMap(d => mains(d, 'lunch'))).size).toBe(1)
  expect(mains(batchChanged.days[0], 'lunch')[0]).not.toBe(mains(batchPlan.days[0], 'lunch')[0])
  expect(batchChanged.days.slice(0, 2).map(d => mains(d, 'dinner'))).toEqual(batchPlan.days.slice(0, 2).map(d => mains(d, 'dinner')))
})

it('пересобирает день целиком', () => {
  const input = { days: 3, calories: 2000, allergies: '', disliked: '', liked: '', cookingMode: 'varied' as const }
  const plan = createMealPlan(input)
  const next = rebuildDay(input, plan, 1)
  expect(next.days[1].meals.map(m => m.id).every((id, i) => id !== plan.days[1].meals[i].id)).toBe(true)
  expect(next.days[0]).toEqual(plan.days[0])
})

it('стабильно составляет неполные дни для разных ограничений', { timeout: 30000 }, () => {
  for (const cookingMode of ['daily', 'batch', 'varied'] as const) {
    for (const dietary of ['omnivore', 'vegetarian', 'vegan', 'pescatarian'] as const) {
      for (const selectedMeals of [['lunch'], ['dinner'], ['breakfast', 'dinner'], ['lunch', 'dinner']] as const) {
        const input = { days: 7, calories: 2000, allergies: '', disliked: '', liked: '', cookingMode, dietary, selectedMeals }
        const first = createMealPlan(input)
        expect(createMealPlan(input)).toEqual(first)
        expect(first.days.every(d => d.meals.length === selectedMeals.length)).toBe(true)
        if (cookingMode === 'batch') {
          for (let d = 0; d < first.days.length; d += 2) for (const slot of ['lunch', 'dinner']) {
            expect(new Set(first.days.slice(d, d + 2).flatMap(day => mains(day, slot))).size).toBeLessThanOrEqual(1)
          }
        }
      }
    }
  }
})

it('планирует одну партию на семь дней, включая двухнедельный рацион', () => {
  for (const days of [7, 14]) {
    const input = { days, calories: 2000, allergies: '', disliked: 'курица', liked: '', cookingMode: 'batch' as const, batchDays: 7 as const, persons: 3, sharedMeals: ['dinner'] as const, dietary: 'vegan' as const }
    const plan = createMealPlan(input)
    for (let start = 0; start < days; start += 7) for (const slot of ['lunch', 'dinner']) {
      expect(new Set(plan.days.slice(start, start + 7).flatMap(d => mains(d, slot))).size).toBe(1)
    }
    const changed = replaceMeal(input, plan, 3, 1)
    expect(changed.days.slice(7)).toEqual(plan.days.slice(7))
    const lunches = changed.days.slice(0, 7).flatMap(d => mains(d, 'lunch'))
    expect(new Set(lunches).size).toBe(1)
    expect(lunches[0]).not.toBe(plan.days[3].meals[1].id)
    for (let d = 0; d < 7; d++) {
      expect(changed.days[d].meals[0]).toEqual(plan.days[d].meals[0])
      expect(changed.days[d].meals.find(m => m.meal === 'dinner')?.portions).toBe(3)
      expect(changed.days[d].totals.kcal).toBe(changed.days[d].meals.reduce((sum, m) => sum + m.nutrition.kcal, 0))
    }
    for (const item of changed.shopping) expect(item.grams).toBe(bought(changed, item.productId))
  }
})

it('добирает большую калорийность перекусом', () => {
  for (const calories of [SNACK_FROM, 3200, 3800]) {
    const plan = createMealPlan({ days: 14, calories, allergies: '', disliked: '', liked: '' })
    expect(plan.days.every(d => d.meals.map(m => m.meal).join() === 'breakfast,lunch,snack,dinner')).toBe(true)
    const avg = plan.days.reduce((n, d) => n + d.totals.kcal, 0) / plan.days.length
    expect(Math.abs(avg - calories) / calories).toBeLessThan(.05)
  }
  expect(createMealPlan({ days: 1, calories: 2000, allergies: '', disliked: '', liked: '' }).days[0].meals).toHaveLength(3)
  // every snack excluded: three meals, no error
  const vegan = createMealPlan({ days: 3, calories: 3000, allergies: '', disliked: '', liked: '', dietary: 'vegan', dislikedRecipeIds: RECIPES.filter(r => r.meal === 'snack').map(r => r.id) })
  expect(vegan.days[0].meals.every(m => m.meal !== 'snack')).toBe(true)
})

it('предлагает несколько замен на выбор', () => {
  const input = { days: 7, calories: 2000, allergies: '', disliked: '', liked: '' }
  const plan = createMealPlan(input)
  const options = replacementOptions(input, plan, 2, 1)
  expect(options.length).toBeGreaterThanOrEqual(3)
  expect(new Set(options.map(o => o.meal.id)).size).toBe(options.length)
  expect(options.every(o => o.meal.id !== plan.days[2].meals[1].id && o.plan.days[2].meals[1].id === o.meal.id)).toBe(true)
  expect(replaceMeal(input, plan, 2, 1)).toEqual(options[0].plan)
})

it('следующий рацион с теми же ответами начинает с других блюд', () => {
  const input = { days: 7, calories: 2000, allergies: '', disliked: '', liked: '' }
  const first = createMealPlan(input)
  const ids = first.days.flatMap(d => d.meals.map(m => m.id))
  const next = createMealPlan(input, ids)
  expect(next.days[0].meals.map(m => m.id)).not.toEqual(first.days[0].meals.map(m => m.id))
})

it('считает стоимость корзины по примерным ценам', () => {
  const plan = createMealPlan({ days: 7, calories: 2000, allergies: '', disliked: '', liked: '' })
  expect(plan.basketCostRub).toBeGreaterThan(1500)
  expect(plan.basketCostRub).toBeLessThan(8000)
  // everything that goes on the shopping list has a price; what's weighed cooked is bought raw
  expect(Object.entries(INGREDIENTS).filter(([id]) => !BUY[id]).every(([, i]) => i.packRub > 0 && i.packGrams > 0)).toBe(true)
  expect(Object.keys(BUY).every(id => INGREDIENTS[id].packRub === 0)).toBe(true)
  const tight = createMealPlan({ days: 7, calories: 2000, allergies: '', disliked: '', liked: '', budget: 500 })
  expect(tight.warnings.some(w => w.startsWith('Подобранная корзина превышает бюджет'))).toBe(true)
})

it('«нет в наших блюдах» — правда: ни одно слово из этого списка не встречается в продуктах', () => {
  const words = Object.values(INGREDIENTS).flatMap(i => i.name.toLowerCase().replaceAll('ё', 'е').split(/[^a-zа-я]+/).filter(Boolean))
  expect(words.filter(w => ABSENT.exec(w)?.[0] === w)).toEqual([])
})

it('растительное меню добирает белок', () => {
  const macros = { protein_g: 125, fat_g: 62, carbs_g: 235 }
  for (const dietary of ['vegetarian', 'vegan'] as const) for (const cookingMode of ['daily', 'varied'] as const) {
    const plan = createMealPlan({ days: 7, calories: 2000, allergies: '', disliked: '', liked: '', dietary, cookingMode, macros })
    const protein = plan.days.reduce((n, d) => n + d.totals.protein_g, 0) / 7
    // vegan: plants alone (squid and shrimp were counted as vegan before; they're seafood)
    expect(protein).toBeGreaterThan(125 * (dietary === 'vegan' ? .85 : .9))
  }
  // «протеин» in «не ем» keeps the powder out
  const plain = createMealPlan({ days: 7, calories: 2000, allergies: '', disliked: 'протеин', liked: '', dietary: 'vegan' })
  expect(plain.days.flatMap(d => d.meals).some(m => m.tags.includes('proteinPowder'))).toBe(false)
})

it('быстрые варианты аллергий и «не ем» распознаются и убирают блюда', () => {
  const dishTags = new Set(RECIPES.flatMap(r => r.ingredients.flatMap(i => [i.product, ...INGREDIENTS[i.product].tags])))
  for (const word of ALLERGY_CHIPS) expect(tagsOf(word).length, word).toBeGreaterThan(0)
  for (const word of DISLIKE_CHIPS) expect(tagsOf(word).some(t => dishTags.has(t)), word).toBe(true)
})

it('вилка бюджета: самое дешёвое меню ≤ меню с нормой белка ≤ меню без лимита', () => {
  const input = { days: 3, calories: 2000, allergies: '', disliked: '', liked: '', macros: { protein_g: 130, fat_g: 65, carbs_g: 220 } }
  const range = budgetRange(input)!
  expect(range.cheapest).toBeLessThanOrEqual(range.balanced)
  expect(range.balanced).toBeLessThanOrEqual(range.full)
  // a plan made for the balanced sum fits it; the cheapest sum is what a zero budget gets
  const plan = createMealPlan({ ...input, days: 7, budget: range.balanced })
  expect(plan.basketCostRub!).toBeLessThanOrEqual(range.balanced)
  expect(createMealPlan({ ...input, days: 7, budget: 0 }).basketCostRub).toBe(range.cheapest)
  // with family meals the week costs more
  expect(budgetRange({ ...input, persons: 3, sharedMeals: ['lunch', 'dinner'] })!.full).toBeGreaterThan(range.full)
})

it('детям в общих блюдах — порция меньше, и корзина дешевле', () => {
  const family = { days: 7, calories: 2000, allergies: '', disliked: '', liked: '', persons: 3, sharedMeals: ['lunch', 'dinner'] as const, cookingMode: 'varied' as const }
  // Compare identical recipes: independently optimized baskets need not have the same menu.
  const draft = createMealPlan(family)
  const locks = new Map(draft.days.flatMap((d,i)=>d.meals.map(m=>[`${i}:${m.meal}`,m.id] as const)))
  const adults = createMealPlan(family, [], locks)
  const withKid = createMealPlan({ ...family, children: 1 }, [], locks)
  const dinner = withKid.days[0].meals.find(m => m.meal === 'dinner')!
  expect(dinner.portions).toBe(2 + CHILD)
  expect(forWhom(dinner)).toBe('на 2 взр. и 1 реб.')
  expect(forWhom(withKid.days[0].meals.find(m => m.meal === 'breakfast')!)).toBeNull() // breakfast is not shared
  expect(withKid.basketCostRub!).toBeLessThan(adults.basketCostRub!)
  expect(() => createMealPlan({ ...family, children: 3 })).toThrow(/Детей/)
})

it('экономное меню держит белок и не повторяет одно блюдо всю неделю', () => {
  const macros = { protein_g: 130, fat_g: 65, carbs_g: 220 }
  for (const cookingMode of ['daily', 'varied'] as const) {
    const plan = createMealPlan({ days: 7, calories: 2000, allergies: '', disliked: '', liked: '', cookingMode, macros, budget: 0 })
    const protein = plan.days.reduce((n, d) => n + d.totals.protein_g, 0) / 7
    expect(protein, cookingMode).toBeGreaterThan(130 * .85)
    const cooked = new Map<string, number>()
    for (const m of plan.days.flatMap(d => d.meals)) if (!m.repeat) cooked.set(m.id, (cooked.get(m.id) ?? 0) + 1)
    for (const [id, n] of cooked) expect(n, id).toBeLessThanOrEqual(3)
  }
})

it('в дни тренировок порции больше, а за неделю калорий столько же', () => {
  const f = trainingFactors([0, 1, 2, 3, 4, 5, 6], [0, 2, 4])!
  expect(f[0]).toBe(1.1)
  expect(f.reduce((a, b) => a + b, 0)).toBeCloseTo(7, 1)
  expect(trainingFactors([0, 1], [])).toBeUndefined()
  const input = { days: 7, calories: 2000, allergies: '', disliked: '', liked: '', cookingMode: 'varied' as const }
  const plain = createMealPlan(input)
  const trained = createMealPlan({ ...input, dayFactors: f })
  expect(trained.days[0].totals.kcal).toBeGreaterThan(trained.days[1].totals.kcal)
  expect(trained.warnings.some(w => w.includes('калорийность'))).toBe(plain.warnings.some(w => w.includes('калорийность')))
  // the same plan two days later: the dishes stay, the big portions move with the training days
  const moved = retime({ ...input, dayFactors: f }, trained, trainingFactors([2, 3, 4, 5, 6, 0, 1], [0, 2, 4]))
  expect(moved.plan.days.map(d => d.meals.map(m => m.id))).toEqual(trained.days.map(d => d.meals.map(m => m.id)))
  expect(moved.plan.days[1].totals.kcal).toBeLessThan(trained.days[1].totals.kcal * 1.02) // Thu: rest
  expect(moved.plan.days[0].totals.kcal).toBeGreaterThan(moved.plan.days[1].totals.kcal) // Wed: training
  // a replacement keeps the day's size
  const options = replacementOptions({ ...input, dayFactors: f }, trained, 0, 1)
  expect(options[0].meal.nutrition.kcal).toBeGreaterThan(createMealPlan(input).days[0].meals[1].nutrition.kcal * .85) // a plate has its CAP
})

it.each([1, 2, 3, 4, 5, 6])('сохраняет недельную норму при %i тренировках, отдых не ниже 90%', count => {
  const week = [0, 1, 2, 3, 4, 5, 6]
  const factors = trainingFactors(week, week.slice(0, count))!
  expect(factors.reduce((sum, f) => sum + f, 0)).toBeCloseTo(7, 10)
  expect(factors.slice(0, count).every(f => f > 1 && f <= 1.1)).toBe(true)
  expect(factors.slice(count).every(f => f >= .9 && f < 1)).toBe(true)
  expect(trainingFactors([...week, ...week], week.slice(0, count))!.reduce((sum, f) => sum + f, 0)).toBeCloseTo(14, 10)
})

it('замена ингредиента: во всей готовке блюда, с учётом ограничений', () => {
  const input = { days: 3, calories: 2000, allergies: '', disliked: '', liked: '', cookingMode: 'daily' as const }
  const plan = createMealPlan(input)
  const d = plan.days.findIndex(day => day.meals.some(m => m.ingredients.some(i => swapOptions(input, i.productId).length)))
  const m = plan.days[d].meals.findIndex(x => x.ingredients.some(i => swapOptions(input, i.productId).length))
  const from = plan.days[d].meals[m].ingredients.find(i => swapOptions(input, i.productId).length)!.productId
  const to = swapOptions(input, from)[0].id
  const cells = cookedFor(plan, d, m)
  expect(cells.length).toBeGreaterThanOrEqual(1)
  const next = swapIngredient(input, plan, d, m, from, to)
  for (const [cd, cm] of cells) {
    expect(next.days[cd].meals[cm].ingredients.some(i => i.productId === to)).toBe(true)
    expect(next.days[cd].meals[cm].swaps?.[0].to).toBe(INGREDIENTS[to].name)
  }
  // swapping back leaves no note
  const back = swapIngredient(input, next, d, m, to, from)
  expect(back.days[d].meals[m].swaps).toEqual([])
  // an allergen is never offered
  expect(swapOptions({ ...input, allergies: 'рыба' }, 'chicken').every(o => !['fish', 'cod'].includes(o.id))).toBe(true)
  expect(swapOptions({ ...input, disliked: 'индейка' }, 'chicken')).toEqual([])
})

it('цены другой сети: свои, где есть, остальное — по «Магниту»', () => {
  expect(packOf('buckwheat', 'auchan')).toEqual([900, 105])
  expect(packOf('edamame', 'auchan')).toEqual(packOf('edamame'))
  const input = { days: 7, calories: 2000, allergies: '', disliked: '', liked: '' }
  const magnit = createMealPlan(input)
  const vv = createMealPlan({ ...input, shop: 'vkusvill' })
  // A different shop can choose cheaper recipes; assert actual pack prices, not a predicted price ordering.
  for (const [plan,shop] of [[magnit, undefined], [vv, 'vkusvill']] as const) {
    for (const item of plan.shopping) {
      const [grams, price] = packOf(item.productId, shop)
      expect(item.costRub).toBeCloseTo(Math.ceil(item.grams / grams) * price, 8)
    }
  }
  expect(budgetRange({ ...input, shop: 'auchan' })!.full).not.toBe(budgetRange(input)!.full)
})

it('protein snacks: a snack every day even below SNACK_FROM, mostly the ready protein ones', () => {
  const plain = createMealPlan({ days: 7, calories: 2000, allergies: '', disliked: '', liked: '' })
  expect(plain.days.every(d => d.meals.every(m => m.meal !== 'snack'))).toBe(true)
  const plan = createMealPlan({ days: 7, calories: 2000, allergies: '', disliked: '', liked: '', proteinSnacks: true })
  const snacks = plan.days.map(d => d.meals.find(m => m.meal === 'snack'))
  expect(snacks.every(Boolean)).toBe(true)
  expect(snacks.filter(m => m!.tags.includes('proteinSnack')).length).toBeGreaterThanOrEqual(5)
  // milk allergy: the dairy protein products are left out, the snack stays
  const noMilk = createMealPlan({ days: 3, calories: 2000, allergies: 'молоко', disliked: '', liked: '', proteinSnacks: true })
  expect(noMilk.days.every(d => d.meals.some(m => m.meal === 'snack' && !m.tags.includes('proteinSnack')))).toBe(true)
})

it('says why a dish is in the plan, two reasons at most, none for a repeat', () => {
  const meal = { id: 'x', name: 'X', meal: 'snack' as const, instructions: '', tags: ['proteinSnack'], ingredients: [], portions: 1,
    nutrition: { kcal: 300, protein_g: 32, fat_g: 5, carbs_g: 20 }, costRub: 60, minutes: 3 }
  expect(whyDish(meal, { days: 1, calories: 2000, allergies: '', disliked: '', liked: '', likedRecipeIds: ['x'] })).toEqual(['❤️ ты его отметил', 'много белка: 32 г'])
  expect(whyDish(meal, null)).toEqual(['много белка: 32 г', 'быстро: 3 мин'])
  expect(whyDish({ ...meal, repeat: true }, null)).toEqual([])
})

it('рационы разнообразны: за неделю мало повторов, а «Перемешать» приносит новые блюда', () => {
  const seen = new Set<string>()
  for (const calories of [1800, 2400, 3000]) {
    const input = { days: 7, calories, allergies: '', disliked: '', liked: '' }
    let plan = createMealPlan(input)
    for (let i = 0; i < 3; i++) {
      const ids = plan.days.flatMap(d => d.meals.map(m => m.id))
      expect(new Set(ids).size).toBeGreaterThanOrEqual(14)
      ids.forEach(id => seen.add(id))
      plan = reshuffle(input, plan, new Set())
    }
  }
  expect(seen.size).toBeGreaterThanOrEqual(50)
})

it('вегетарианцам и веганам — без морепродуктов, веганам — без мёда; порции реальные', () => {
  for (const dietary of ['vegetarian', 'vegan'] as const) {
    const plan = createMealPlan({ days: 7, calories: 2200, allergies: '', disliked: '', liked: '', dietary })
    const tags = plan.days.flatMap(d => d.meals.flatMap(m => m.tags))
    expect(tags).not.toContain('shellfish')
    if (dietary === 'vegan') expect(tags).not.toContain('honey')
  }
  // a big target: bigger plates, not six eggs and half a kilo of tofu
  const big = createMealPlan({ days: 7, calories: 2400, allergies: '', disliked: '', liked: '' })
  const grams = (id: string) => Math.max(0, ...big.days.flatMap(d => d.meals.flatMap(m => m.ingredients.filter(i => i.productId === id).map(i => i.grams))))
  expect(grams('egg')).toBeLessThanOrEqual(220)
  expect(grams('tofu')).toBeLessThanOrEqual(350)
  expect(grams('oats')).toBeLessThanOrEqual(120)
})

it('предупреждение о БЖУ — по среднему за рацион и называет, чего не хватает', () => {
  const plan = createMealPlan({ days: 7, calories: 2000, allergies: '', disliked: '', liked: '', dietary: 'vegan', macros: { protein_g: 180, fat_g: 60, carbs_g: 200 } })
  expect(plan.warnings.some(w => /^Белка в среднем на \d+% меньше ориентира\.$/.test(w))).toBe(true)
  expect(plan.warnings.some(w => w.includes('В отдельные дни количество'))).toBe(false)
})

it('без духовки и блендера — только блюда, которые можно сделать на плите', () => {
  const plan = createMealPlan({ days: 7, calories: 2000, allergies: '', disliked: '', liked: '', kitchen: [] })
  const ids = plan.days.flatMap(d => d.meals.map(m => m.id))
  const byId = new Map(RECIPES.map(r => [r.id, r]))
  expect(ids.every(id => byId.get(id)!.needs.length === 0)).toBe(true)
  expect(RECIPES.find(r => r.id === 'curd-casserole')!.needs).toEqual([['oven']])
  expect(RECIPES.find(r => r.id === 'baked-apple-walnut')!.needs).toEqual([['oven', 'microwave']])
  expect(RECIPES.find(r => r.id === 'lentil-soup')!.needs).toEqual([['blender']])
})

it('явно выбранный перекус получает полноценную долю калорий, а не минимальные остатки', () => {
  const input = { days:1,calories:2200,allergies:'',disliked:'',liked:'',selectedMeals:['snack'] as const }
  const plan=createMealPlan(input)
  expect(plan.days[0].meals).toHaveLength(1)
  expect(plan.days[0].meals[0].meal).toBe('snack')
  expect(Math.abs(plan.days[0].totals.kcal-264)/264).toBeLessThan(.10)
})

it('корзина учитывает целые упаковки, включая масло и крупы; стоимость порций — для всех едоков', () => {
  const input = { days:1,calories:2200,allergies:'',disliked:'',liked:'',selectedMeals:['lunch'] as const,persons:3,sharedMeals:['lunch'] as const }
  const plan=createMealPlan(input,[],new Map([['0:lunch','chicken-rice']]))
  expect(plan.shopping.some(i=>i.productId==='oil')).toBe(true)
  expect(plan.shopping.every(i=>i.costRub===i.packs*packOf(i.productId)[1])).toBe(true)
  expect(plan.basketCostRub).toBeCloseTo(plan.shopping.reduce((n,i)=>n+i.costRub!,0),2)
  expect(plan.portionCostRub).toBeCloseTo(plan.days[0].meals[0].costRub!*3,2)
})

it('замок повторной порции сохраняет весь общий рецепт и не разрывает партию', () => {
  const input={days:3,calories:2000,allergies:'',disliked:'',liked:'',cookingMode:'daily' as const}
  const original=createMealPlan(input)
  const lunch=original.days[1].meals.find(m=>m.meal==='lunch')!
  const next=reshuffle(input,original,new Set(['1:lunch']))
  expect(next.days[1].meals.find(m=>m.meal==='lunch')!.id).toBe(lunch.id)
  expect(next.days[0].meals.find(m=>m.meal==='dinner')!.id).toBe(lunch.id)
  expect(next.days[1].meals.find(m=>m.meal==='lunch')!.repeat).toBe(true)
})

it('замена ингредиента в повторной порции изменяет начальное приготовление тоже', () => {
  const input={days:3,calories:2000,allergies:'',disliked:'',liked:'',cookingMode:'daily' as const}
  const plan=createMealPlan(input,[],new Map([['0:dinner','chicken-rice']]))
  const m=plan.days[1].meals.findIndex(m=>m.meal==='lunch')
  const from=plan.days[1].meals[m].ingredients.find(i=>swapOptions(input,i.productId).length)!.productId
  const to=swapOptions(input,from)[0].id
  const next=swapIngredient(input,plan,1,m,from,to)
  expect(next.days[1].meals[m].ingredients.some(i=>i.productId===to)).toBe(true)
  expect(next.days[0].meals.find(m=>m.meal==='dinner')!.ingredients.some(i=>i.productId===to)).toBe(true)
})


it('количество на всю готовку считает фактические разные порции взрослых и детей',()=>{
  const input={days:3,calories:2000,allergies:'',disliked:'',liked:'',cookingMode:'daily' as const,persons:3,children:1,sharedMeals:['dinner'] as const}
  const plan=createMealPlan(input,[],new Map([['0:dinner','chicken-rice']]))
  const i=plan.days[0].meals.findIndex(m=>m.meal==='dinner'),j=plan.days[1].meals.findIndex(m=>m.meal==='lunch')
  const a=cookingAmounts(plan,0,i,input),b=cookingAmounts(plan,1,j,input)
  expect(a).toEqual(b)
  expect(a.meals).toBe(2)
  expect(a.portions).toBe(3.6)
  for(const item of a.ingredients){const total=[plan.days[0].meals[i],plan.days[1].meals[j]].reduce((sum,m)=>sum+m.ingredients.filter(x=>x.productId===item.productId).reduce((n,x)=>n+x.grams*m.portions,0),0)
    expect(item.grams).toBe(Math.ceil(total-1e-9))}
})

it('автоматическое увеличение рациона не раздувает вес концентрированных добавок и масла',()=>{
  const input={days:1,calories:5000,allergies:'',disliked:'',liked:'',dietary:'vegan' as const}
  const plan=createMealPlan(input,[],new Map([['0:snack','soy-protein-shake'],['0:breakfast','oats-soy-protein']]))
  const portions=plan.days[0].meals.flatMap(m=>m.ingredients)
  expect(portions.filter(i=>i.productId==='soyProtein').length).toBe(2)
  expect(portions.filter(i=>i.productId==='soyProtein').every(i=>i.grams<=35)).toBe(true)
  expect(portions.filter(i=>i.productId==='oil').every(i=>i.grams<=25)).toBe(true)
})
