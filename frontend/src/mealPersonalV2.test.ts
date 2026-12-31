import { expect, test } from 'vitest'
import {readFileSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import { createMealPlan, mealBalance, type PlanInput, type MealPlan } from './mealPrototype'

const base: PlanInput = { days: 1, calories: 2200, allergies: '', disliked: '', liked: '', macros: { protein_g: 130, fat_g: 70, carbs_g: 263 }, dietary: 'omnivore', cookingMode: 'varied' }

test('food coverage is per adult serving, counts whole produce, excludes starch/dried/condiments and deduplicates raw/cooked identity', async () => {
  const {foodCoverage}=await import('./mealFoodQuality')
  const fake = {days:[{day:1, meals:[{meal:'breakfast',portions:4,ingredients:[{productId:'apple',grams:100},{productId:'potato',grams:200},{productId:'dates',grams:30},{productId:'carrot',grams:50}]},{meal:'lunch',portions:1,ingredients:[{productId:'rawCarrot',grams:100},{productId:'tomatoPaste',grams:50},{productId:'rice',grams:60},{productId:'chili',grams:5}]},{meal:'dinner',portions:1,ingredients:[{productId:'rawBroccoli',grams:140},{productId:'broccoli',grams:50},{productId:'soySauce',grams:10}]}]}]} as unknown as MealPlan
  expect(foodCoverage(fake)).toMatchObject({completeDay:true,averageGrams:440,daysAt400:1,distinctProduce:3})
})

test('partial plan never labels 400 g as a missed full-day target', async () => {
  const {foodCoverage}=await import('./mealFoodQuality')
  const p = createMealPlan({...base,selectedMeals:['dinner']})
  expect(foodCoverage(p)).toMatchObject({completeDay:false,daysAt400:null})
})

test('unrecognized exclusion cannot silently be advertised as respected', () => {
  const p = createMealPlan({...base,disliked:'неизвестныйпродукт'})
  expect(p.warnings.some(w=>w.includes('неизвестныйпродукт') && w.includes('не распознано'))).toBe(true)
})

test('explicit three meal preference remains exactly three meals even at high energy; legacy default unchanged', () => {
  const input:PlanInput={...base,calories:3000,macros:{protein_g:165,fat_g:90,carbs_g:383},selectedMeals:['breakfast','lunch','dinner']}
  const p=createMealPlan({...input,snackPolicy:'selected_only'} as PlanInput)
  expect(p.days[0].meals.map(m=>m.meal)).toEqual(['breakfast','lunch','dinner'])
  expect(mealBalance({...input,snackPolicy:'selected_only'} as PlanInput,p)[0].target.kcal).toBeCloseTo(3000)
  expect(createMealPlan(input).days[0].meals.map(m=>m.meal)).toContain('snack')
})

test('explicit fourth meal at a low calorie target is retained', () => {
  const p=createMealPlan({...base,selectedMeals:['breakfast','lunch','snack','dinner'],snackPolicy:'selected_only'} as PlanInput)
  expect(p.days[0].meals.map(m=>m.meal)).toEqual(['breakfast','lunch','snack','dinner'])
})

test('full-day plan gives honest vegetable and fruit gap warning when all produce recipes are excluded', async () => {
  const {foodCoverage}=await import('./mealFoodQuality')
  const p=createMealPlan({...base,foodQuality:'produce_v1',disliked:'яблоко банан апельсин помидор огурец морковь брокколи капуста перец ягоды лук'})
  const q=foodCoverage(p)
  expect(q.completeDay).toBe(true)
  if(q.daysAt400===0)expect(p.warnings.some(w=>w.includes('400 г')&&w.includes('овощ'))).toBe(true)
})


test('actual personalized frontend snapshots match the server fixtures',()=>{
 const inputs:PlanInput[]=[
   {...base,foodQuality:'produce_v1',snackPolicy:'selected_only',calories:3000,macros:{protein_g:165,fat_g:90,carbs_g:383},selectedMeals:['breakfast','lunch','dinner']},
   {...base,foodQuality:'produce_v1',snackPolicy:'selected_only',selectedMeals:['breakfast','lunch','snack','dinner']},
   {...base,foodQuality:'produce_v1',snackPolicy:'selected_only',days:3,calories:1800,macros:{protein_g:100,fat_g:60,carbs_g:215},allergies:'арахис',dietary:'vegetarian',selectedMeals:['breakfast','lunch','dinner'],dayCarbShifts:[15,-15,0]},
 ]
 const snapshots=inputs.map(input=>({input,plan:createMealPlan(input)}))
 const path=resolve(import.meta.dirname,'../../tests/fixtures/meal_personal_v2.json')
 if(process.env.NEXTLY_EXPORT_PERSONAL_FIXTURE==='1')writeFileSync(path,JSON.stringify(snapshots)+'\n')
 expect(JSON.parse(readFileSync(path,'utf8'))).toEqual(JSON.parse(JSON.stringify(snapshots)))
})
