import { expect, test } from 'vitest'
import { createMealPlan, mealBalance, rebuildDay, replaceMeal, reshuffle, tagsOf, trainingFactors, type PlanInput, type MealPlan, type Slot } from './mealPrototype'
import { INGREDIENTS, RECIPES, packOf, toBuy } from './mealCatalog'

const nutrients = ['kcal', 'protein_g', 'fat_g', 'carbs_g'] as const
const profiles = [
  { calories: 1600, macros: { protein_g: 120, fat_g: 54, carbs_g: 164 } },
  { calories: 2000, macros: { protein_g: 135, fat_g: 62, carbs_g: 225 } },
  { calories: 2400, macros: { protein_g: 150, fat_g: 67, carbs_g: 299 } },
  { calories: 3000, macros: { protein_g: 180, fat_g: 90, carbs_g: 368 } },
  { calories: 3600, macros: { protein_g: 200, fat_g: 110, carbs_g: 452 } },
]
const diets = ['omnivore', 'vegetarian', 'vegan', 'pescatarian'] as const
const round = (n: number) => Math.round(n * 100) / 100
const median = (ns: number[]) => [...ns].sort((a,b)=>a-b)[Math.floor(ns.length/2)] ?? 0
const percentiles = (ns: number[]) => {const a=[...ns].sort((a,b)=>a-b);return [median(ns),a[Math.floor(ns.length*.95)],a.at(-1)].map(n=>round(n??0))}
const forbidden: Record<typeof diets[number],string[]> = {omnivore:[],vegetarian:['meat','fish','shellfish'],vegan:['meat','fish','shellfish','dairy','egg','honey'],pescatarian:['meat']}
const recipeById = new Map(RECIPES.map(r=>[r.id,r]))

// A fresh, documented fixture. Twenty profiles × six cycles, exactly 822 days
// (the earlier fixture was not checked in). Keep it unchanged in A/B comparisons.
const cases: { input:PlanInput; cycle:number; profile:number }[] = []
for(const [di,dietary] of diets.entries()) for(const [pi,profile] of profiles.entries()){
  const profileNo = di*5+pi
  for(const [cycle,days] of [1,3,7,7,14,profileNo<6?14:7].entries()){
    const mode = (['varied','daily','batch'] as const)[(cycle+pi)%3]
    const selectedMeals: readonly Slot[] = cycle===1?['breakfast','snack','lunch','dinner']:cycle===2&&pi%2===0?['breakfast','dinner']:['breakfast','lunch','dinner']
    const input:PlanInput = {...profile, days, dietary, selectedMeals, cookingMode:mode,
      allergies:pi%2?'арахис':'', disliked:pi%2?'гречка':'', liked:di===0?'курица':'',
      budget:cycle===0||profileNo>=10&&cycle===5?null:(cycle===1?2500:cycle===2?5000:6000),
      persons:cycle===3?3:cycle===4?2:1, children:cycle===3?1:0,
      sharedMeals:cycle===3?['lunch','dinner']:cycle===4?['dinner']:[],
      dayFactors:cycle>=2?trainingFactors(Array.from({length:days},(_,k)=>(k+pi)%7), [0,2,4]):undefined,
      kitchen:cycle===3?[]:undefined, quick:cycle===1, batchDays:cycle===4?7:2,
      shop:cycle===2?'auchan':cycle===4?'vkusvill':'magnit', proteinSnacks:pi===4,
    }
    cases.push({input,cycle,profile:profileNo})
  }
}

