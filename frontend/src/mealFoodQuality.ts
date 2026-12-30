import type { Meal, MealPlan } from './mealPrototype'

/** Conservative ingredient-based proxy, not a nutrient assay. Do not count
 * starches, dried fruit, concentrated sauces, pickled products, legumes or
 * ambiguous processed ingredients. Weights are recipe ingredient weights,
 * not weighed cooked servings; raw/cooked IDs of the same food count once. */
const PRODUCE: Readonly<Record<string,string>> = Object.freeze({
  apple:'apple', banana:'banana', orange:'orange', berries:'currant',
  cranberry:'cranberry', cherryFruit:'cherry', pear:'pear', mandarin:'mandarin',
  pomegranate:'pomegranate', avocado:'avocado', tomato:'tomato', cherry:'tomato',
  carrot:'carrot', rawCarrot:'carrot', cucumber:'cucumber', broccoli:'broccoli',
  rawBroccoli:'broccoli', pumpkin:'pumpkin', onion:'onion', redOnion:'onion',
  greenOnion:'onion', pepper:'pepper', redPepper:'pepper', cabbage:'cabbage',
  beet:'beet', zucchini:'zucchini', eggplant:'eggplant', cauliflower:'cauliflower',
  greenBeansV:'greenBeans', lettuce:'lettuce', chineseCabbage:'chineseCabbage',
  celery:'celery', sorrel:'sorrel', radish:'radish', spinach:'spinach',
  leek:'leek', brussels:'brussels',
})
export const PRODUCE_GUIDE_G=400
export function mealProduceGrams(meal:Pick<Meal,'ingredients'>):number {
  return meal.ingredients.reduce((sum,i)=>sum+(Object.prototype.hasOwnProperty.call(PRODUCE,i.productId)&&Number.isFinite(i.grams)&&i.grams>0?i.grams:0),0)
}
export function foodCoverage(plan:Pick<MealPlan,'days'>) {
  const completeDay=plan.days.length>0&&plan.days.every(day=>['breakfast','lunch','dinner'].every(slot=>day.meals.some(m=>m.meal===slot)))
  const byDay=plan.days.map(day=>day.meals.reduce((sum,meal)=>sum+mealProduceGrams(meal),0))
  const kinds=new Set<string>()
  for(const day of plan.days)for(const meal of day.meals)for(const i of meal.ingredients)if(Object.prototype.hasOwnProperty.call(PRODUCE,i.productId)&&i.grams>0)kinds.add(PRODUCE[i.productId])
  return {completeDay,byDay,averageGrams:byDay.length?Math.round(byDay.reduce((a,b)=>a+b,0)/byDay.length):0,
    daysAt400:completeDay?byDay.filter(g=>g>=PRODUCE_GUIDE_G).length:null,distinctProduce:kinds.size}
}
export function produceGap(plan:Pick<MealPlan,'days'>):number{
  const f=foodCoverage(plan)
  return f.completeDay?f.byDay.reduce((sum,g)=>sum+Math.max(0,1-g/PRODUCE_GUIDE_G)**2,0):0
}
