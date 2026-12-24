import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import Food, { resetPlanCache } from './Food'
import { api } from './telegram'
import type { Product } from './types'
vi.mock('./telegram', () => ({ api: vi.fn(), publicGet: vi.fn(), postJson: (body: unknown) => ({ method: 'POST', body: JSON.stringify(body) }), putJson: (body: unknown) => ({ method: 'PUT', body: JSON.stringify(body) }), ApiError: Error, tg: undefined, tgUser: { id: 18000 } }))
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

test('food poster: compact meal selector and extra actions remain discoverable', async () => {
  vi.mocked(api).mockImplementation(async path => path === '/api/products/recent' || path === '/api/favorites' ? [] as never : null)
  render(<Food day={{date:'', items:[],totals:{kcal:0,protein_g:0,fat_g:0,carbs_g:0}}} canEdit onAdd={vi.fn()} onDelete={vi.fn()} />)
  fireEvent.click(screen.getByRole('button',{name:'Добавить продукт: Завтрак'}))
  const dialog=screen.getByRole('dialog',{name:'Добавить продукт'})
  expect(within(dialog).getByRole('button',{name:'Штрихкод'})).toBeTruthy()
  expect(within(dialog).getByRole('button',{name:'Приём пищи: Завтрак'}).getAttribute('aria-expanded')).toBe('false')
  expect(within(dialog).queryByRole('button',{name:'Свой продукт'})).toBeNull()
  fireEvent.click(within(dialog).getByRole('button',{name:'Ещё способы добавления'}))
  expect(within(dialog).getByRole('button',{name:'+ Свой продукт'})).toBeTruthy()
  expect(within(dialog).queryByRole('button',{name:'▥ Сканировать штрихкод'})).toBeNull()
  fireEvent.keyDown(window,{key:'Escape'})
  expect(within(dialog).queryByRole('group',{name:'Способы добавления'})).toBeNull()
  const search=within(dialog).getByRole('textbox',{name:'Поиск продукта'}) as HTMLInputElement
  fireEvent.change(search,{target:{value:'гречка'}})
  fireEvent.click(within(dialog).getByRole('button',{name:'Очистить поиск'}))
  expect(search.value).toBe('')
  expect(await within(dialog).findByRole('button',{name:'Недавние'})).toBeTruthy()
})

test('food poster: amount preview has explicit macro labels and grams and back preserves the search', async () => {
  const product={...base,id:18090,name:'Тестовый овсяный продукт',kcal:300,protein_g:10,fat_g:5,carbs_g:50}
  vi.mocked(api).mockImplementation(async path => path.startsWith('/api/products/search')?[product] as never:path === '/api/products/recent' || path === '/api/favorites' ? [] as never : null)
  const add=vi.fn().mockResolvedValue(undefined)
  render(<Food day={{date:'', items:[],totals:{kcal:0,protein_g:0,fat_g:0,carbs_g:0}}} canEdit onAdd={add} onDelete={vi.fn()} />)
  fireEvent.click(screen.getByRole('button',{name:'Добавить продукт: Завтрак'}))
  fireEvent.change(screen.getByRole('textbox',{name:'Поиск продукта'}),{target:{value:'тестовый овсяный продукт'}})
  fireEvent.click(await screen.findByRole('button',{name:/^Тестовый овсяный продукт/}))
  const summary=screen.getByRole('region',{name:'КБЖУ выбранной порции'})
  expect(within(summary).getByText('Белки')).toBeTruthy()
  expect(summary.textContent).toContain('10 г')
  fireEvent.change(screen.getByRole('textbox',{name:'Количество'}),{target:{value:'200'}})
  expect(summary.textContent).toContain('20 г')
  fireEvent.click(screen.getByRole('button',{name:'Другой'}))
  expect((screen.getByRole('textbox',{name:'Поиск продукта'}) as HTMLInputElement).value).toBe('тестовый овсяный продукт')
  expect(add).not.toHaveBeenCalled()
})

test('food poster: recent products refresh without closing the sheet after adding and undoing', async () => {
  const product={...base,id:18091,name:'Тестовая гречка',kcal:100}
  let logged=false
  vi.mocked(api).mockImplementation(async path => path.startsWith('/api/products/search')?[product] as never:path === '/api/products/recent' ? (logged ? [{...product,last_amount_g:100,meals:{breakfast:1}}] : []) as never : path === '/api/favorites' ? [] as never : null)
  const undo=vi.fn(async()=>{logged=false})
  const add=vi.fn(async()=>{logged=true;return undo})
  render(<Food day={{date:'', items:[],totals:{kcal:0,protein_g:0,fat_g:0,carbs_g:0}}} canEdit onAdd={add} onDelete={vi.fn()} />)
  fireEvent.click(screen.getByRole('button',{name:'Добавить продукт: Завтрак'}))
  fireEvent.change(screen.getByRole('textbox',{name:'Поиск продукта'}),{target:{value:'тестовая гречка'}})
  fireEvent.click(await screen.findByRole('button',{name:'Добавить 100 г: Тестовая гречка'}))
  expect(await screen.findByText('Обычно на завтрак')).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'Отменить'}))
  await waitFor(()=>expect(screen.queryByText('Обычно на завтрак')).toBeNull())
  expect(undo).toHaveBeenCalledOnce()
  expect(screen.getByRole('dialog',{name:'Добавить продукт'})).toBeTruthy()
})

