import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import Food, { resetPlanCache } from './Food'
import { api } from './telegram'
vi.mock('./telegram',()=>({api:vi.fn(), publicGet:vi.fn(), postJson:(b:unknown)=>({method:'POST',body:JSON.stringify(b)}),putJson:(b:unknown)=>({method:'PUT',body:JSON.stringify(b)}),ApiError:Error,tg:undefined}))
beforeEach(()=>{vi.mocked(api).mockReset()})
afterEach(()=>{cleanup();resetPlanCache()})
function food() {render(<Food day={{date:'',items:[],totals:{kcal:0,protein_g:0,fat_g:0,carbs_g:0}}} canEdit onAdd={vi.fn()} onDelete={vi.fn()}/>)}
test('free user sees the NEX introduction then PRO offer, not the questionnaire',async()=>{
  vi.mocked(api).mockImplementation(async path=>path==='/api/subscription'?{active:false,expires_at:null,checkout_available:false} as never:null)
  food()
  fireEvent.click(await screen.findByRole('button',{name:/Подбор рациона/}))
  expect(await screen.findByText('Для тебя и семьи')).toBeTruthy()
  expect(screen.queryByText('На сколько дней составить рацион?')).toBeNull()
  fireEvent.click(await screen.findByRole('button',{name:'Составить рацион'}))
  expect(await screen.findByRole('dialog',{name:'Nextly Pro'})).toBeTruthy()
  expect(screen.getByRole('button',{name:'Оформить Nextly Pro'})).toHaveProperty('disabled',true)
  expect(screen.queryByText('На сколько дней составить рацион?')).toBeNull()
})
test('PRO status is checked before the individual questionnaire opens',async()=>{
  vi.mocked(api).mockImplementation(async path=>path==='/api/subscription'?{active:true,expires_at:'2027-01-01T00:00:00Z',checkout_available:false} as never:null)
  food()
  fireEvent.click(await screen.findByRole('button',{name:/Подбор рациона/}))
  fireEvent.click(await screen.findByRole('button',{name:'Составить рацион'}))
  await waitFor(()=>expect(screen.getByText('На сколько дней составить рацион?')).toBeTruthy(),{timeout:5000})
  expect(vi.mocked(api)).toHaveBeenCalledWith('/api/subscription')
})
