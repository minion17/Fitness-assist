import {test, expect} from 'vitest'
import {writeFileSync} from 'node:fs'
import {createMealPlan as improved,mealBalance,type PlanInput} from './mealPrototype'
import {foodCoverage} from './mealFoodQuality'
const diets=['omnivore','vegetarian','vegan','pescatarian'] as const
const variants=[
 {calories:1800,macros:{protein_g:100,fat_g:60,carbs_g:215}},
 {calories:2400,macros:{protein_g:150,fat_g:80,carbs_g:270}},
 {calories:3000,macros:{protein_g:180,fat_g:90,carbs_g:368}},
]
test('comparison on identical synthetic profiles',()=>{
 const results=[]
 for(const dietary of diets)for(const profile of variants)for(const budget of [null,4000]){
   const input:PlanInput={...profile,days:3,dietary,budget,cookingMode:'varied',allergies:'',liked:'',disliked:''}
   const a=improved(input),b=improved({...input,foodQuality:'produce_v1'})
   const summarize=(p:typeof b, balance:ReturnType<typeof mealBalance>)=>({produce:foodCoverage(p).averageGrams,days400:foodCoverage(p).daysAt400,energy:balance.filter(x=>Math.abs(x.off.kcal)>.1).length,macro:balance.filter(x=>['protein_g','fat_g','carbs_g'].some(k=>Math.abs(x.off[k as 'protein_g'])>.25)).length,protein:Math.round(p.days.reduce((s,d)=>s+d.totals.protein_g,0)/p.days.length),cost:p.basketCostRub,quality:p.quality?.status})
   results.push({dietary,calories:profile.calories,budget,baseline:summarize(a,mealBalance(input,a)),improved:summarize(b,mealBalance(input,b))})
 }
 if(process.env.NEXTLY_EXPORT_PERSONAL_MATRIX==='1')writeFileSync('../nutrition-matrix-v2.json',JSON.stringify(results,null,2))
 expect(results.reduce((n,x)=>n+(x.improved.days400??0),0)).toBeGreaterThan(results.reduce((n,x)=>n+(x.baseline.days400??0),0))
 expect(results.every(x=>x.improved.energy<=x.baseline.energy&&x.improved.macro<=x.baseline.macro)).toBe(true)
 expect(results.every(x=>x.improved.cost!<=Math.max(x.baseline.cost!,x.budget===null?0:x.budget*3/7)+.01)).toBe(true)
 expect(results).toHaveLength(24)
},120000)

test('24 difficult profiles: fasting/vegan foods, allergies, two/four slots, schedule and tight budget',()=>{
 const rows=[]
 const cases:Partial<PlanInput>[]=[
   {days:3,calories:1800,macros:{protein_g:100,fat_g:60,carbs_g:215},selectedMeals:['breakfast','dinner'],allergies:'глютен',disliked:'гречка',dayCarbShifts:[30,-15,-15],cookingMode:'varied',quick:true,kitchen:[]},
   {days:3,calories:2600,macros:{protein_g:145,fat_g:80,carbs_g:325},selectedMeals:['breakfast','lunch','dinner'],allergies:'молочное',disliked:'соя',dayCarbShifts:[20,-10,-10],cookingMode:'batch',batchDays:2},
   {days:7,calories:3000,macros:{protein_g:180,fat_g:90,carbs_g:368},selectedMeals:['breakfast','lunch','snack','dinner'],allergies:'арахис рыба',disliked:'рис',dayCarbShifts:[50,-37,50,-38,50,-37,-38],cookingMode:'daily',quick:true,kitchen:[]},
 ]
 const forbidden=(input:PlanInput)=>new Set([
   ...(input.dietary==='vegan'?['meat','fish','shellfish','dairy','egg','honey','animalCollagen','gelatin']:input.dietary==='vegetarian'?['meat','fish','shellfish','animalCollagen','gelatin']:input.dietary==='pescatarian'?['meat','animalCollagen','gelatin']:[]),
   'labelCheck', ...(input.allergies.includes('глютен')?['gluten','buckwheat']:input.allergies.includes('молочное')?['dairy','soy']:['nuts','fish','rice'])
 ])
 for(const dietary of diets)for(const [scenario,profile] of cases.entries())for(const budget of [null,3600]){
   const input:PlanInput={days:3,calories:1800,allergies:'',liked:'',disliked:'',snackPolicy:'selected_only',...profile,dietary,budget}
   const a=improved(input),b=improved({...input,foodQuality:'produce_v1'})
   const old=mealBalance(input,a),now=mealBalance(input,b)
   const quality=foodCoverage(b)
   const excluded=forbidden(input)
   for(const day of b.days){
      expect(new Set(day.meals.map(m=>m.meal))).toEqual(new Set(input.selectedMeals))
      for(const m of day.meals)expect(m.tags.some(t=>excluded.has(t))).toBe(false)
   }
   for(const [i,day] of now.entries())for(const k of ['kcal','protein_g','fat_g','carbs_g'] as const){
     const limit=k==='kcal'?.10:.25
     expect(Math.abs(day.off[k])<=limit+1e-8||Math.abs(day.off[k])<=Math.abs(old[i].off[k])+1e-8).toBe(true)
   }
   expect(b.basketCostRub!).toBeLessThanOrEqual(Math.max(a.basketCostRub!,a.budgetRub??a.basketCostRub!)+.01)
   if(!quality.completeDay)expect(quality.daysAt400).toBeNull()
   const summarize=(p:typeof a,items:typeof old)=>({grams:foodCoverage(p).averageGrams,days400:foodCoverage(p).daysAt400,energyDays:p.quality!.energyDays,macroDays:p.quality!.macroDays,protein:Math.round(p.days.reduce((n,d)=>n+d.totals.protein_g,0)/p.days.length),cost:p.basketCostRub,days:items.length})
   rows.push({dietary,scenario,budget,before:summarize(a,old),after:summarize(b,now),total:quality.byDay.length})
 }
 if(process.env.NEXTLY_EXPORT_PERSONAL_MATRIX==='1')writeFileSync('../nutrition-matrix-v2-strict.json',JSON.stringify(rows,null,2))
 expect(rows).toHaveLength(24)
},180000)
