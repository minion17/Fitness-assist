import { describe, expect, it } from 'vitest'
import { createMealPlan, mealBalance, trainingFactors, type PlanInput } from './mealPrototype'
import { INGREDIENTS, toBuy } from './mealCatalog'

const diets = ['omnivore', 'vegetarian', 'vegan', 'pescatarian'] as const
const profiles = [
  { calories: 1600, macros: { protein_g: 120, fat_g: 54, carbs_g: 164 } },
  { calories: 2000, macros: { protein_g: 135, fat_g: 62, carbs_g: 225 } },
  { calories: 2400, macros: { protein_g: 150, fat_g: 67, carbs_g: 299 } },
  { calories: 3000, macros: { protein_g: 180, fat_g: 90, carbs_g: 368 } },
  { calories: 3600, macros: { protein_g: 200, fat_g: 110, carbs_g: 452 } },
]
const modes = ['daily', 'batch', 'varied'] as const
const nutrients = ['kcal', 'protein_g', 'fat_g', 'carbs_g'] as const

describe('deterministic meal balance stress audit', () => {
  it('audits all 120 combinations for target, budget and reconstruction invariants', () => {
    const summary = { plans: 0, days: 0, kcal: 0, protein_g: 0, fat_g: 0, carbs_g: 0, budgeted: 0, budgetExceeded: 0, warningsMissing: 0, errors: 0, nonRepeat: 0, consecutive: 0, consecutiveEligible: 0 }
    for (const dietary of diets) for (const [i, profile] of profiles.entries()) for (const cookingMode of modes) for (const budget of [null, 4000]) {
      const days = [3, 7, 14][i % 3]
      const input: PlanInput = { ...profile, days, dietary, cookingMode, budget, allergies: i % 2 ? 'арахис' : '', disliked: i % 2 ? 'гречка' : '', liked: '', persons: (cookingMode === 'varied' ? 1 : 2), sharedMeals: ['dinner'], dayFactors: trainingFactors(Array.from({ length: days }, (_, k) => k % 7), [0,2,4]) }
      const plan = createMealPlan(input)
      summary.plans++; if (budget !== null) summary.budgeted++
      if (plan.basketCostRub != null && plan.budgetRub != null && plan.basketCostRub > plan.budgetRub) { summary.budgetExceeded++; if (!plan.warnings.some(w => w.includes('превышает бюджет'))) summary.warningsMissing++ }
      const groups = dietary === 'omnivore' ? [] : dietary === 'pescatarian' ? ['meat'] : dietary === 'vegetarian' ? ['meat','fish','shellfish'] : ['meat','fish','shellfish','dairy','egg','honey']
      const weights = new Map<string, number>(), balances=mealBalance(input,plan)
      let previous = new Map<string,string>()
      for (const [index,d] of plan.days.entries()) {
        summary.days++
        for (const k of nutrients) {
          const want = balances[index].target[k]
          if (Math.abs(d.totals[k] - want) / want > (k === 'kcal' ? .10 : .25)) summary[k]++
          if (d.totals[k] !== d.meals.reduce((sum,m)=>sum+m.nutrition[k],0)) summary.errors++
        }
        for(const m of d.meals) {
          if (!m.repeat) {
            summary.nonRepeat++
            if (previous.has(m.meal)) { summary.consecutiveEligible++; if(previous.get(m.meal)===m.id) summary.consecutive++ }
          }
          if(m.tags.some(t=>groups.includes(t) || (i%2===1 && ['buckwheat','nuts'].includes(t)))) summary.errors++
          if(m.ingredients.reduce((n,x)=>n+x.grams,0)>1000 || (m.meal==='snack' && m.ingredients.reduce((n,x)=>n+x.grams,0)>650)) summary.errors++
          for(const k of nutrients) {
            if(m.nutrition[k] !== Math.round(m.ingredients.reduce((sum,x)=>sum+INGREDIENTS[x.productId][k]*x.grams/100,0))) summary.errors++
          }
          for(const x of m.ingredients) { const [id,g]=toBuy(x.productId,x.grams*m.portions); weights.set(id,(weights.get(id)??0)+g) }
        }
        previous = new Map(d.meals.map(m => [m.meal,m.id]))
      }
      if(plan.shopping.some(x=>x.grams!==Math.ceil((weights.get(x.productId)??0)-1e-9)||x.packs!==Math.ceil(x.grams/x.packGrams))) summary.errors++
    }
    console.log(JSON.stringify({mealBalanceAudit:summary}))
    expect(summary.plans).toBe(120)
    expect(summary.errors).toBe(0)
    expect(summary.warningsMissing).toBe(0)
    // Historical 5c53177: 41/60/101/69 misses, 36 over budget with pantry
    // prorated. Actual base c0bf746: 1/50/9/11 misses and 56 of 60 whole-pack
    // baskets over budget; compare on matching whole-package semantics.
    expect(summary.kcal).toBeLessThan(41)
    expect(summary.protein_g + summary.fat_g + summary.carbs_g).toBeLessThan(230)
    expect(summary.budgetExceeded).toBeLessThan(56)
    expect(summary.consecutive / summary.consecutiveEligible).toBeLessThan(.15)
  },120000)
})
