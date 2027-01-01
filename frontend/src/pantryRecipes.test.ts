import { describe, expect, it } from 'vitest'
import { INGREDIENTS, RECIPES } from './mealCatalog'
import { pantryOptions, matchPantryRecipes, pantryRestrictions } from './pantryRecipes'

describe('matching the actual cookbook by declared ingredients',()=>{
  const free=pantryRestrictions(null,null,false)
  const find=(ids:string[],recipe:string)=>matchPantryRecipes(ids,free).find(x=>x.recipe.id===recipe)
  it('requires explicit selection, never treats an unknown ingredient as a match',()=>{
    expect(matchPantryRecipes([],free)).toEqual([])
    expect(matchPantryRecipes(['custom:сахар','custom:тесто'],free)).toEqual([])
  })
  it('one and two missing ingredients are explicit; three missing are excluded',()=>{
    expect(find(['curd','banana','apple'],'curd-banana')?.missing).toEqual([])
    expect(find(['curd','banana'],'curd-banana')?.missing).toEqual(['apple'])
    expect(find(['curd'],'curd-banana')?.missing).toEqual(['banana','apple'])
    expect(find(['curd','egg','raisins','custom:сахар'],'curd-casserole')).toBeUndefined()
  })
  it('raw purchase identity covers only the corresponding cooked ingredient and oil is not implied',()=>{
    const match=find(['rawChicken','rice','tomato'],'chicken-rice')
    expect(match?.missing).toEqual(['oil'])
    expect(find(['rawTurkey','rice','tomato'],'chicken-rice')?.missing).toEqual(['rawChicken','oil'])
    expect(find(['rawChicken','rice','tomato','oil'],'chicken-rice')?.missing).toEqual([])
  })
  it('returns only catalog ingredients/recipes; no implicit substitutions or unselected food',()=>{
    expect(pantryOptions('капуста').some(x=>x.id==='cabbage')).toBe(true)
    expect(pantryOptions('морковь').map(x=>x.id)).toContain('rawCarrot')
    expect(pantryOptions('яйца').map(x=>x.id)).toContain('egg')
    expect(pantryOptions('тесто')).toEqual([])
    expect(pantryOptions('сахар')).toEqual([])
    expect(pantryOptions('творог').some(x=>x.id==='curd')).toBe(true)
    const result=matchPantryRecipes(['egg','curd','rawCarrot','cabbage','raisins'],free)
    expect(result.length).toBeGreaterThan(0)
    expect(result.every(x=>RECIPES.includes(x.recipe)&&x.missing.length<=2&&x.missing.every(id=>!!INGREDIENTS[id]))).toBe(true)
    expect(new Set(result.map(x=>x.recipe.id)).size).toBe(result.length)
  })
  it('honors allergies, dietary type, dislikes and unknown restrictions without claiming safety',()=>{
    const allergy=pantryRestrictions(null,{allergies:['dairy']},true)
    expect(matchPantryRecipes(['curd','apple','banana'],allergy).some(x=>x.recipe.id==='curd-banana')).toBe(false)
    const vegan=pantryRestrictions({dietary_type:'vegan'},null,false)
    expect(matchPantryRecipes(['egg','cucumber','bread'],vegan).some(x=>x.recipe.id==='eggs-cucumber')).toBe(false)
    expect(matchPantryRecipes(['curd','apple','banana'],pantryRestrictions({disliked_recipe_ids:['curd-banana']},null,false)).some(x=>x.recipe.id==='curd-banana')).toBe(false)
    const unknown=pantryRestrictions({allergies:'неизвестный аллерген'},null,true)
    expect(unknown.error).toBeTruthy()
    expect(matchPantryRecipes(['curd','banana','apple'],unknown)).toEqual([])
  })
})
it('reports real matches for everyday baskets and never hides missing ingredients',()=>{
  const free=pantryRestrictions(null,null,false)
  const counts=[]
  for(const ids of [['cabbage','rawCarrot','custom:тесто'],['curd','egg','custom:сахар','raisins'],['curd','banana','apple']]){
    const results=matchPantryRecipes(ids,free)
    counts.push({ids,full:results.filter(x=>!x.missing.length).map(x=>x.recipe.name),partial:results.filter(x=>x.missing.length>0).length,firstPartial:results.filter(x=>x.missing.length>0).slice(0,3).map(x=>({recipe:x.recipe.name,missing:x.missing}))})
    expect(results.every(x=>x.missing.length<=2&&x.matched>0)).toBe(true)
  }
  expect(counts.map(({full,partial})=>({full,partial}))).toEqual([{full:[],partial:2},{full:[],partial:11},{full:['Творог с фруктами'],partial:28}])
})
