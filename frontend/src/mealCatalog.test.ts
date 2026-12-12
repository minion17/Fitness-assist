import { describe, expect, it } from 'vitest'
import { INGREDIENTS, RECIPES, toBuy } from './mealCatalog'
import basics from '../../content/products/basics_ru.json'
import staples from '../../content/products/products.json'
import { createMealPlan } from './mealPrototype'

describe('ограничения мяса и птицы', () => {
  it('помечает курицу и индейку обеими общими категориями', () => {
    for (const id of ['chicken', 'turkey']) expect(INGREDIENTS[id].tags).toEqual(expect.arrayContaining(['meat', 'poultry']))
  })
  it.each(['мясо', 'птица', 'курица', 'индейка', 'рыба', 'рис'])('исключает %s из всех блюд', restriction => {
    const plan = createMealPlan({ days: 14, calories: 2000, allergies: '', disliked: restriction, liked: '' })
    const excluded: Record<string, string[]> = { мясо: ['chicken', 'turkey'], птица: ['chicken', 'turkey'], курица: ['chicken'], индейка: ['turkey'], рыба: ['fish', 'cod'], рис: ['rice'] }
    expect(plan.days.flatMap(day => day.meals).flatMap(meal => meal.ingredients).some(item => excluded[restriction].includes(item.productId))).toBe(false)
  })
})


it.each(['vegan', 'vegetarian', 'pescatarian'] as const)('составляет рацион %s из трёх приёмов на 14 дней', dietary => {
  const forbidden = dietary === 'vegan' ? ['meat', 'fish', 'dairy', 'egg'] : dietary === 'vegetarian' ? ['meat', 'fish'] : ['meat']
  const plan = createMealPlan({ days: 14, calories: 2000, allergies: '', disliked: '', liked: '', dietary })
  expect(plan.days.every(d => d.meals.length === 3 && d.meals.every(m => !m.tags.some(t => forbidden.includes(t))))).toBe(true)
  expect(plan.basketCostRub).toBeGreaterThan(0)
})

it('содержит разнообразные блюда с однозначными продуктами и весом', async () => {
  const { RECIPES } = await import('./mealCatalog')
  expect(RECIPES.length).toBeGreaterThanOrEqual(27)
  expect(new Set(RECIPES.map(r => r.id)).size).toBe(RECIPES.length)
  for (const recipe of RECIPES) {
    expect(recipe.instructions.length).toBeGreaterThan(50)
    for (const item of recipe.ingredients) {
      expect(INGREDIENTS[item.product]).toBeDefined()
      expect(item.grams).toBeGreaterThan(0)
    }
  }
  expect(INGREDIENTS.peanut.tags).toEqual(expect.arrayContaining(['nuts', 'legumes']))
  expect(INGREDIENTS.buckwheat.tags).toContain('buckwheat')
})

it.each([7, 14])('в разнообразном меню на %i дней чередует блюда и считает КБЖУ порций', days => {
  const plan = createMealPlan({ days, calories: 2200, cookingMode: 'varied', allergies: '', disliked: '', liked: '' })
  const meals = plan.days.flatMap(d => d.meals)
  expect(new Set(meals.map(m => m.id)).size).toBeGreaterThanOrEqual(days * 2)
  for (const meal of meals) {
    for (const key of ['kcal', 'protein_g', 'fat_g', 'carbs_g'] as const) {
      const calculated = meal.ingredients.reduce((sum, i) => sum + INGREDIENTS[i.productId][key] * i.grams / 100, 0)
      expect(meal.nutrition[key]).toBe(Math.round(calculated))
      expect(meal.nutrition[key]).toBeGreaterThan(0)
    }
  }
})

it('links a product to the shop search', async () => {
  const { shopSearch } = await import('./mealCatalog')
  expect(shopSearch('vkusvill', 'Гречка')).toBe('https://vkusvill.ru/search/?type=products&q=%D0%93%D1%80%D0%B5%D1%87%D0%BA%D0%B0')
  expect(shopSearch('magnit', 'Яйца С0')).toBe('https://magnit.ru/search?term=%D0%AF%D0%B9%D1%86%D0%B0%20%D0%A10')
  expect(shopSearch('lavka', 'Кефир')).toBe('https://lavka.yandex.ru/search?text=%D0%9A%D0%B5%D1%84%D0%B8%D1%80')
})

const templates = [
  ['plain-boiled-rice', 'rice', 70],
  ['oatmeal-water', 'oats', 50],
  ['plain-boiled-chicken', 'rawChicken', 180],
  ['plain-boiled-egg', 'egg', 55],
  ['plain-cooked-pasta', 'pasta', 70],
  ['plain-cooked-buckwheat', 'buckwheat', 70],
  ['plain-cooked-barley', 'pearlBarley', 70],
  ['plain-baked-potato', 'rawPotato', 250],
] as const

describe('базовые рецепты без масла', () => {
  it.each(templates)('%s использует исходный продукт без пересчёта готового выхода', (id, product, grams) => {
    const recipe = RECIPES.find(r => r.id === id)!
    expect(recipe).toBeDefined()
    expect(recipe.ingredients).toEqual([{ product, grams }])
    expect(toBuy(product, grams)).toEqual([product, grams])
    const ingredient = INGREDIENTS[product]
    const source = [...basics, ...staples].find(p => p.name === ingredient.name)!
    expect(source).toBeDefined()
    for (const key of ['kcal', 'protein_g', 'fat_g', 'carbs_g'] as const) {
      expect(ingredient[key]).toBe(source[key])
      expect(ingredient[key] * grams / 100).toBeGreaterThanOrEqual(0)
    }
    expect(recipe.instructions).toContain('на всю порцию')
    expect(recipe.instructions).toContain('взвесь весь готовый выход')
    expect(recipe.instructions).toContain('на 100 г')
    expect(recipe.instructions).toMatch(/масл[ао]/i)
  })

  it('не дублирует идентификаторы и названия блюд', () => {
    expect(new Set(RECIPES.map(r => r.id)).size).toBe(RECIPES.length)
    expect(new Set(RECIPES.map(r => r.name)).size).toBe(RECIPES.length)
  })
})


it('не предлагает простые гарниры и отдельные продукты как полный приём пищи', () => {
  const componentIds = RECIPES.filter(r => r.componentOnly).map(r => r.id)
  expect(componentIds).toEqual(expect.arrayContaining(templates.map(([id]) => id)))
  for (const cookingMode of ['varied', 'daily', 'batch'] as const) {
    const plan = createMealPlan({ days: 7, calories: 2000, allergies: '', disliked: '', liked: '', cookingMode })
    expect(plan.days.flatMap(d => d.meals).some(m => componentIds.includes(m.id))).toBe(false)
  }
})
