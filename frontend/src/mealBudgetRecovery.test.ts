import {expect,it} from 'vitest'
import {createMealPlan,type PlanInput} from './mealPrototype'

const family:PlanInput={calories:2600,macros:{protein_g:145,fat_g:80,carbs_g:325},days:7,dietary:'omnivore',shop:'auchan',selectedMeals:['breakfast','dinner'],allergies:'',liked:'',disliked:'гречка',cookingMode:'daily',batchDays:2,budget:2500,persons:4,children:2,sharedMeals:['dinner'],quick:false}
const oneDay:PlanInput={calories:1900,macros:{protein_g:120,fat_g:60,carbs_g:220},days:1,dietary:'omnivore',shop:'magnit',selectedMeals:['breakfast','lunch','dinner'],allergies:'глютен',liked:'',disliked:'',cookingMode:'batch',batchDays:2,budget:8000,persons:1,quick:true}

it('fits a near-budget family plan without introducing new nutrition tails',()=>{
 const plan=createMealPlan(family)
 expect(plan.basketCostRub).toBeLessThanOrEqual(2500)
 expect(plan.quality).toMatchObject({energyDays:0,macroDays:0,averageMacroMisses:0,budget:'estimated_within'})
})
it('recovers a one-day allergen-constrained budget by picking a cheaper nutritionally valid whole basket',()=>{
 const plan=createMealPlan(oneDay)
 expect(plan.basketCostRub).toBeLessThanOrEqual(plan.budgetRub!)
 expect(plan.quality).toMatchObject({energyDays:0,macroDays:0,averageMacroMisses:0,budget:'estimated_within'})
})
