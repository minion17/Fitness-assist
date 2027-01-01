// Copied into frontend/src temporarily by scripts/audit_menu_variety.sh.
// Exact prior planner is checked out from 62467d3, not a reconstruction.
import {expect,test} from 'vitest'
import {writeFileSync} from 'node:fs'
import {createMealPlan as oldPlan} from './_mealVarietyBaseline'
import {createMealPlan,mealBalance,renewalVariety,tagsOf,type PlanInput,type MealPlan,type Dietary} from './mealPrototype'
import {INGREDIENTS,RECIPES,packOf,toBuy} from './mealCatalog'
import {foodCoverage,produceGap} from './mealFoodQuality'
import {renewRestrictions} from './mealRenewRestrictions'

const main=['breakfast','lunch','dinner'] as const
const base:PlanInput={days:7,calories:2200,allergies:'',liked:'',disliked:'',dietary:'omnivore',foodQuality:'produce_v1',snackPolicy:'selected_only',selectedMeals:main,cookingMode:'varied'}
const cases:{id:string;input:Partial<PlanInput>;profile?:{allergies:string[]};latest?:Parameters<typeof renewRestrictions>[1]}[]=[
 {id:'normal',input:{}},
 {id:'loss-dairy-gluten',input:{calories:1800,macros:{protein_g:110,fat_g:60,carbs_g:205},budget:4500,allergies:'молочное глютен'}},
 {id:'gain-4-batch',input:{calories:3000,macros:{protein_g:165,fat_g:90,carbs_g:383},selectedMeals:[...main,'snack'],cookingMode:'batch',batchDays:2,budget:8500,allergies:'орехи'},latest:{disliked:'рыба'}},
 {id:'vegan-budget-quick',input:{calories:2400,dietary:'vegan',budget:6000,shop:'magnit',quick:true,disliked:'рис'}},
 {id:'vegetarian-daily-4',input:{calories:2000,dietary:'vegetarian',cookingMode:'daily',selectedMeals:[...main,'snack']},latest:{dietary_type:'vegan'}},
 {id:'pescatarian-week-batch',input:{calories:2200,dietary:'pescatarian',cookingMode:'batch',batchDays:7,allergies:'арахис'}},
 {id:'two-limited-kitchen',input:{calories:1800,selectedMeals:['lunch','dinner'],kitchen:[],quick:true,budget:3500},latest:{disliked:'макароны'}},
 {id:'training-rest',input:{calories:2500,macros:{protein_g:155,fat_g:80,carbs_g:290},dayCarbShifts:[40,-30,40,-30,40,-30,-30],budget:6500,liked:'творог'},profile:{allergies:['dairy']},latest:{disliked:'яйца'}},
]
const dietTags:Record<Dietary,string[]>={omnivore:[],pescatarian:['meat','animalCollagen','gelatin'],vegetarian:['meat','fish','shellfish','animalCollagen','gelatin'],vegan:['meat','fish','shellfish','dairy','egg','honey','animalCollagen','gelatin']}
const keys=['kcal','protein_g','fat_g','carbs_g'] as const
const mak=(p:MealPlan)=>p.days.flatMap(d=>d.meals.map(m=>m.id))
const recipes=new Map(RECIPES.map(r=>[r.id,r]))
function evaluate(input:PlanInput,plan:MealPlan,prior:readonly string[],elapsed:number){
 const balance=mealBalance(input,plan)
 const coverage=foodCoverage(plan)
 const forbidden=new Set([...tagsOf(input.allergies),...tagsOf(input.disliked),...dietTags[input.dietary!],...(input.allergies?['labelCheck']:[])])
 const groups=new Map<string,string>()
 const expectedWeights=new Map<string,number>()
 let violations=0,groupErrors=0,slotsErrors=0,recipeErrors=0,nutrientErrors=0,shoppingErrors=0
 for(const [di,day] of plan.days.entries()){
  if(day.meals.length!==input.selectedMeals?.length||day.meals.some(m=>!input.selectedMeals?.includes(m.meal)))slotsErrors++
  for(const meal of day.meals){
   const rec=recipes.get(meal.id)
   if(!rec||(input.quick&&(meal.minutes??Infinity)>30)||(input.kitchen&&!rec.needs.every(group=>group.some(a=>input.kitchen!.includes(a))))||input.dislikedRecipeIds?.includes(meal.id))recipeErrors++
   if(meal.ingredients.some(i=>forbidden.has(i.productId)||INGREDIENTS[i.productId].tags.some(t=>forbidden.has(t))))violations++
   for(const ingredient of meal.ingredients){const [id,g]=toBuy(ingredient.productId,ingredient.grams*meal.portions);expectedWeights.set(id,(expectedWeights.get(id)??0)+g)}
   for(const k of keys)if(meal.nutrition[k]!==Math.round(meal.ingredients.reduce((n,i)=>n+INGREDIENTS[i.productId][k]*i.grams/100,0)))nutrientErrors++
   const group=input.cookingMode==='batch'&&(meal.meal==='lunch'||meal.meal==='dinner')?`${meal.meal}:${Math.floor(di/(input.batchDays??2))}`:input.cookingMode==='daily'&&meal.meal==='dinner'?`pair:${di}`:input.cookingMode==='daily'&&meal.meal==='lunch'&&di>0?`pair:${di-1}`:null
   if(group){if(groups.has(group)&&groups.get(group)!==meal.id)groupErrors++;groups.set(group,meal.id)}
  }
  for(const k of keys)if(day.totals[k]!==day.meals.reduce((n,m)=>n+m.nutrition[k],0))nutrientErrors++
 }
 let wholeCost=0
 for(const item of plan.shopping){
  const g=expectedWeights.get(item.productId);if(g===undefined||item.grams!==Math.ceil(g-1e-9)||item.packs!==Math.ceil(item.grams/item.packGrams))shoppingErrors++
  expectedWeights.delete(item.productId);const [pack,price]=packOf(item.productId,input.shop);wholeCost+=Math.ceil(item.grams/pack)*price
 }
 if(expectedWeights.size||plan.basketCostRub===null||Math.abs(wholeCost-plan.basketCostRub)>.02)shoppingErrors++
 const v=renewalVariety(plan,prior)
 const cookMinutes=plan.days.flatMap(d=>d.meals).reduce((n,m)=>n+(m.repeat?0:m.minutes??0),0)
 const avgAbs=Object.fromEntries(keys.map(k=>[k,balance.reduce((n,d)=>n+Math.abs(d.off[k]),0)/balance.length]))
 return {...v,days:plan.days.length,violations,groupErrors,slotsErrors,recipeErrors,nutrientErrors,shoppingErrors,cost:plan.basketCostRub,budget:plan.budgetRub,budgetExcess:Math.max(0,(plan.basketCostRub??0)-(plan.budgetRub??Infinity)),energyMiss:balance.filter(d=>Math.abs(d.off.kcal)>.10).length,macroMiss:balance.filter(d=>keys.slice(1).some(k=>Math.abs(d.off[k])>.25)).length,avgMacroMisses:plan.quality?.averageMacroMisses,avgAbs,produceAverage:coverage.averageGrams,produce400:coverage.daysAt400,produceGap:produceGap(plan),distinctProduce:coverage.distinctProduce,cookMinutes,ms:Math.round(elapsed),balance}
}

