import { expect, test } from 'vitest'
import { createMealPlan, mealBalance, replacementOptions, tagsOf, type PlanInput } from './mealPrototype'
import { INGREDIENTS, RECIPES, packOf, toBuy } from './mealCatalog'
import { restOfDay } from './planDay'

const base: PlanInput = { days: 1, calories: 3000, allergies: '', liked: '', disliked: '', macros: { protein_g: 170, fat_g: 90, carbs_g: 378 } }

test('a meal-only order does not silently generate an additional snack', () => {
  const plan = createMealPlan({...base,selectedMeals:['dinner']})
  expect(plan.days[0].meals.map(m=>m.meal)).toEqual(['dinner'])
  expect(mealBalance({...base,selectedMeals:['dinner']},plan)[0].target.kcal).toBe(960)
})

test('in partial plans unrelated meals in the diary are not a reason to double or halve the portion', () => {
  // Evening only: diary contains a lunch that was deliberately omitted from the plan.
  const day = [{ meal: 'dinner' as const, nutrition: { kcal: 800 }, completed: false }]
  expect(restOfDay(day, 900)).toBeNull()
})

test('compound foods with uncertain ingredients or extra animal collagen are not passed off as vegetarian/allergy-compatible', () => {
  const ids = ['proteinBar','proteinPudding','proteinYogurt','proteinCurd','proteinDrink','irbitYogurt','hamChicken','crabSticks']
  // Catalog tracks an explicit uncertainty flag instead of silently promising lack of allergens.
  for(const id of ids) expect(INGREDIENTS[id].tags,id).toContain('labelCheck')
  expect(INGREDIENTS.irbitYogurt.tags).toContain('animalCollagen')
  const plan=createMealPlan({...base,dietary:'vegetarian',proteinSnacks:true},[],new Map([['0:snack','irbit-yogurt-banana']]))
  expect(plan.days[0].meals.some(m=>m.id==='irbit-yogurt-banana')).toBe(false)
  const restricted={...base,allergies:'горчица',proteinSnacks:true}
  const allergic=createMealPlan(restricted)
  expect(allergic.warnings.some(w=>w.includes('состав')&&w.includes('упаков'))).toBe(true)
  expect(allergic.days.flatMap(d=>d.meals).flatMap(m=>m.ingredients).some(i=>INGREDIENTS[i.productId].tags.includes('labelCheck'))).toBe(false)
  const choices=replacementOptions(restricted,allergic,0,0)
  expect(choices.every(o=>!o.meal.ingredients.some(i=>INGREDIENTS[i.productId].tags.includes('labelCheck')))).toBe(true)
})

test('known ingredient synonyms cannot bypass the actual ingredient tag', () => {
  expect(tagsOf('казеин')).toContain('dairy')
  expect(tagsOf('коллаген')).toContain('animalCollagen')
  expect(tagsOf('ракообразные')).toContain('shellfish')
  expect(INGREDIENTS.crabSticks.tags).toContain('shellfish')
  expect(tagsOf('горчица')).toContain('mustard')
  expect(tagsOf('желатин')).toContain('gelatin')
})

test('all catalog recipe ingredients are finite, physically plausible, and have an actual buy basis', () => {
  for(const r of RECIPES)for(const item of r.ingredients){
    const p=INGREDIENTS[item.product]
    expect(p,item.product).toBeDefined()
    for(const k of ['kcal','protein_g','fat_g','carbs_g'] as const)expect(Number.isFinite(p[k])&&p[k]>=0,item.product).toBe(true)
    expect(p.protein_g+p.fat_g+p.carbs_g,item.product).toBeLessThanOrEqual(100.2)
    expect(p.kcal,item.product).toBeLessThanOrEqual(900)
    const [id,grams]=toBuy(item.product,item.grams)
    expect(grams,item.product).toBeGreaterThan(0)
    for(const shop of ['magnit','auchan','vkusvill'] as const){
      const [pack,price]=packOf(id,shop)
      expect(pack>0&&price>0&&Number.isFinite(pack)&&Number.isFinite(price),id).toBe(true)
    }
  }
})

test('profile-based training targets only shift carbohydrate, not protein or fat', async () => {
  const { trainingCarbShifts } = await import('./profile')
  const shifts=trainingCarbShifts({calories:2200,protein:130,fat:70,carbs:240},180,80,[0,1,2,3,4,5,6],[0,2,4])
  expect(shifts).toEqual([60,-45,60,-45,60,-45,-45])
  const input={...base,days:7,calories:2200,macros:{protein_g:130,fat_g:70,carbs_g:240},dayCarbShifts:shifts}
  const plan=createMealPlan(input)
  const balances=mealBalance(input,plan)
  expect(balances[0].target).toEqual({kcal:2440,protein_g:130,fat_g:70,carbs_g:300})
  expect(balances[1].target).toEqual({kcal:2020,protein_g:130,fat_g:70,carbs_g:195})
  expect(balances.reduce((n,b)=>n+b.target.kcal,0)).toBe(2200*7)
})

test('incoherent user macro targets are rejected instead of being silently optimized', () => {
  expect(()=>createMealPlan({...base, macros:{protein_g:900,fat_g:90,carbs_g:600}})).toThrow(/БЖУ/)
})