test('120-plan night audit — same frozen workload, nutrient tails, whole basket, variety and group integrity', () => {
  const s={plans:0,days:0,failures:0,errors:0,allergens:0,groupErrors:0,warningsMissing:0,overBudget:0,budgeted:0,wholeOverBudget:0,understatedBasket:0,overBudgetRub:0,nonRepeat:0,consecutive:0,consecutiveEligible:0,modified:0,kcal:0,protein_g:0,fat_g:0,carbs_g:0}
  const recipes=new Set<string>(), diversity:number[]=[], masses:number[]=[]
  const errors = Object.fromEntries(nutrients.map(k=>[k,[]])) as unknown as Record<typeof nutrients[number],number[]>
  const worst: {caseNumber:number; days: number; off:number; plan:MealPlan}[]=[]
  const calorieMisses: {caseNumber:number; day:number; diet:string; mode:string; budget:number|null; kcal:number; target:number; offsetPct:number; dishes:string[]}[]=[]
  const priorByProfile = new Map<number,MealPlan>()
  for(const [caseNumber,{input,cycle,profile}] of cases.entries()){
    let plan:MealPlan
    try {
      plan=createMealPlan(input,priorByProfile.get(profile)?.days.flatMap(day=>day.meals.map(m=>m.id)))
      if(cycle===3&&profile%5===0){
        const original=plan, slot=plan.days[0].meals[0].meal
        plan=reshuffle(input,plan,new Set([`0:${slot}`]))
        if(plan.days[0].meals[0].id!==original.days[0].meals[0].id)s.errors++
        s.modified++
      }
      if(cycle===4&&profile%5===1){plan=replaceMeal(input,plan,1,1);s.modified++}
      if(cycle===5&&profile%5===2){plan=rebuildDay(input,plan,1);s.modified++}
    } catch (e) { console.log('failed case',caseNumber,String(e));s.failures++;continue }
    priorByProfile.set(profile,plan)
    s.plans++;if(input.budget!=null)s.budgeted++
    const expectedWeights=new Map<string,number>(), exclusions=new Set([...tagsOf(input.allergies),...tagsOf(input.disliked),...forbidden[input.dietary!]])
    let previous=new Map<string,string>(), within=new Set<string>(), uniqueEligible=0
    const groupRecipe = new Map<string,string>()
    const balance=mealBalance(input,plan)
    for(const [i,d] of plan.days.entries()){
      s.days++
      if(Math.abs(balance[i].off.kcal)>.10) calorieMisses.push({caseNumber,day:i+1,diet:input.dietary!,mode:input.cookingMode!,budget:plan.budgetRub,kcal:d.totals.kcal,target:round(balance[i].target.kcal),offsetPct:round(balance[i].off.kcal*100),dishes:d.meals.map(m=>m.id)})
      for(const k of nutrients){const off=Math.abs(balance[i].off[k]);errors[k].push(off);if(off>(k==='kcal'?.1:.25))s[k]++
        if(d.totals[k]!==d.meals.reduce((sum,m)=>sum+m.nutrition[k],0))s.errors++}
      for(const m of d.meals){
        if(!m.repeat){s.nonRepeat++;uniqueEligible++;within.add(m.id);recipes.add(m.id);if(previous.has(m.meal)){s.consecutiveEligible++;if(previous.get(m.meal)===m.id)s.consecutive++}}
        const r=recipeById.get(m.id)
        if(!r||(input.kitchen&&!r.needs.every(group=>group.some(a=>input.kitchen!.includes(a))))||(input.quick&&(m.minutes??Infinity)>30))s.errors++
        if(m.ingredients.some(x=>[x.productId,...INGREDIENTS[x.productId].tags].some(t=>exclusions.has(t))))s.allergens++
        const mass=m.ingredients.reduce((n,x)=>n+x.grams,0);masses.push(mass)
        if(mass>1000||(m.meal==='snack'&&mass>650))s.errors++
        for(const k of nutrients)if(m.nutrition[k]!==Math.round(m.ingredients.reduce((sum,x)=>sum+INGREDIENTS[x.productId][k]*x.grams/100,0)))s.errors++
        for(const x of m.ingredients){const [id,g]=toBuy(x.productId,x.grams*m.portions);expectedWeights.set(id,(expectedWeights.get(id)??0)+g)}
        const group=input.cookingMode==='batch'&&(m.meal==='lunch'||m.meal==='dinner')?`${m.meal}:${Math.floor(i/(input.batchDays??2))}`:input.cookingMode==='daily'&&m.meal==='dinner'?`pair:${i}`:input.cookingMode==='daily'&&m.meal==='lunch'&&i>0?`pair:${i-1}`:null
        if(group&&input.selectedMeals?.includes('lunch')&&input.selectedMeals?.includes('dinner')){if(groupRecipe.has(group)&&groupRecipe.get(group)!==m.id)s.groupErrors++;groupRecipe.set(group,m.id)}
      }
      previous=new Map(d.meals.map(m=>[m.meal,m.id]))
    }
    diversity.push(within.size/Math.max(1,uniqueEligible))
    let wholeCost=0
    for(const item of plan.shopping){const g=expectedWeights.get(item.productId);if(g===undefined||item.grams!==(plan.costBasis==='whole-pack'?Math.ceil(g-1e-9):Math.round(g))||item.packs!==Math.ceil(item.grams/item.packGrams))s.errors++;expectedWeights.delete(item.productId);const [pack,price]=packOf(item.productId,input.shop);wholeCost+=Math.ceil(item.grams/pack)*price}
    if(expectedWeights.size)s.errors++
    if(plan.basketCostRub!==null&&plan.budgetRub!==null){if(plan.basketCostRub>plan.budgetRub){s.overBudget++;s.overBudgetRub+=plan.basketCostRub-plan.budgetRub;if(!plan.warnings.some(w=>w.includes('превышает бюджет')))s.warningsMissing++}if(round(wholeCost)>plan.budgetRub)s.wholeOverBudget++}
    if(plan.basketCostRub!==null&&round(wholeCost)>plan.basketCostRub+.01)s.understatedBasket++
    const off=balance.reduce((sum,b)=>sum+nutrients.reduce((t,k)=>t+Math.abs(b.off[k]),0),0)/balance.length
    worst.push({caseNumber,days:plan.days.length,off,plan})
  }
  console.log(JSON.stringify({nightMealQuality:s, calorieMisses, distinctRecipes:recipes.size, medianDiversity:round(median(diversity)), massMedianP95Max:percentiles(masses), deviationMedianP95Max:Object.fromEntries(nutrients.map(k=>[k,percentiles(errors[k].map(n=>n*100))])),worst:worst.sort((a,b)=>b.off-a.off).slice(0,5).map(({caseNumber,days,off,plan})=>({caseNumber, days, off:round(off), basket:plan.basketCostRub,budget:plan.budgetRub,totals:plan.days.map(d=>d.totals)}))}))
  expect(s.failures).toBe(0)
  expect(s.plans).toBe(120)
  expect(s.days).toBe(822)
  expect(s.errors+s.allergens+s.groupErrors+s.warningsMissing).toBe(0)
  expect(s.understatedBasket).toBe(0)
  expect(s.wholeOverBudget).toBeLessThan(59)
  expect(s.protein_g).toBeLessThan(79)
  expect(s.kcal).toBeLessThanOrEqual(2)
  expect(s.protein_g+s.fat_g+s.carbs_g).toBeLessThan(93)
  expect(s.consecutive/s.consecutiveEligible).toBeLessThan(137/1928)
},300000)