test('8 matched synthetic profiles × 8 weeks; exactly same prior recipe set per matched comparison, plus rolling adoption',()=>{
 const rows:Record<string,unknown>[]=[]
 let successes=0,baselinePrior=0,candidatePrior=0
 for(const c of cases){
  let input:PlanInput={...base,...c.input},prior:string[]=[],rollingPrior:string[]=[]
  for(let week=1;week<=8;week++){
   if(week>=4)input={...input,...renewRestrictions(input,c.latest??null,c.profile??null,true)}
   if(week===5&&c.id==='training-rest')input={...input,dayCarbShifts:[-30,40,-30,40,-30,40,-30]}
   let t=performance.now();const previous=oldPlan(input,prior);let ms=performance.now()-t
   const before=evaluate(input,previous,prior,ms)
   t=performance.now();const next=createMealPlan(input,prior);ms=performance.now()-t
   const after=evaluate(input,next,prior,ms)
   t=performance.now();const rolling=week===1?next:createMealPlan(input,rollingPrior);ms=performance.now()-t
   const roll=evaluate(input,rolling,rollingPrior,ms)
   for(const [mode,metrics] of [['baseline',before],['paired',after],['rolling',roll]] as const){
    const v=metrics
    expect(v.violations+v.groupErrors+v.slotsErrors+v.recipeErrors+v.nutrientErrors+v.shoppingErrors,`${c.id}/${week}/${mode}`).toBe(0)
    rows.push({id:c.id,week,mode,metrics,prior:mode==='rolling'?rollingPrior:prior})
   }
   expect(after.priorMeals).toBeLessThanOrEqual(before.priorMeals)
   expect(after.priorCooks).toBeLessThanOrEqual(before.priorCooks)
   expect(after.distinctRecipes).toBeGreaterThanOrEqual(before.distinctRecipes)
   expect(after.budgetExcess).toBeLessThanOrEqual(before.budgetExcess+.01)
   expect(after.energyMiss).toBeLessThanOrEqual(before.energyMiss)
   expect(after.macroMiss).toBeLessThanOrEqual(before.macroMiss)
   expect(after.avgMacroMisses).toBeLessThanOrEqual(before.avgMacroMisses!)
   expect(after.produce400??0).toBeGreaterThanOrEqual(before.produce400??0)
   expect(after.produceGap).toBeLessThanOrEqual(before.produceGap+1e-8)
   for(const [i,d] of after.balance.entries())for(const k of keys)expect(Math.abs(d.off[k])).toBeLessThanOrEqual(Math.max(Math.abs(before.balance[i].off[k]),k==='kcal'?.1:.25)+1e-8)
   baselinePrior+=before.priorMeals;candidatePrior+=after.priorMeals
   if(after.priorMeals<before.priorMeals)successes++
   prior=mak(previous);rollingPrior=mak(rolling)
  }
 }
 if(process.env.NEXTLY_MENU_VARIETY_SEED){
  const input:PlanInput={...base,...cases[1].input,targetMode:'manual',targetGoal:'weight_loss',targetSex:'male',goalLabel:'Снизить вес'}
  writeFileSync(process.env.NEXTLY_MENU_VARIETY_SEED,JSON.stringify({input,plan:oldPlan(input)}))
 }
 if(process.env.NEXTLY_MENU_VARIETY_RESULTS)writeFileSync(process.env.NEXTLY_MENU_VARIETY_RESULTS,JSON.stringify({catalogRecipes:RECIPES.length,successes,baselinePrior,candidatePrior,rows},null,2))
 console.log(JSON.stringify({catalogRecipes:RECIPES.length,comparisons:rows.length/3,successes,baselinePrior,candidatePrior}))
 expect(rows).toHaveLength(192)
 expect(successes).toBeGreaterThan(0)
 expect(candidatePrior).toBeLessThan(baselinePrior)
},300000)
