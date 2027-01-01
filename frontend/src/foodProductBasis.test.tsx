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

it('separates household estimates from retailer labels, showing estimated kcal range before adding a meal',async()=>{
  const dish={id:21802,name:'Пирог домашний (оценка)',brand:null,category:'Готовые блюда',kcal:230,protein_g:8,fat_g:9,carbs_g:26,nutrition_source:{kind:'home_estimate',kcal_range:[213,250]}}
  vi.mocked(api).mockImplementation(async path=>path.startsWith('/api/products/search')?[dish] as never:path==='/api/products/recent'||path==='/api/favorites'?[] as never:null)
  render(<Food day={{date:'',items:[],totals:{kcal:0,protein_g:0,fat_g:0,carbs_g:0}}} canEdit onAdd={vi.fn()} onDelete={vi.fn()}/>)
  fireEvent.click(screen.getByRole('button',{name:'Добавить продукт: Завтрак'}))
  fireEvent.change(screen.getByRole('textbox',{name:'Поиск продукта'}),{target:{value:'Пирог домашний'}})
  fireEvent.click(await screen.findByRole('button',{name:/^Пирог домашний/}))
  expect(screen.getByText(/Оценка домашнего рецепта/)).toBeTruthy()
  expect(screen.getByText(/213–250 ккал\/100 г/)).toBeTruthy()
})

it('shows actual official product reference and separate pack mass without assuming each piece weighs the whole pack',async()=>{
  const product={id:21803,name:'Шоколадный батончик (Магнит)',brand:'Бренд',category:'Сладости',kcal:400,protein_g:8,fat_g:21,carbs_g:45,nutrition_source:{kind:'retailer_label',retailer:'Магнит',url:'https://magnit.ru/product/example',pack_g:82,checked_at:'2027-01-01'}}
  vi.mocked(api).mockImplementation(async path=>path.startsWith('/api/products/search')?[product] as never:path==='/api/products/recent'||path==='/api/favorites'?[] as never:null)
  render(<Food day={{date:'',items:[],totals:{kcal:0,protein_g:0,fat_g:0,carbs_g:0}}} canEdit onAdd={vi.fn()} onDelete={vi.fn()}/>)
  fireEvent.click(screen.getByRole('button',{name:'Добавить продукт: Завтрак'}))
  fireEvent.change(screen.getByRole('textbox',{name:'Поиск продукта'}),{target:{value:'Шоколадный батончик'}})
  fireEvent.click(await screen.findByRole('button',{name:/^Шоколадный батончик/}))
  expect(screen.getByRole('link',{name:'Магнит'}).getAttribute('href')).toBe('https://magnit.ru/product/example')
  expect(screen.getByText(/масса по карточке: 82 г/i)).toBeTruthy()
})

it('shows catalog item weight independently of package assumptions for unpackaged bakery',async()=>{
  const product={id:21804,name:'Хот-дог из пекарни',brand:'Магнит',category:'Фастфуд',kcal:295,protein_g:7.5,fat_g:21.4,carbs_g:18,piece_g:180,piece_name:'шт',nutrition_source:{kind:'retailer_label',retailer:'Магнит',url:'https://magnit.ru/product/example',pack_g:180,checked_at:'2027-01-01'}}
  vi.mocked(api).mockImplementation(async path=>path.startsWith('/api/products/search')?[product] as never:path==='/api/products/recent'||path==='/api/favorites'?[] as never:null)
  render(<Food day={{date:'',items:[],totals:{kcal:0,protein_g:0,fat_g:0,carbs_g:0}}} canEdit onAdd={vi.fn()} onDelete={vi.fn()}/>)
  fireEvent.click(screen.getByRole('button',{name:'Добавить продукт: Завтрак'}))
  fireEvent.change(screen.getByRole('textbox',{name:'Поиск продукта'}),{target:{value:'Хот-дог'}})
  fireEvent.click(await screen.findByRole('button',{name:/^Хот-дог из пекарни/}))
  expect(screen.getByText(/1 шт\. — 180 г/)).toBeTruthy()
  expect(screen.queryByText(/упаковка 180 г/i)).toBeNull()
})
