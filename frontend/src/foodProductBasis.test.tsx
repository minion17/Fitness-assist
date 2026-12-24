import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import Food, { resetPlanCache } from './Food'
import { api } from './telegram'
import type { Product } from './types'

vi.mock('./telegram', () => ({ api: vi.fn(), publicGet:vi.fn(), postJson:(body:unknown)=>({method:'POST',body:JSON.stringify(body)}),putJson:(body:unknown)=>({method:'PUT',body:JSON.stringify(body)}),ApiError:Error,tg:undefined,tgUser:{id:11002} }))
vi.mock('./catalog', ()=>({localSearch:vi.fn(()=>[]), fits:(p:Product,q:string)=>p.name.toLowerCase().includes(q.toLowerCase()),eaten:vi.fn(),remember:vi.fn()}))
afterEach(()=>{cleanup();resetPlanCache();localStorage.clear()})

it('shows a clear label when a drink nutrition basis is 100 ml and mass is estimated',async()=>{
  const drink={id:21801,name:'Демо напиток',brand:'Демо',category:'Напитки',kcal:30,protein_g:0,fat_g:0,carbs_g:7,ml_g:1,nutrition_basis_ml:100,density_approximate:true}
  vi.mocked(api).mockImplementation(async path=>path.startsWith('/api/products/search')?[drink] as never:path==='/api/products/recent'||path==='/api/favorites'?[] as never:null)
  render(<Food day={{date:'',items:[],totals:{kcal:0,protein_g:0,fat_g:0,carbs_g:0}}} canEdit onAdd={vi.fn()} onDelete={vi.fn()}/>)
  fireEvent.click(screen.getByRole('button',{name:'Добавить продукт: Завтрак'}))
  fireEvent.change(screen.getByRole('textbox',{name:'Поиск продукта'}),{target:{value:'Демо напиток'}})
  fireEvent.click(await screen.findByRole('button',{name:/^Демо напиток/}))
  expect(screen.getByText('Данные с этикетки на 100 мл. Пересчёт в граммы приблизительный.')).toBeTruthy()
})
