import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { EconomyPanel, EconomyShop, type EconomyState } from './Economy'
import {api} from './telegram'
vi.mock('./telegram',()=>({api:vi.fn(),postJson:(data:unknown)=>({method:'POST',body:JSON.stringify(data)})}))
afterEach(()=>{cleanup(); vi.clearAllMocks()})
const state:EconomyState={enabled:true,xp:420,level:4,level_xp:20,level_xp_needed:90,available:100,pending:5,debt:0,today_xp:40,domains:[{code:'movement',xp:30,done:true},{code:'water',xp:10,done:true},{code:'nutrition',xp:15,done:false},{code:'habits',xp:15,done:false},{code:'sleep',xp:10,done:false}],items:[{code:'neon',kind:'nick',price:20,owned:false,title:'Неон'},{code:'gold_theme',kind:'theme',price:40,owned:false,title:'Золото'}],active_nick:null,active_theme:null,price_version:'v1',qualified_14:2,timezone:'Asia/Yekaterinburg',rest_can_plan:false,rest_planned_tomorrow:false,rest_pending_today:false,rest_completed_today:false}
describe('Economy visual and accessible controls',()=>{
 it('uses a single compact gem balance in the poster with spoken currency, real progress and no redundant label',()=>{
   const onShop=vi.fn()
   const {container}=render(<EconomyPanel state={state} onChanged={vi.fn()} onShop={onShop}/>)
   expect(screen.getByRole('heading',{name:'Каждый день сильнее'})).toBeTruthy()
   const balance=screen.getByRole('img',{name:'Доступно 100 алмазов'})
   expect(balance.querySelector('img')?.getAttribute('src')).toBe('/images/economy/diamond-nex.svg')
   expect(balance.textContent).toBe('100')
   expect(container.querySelector('.economy-gem')).toBeNull()
   expect(screen.getByRole('progressbar',{name:'Дневной прогресс'}).getAttribute('aria-valuenow')).toBe('40')
   expect(screen.getByRole('progressbar',{name:'XP до следующего уровня'}).getAttribute('aria-valuenow')).toBe('20')
   fireEvent.click(screen.getByRole('button',{name:'Магазин оформления'}))
   expect(onShop).toHaveBeenCalledTimes(1)
 })
 it('uses the real gem icon on purchase controls and preserves purchase request, price, tab, and owned state',async()=>{
   const updated={...state,available:80,items:[{...state.items[0],owned:true},state.items[1]]}
   vi.mocked(api).mockResolvedValue(updated)
   const onChanged=vi.fn(),onBack=vi.fn()
   const {rerender}=render(<EconomyShop state={state} onChanged={onChanged} onBack={onBack}/>)
   expect(screen.getByRole('img',{name:'Доступно 100 алмазов'}).textContent).toBe('100')
   const buy=screen.getByRole('button',{name:'Купить Неон за 20 алмазов'})
   expect(buy.querySelector('img')?.getAttribute('src')).toBe('/images/economy/diamond-nex.svg')
   expect(buy.textContent).not.toContain('◈')
   fireEvent.click(buy)
   await waitFor(()=>expect(onChanged).toHaveBeenCalledWith(updated))
   expect(api).toHaveBeenCalledWith('/api/economy/purchase',expect.objectContaining({method:'POST',body:expect.stringContaining('"price_version":"v1"')}))
   rerender(<EconomyShop state={updated} onChanged={onChanged} onBack={onBack}/>)
   expect(screen.getByRole('button',{name:'Применить'})).toBeTruthy()
   fireEvent.click(screen.getByRole('button',{name:'Темы'}))
   expect(screen.getByRole('button',{name:'Купить Золото за 40 алмазов'})).toBeTruthy()
   fireEvent.click(screen.getByRole('button',{name:/Профиль/}))
   expect(onBack).toHaveBeenCalledTimes(1)
 })
})

it('puts clear reward navigation before everyday details and explains pending gems',()=>{
  const onShop=vi.fn()
  render(<EconomyPanel state={state} onChanged={vi.fn()} onShop={onShop} navigation={<button>Достижения</button>}/>)
  const shop=screen.getByRole('button',{name:'Магазин оформления'})
  expect(screen.getByRole('button',{name:'Достижения'})).toBeTruthy()
  expect(shop.compareDocumentPosition(screen.getByRole('progressbar',{name:'XP до следующего уровня'}))&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(screen.getByText('Доступные алмазы')).toBeTruthy()
  expect(screen.getByText('+5')).toBeTruthy()
  expect(screen.getAllByText(/через 2 дня после начисления/i)[0]).toBeTruthy()
  expect(screen.getByRole('heading',{name:'Активные дни'})).toBeTruthy()
  expect(screen.getByText(/2 разных полезных дела/)).toBeTruthy()
  expect(screen.queryByText('Дни с 2+ направлениями · 14 дней')).toBeNull()
})
