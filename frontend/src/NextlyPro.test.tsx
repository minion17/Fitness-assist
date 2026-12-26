import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import NextlyPro from './NextlyPro'
const fake = vi.hoisted(()=>({ api:vi.fn(), owner:101 as number|null }))
vi.mock('./telegram',()=>({api:fake.api}))
vi.mock('./accountCache',()=>({accountOwner:()=>fake.owner}))
beforeEach(()=>{fake.api.mockReset();fake.owner=101;window.scrollTo=()=>{}})
afterEach(cleanup)

it('renders the actual paid access and term, without inventing a next payment',async()=>{
  fake.api.mockResolvedValue({active:true,expires_at:'2027-02-01T00:00:00Z',checkout_available:false})
  render(<NextlyPro canEdit onBack={()=>{}}/>)
  expect(await screen.findByText('Доступ активен')).toBeTruthy()
  expect(screen.getByText('Действует до 1 февраля 2027 г.')).toBeTruthy()
  expect(screen.queryByRole('group',{name:'Срок подписки'})).toBeNull()
  expect(fake.api).toHaveBeenCalledWith('/api/subscription')
  expect(screen.queryByText(/следующ.*плат[её]ж/i)).toBeNull()
})
it('shows active team or developer access without inventing an expiry or payment',async()=>{
  fake.api.mockResolvedValue({active:true,expires_at:null,checkout_available:false})
  render(<NextlyPro canEdit onBack={()=>{}}/>)
  expect(await screen.findByText('Дата окончания не указана')).toBeTruthy()
  expect(screen.getByText('Доступ активен')).toBeTruthy()
})
it('offers month and year preview to the free user, with checkout disabled and planned features separate',async()=>{
  fake.api.mockResolvedValue({active:false,expires_at:null,checkout_available:false})
  render(<NextlyPro canEdit onBack={()=>{}}/>)
  expect(await screen.findByText('Бесплатный тариф')).toBeTruthy()
  const year=screen.getByRole('button',{name:/12 месяцев/})
  fireEvent.click(year)
  expect(year.getAttribute('aria-pressed')).toBe('true')
  expect(screen.getByRole('button',{name:'Оформление пока недоступно'}).hasAttribute('disabled')).toBe(true)
  expect(screen.getByRole('region',{name:'В планах'}).textContent).toContain('Умный NEX')
  expect(screen.getByRole('region',{name:'Что входит в PRO'}).textContent).not.toContain('Умный NEX')
})
it('fails closed on error and refreshes the actual subscription on retry',async()=>{
  fake.api.mockResolvedValueOnce(null).mockResolvedValueOnce({active:true,expires_at:null,checkout_available:false})
  render(<NextlyPro canEdit onBack={()=>{}}/>)
  expect(await screen.findByText('Не удалось проверить подписку.')).toBeTruthy()
  expect(screen.queryByText('Доступ активен')).toBeNull()
  fireEvent.click(screen.getByRole('button',{name:'Повторить'}))
  expect(await screen.findByText('Доступ активен')).toBeTruthy()
})
it('does not show an old account status after its response arrives late',async()=>{
  let finish:(v:unknown)=>void=()=>{}
  fake.api.mockImplementationOnce(()=>new Promise(r=>{finish=r})).mockResolvedValueOnce({active:false,expires_at:null,checkout_available:false})
  const view=render(<NextlyPro canEdit onBack={()=>{}}/>)
  fake.owner=202;view.rerender(<NextlyPro canEdit onBack={()=>{}}/>)
  expect(await screen.findByText('Бесплатный тариф')).toBeTruthy()
  finish({active:true,expires_at:null,checkout_available:false})
  await waitFor(()=>expect(screen.queryByText('Доступ активен')).toBeNull())
})
it('guests see the preview without a network request or grant of access',()=>{
  const back=vi.fn();render(<NextlyPro canEdit={false} onBack={back}/>)
  expect(screen.getByText('Войди через Telegram, чтобы проверить доступ.')).toBeTruthy()
  expect(fake.api).not.toHaveBeenCalled()
  fireEvent.keyDown(window,{key:'Escape'})
  expect(back).toHaveBeenCalledOnce()
})
