import {expect, test} from 'vitest'
import {createMealPlan, reshuffle, tagsOf, type PlanInput} from './mealPrototype'
import {foodCoverage} from './mealFoodQuality'
import {INGREDIENTS,RECIPES} from './mealCatalog'

const main=['breakfast','lunch','dinner'] as const
const base:PlanInput={days:7,calories:2200,allergies:'',liked:'',disliked:'',foodQuality:'produce_v1',snackPolicy:'selected_only',selectedMeals:main,cookingMode:'varied'}
const loss:PlanInput={...base,calories:1800,macros:{protein_g:110,fat_g:60,carbs_g:205},budget:4500,allergies:'молочное глютен'}
const priorIds=['egg-buckwheat-tomato','lentil-egg','lentil-tofu','eggs-potato','mung-tofu','white-bean-soup','eggs-avocado-potato','zucchini-omelette','pork-zharkoe','pumpkin-chickpea-soup','buckwheat-mushrooms-onion','pork-medallions-buckwheat','egg-broccoli','tofu-buckwheat','turkey-meatball-soup']
// The exact 21 ID previous plan (duplicates carry useful history to the stable salt).
const prior= [priorIds[0],priorIds[1],priorIds[2],priorIds[3],priorIds[4],priorIds[5],priorIds[0],priorIds[1],priorIds[2],priorIds[6],priorIds[4],priorIds[5],priorIds[7],priorIds[8],priorIds[9],priorIds[10],priorIds[11],priorIds[12],priorIds[7],priorIds[13],priorIds[14]]
test('next weekly plan uses more new recipes without losing the known budget, energy, macro and allergy constraints',()=>{
 const next=createMealPlan(loss,prior)
 const meals=next.days.flatMap(d=>d.meals)
 expect(meals.filter(m=>prior.includes(m.id)).length).toBeLessThan(14)
 expect(next.basketCostRub).toBeLessThanOrEqual(4500)
 expect(next.quality).toMatchObject({energyDays:0,macroDays:0,averageMacroMisses:0,budget:'estimated_within'})
 const banned=new Set([...tagsOf(loss.allergies),'labelCheck'])
 expect(meals.every(m=>m.ingredients.every(i=>![i.productId,...INGREDIENTS[i.productId].tags].some(t=>banned.has(t))))).toBe(true)
 expect(next.days.every(d=>d.meals.length===3)).toBe(true)
 expect(foodCoverage(next).daysAt400).toBeGreaterThanOrEqual(4)
})

test('renewal keeps exact batch groups and locks when more novelty is infeasible',()=>{
 const inp={...base,cookingMode:'batch' as const,batchDays:7 as const,dietary:'vegan' as const,allergies:'молочное глютен',quick:true}
 const p=createMealPlan(inp),next=reshuffle(inp,p,new Set(['0:lunch']))
 expect(next.days.every((d,i)=>d.meals.find(m=>m.meal==='lunch')?.id===p.days[i].meals.find(m=>m.meal==='lunch')?.id)).toBe(true)
 expect(next.days[0].meals.find(m=>m.meal==='lunch')?.ingredients).toEqual(p.days[0].meals.find(m=>m.meal==='lunch')?.ingredients)
 expect(next.days.every(d=>d.meals.length===3)).toBe(true)
 const forbidden=new Set([...tagsOf(inp.allergies),'labelCheck','meat','fish','shellfish','egg','honey','animalCollagen','gelatin'])
 expect(next.days.flatMap(d=>d.meals).every(m=>m.ingredients.every(i=>![i.productId,...INGREDIENTS[i.productId].tags].some(t=>forbidden.has(t))))).toBe(true)
})

test('when no compatible recipe exists, renewal fails visibly instead of relaxing allergies',()=>{
 const inp={...base,allergies:'гипотетическийаллерген'}
 expect(()=>createMealPlan(inp,['anything'])).toThrow('Не удалось распознать ограничение')
 const impossible={...base,dislikedRecipeIds:RECIPES.map(r=>r.id)}
 expect(()=>createMealPlan(impossible,['anything'])).toThrow('Не хватает блюд')
})
