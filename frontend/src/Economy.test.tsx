import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { EconomyPanel, EconomyShop, type EconomyState } from './Economy'
import {api} from './telegram'
vi.mock('./telegram',()=>({api:vi.fn(),postJson:(data:unknown)=>({method:'POST',body:JSON.stringify(data)})}))
afterEach(()=>{cleanup(); vi.clearAllMocks()})
const state:EconomyState={enabled:true,xp:420,level:4,level_xp:20,level_xp_needed:90,available:100,pending:5,debt:0,today_xp:40,domains:[{code:'movement',xp:30,done:true},{code:'water',xp:10,done:true},{code:'nutrition',xp:15,done:false},{code:'habits',xp:15,done:false},{code:'sleep',xp:10,done:false}],items:[{code:'neon',kind:'nick',price:20,owned:false,title:'Неон'},{code:'gold_theme',kind:'theme',price:40,owned:false,title:'Золото'}],active_nick:null,active_theme:null,price_version:'v1',qualified_14:2,timezone:'Asia/Yekaterinburg',rest_can_plan:false,rest_planned_tomorrow:false,rest_pending_today:false,rest_completed_today:false}
describe('Economy visual and accessible controls',()=>{
 it('uses the same designed diamond asset in the poster and Home summary, with real balance and progress',()=>{
   const onShop=vi.fn()
   const {container,rerender}=render(<EconomyPanel state={state} onChanged={vi.fn()} onShop={onShop}/>)
   expect(screen.getByRole('heading',{name:'Каждый день сильнее'})).toBeTruthy()
   expect(container.querySelector('.economy-gem img')?.getAttribute('src')).toBe('/images/economy/diamond.svg')
   expect(screen.getByRole('progressbar',{name:'Дневной прогресс'}).getAttribute('aria-valuenow')).toBe('40')
   fireEvent.click(screen.getByRole('button',{name:'Магазин оформления'}))
   expect(onShop).toHaveBeenCalledTimes(1)
   rerender(<EconomyPanel compact state={state} onChanged={vi.fn()} onShop={onShop}/>)
   expect(container.querySelector('.economy-compact-gems img')?.getAttribute('src')).toBe('/images/economy/diamond.svg')
   expect(screen.getByRole('progressbar',{name:'XP до следующего уровня'}).getAttribute('aria-valuenow')).toBe('20')
   fireEvent.click(screen.getByRole('button',{name:'Открыть прогресс и оформление'}))
   expect(onShop).toHaveBeenCalledTimes(2)
 })
 it('uses the real gem icon on purchase controls and preserves purchase request, price, tab, and owned state',async()=>{
   const updated={...state,available:80,items:[{...state.items[0],owned:true},state.items[1]]}
   vi.mocked(api).mockResolvedValue(updated)
   const onChanged=vi.fn(),onBack=vi.fn()
   const {rerender}=render(<EconomyShop state={state} onChanged={onChanged} onBack={onBack}/>)
   const buy=screen.getByRole('button',{name:'Купить Неон за 20 алмазов'})
   expect(buy.querySelector('img')?.getAttribute('src')).toBe('/images/economy/diamond.svg')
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