test('food poster: the compact selector routes a quick add to its chosen meal', async()=>{
 const product={...base,id:18092,name:'Тестовый хлеб',kcal:250}
 vi.mocked(api).mockImplementation(async path => path.startsWith('/api/products/search')?[product] as never:path === '/api/products/recent' || path === '/api/favorites' ? [] as never : null)
 const add=vi.fn().mockResolvedValue(undefined)
 render(<Food day={{date:'',items:[],totals:{kcal:0,protein_g:0,fat_g:0,carbs_g:0}}} canEdit onAdd={add} onDelete={vi.fn()}/>)
 fireEvent.click(screen.getByRole('button',{name:'Добавить продукт: Завтрак'}))
 const dialog=screen.getByRole('dialog',{name:'Добавить продукт'})
 fireEvent.click(within(dialog).getByRole('button',{name:'Приём пищи: Завтрак'}))
 fireEvent.click(within(dialog).getByRole('button',{name:'Ужин'}))
 fireEvent.change(within(dialog).getByRole('textbox',{name:'Поиск продукта'}),{target:{value:'тестовый хлеб 100 г'}})
 fireEvent.click(await within(dialog).findByRole('button',{name:'Добавить 100 г: Тестовый хлеб'}))
 await waitFor(()=>expect(add).toHaveBeenCalledWith(product.id,100,'dinner',null))
 expect(within(dialog).queryByText(/окно остаётся открытым/)).toBeNull()
 expect(within(dialog).getByRole('button',{name:'Готово'})).toBeTruthy()
})

test('food popovers: only one opens, selected meal is marked, Escape and outside click dismiss without closing the sheet', async () => {
  vi.mocked(api).mockImplementation(async path => path === '/api/products/recent' || path === '/api/favorites' ? [] as never : null)
  render(<Food day={{date:'',items:[],totals:{kcal:0,protein_g:0,fat_g:0,carbs_g:0}}} canEdit onAdd={vi.fn()} onDelete={vi.fn()}/>)
  fireEvent.click(screen.getByRole('button',{name:'Добавить продукт: Завтрак'}))
  const dialog=screen.getByRole('dialog',{name:'Добавить продукт'})
  const meal=within(dialog).getByRole('button',{name:'Приём пищи: Завтрак'})
  const more=within(dialog).getByRole('button',{name:'Ещё способы добавления'})
  fireEvent.click(meal)
  const group=within(dialog).getByRole('group',{name:'Выбрать приём пищи'})
  expect(within(group).getAllByRole('button')).toHaveLength(4)
  expect(within(group).getByRole('button',{name:'Завтрак'}).getAttribute('aria-pressed')).toBe('true')
  fireEvent.click(within(group).getByRole('button',{name:'Обед'}))
  const lunch=within(dialog).getByRole('button',{name:'Приём пищи: Обед'})
  expect(lunch.getAttribute('aria-expanded')).toBe('false')
  fireEvent.click(lunch)
  fireEvent.click(more)
  expect(within(dialog).queryByRole('group',{name:'Выбрать приём пищи'})).toBeNull()
  expect(within(dialog).getByRole('group',{name:'Способы добавления'})).toBeTruthy()
  fireEvent.keyDown(window,{key:'Escape'})
  expect(within(dialog).queryByRole('group',{name:'Способы добавления'})).toBeNull()
  expect(document.activeElement).toBe(more)
  fireEvent.click(lunch)
  fireEvent.pointerDown(within(dialog).getByRole('textbox',{name:'Поиск продукта'}))
  expect(within(dialog).queryByRole('group',{name:'Выбрать приём пищи'})).toBeNull()
  expect(within(dialog).getByRole('textbox',{name:'Поиск продукта'})).toBeTruthy()
  fireEvent.click(lunch)
  fireEvent.click(within(dialog).getByRole('button',{name:'Перекус'}))
  expect(within(dialog).getByRole('button',{name:'Приём пищи: Перекус'})).toBeTruthy()
})
