/// <reference types="node" />
import { writeFileSync } from 'node:fs'
import { expect,test } from 'vitest'
import { createMealPlan, type PlanInput, type MealPlan, type Slot } from './mealPrototype'
import { INGREDIENTS, packOf, toBuy, RECIPES } from './mealCatalog'

// Fixed independent workload: 4 diets × 5 calorie/macro needs × 3 horizons × 3 chains.
// Some profiles have allergies, excluded foods, children, partial-day menus,
// minimal kitchen appliances, and very tight budgets. No real user data.
const diets=['omnivore','pescatarian','vegetarian','vegan'] as const
const profiles=[
 {calories:1450,macros:{protein_g:90,fat_g:50,carbs_g:160}},
 {calories:1900,macros:{protein_g:120,fat_g:60,carbs_g:220}},
 {calories:2600,macros:{protein_g:145,fat_g:80,carbs_g:325}},
 {calories:3350,macros:{protein_g:185,fat_g:95,carbs_g:439}},
 {calories:4200,macros:{protein_g:210,fat_g:125,carbs_g:559}},
]
const shops=['magnit','auchan','vkusvill'] as const
const forbidden:Record<typeof diets[number],string[]>={
 omnivore:[],pescatarian:['meat','animalCollagen'],vegetarian:['meat','fish','shellfish','animalCollagen'],vegan:['meat','fish','shellfish','dairy','egg','honey','animalCollagen']
}
const nutrients=['kcal','protein_g','fat_g','carbs_g'] as const
const modes=['varied','daily','batch'] as const
const recipeMap=new Map(RECIPES.map(r=>[r.id,r]))
const cents=(n:number)=>Math.round(n*100)/100
const p95=(xs:number[])=>xs.length?[...xs].sort((a,b)=>a-b)[Math.floor(xs.length*.95)]:0
function desired(input: PlanInput) {
 const chosen=input.selectedMeals??['breakfast','lunch','dinner']
 const snack=chosen.includes('snack')||Boolean(input.proteinSnacks)||(['breakfast','lunch','dinner'].every(s=>chosen.includes(s as Slot))&&input.calories>=2400)
 const share=snack?(input.calories>=3000?.22:input.calories>=2600?.17:.12):0
 const fractions:Record<Slot,number>={breakfast:.30*(1-share),lunch:.38*(1-share),dinner:.32*(1-share),snack:share}
 const expected=snack?[...new Set([...chosen,'snack' as const])]:chosen
 return {expected,share:expected.reduce((n,s)=>n+fractions[s],0)}
}
test('independent 180-case actual meal planner matrix and emitted snapshots',()=>{
 const summary={plans:0,days:0,meals:0,failed:0,shoppingMismatch:0,portionMismatch:0,nutritionMismatch:0,allergen:0,dietMismatch:0,unexpectedSlots:0,groupMismatch:0,budgeted:0,overBudget:0,budgetWarningMissing:0,kcal10:0,protein25:0,fat25:0,carbs25:0}
 const deviation:Record<typeof nutrients[number],number[]>={kcal:[],protein_g:[],fat_g:[],carbs_g:[]}
 const samples:{input:PlanInput;plan:MealPlan}[]=[]
 const recipes=new Set<string>()
 const errors:string[]=[]
 let caseNo=0
 for(const [di,dietary] of diets.entries())for(const [pi,profile] of profiles.entries())for(const days of [1,3,7])for(const [si,shop] of shops.entries()){
  caseNo++
  const idx=di+pi+si
  const selectedMeals:Slot[]=pi>=3&&si===0?['dinner']:pi>=2&&si===1?['breakfast','dinner']:['breakfast','lunch','dinner']
  const input:PlanInput={...profile,days,dietary,shop,selectedMeals,allergies:idx%4===0?'арахис':idx%4===1?'глютен':'',liked:idx%2===0?'рис':'',disliked:idx%3===0?'гречка':'',
   cookingMode:modes[(pi+si+days)%3],batchDays:days===7&&idx%2===0?7:2,budget:idx%3===0?2500:idx%3===1?8000:null,
   persons:idx%3===0?4:1,children:idx%3===0?2:0,sharedMeals:idx%3===0?['dinner']:[],quick:idx%3===1,kitchen:idx%4===2?[]:undefined}
  let plan:MealPlan
  try {plan=createMealPlan(input)}catch(e){summary.failed++;errors.push(`${caseNo}: ${String(e)}`);continue}
  samples.push({input,plan});summary.plans++;if(input.budget!==null)summary.budgeted++
  const {expected,share}=desired(input),weights=new Map<string,number>(),groups=new Map<string,string>()
  const targets={kcal:input.calories,...input.macros!}
  for(const [i,d] of plan.days.entries()){
    summary.days++
    if(d.meals.length!==expected.length||expected.some(slot=>!d.meals.some(m=>m.meal===slot)))summary.unexpectedSlots++
    for(const k of nutrients){
      const err=Math.abs(d.totals[k]-targets[k]*share)/(targets[k]*share)
      deviation[k].push(err)
      if(err>(k==='kcal'?.10:.25))summary[k==='kcal'?'kcal10':k==='protein_g'?'protein25':k==='fat_g'?'fat25':'carbs25']++
      if(d.totals[k]!==d.meals.reduce((n,m)=>n+m.nutrition[k],0))summary.nutritionMismatch++
    }
    for(const m of d.meals){
      summary.meals++;recipes.add(m.id)
      const r=recipeMap.get(m.id)
      if(!r||(input.quick&&(m.minutes??Infinity)>30)||(input.kitchen&&!r.needs.every(g=>g.some(a=>input.kitchen!.includes(a)))))summary.groupMismatch++
      const expectedPortions=input.sharedMeals?.includes(m.meal)?(input.persons!-input.children!+.6*input.children!):1
      if(Math.abs(m.portions-expectedPortions)>1e-8)summary.portionMismatch++
      const excluded=[...(input.allergies==='арахис'?['nuts']:input.allergies==='глютен'?['gluten']:[]),...(input.disliked?['buckwheat']:[])]
      if(m.ingredients.some(x=>INGREDIENTS[x.productId].tags.some(t=>excluded.includes(t))))summary.allergen++
      if(m.ingredients.some(x=>INGREDIENTS[x.productId].tags.some(t=>forbidden[dietary].includes(t))))summary.dietMismatch++
      for(const k of nutrients)if(m.nutrition[k]!==Math.round(m.ingredients.reduce((n,x)=>n+INGREDIENTS[x.productId][k]*x.grams/100,0)))summary.nutritionMismatch++
      for(const x of m.ingredients){const [id,g]=toBuy(x.productId,x.grams*m.portions);weights.set(id,(weights.get(id)??0)+g)}
      const group=input.cookingMode==='batch'&&['lunch','dinner'].includes(m.meal)?`${m.meal}:${Math.floor(i/(input.batchDays??2))}`:input.cookingMode==='daily'&&selectedMeals.includes('lunch')&&selectedMeals.includes('dinner')&&(m.meal==='dinner'||m.meal==='lunch'&&i>0)?`pair:${m.meal==='dinner'?i:i-1}`:null
      if(group&&groups.has(group)&&groups.get(group)!==m.id)summary.groupMismatch++
      if(group)groups.set(group,m.id)
    }
  }
  let basket=0
  for(const item of plan.shopping){
    const grams=Math.ceil((weights.get(item.productId)??0)-1e-9),[pack,price]=packOf(item.productId,shop)
    const packs=Math.ceil(grams/pack)
    if(!weights.has(item.productId)||item.grams!==grams||item.packGrams!==pack||item.packs!==packs||item.costRub!==cents(packs*price))summary.shoppingMismatch++
    basket+=packs*price;weights.delete(item.productId)
  }
  if(weights.size||plan.basketCostRub!==cents(basket))summary.shoppingMismatch++
  if(plan.basketCostRub!==null&&plan.budgetRub!==null&&plan.basketCostRub>plan.budgetRub){summary.overBudget++;if(!plan.warnings.some(w=>w.includes('превышает бюджет')))summary.budgetWarningMissing++}
 }
 const metrics={...summary,distinctRecipes:recipes.size,p95:Object.fromEntries(nutrients.map(k=>[k,Math.round(p95(deviation[k])*10000)/100])),errors}
 const path=process.env.NEXTLY_NUTRITION_MATRIX_OUTPUT
 if(path)writeFileSync(path,JSON.stringify({metrics,samples}))
 // Capture observed metrics on baseline too. Baseline had a known slot error.
 if(process.env.NEXTLY_NUTRITION_BASELINE)return
 expect(summary.plans).toBe(180)
 expect(summary.failed+summary.shoppingMismatch+summary.portionMismatch+summary.nutritionMismatch+summary.allergen+summary.dietMismatch+summary.unexpectedSlots+summary.groupMismatch+summary.budgetWarningMissing).toBe(0)
},300000)
