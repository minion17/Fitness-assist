import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import Checkin from './Checkin'

const { api, postJson, dev } = vi.hoisted(() => ({
  api: vi.fn(), postJson: vi.fn((body: unknown) => body), dev: { user: undefined as {id:number}|undefined },
}))
vi.mock('./telegram', () => ({ api, postJson, get tgUser(){return dev.user} }))
vi.mock('./haptics', () => ({ haptic: vi.fn() }))
afterEach(() => { dev.user=undefined; cleanup(); vi.restoreAllMocks(); vi.clearAllMocks(); vi.useRealTimers() })

it('shows poster-styled duration choices and preserves the selected sleep values', async () => {
  vi.spyOn(Date.prototype, 'getHours').mockReturnValue(9)
  api.mockResolvedValueOnce({ sleep: null, quality: null, energy: null, insight: null })
    .mockResolvedValueOnce({ sleep: 3, quality: null, energy: null, insight: null })
    .mockResolvedValueOnce({ sleep: 3, quality: 2, energy: null, insight: null })
  render(<Checkin />)
  const sleep = await screen.findByRole('button', { name: '7–8 ч' })
  expect(sleep.querySelector('.checkin-duration-number')?.textContent).toBe('7–8')
  expect(sleep.querySelector('.checkin-duration-unit')?.textContent).toBe('ч')
  expect(screen.getAllByRole('button')).toHaveLength(4)
  fireEvent.click(sleep)
  const normal = await screen.findByRole('button', { name: 'Нормальный' })
  expect(postJson).toHaveBeenCalledWith({ sleep: 3 })
  expect(screen.queryByText('Так себе')).toBeNull()
  fireEvent.click(normal)
  expect(await screen.findByRole('button', { name: 'Нормально' })).toBeTruthy()
  expect(postJson).toHaveBeenCalledWith({ quality: 2 })
})


it('keeps the completion card for exactly the five-minute grace window, then hides it on reload',async()=>{
  vi.useFakeTimers();vi.setSystemTime(new Date(2026,11,24,9,0,0));
  const date='2026-12-24', completed_at=new Date().toISOString()
  const state={date,sleep:3,quality:2,energy:3,insight:'Наблюдение',complete:true,completed_at}
  api.mockResolvedValue(state)
  const view=render(<Checkin/>);await act(async()=>{await Promise.resolve()})
  expect(screen.getByRole('heading',{name:'Сон записан'})).toBeTruthy()
  act(()=>{vi.advanceTimersByTime(299_999)})
  expect(screen.getByRole('heading',{name:'Сон записан'})).toBeTruthy()
  act(()=>{vi.advanceTimersByTime(1)})
  expect(screen.queryByRole('region',{name:'Утренний вопрос'})).toBeNull()
  view.unmount();render(<Checkin/>);await act(async()=>{await Promise.resolve()})
  expect(screen.queryByRole('heading',{name:'Сон записан'})).toBeNull()
  expect(screen.queryByRole('heading',{name:'Как спалось?'})).toBeNull()
})

it('does not re-open old completed rows and starts a fresh prompt on the next morning',async()=>{
  vi.useFakeTimers();vi.setSystemTime(new Date(2026,11,24,11,59,30));
  api.mockResolvedValueOnce({date:'2026-12-24',sleep:3,quality:2,energy:2,complete:true,completed_at:null,insight:'old'})
    .mockResolvedValueOnce({date:'2026-12-25',sleep:null,quality:null,energy:null,complete:false,completed_at:null,insight:null})
  render(<Checkin/>);await act(async()=>{await Promise.resolve()})
  expect(screen.queryByText('old')).toBeNull()
  // time advances across noon, midnight, and 5 am; React batches interval renders.
  act(()=>{vi.advanceTimersByTime(30_000)})
  act(()=>{vi.advanceTimersByTime(17*60*60*1000)})
  await act(async()=>{await Promise.resolve()})
  expect(screen.getByRole('heading',{name:'Как спалось?'})).toBeTruthy()
})


it('opens the sleep diary from a single compact recovery card without a second text link',async()=>{
  dev.user={id:-986};vi.spyOn(Date.prototype,'getHours').mockReturnValue(15)
  api.mockResolvedValueOnce({sleep:null,quality:null,energy:null,insight:null}).mockResolvedValueOnce({detailed_enabled:true,days:[]})
  render(<Checkin/>)
  const entry=await screen.findByRole('button',{name:'Открыть дневник сна'})
  expect(entry.textContent).toContain('Мой сон')
  expect(entry.textContent).not.toContain('Открыть дневник сна')
  expect(entry.querySelector('.chev')).toBeTruthy()
  expect(screen.getAllByRole('button')).toHaveLength(1)
  fireEvent.click(entry)
  expect(await screen.findByRole('dialog',{name:'Дневник сна'})).toBeTruthy()
})
