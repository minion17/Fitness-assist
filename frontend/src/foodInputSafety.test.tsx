import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import Food, { resetPlanCache } from './Food'
import { api } from './telegram'
import { localSearch } from './catalog'
import { applyWanted, parseQuery, unitsFor } from './units'
import type { FoodDay, FoodItem, Product } from './types'
vi.mock('./telegram', () => ({ api: vi.fn(), publicGet:vi.fn(), postJson: (body:unknown)=>({method:'POST',body:JSON.stringify(body)}),putJson:(body:unknown)=>({method:'PUT',body:JSON.stringify(body)}),ApiError:Error,tg:undefined,tgUser:{id:11001} }))
vi.mock('./catalog', ()=>({localSearch:vi.fn(), fits:(p:Product,q:string)=>p.name.toLowerCase().includes(q.toLowerCase()),eaten:vi.fn(),remember:vi.fn()}))
const base={brand:null,category:null,kcal:150,protein_g:10,fat_g:5,carbs_g:20}
const rice={...base,id:21001,name:'Тест рис'}
const egg={...base,id:21002,name:'Тест яйцо',piece_g:55,piece_name:'шт'}
const empty:FoodDay={date:'',items:[],totals:{kcal:0,protein_g:0,fat_g:0,carbs_g:0}}
const item:FoodItem={...base,id:91,meal_type:'breakfast',amount_g:100,logged_at:'2026-12-24T05:00:00Z',product:rice}
const deferred=<T,>()=>{let resolve!:(r:T)=>void,reject!:(r:unknown)=>void;const promise=new Promise<T>((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject}}
let seq=0
beforeEach(()=>{localStorage.clear(); vi.mocked(api).mockReset();vi.mocked(localSearch).mockReturnValue([]);seq++})
afterEach(()=>{cleanup();resetPlanCache()})
function setup(opts:Partial<React.ComponentProps<typeof Food>>={}) {
  const product={...rice,id:rice.id+seq*100,name:rice.name+' '+String.fromCharCode(0x430+seq%25)}
  const add=vi.fn().mockResolvedValue(undefined)
  vi.mocked(api).mockImplementation(async path=>path.startsWith('/api/products/search')?[product] as never:path==='/api/products/recent'||path==='/api/favorites'?[] as never:null)
  render(<Food day={empty} canEdit onAdd={add} onDelete={vi.fn()} {...opts}/>)
  return {product,add}
}
function open(meal='Завтрак'){fireEvent.click(screen.getByRole('button',{name:'Добавить продукт: '+meal}));return screen.getByRole('dialog',{name:'Добавить продукт'})}
const query=(text:string)=>fireEvent.change(screen.getByRole('textbox',{name:'Поиск продукта'}),{target:{value:text}})
test.each(['0 г','6000 г','-15 г','0,001 г','2 порции','100 мл','1 литр'])('unsafe amount/unit %s is not silently quick-added',async amount=>{
  const {product,add}=setup();open();query(product.name+' '+amount)
  const row=await screen.findByRole('button',{name:new RegExp('^'+product.name)})
  const fast=screen.queryByRole('button',{name:new RegExp('^Добавить .*'+product.name)})
  expect(fast===null || (fast as HTMLButtonElement).disabled).toBe(true)
  fireEvent.click(row)
  expect((screen.getByRole('button',{name:'Добавить в «Завтрак»'}) as HTMLButtonElement).disabled).toBe(true)
  expect(add).not.toHaveBeenCalled()
})
test('offline/local optimistic result uses typed grams before server responds',async()=>{
  const {product,add}=setup();vi.mocked(localSearch).mockReturnValue([product])
  open();query(product.name+' 175 г')
  fireEvent.click(screen.getByRole('button',{name:'Добавить 175 г: '+product.name}))
  await waitFor(()=>expect(add).toHaveBeenCalledWith(product.id,175,'breakfast',null))
})
test('ambiguous small number on weighed product requires a unit; a piece uses count',()=>{
  expect(applyWanted(rice,{qty:5,unit:null})).toBeNull()
  expect(applyWanted(egg,{qty:1.5,unit:null})).toMatchObject({qty:1.5,unit:{label:'шт'}})
})
test('unsupported ml returns null, not grams; finite unit definitions only',()=>{
  expect(applyWanted(rice,{qty:200,unit:'мл'})).toBeNull()
  expect(unitsFor({...egg,piece_g:Infinity})).toEqual([{label:'г',g:1}])
})
test('negative explicit amount is parsed as such',()=>expect(parseQuery('рис -20 г')).toEqual({text:'рис',wanted:{qty:-20,unit:'г'}}))
test('waiting for record confirmation prevents duplicate clicks on the same row',async()=>{
  const hold=deferred<void>(), add=vi.fn(()=>hold.promise)
  const {product}=setup({onAdd:add});open();query(product.name);const plus=await screen.findByRole('button',{name:'Добавить 100 г: '+product.name})
  act(()=>{plus.click();plus.click()})
  expect(add).toHaveBeenCalledTimes(1)
  await act(async()=>hold.resolve())
  expect(await screen.findByText('Добавлено: 1')).toBeTruthy()
})
test('a new typed product survives confirmation of the previous quick add',async()=>{
  const hold=deferred<void>(), add=vi.fn(()=>hold.promise)
  const {product}=setup({onAdd:add});open();query(product.name+' 100 г')
  fireEvent.click(await screen.findByRole('button',{name:'Добавить 100 г: '+product.name}))
  query('Перловка варёная 150 г')
  await act(async()=>hold.resolve())
  expect(await screen.findByText('Добавлено: 1')).toBeTruthy()
  expect((screen.getByRole('textbox',{name:'Поиск продукта'}) as HTMLInputElement).value).toBe('Перловка варёная 150 г')
  expect(add).toHaveBeenCalledTimes(1)
})
test('multi-add retry cannot duplicate a successful earlier item',async()=>{
  const first={...rice,id:22001,name:'Тест гренки'}, second={...rice,id:22002,name:'Тест мюсли'}
  const add=vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(Error('reject')).mockResolvedValueOnce(undefined)
  setup({onAdd:add});vi.mocked(api).mockImplementation(async path=>path.startsWith('/api/products/search')?[decodeURIComponent(path).includes('гренки')?first:second] as never:path==='/api/products/recent'||path==='/api/favorites'?[] as never:null)
  open();query('тест гренки 45 г; тест мюсли 60 г')
  fireEvent.click(await screen.findByRole('button',{name:/Добавить 2 продукта/}))
  await screen.findByRole('alert')
  fireEvent.click(screen.getByRole('button',{name:/Добавить 1 продукт/}))
  await waitFor(()=>expect(add).toHaveBeenCalledTimes(3))
  expect(add.mock.calls.map(x=>x[0])).toEqual([first.id,second.id,second.id])
})
test('failed edit leaves editor open with inline error',async()=>{
  const grams=vi.fn().mockRejectedValue(Error('reject'));setup({day:{...empty,items:[item]},onGrams:grams})
  fireEvent.click(screen.getByRole('button',{name:/^Завтрак 150 ккал/}))
  fireEvent.click(screen.getByRole('button',{name:'Действия: '+rice.name}))
  fireEvent.click(screen.getByRole('button',{name:'Изменить количество'}))
  fireEvent.change(screen.getByRole('textbox',{name:'Граммы, '+rice.name}),{target:{value:'125,5'}})
  fireEvent.click(screen.getByRole('button',{name:'Сохранить'}))
  expect(await screen.findByRole('alert')).toBeTruthy()
  expect(grams).toHaveBeenCalledWith(item.id,125.5)
  expect(screen.getByRole('textbox',{name:'Граммы, '+rice.name})).toBeTruthy()
})
test('custom product requires nonblank nutrition',async()=>{
  setup();open();fireEvent.click(screen.getByRole('button',{name:'Ещё способы добавления'}));fireEvent.click(screen.getByRole('button',{name:'+ Свой продукт'}))
  fireEvent.change(screen.getByLabelText('Название'),{target:{value:'Тест продукт'}})
  for(const name of ['Ккал','Белки, г','Жиры, г','Углеводы, г'])fireEvent.change(screen.getByLabelText(name),{target:{value:' '}})
  fireEvent.click(screen.getByRole('button',{name:'Сохранить продукт'}))
  expect(await screen.findByRole('alert')).toBeTruthy()
  expect(vi.mocked(api).mock.calls.some(c=>c[0]==='/api/products')).toBe(false)
})
test('empty offline favorites/recent cache still renders controls',async()=>{
  setup();vi.mocked(api).mockImplementation(async()=>{throw Error('offline')});open()
  expect(await screen.findByRole('button',{name:'Недавние'})).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'Избранное'}));expect(await screen.findByRole('heading',{name:'Избранное'})).toBeTruthy()
})
test('private legacy recent/favorites/queries are not read from ownerless cache',async()=>{
  const old={...rice,name:'Чужой продукт'}
  localStorage.setItem('setly-recent',JSON.stringify([{...old,last_amount_g:100}]))
  localStorage.setItem('setly-favorites',JSON.stringify([old]))
  localStorage.setItem('setly-queries',JSON.stringify(['чужой запрос']))
  setup();vi.mocked(api).mockImplementation(async()=>{throw Error('offline')});open()
  await screen.findByRole('button',{name:'Недавние'})
  expect(screen.queryByText('Чужой продукт')).toBeNull();expect(screen.queryByText('чужой запрос')).toBeNull()
  fireEvent.click(screen.getByRole('button',{name:'Избранное'}));expect(screen.queryByText('Чужой продукт')).toBeNull()
})
test('offline favorites and recent own scoped state reload separately from another account',async()=>{
  const own={...rice,name:'Свой продукт'},other={...rice,name:'Чужой продукт'}
  localStorage.setItem('setly-recent:11001',JSON.stringify([{...own,last_amount_g:125}]))
  localStorage.setItem('setly-favorites:11002',JSON.stringify([other]))
  localStorage.setItem('setly-queries:11001',JSON.stringify(['свой запрос']))
  setup();vi.mocked(api).mockImplementation(async()=>{throw Error('offline')});open()
  expect(await screen.findByRole('button',{name:'Добавить 125 г: Свой продукт'})).toBeTruthy()
  expect(await screen.findByRole('button',{name:'свой запрос'})).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'Избранное'}))
  expect(screen.queryByText('Чужой продукт')).toBeNull()
})
test('manual drink accepts a nutrition label in milliliters without barcode',async()=>{
  setup();open();fireEvent.click(screen.getByRole('button',{name:'Ещё способы добавления'}));fireEvent.click(screen.getByRole('button',{name:'+ Свой продукт'}))
  fireEvent.change(screen.getByLabelText('Название'),{target:{value:'Тест напиток'}})
  for(const [name,value] of [['Ккал','32'],['Белки, г','0'],['Жиры, г','0'],['Углеводы, г','8']])fireEvent.change(screen.getByLabelText(name),{target:{value}})
  fireEvent.click(screen.getByRole('checkbox',{name:/Напиток/}))
  fireEvent.change(screen.getByLabelText('Порция, мл'),{target:{value:'250'}})
  fireEvent.click(screen.getByRole('button',{name:'Сохранить продукт'}))
  await waitFor(()=>expect(vi.mocked(api).mock.calls.some(c=>c[0]==='/api/products')).toBe(true))
  const call=vi.mocked(api).mock.calls.find(c=>c[0]==='/api/products')!
  expect(JSON.parse(String(call[1]?.body))).toMatchObject({kcal:32,protein_g:0,fat_g:0,carbs_g:8,portion_g:250,ml_g:1})
})
test('fractional energy values are shown without rounding each record before the total',()=>{
  setup({day:{...empty,items:[{...item,id:1,kcal:0.14},{...item,id:2,kcal:0.14},{...item,id:3,kcal:302.22}],totals:{kcal:302.5,protein_g:10,fat_g:5,carbs_g:20}}})
  expect(document.querySelector('.nutrition-total strong')?.textContent).toBe('302,5')
  expect(screen.queryByText('302.22 ккал')).toBeNull()
})
test('offline past day renders pending foods but not incomplete totals as daily progress',async()=>{
  const {enqueue,pendingFoodEntries}=await import('./offline')
  const {mergeProvisionalFood}=await import('./foodRequest')
  const date='2026-12-23'
  const pending={...item,id:-8,client_request_id:'pending-uuid',kcal:125.5}
  enqueue({path:'/api/food-logs',kind:'food',local:pending.id,body:{client_request_id:pending.client_request_id},foodPreview:{date,item:pending}})
  const day=mergeProvisionalFood({...empty,date},pendingFoodEntries(date))
  setup({date,day,pastIncomplete:true,targets:{calories:2000,protein:100,fat:70,carbs:242}})
  expect(screen.queryByText('Тест рис')).toBeNull()
  fireEvent.click(screen.getByRole('button',{name:/^Завтрак 125,5 ккал/}))
  expect(screen.getByText('Тест рис')).toBeTruthy()
  expect(screen.getByText(/Полный дневник этого дня пока недоступен/)).toBeTruthy()
  const summary=document.querySelector('.nutrition-total')!
  expect(summary.textContent).toBe('125,5 ккал')
  expect(summary.closest('.nutrition-summary')?.textContent).not.toContain('/ 2000')
})

test('rejected archive is clearly not a diary total, and the user may remove its note',async()=>{
  const dismiss=vi.fn().mockReturnValue(true)
  setup({rejected:[{key:'test',name:'Гречка',grams:150,date:'2026-12-24',status:422,reason:'Продукт недоступен',rejectedAt:1,action:'add'}],onDismissRejected:dismiss})
  fireEvent.click(screen.getByText('Не удалось записать: 1'))
  expect(screen.getByText('Гречка · 150 г · 24.12.2026')).toBeTruthy()
  expect(screen.getByText('Продукт недоступен')).toBeTruthy()
  expect(screen.getByText(/не входят в КБЖУ/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'Убрать из списка: Гречка'}))
  expect(dismiss).toHaveBeenCalledWith('test')
})
