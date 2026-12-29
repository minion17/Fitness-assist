import { writeFileSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { INGREDIENTS, packWeightBasis, RECIPES, type Shop } from './mealCatalog'
import { SWAPS } from './mealPrototype'
const path=resolve(import.meta.dirname,'../../content/recipes/meal_recipe_contract.json')
const catalog=Object.fromEntries(RECIPES.map(r=>[r.id,{name:r.name,meal:r.meal,minutes:r.minutes,needs:r.needs,ingredients:r.ingredients.map(x=>x.product),instructionsHash:createHash('sha256').update(r.instructions).digest('hex')}]))
const contract={recipes:catalog,swapGroups:SWAPS,packWeight:Object.fromEntries((['magnit','auchan','vkusvill'] as Shop[]).map(shop=>[shop,Object.fromEntries(Object.keys(INGREDIENTS).flatMap(id=>{const basis=packWeightBasis(id,shop);return basis.weightBasis?[[id,basis]]:[]}))]))}
it('backend recipe metadata matches actual planner catalog',()=>{
  expect(Object.keys(catalog)).toHaveLength(RECIPES.length)
  if(process.env.NEXTLY_EXPORT_RECIPE_CONTRACT==='1')writeFileSync(path,JSON.stringify(contract,null,2)+'\n')
  expect(JSON.parse(readFileSync(path,'utf-8'))).toEqual(contract)
})

it('real locked and changed group snapshots are stable fixtures for server verification',async()=>{
 const {createMealPlan,swapIngredient,swapOptions,reshuffle,cookedFor,retime}=await import('./mealPrototype')
 const input={days:3,calories:2000,macros:{protein_g:125,fat_g:60,carbs_g:240},allergies:'',liked:'',disliked:'',dietary:'omnivore' as const,shop:'magnit' as const,cookingMode:'daily' as const,budget:4500,persons:3,children:1,selectedMeals:['breakfast','lunch','dinner'] as const,sharedMeals:['lunch','dinner'] as const}
 const plan=createMealPlan(input)
 let found:{d:number;m:number;from:string;to:string}|undefined
 for(const [d,day] of plan.days.entries())for(const [m,meal] of day.meals.entries()){
  if(found||cookedFor(plan,d,m,input).length<2)continue
  for(const item of meal.ingredients){
   const to=swapOptions(input,item.productId).find(o=>!meal.ingredients.some(i=>i.productId===o.id))
   if(to){found={d,m,from:item.productId,to:to.id};break}
  }
 }
 expect(found).toBeTruthy()
 const {d,m,from,to}=found!
 const changed=swapIngredient(input,plan,d,m,from,to)
 const locked=reshuffle(input,changed,new Set([`${d}:${changed.days[d].meals[m].meal}`]))
 expect(locked.days[d].meals[m].ingredients).toEqual(changed.days[d].meals[m].ingredients)
 const moved=retime(input,changed,[1.025,.95,1.025])
 for(const day of plan.days)for(const meal of day.meals)expect(meal.instructions).toBe(RECIPES.find(r=>r.id===meal.id)?.instructions)
 const cases=[{input,plan},{input,plan:changed},{input,plan:locked},{input:moved.input,plan:moved.plan}].map(x=>JSON.parse(JSON.stringify(x)))
 const fixture=resolve(import.meta.dirname,'../../tests/fixtures/meal_recipe_mutations.json')
 if(process.env.NEXTLY_EXPORT_RECIPE_CONTRACT==='1')writeFileSync(fixture,JSON.stringify(cases)+'\n')
 // Validate deterministic output at the same version, not merely test fixture file shape.
 expect(JSON.parse(readFileSync(fixture,'utf-8'))).toEqual(cases)
})
