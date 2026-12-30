import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import Food, { resetPlanCache } from './Food'
import { api } from './telegram'
vi.mock('./telegram',()=>({api:vi.fn(), publicGet:vi.fn(), postJson:(b:unknown)=>({method:'POST',body:JSON.stringify(b)}),putJson:(b:unknown)=>({method:'PUT',body:JSON.stringify(b)}),ApiError:Error,tg:undefined}))
beforeEach(()=>{vi.mocked(api).mockReset()})
afterEach(()=>{cleanup();resetPlanCache()})
function food() {render(<Food day={{date:'',items:[],totals:{kcal:0,protein_g:0,fat_g:0,carbs_g:0}}} canEdit onAdd={vi.fn()} onDelete={vi.fn()}/>)}
test('free user goes straight from the goal CTA to the subscription, not the questionnaire',async()=>{
  vi.mocked(api).mockImplementation(async path=>path==='/api/subscription'?{active:false,expires_at:null,checkout_available:false} as never:null)
  food()
  fireEvent.click(await screen.findByRole('button',{name:/Подбор рациона/}))
  expect(await screen.findByRole('region',{name:'Подписка NEXTLY PRO'})).toBeTruthy()
  expect(screen.getByRole('button',{name:'Оформление пока недоступно'})).toHaveProperty('disabled',true)
  expect(screen.queryByText('На сколько дней составить рацион?')).toBeNull()
})
test('PRO status is checked before the individual questionnaire opens',async()=>{
  vi.mocked(api).mockImplementation(async path=>path==='/api/subscription'?{active:true,expires_at:'2027-01-01T00:00:00Z',checkout_available:false} as never:null)
  food()
  fireEvent.click(await screen.findByRole('button',{name:/Подбор рациона/}))
  await waitFor(()=>expect(screen.getByText('На сколько дней составить рацион?')).toBeTruthy(),{timeout:5000})
  expect(vi.mocked(api)).toHaveBeenCalledWith('/api/subscription')
})

test('closing contextual subscription restores food diary without opening the paid questionnaire',async()=>{
  vi.mocked(api).mockImplementation(async path=>path==='/api/subscription'?{active:false,expires_at:null,checkout_available:false} as never:null)
  food()
  fireEvent.click(await screen.findByRole('button',{name:/Задать цель/}))
  await screen.findByRole('region',{name:'Подписка NEXTLY PRO'})
  fireEvent.click(screen.getByRole('button',{name:'Назад к питанию'}))
  expect(screen.getByRole('button',{name:/Задать цель/})).toBeTruthy()
  expect(screen.queryByText('На сколько дней составить рацион?')).toBeNull()
})
