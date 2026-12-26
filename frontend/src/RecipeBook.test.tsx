import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import RecipeBook, { categories, classifyRecipe, recipeNutrition, searchRecipes } from './RecipeBook'
import { RECIPES } from './mealCatalog'
vi.mock('./telegram', () => ({ api: vi.fn(), publicGet: vi.fn(), postJson: (body: unknown) => ({ method: 'POST', body: JSON.stringify(body) }), putJson: (body: unknown) => ({ method: 'PUT', body: JSON.stringify(body) }), ApiError: Error, tg: undefined }))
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

it('opens the NEX cookbook poster from the actual food diary, filters and returns without recording food',async()=>{
  const {default: Food}=await import('./Food')
  const {api}=await import('./telegram')
  vi.mocked(api).mockResolvedValue(null as never)
  const add=vi.fn()
  render(<Food day={{date:'2026-11-15',items:[],totals:{kcal:0,protein_g:0,fat_g:0,carbs_g:0}}} canEdit onAdd={add} onDelete={vi.fn()}/>)
  const entry=screen.getByRole('button',{name:/Книга рецептов/})
  expect(entry.querySelector('.rb-entry-art img')).toBeNull()
  expect(entry.querySelector('.rb-entry-art svg')).toBeTruthy()
  fireEvent.click(entry)
  const hero=await screen.findByRole('heading',{name:'Книга рецептов'})
  expect(hero.closest('.rb-poster')?.querySelector('img')?.getAttribute('src')).toMatch(/\/eating(?:-still)?\.webp\?v=test$/)
  expect(hero.closest('.rb-poster')?.querySelector('source[media]')?.getAttribute('srcset')).toContain('/eating-still.webp?v=test')
  expect(screen.getByText(String(RECIPES.length))).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:/Первые блюда/}))
  expect(screen.getByRole('button',{name:'Первые блюда'}).getAttribute('aria-pressed')).toBe('true')
  fireEvent.click(screen.getByRole('button',{name:/Куриный суп с лапшой/}))
  expect(screen.getByText('Как приготовить')).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'К рецептам'}))
  fireEvent.click(screen.getByRole('button',{name:'К категориям'}))
  fireEvent.click(screen.getByRole('button',{name:'Питание'}))
  expect(screen.getByRole('heading',{name:'Питание'})).toBeTruthy()
  expect(add).not.toHaveBeenCalled()
})

it('keeps the catalog hidden by default and opens all recipes only on request',()=>{
  const onBack=vi.fn();render(<RecipeBook onBack={onBack}/>)
  expect(screen.queryByRole('region',{name:'Рецепты'})).toBeNull()
  expect(screen.queryByText('Сырники со смородиной и йогуртом')).toBeNull()
  fireEvent.click(screen.getByRole('button',{name:/Все рецепты/}))
  expect(screen.getByRole('heading',{name:'Все рецепты'})).toBeTruthy()
  expect(screen.getByText('Сырники со смородиной и йогуртом')).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'К категориям'}))
  expect(screen.queryByRole('region',{name:'Рецепты'})).toBeNull()
  expect(screen.getByRole('button',{name:'Десерты'})).toBeTruthy()
  expect(onBack).not.toHaveBeenCalled()
})