test('adult planner refuses unsupported age or deficit when the adult profile indicates low weight', async () => {
  const { mealProfileGuard }=await import('./profile')
  expect(mealProfileGuard({sex:'female',birth_year:new Date().getFullYear()-16,height_cm:165,weight_kg:50,activity:'light',goal:'maintenance'},'maintenance')).toMatch(/18/)
  expect(mealProfileGuard({sex:'female',birth_year:1995,height_cm:170,weight_kg:49,activity:'light',goal:'weight_loss'},'weight_loss')).toMatch(/вес/)
  expect(mealProfileGuard({sex:'male',birth_year:1995,height_cm:180,weight_kg:80,activity:'moderate',goal:'maintenance'},'maintenance')).toBeNull()
})

test('canned ingredients use edible product mass, not the weight of the package including brine', () => {
  // Public product label: 400 g can, 240 g of red beans, regular 230 ₽ price.
  expect(packOf('beans','vkusvill')).toEqual([240,230])
  expect(packOf('chickpeas','vkusvill')[0]).toBe(225) // conservative estimate from 375 g net, product-only weight not published
  expect(packOf('beans','auchan')[0]).toBeLessThan(400)
  expect(packOf('cornTin','magnit')[0]).toBeLessThan(340)
  expect(packOf('greenPeas','magnit')[0]).toBeLessThan(400)
  // 300 g edible beans require two of the reference cans, not one.
  expect(Math.ceil(300/packOf('beans','vkusvill')[0])*packOf('beans','vkusvill')[1]).toBe(460)
})

test('fresh snapshots advertise the shared catalog version for independent server validation', () => {
  const plan=createMealPlan({...base,days:1})
  expect(plan.catalogVersion).toBe('2026-12-27-v1')
})

test('automatic multi-day menus avoid concentrated liver portions and explain safe batch storage', () => {
  const input={...base,days:7,cookingMode:'batch' as const,batchDays:7 as const}
  const plan=createMealPlan(input,[],new Map([['0:lunch','liver-buckwheat'],['0:dinner','cod-liver-salad']]))
  const ids=plan.days.flatMap(d=>d.meals.flatMap(m=>m.ingredients.map(x=>x.productId)))
  expect(ids.some(id=>['liver','beefLiver','codLiver'].includes(id))).toBe(false)
  expect(plan.warnings.some(w=>w.includes('замороз')&&w.includes('холодильник'))).toBe(true)
})

test('quality-first feasible search fixes a protein tail in a 2600 kcal vegan week without exceeding budget',()=>{
 const input:PlanInput={days:7,calories:2600,macros:{protein_g:145,fat_g:80,carbs_g:325},dietary:'vegan',shop:'vkusvill',selectedMeals:['breakfast','lunch','dinner'],allergies:'',liked:'',disliked:'',cookingMode:'batch',batchDays:2,budget:8000,persons:1,quick:true}
 const plan=createMealPlan(input)
 expect(plan.basketCostRub!).toBeLessThanOrEqual(8000)
 expect(Math.min(...plan.days.map(d=>d.totals.protein_g))).toBeGreaterThanOrEqual(109)
 expect(plan.days.every(d=>Math.abs(d.totals.kcal-2600)<=260)).toBe(true)
})

test('reshuffling preserves exact locked meal portions and an explicit ingredient substitute',async()=>{
 const {reshuffle,swapIngredient}=await import('./mealPrototype')
 const input:PlanInput={...base,days:3,calories:2000,macros:undefined,cookingMode:'varied'}
 const start=createMealPlan(input,[],new Map([['0:lunch','chicken-rice']]))
 const index=start.days[0].meals.findIndex(m=>m.meal==='lunch')
 const changed=swapIngredient(input,start,0,index,'rice','buckwheat')
 expect(changed.days[0].meals[index].ingredients.some(i=>i.productId==='buckwheat')).toBe(true)
 const next=reshuffle(input,changed,new Set(['0:lunch']))
 expect(next.days[0].meals.find(m=>m.meal==='lunch')).toMatchObject({
  id:changed.days[0].meals[index].id,
  ingredients:changed.days[0].meals[index].ingredients,
  swaps:changed.days[0].meals[index].swaps,
 })
})

test('weekly macro warning is not simultaneously labelled within targets',()=>{
 const input:PlanInput={calories:3350,macros:{protein_g:185,fat_g:95,carbs_g:439},days:3,dietary:'omnivore',shop:'magnit',selectedMeals:['dinner'],allergies:'',liked:'',disliked:'гречка',cookingMode:'varied',budget:2500,persons:4,children:2,sharedMeals:['dinner']}
 const plan=createMealPlan(input)
 if(plan.warnings.some(w=>w.includes('в среднем')))expect(plan.quality?.status).toBe('best_effort')
 else expect(plan.quality?.averageMacroMisses).toBe(0)
})

test('manual scheduled and profile macro targets never take the adult base below the product calorie floor',()=>{
 expect(()=>createMealPlan({days:1,calories:1500,targetSex:'male',dayFactors:[.95],allergies:'',liked:'',disliked:''})).toThrow(/ориентир|калори/i)
 expect(()=>createMealPlan({days:1,calories:1200,targetSex:'female',macros:{protein_g:90,fat_g:40,carbs_g:120},dayCarbShifts:[-10],allergies:'',liked:'',disliked:''})).toThrow(/ориентир|углевод|калори/i)
})
