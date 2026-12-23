import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import Food, { resetPlanCache } from './Food'
import { api } from './telegram'
import type { Product } from './types'
vi.mock('./telegram', () => ({ api: vi.fn(), publicGet: vi.fn(), postJson: (body: unknown) => ({ method: 'POST', body: JSON.stringify(body) }), putJson: (body: unknown) => ({ method: 'PUT', body: JSON.stringify(body) }), ApiError: Error, tg: undefined }))
beforeEach(() => { localStorage.clear(); vi.mocked(api).mockReset() })
afterEach(() => { cleanup(); resetPlanCache() })
const base = { brand: null, category: 'QA', protein_g: 2, fat_g: 1, carbs_g: 20 }
const cases: Array<{p:Product;q:string;name:string;g:number;counted?:{unit:string,qty:number}}> = [
  {p:{...base,id:18001,name:'Рис белый варёный',kcal:130,category:'Крупы и гарниры'},q:'рис белый вареный 150 г',name:'Добавить 150 г: Рис белый варёный',g:150},
  {p:{...base,id:18002,name:'Яйцо куриное',kcal:157,piece_g:55,piece_name:'шт'},q:'яйцо куриное 2 шт',name:'Добавить 2 шт: Яйцо куриное',g:110,counted:{unit:'шт',qty:2}},
  {p:{...base,id:18003,name:'Кола без сахара',kcal:0,protein_g:0,fat_g:0,carbs_g:0,ml_g:1},q:'кола без сахара 330 мл',name:'Добавить 330 мл: Кола без сахара',g:330,counted:{unit:'мл',qty:330}},
  {p:{...base,id:18004,name:'Протеин сывороточный',brand:'Maxler',kcal:380,protein_g:75},q:'протеин maxler 30 г',name:'Добавить 30 г: Протеин сывороточный',g:30},
  {p:{...base,id:18005,name:'Шоколад тёмный 70–85%',kcal:598},q:'шоколад темный 25 г',name:'Добавить 25 г: Шоколад тёмный 70–85%',g:25},
]
test.each(cases)('UI: $q preserves requested amount and units', async ({p,q,name,g,counted}) => {
  vi.mocked(api).mockImplementation(async path => path.startsWith('/api/products/search') ? [p] as never : path === '/api/products/recent' || path === '/api/favorites' ? [] as never : null)
  const add = vi.fn().mockResolvedValue(undefined)
  render(<Food day={{date:'', items:[],totals:{kcal:0,protein_g:0,fat_g:0,carbs_g:0}}} canEdit onAdd={add} onDelete={vi.fn()} />)
  fireEvent.click(screen.getByRole('button',{name:'Добавить продукт: Завтрак'}))
  const dialog=screen.getByRole('dialog',{name:'Добавить продукт'})
  fireEvent.change(within(dialog).getByRole('textbox',{name:'Поиск продукта'}),{target:{value:q}})
  const button=await within(dialog).findByRole('button',{name},{timeout:15000})
  fireEvent.click(button)
  await waitFor(()=>expect(add).toHaveBeenCalledWith(...(counted?[p.id,g,'breakfast',null,counted]:[p.id,g,'breakfast',null])),{timeout:15000})
},30000)
