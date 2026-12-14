import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import Food, { resetPlanCache } from './Food'
import { api, publicGet } from './telegram'
import type { FoodDay, Product } from './types'
vi.mock('./telegram',()=>({api:vi.fn(),publicGet:vi.fn(),postJson:(b:unknown)=>({method:'POST',body:JSON.stringify(b)}),putJson:(b:unknown)=>({method:'PUT',body:JSON.stringify(b)}),ApiError:class extends Error{},tg:undefined}))
vi.mock('./catalog',()=>({remember:vi.fn(),eaten:vi.fn(),localSearch:()=>[],fits:()=>false}))
const empty:FoodDay={date:'',items:[],totals:{kcal:0,protein_g:0,fat_g:0,carbs_g:0}}
const rice:Product={id:9001,name:'Рис контрольный отварной',brand:null,category:null,kcal:130,protein_g:2.7,fat_g:.3,carbs_g:28}
const milk:Product={id:9002,name:'Молоко без пересчета',brand:null,category:null,kcal:60,protein_g:3,fat_g:3.2,carbs_g:4.7}
beforeEach(()=>{vi.mocked(api).mockReset();vi.mocked(api).mockResolvedValue(null);vi.mocked(publicGet).mockReset();localStorage.clear()})
afterEach(()=>{cleanup();resetPlanCache()})
function open(onAdd=vi.fn().mockResolvedValue(undefined)){
 render(<Food day={empty} canEdit onAdd={onAdd} onDelete={vi.fn()} />)
 fireEvent.click(screen.getByRole('button',{name:'Добавить продукт: Обед'}))
 return onAdd
}
async function query(text:string){fireEvent.change(screen.getByPlaceholderText(/Поиск/),{target:{value:text}})}

test('150 g preview is calculated from the selected card; empty amount cannot be saved',async()=>{
 vi.mocked(publicGet).mockResolvedValue([rice]);const add=open();await query('рис контрольный')
 fireEvent.click(await screen.findByRole('button',{name:/^Рис контрольный отварной/}))
 fireEvent.change(screen.getByDisplayValue('100'),{target:{value:''}})
 expect((screen.getByRole('button',{name:'Добавить в «Обед»'}) as HTMLButtonElement).disabled).toBe(true)
 fireEvent.change(screen.getByLabelText('Количество'),{target:{value:'150'}})
 expect(document.querySelector('.amount-kcal strong')?.textContent).toBe('195')
 fireEvent.click(screen.getByRole('button',{name:'Добавить в «Обед»'}))
 await waitFor(()=>expect(add).toHaveBeenCalledWith(9001,150,'lunch',null))
})

test('unsupported ml asks for grams and blocks silent default portion',async()=>{
 vi.mocked(publicGet).mockResolvedValue([milk]);const add=open();await query('молоко без пересчета 200 мл')
 fireEvent.click(await screen.findByRole('button',{name:/^Молоко без пересчета/}))
 expect(screen.getByRole('alert').textContent).toContain('в граммах')
 expect((screen.getByRole('button',{name:'Добавить в «Обед»'}) as HTMLButtonElement).disabled).toBe(true)
 expect(add).not.toHaveBeenCalled()
})

test('partial batch retry sends only the products that were not saved',async()=>{
 vi.mocked(publicGet).mockImplementation(async url=>decodeURIComponent(url).includes('молоко')?[milk]:[rice])
 const add=vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined)
 open(add);await query('рис контрольный 150 г, молоко без пересчета 100 г')
 fireEvent.click(await screen.findByRole('button',{name:/^Добавить 2 продукта/}))
 await screen.findByRole('alert')
 fireEvent.click(await screen.findByRole('button',{name:/^Добавить 1 продукт/}))
 await waitFor(()=>expect(add).toHaveBeenCalledTimes(3))
 expect(add.mock.calls.map(c=>c[0])).toEqual([9001,9002,9002])
})

test('failed grams update stays editable and shows the network error',async()=>{
 const row={id:9100,product:rice,meal_type:'lunch' as const,amount_g:100,logged_at:'',kcal:130,protein_g:2.7,fat_g:.3,carbs_g:28}
 const edit=vi.fn().mockRejectedValue(new Error('offline'))
 render(<Food day={{...empty,items:[row]}} canEdit onAdd={vi.fn()} onDelete={vi.fn()} onGrams={edit}/>)
 fireEvent.click(screen.getByRole('button',{name:'Действия: Рис контрольный отварной'}))
 fireEvent.click(screen.getByRole('button',{name:'Изменить количество'}))
 fireEvent.change(screen.getByLabelText('Граммы, Рис контрольный отварной'),{target:{value:'150'}})
 fireEvent.click(screen.getByRole('button',{name:'Сохранить'}))
 expect((await screen.findByRole('alert')).textContent).toContain('не сохранилось')
 expect((screen.getByLabelText('Граммы, Рис контрольный отварной') as HTMLInputElement).value).toBe('150')
})
