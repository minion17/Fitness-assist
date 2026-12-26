import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import RecipeBook, { categories, classifyRecipe, recipeNutrition, searchRecipes } from './RecipeBook'
import { RECIPES } from './mealCatalog'
afterEach(cleanup)
it('classifies the existing entire catalog with distinct dish categories',()=>{
  const r=(id:string)=>RECIPES.find(x=>x.id===id)!
  expect(classifyRecipe(r('chicken-noodle-soup'))).toContain('soup')
  expect(classifyRecipe(r('oat-banana-cookies'))).toContain('baking')
  expect(classifyRecipe(r('banana-cocoa-icecream'))).toContain('dessert')
  expect(classifyRecipe(r('spinach-banana-smoothie'))).toContain('drink')
  expect(classifyRecipe(r('chickpea-salad'))).toContain('salad')
  expect(classifyRecipe(r('chicken-rice'))).toContain('main')
  expect(RECIPES.every(r=>classifyRecipe(r).length>0)).toBe(true)
  for(const category of categories) expect(searchRecipes(category.id,'').length).toBeGreaterThan(0)
})
it('searches by name or ingredient and scales exact totals',()=>{
  expect(searchRecipes('all','куриная грудка').length).toBeGreaterThan(0)
  expect(searchRecipes('soup','суп').length).toBeGreaterThan(0)
  const r=RECIPES.find(r=>r.id==='chicken-rice')!
  expect(recipeNutrition(r,2).kcal).toBeCloseTo(recipeNutrition(r,1).kcal*2,0)
})
it('shows a real recipe with ingredients and independently adjustable portions',()=>{
  const onBack=vi.fn();render(<RecipeBook onBack={onBack}/>);
  fireEvent.change(screen.getByRole('searchbox'),{target:{value:'куриный суп с лапшой'}})
  fireEvent.click(screen.getByRole('button',{name:/Куриный суп с лапшой/i}))
  expect(screen.getByText('Как приготовить')).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'Добавить порцию'}))
  expect(screen.getByText('2 порции')).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'К рецептам'}))
  expect(screen.getByRole('searchbox')).toBeTruthy()
})
