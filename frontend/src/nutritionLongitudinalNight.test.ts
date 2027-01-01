import {test,expect} from 'vitest'
import {writeFileSync} from 'node:fs'
import {createMealPlan,mealBalance,tagsOf,type PlanInput, type Dietary} from './mealPrototype'
import {INGREDIENTS} from './mealCatalog'
import {foodCoverage} from './mealFoodQuality'
import {renewRestrictions} from './mealRenewRestrictions'

type Slot='breakfast'|'lunch'|'dinner'|'snack'
const main:Slot[]=['breakfast','lunch','dinner']
const base:PlanInput={days:7,calories:2200,allergies:'',liked:'',disliked:'',dietary:'omnivore',foodQuality:'produce_v1',snackPolicy:'selected_only',selectedMeals:main,cookingMode:'varied'}
const cases:{id:string; input:Partial<PlanInput>; profile?:{allergies:string[]}; latest?:Parameters<typeof renewRestrictions>[1]; schedule?:number[]}[]=[
  {id:'loss-3-meals',input:{calories:1800,macros:{protein_g:110,fat_g:60,carbs_g:205},budget:4500},profile:{allergies:['dairy']},latest:{allergies:'глютен'}},
  {id:'gain-4-meals',input:{calories:3000,macros:{protein_g:165,fat_g:90,carbs_g:383},selectedMeals:[...main,'snack'],cookingMode:'batch',batchDays:2,budget:8500},profile:{allergies:['nuts']},latest:{disliked:'рыба'}},
  {id:'vegan-budget',input:{calories:2400,dietary:'vegan',budget:6000,shop:'magnit',quick:true},latest:{disliked:'рис'}},
  {id:'vegetarian-daily',input:{calories:2000,dietary:'vegetarian',cookingMode:'daily',selectedMeals:[...main,'snack']},latest:{dietary_type:'vegan'}},
  {id:'pescatarian-batch',input:{calories:2200,dietary:'pescatarian',cookingMode:'batch',batchDays:7},latest:{allergies:'арахис'}},
  {id:'two-meals-limited-kitchen',input:{calories:1800,selectedMeals:['lunch','dinner'],kitchen:[],quick:true,budget:3500},latest:{disliked:'макароны'}},
  {id:'one-meal-shift',input:{calories:2600,selectedMeals:['dinner'],cookingMode:'daily',quick:true,shop:'vkusvill'},profile:{allergies:['fish']}},
  {id:'training-rest',input:{calories:2500,macros:{protein_g:155,fat_g:80,carbs_g:290},dayCarbShifts:[40,-30,40,-30,40,-30,-30],budget:6500},schedule:[-30,40,-30,40,-30,40,-30],latest:{disliked:'яйца'}},
]
const dietTags:Record<Dietary,string[]>={omnivore:[],pescatarian:['meat','animalCollagen','gelatin'],vegetarian:['meat','fish','shellfish','animalCollagen','gelatin'],vegan:['meat','fish','shellfish','dairy','egg','honey','animalCollagen','gelatin']}
test('eight synthetic profiles, eight weekly plans, same base and changing restrictions',()=>{
  const rows:Record<string,unknown>[]=[]
  for(const c of cases){
    let legacy={...base,...c.input},corrected={...legacy}
    let previousLegacy:string[]=[],previousNew:string[]=[]
    for(let week=1;week<=8;week++){
      const live=week>=4?c.latest??null:null
      const currentProfile=week>=4?c.profile??null:null
      if(week===5&&c.schedule){legacy={...legacy,dayCarbShifts:c.schedule};corrected={...corrected,dayCarbShifts:c.schedule}}
      if(week>=4)corrected={...corrected,...renewRestrictions(corrected,live,currentProfile,true)}
      const actual={...corrected,...renewRestrictions(corrected,live,currentProfile,true)}
      const banned=new Set([...tagsOf(actual.allergies),...tagsOf(actual.disliked),...dietTags[actual.dietary??'omnivore'],...(actual.allergies?['labelCheck']:[])])
      for(const mode of ['legacy','corrected'] as const){
        const source=mode==='legacy'?legacy:corrected
        const prev=mode==='legacy'?previousLegacy:previousNew
        try {
          const plan=createMealPlan(source,prev)
          const ids=plan.days.flatMap(d=>d.meals.map(m=>m.id))
          const violationDays=plan.days.filter(d=>d.meals.some(m=>m.ingredients.some(i=>banned.has(i.productId)||INGREDIENTS[i.productId].tags.some(t=>banned.has(t))))).length
          const balance=mealBalance(source,plan),energyMiss=balance.filter(b=>Math.abs(b.actual.kcal-b.target.kcal)>b.target.kcal*.10).length
          const cov=foodCoverage(plan)
          const slotsMiss=plan.days.filter(d=>d.meals.length!==source.selectedMeals?.length).length
          rows.push({id:c.id,week,mode,days:plan.days.length,violationDays,energyMiss,slotsMiss,quality:plan.quality?.status,cost:plan.basketCostRub,budget:source.budget??null,produceAverage:cov.averageGrams,produce400:cov.daysAt400,distinctMeals:new Set(ids).size,sameAsPrev:ids.filter(id=>prev.includes(id)).length})
          if(mode==='corrected'){expect(violationDays,c.id).toBe(0);expect(slotsMiss,c.id).toBe(0);previousNew=ids}
          else previousLegacy=ids
        } catch(err) {
          // Constraints may be infeasible, which must be explicit, never relaxed.
          if(err instanceof Error && err.name==='AssertionError')throw err
          rows.push({id:c.id,week,mode,error:err instanceof Error?err.message:String(err)})
        }
      }
    }
  }
  if(process.env.NEXTLY_NUTRITION_LONG_RESULT)writeFileSync(process.env.NEXTLY_NUTRITION_LONG_RESULT,JSON.stringify(rows,null,2))
  expect(rows).toHaveLength(128)
  expect(rows.filter(r=>r.mode==='legacy'&&Number(r.violationDays)>0).length).toBeGreaterThan(0)
  expect(rows.filter(r=>r.mode==='corrected'&&Number(r.violationDays)>0)).toHaveLength(0)
},300000)
