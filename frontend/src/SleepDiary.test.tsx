import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import SleepProgress, { SleepDiaryEditor, sleepStats, type SleepDay } from './SleepDiary'
const { api } = vi.hoisted(()=>({api:vi.fn()}))
vi.mock('./telegram',()=>({api,postJson:(v:unknown)=>({method:'POST',body:JSON.stringify(v)}),tgUser:{id:-961},tg:undefined}))
afterEach(()=>{cleanup();vi.clearAllMocks();vi.useRealTimers()})
const row=(date:string,sleep:number|null, quality:number|null=2,energy:number|null=2):SleepDay=>({date,sleep,quality,energy,detail:null})
it('range-only and missing nights are not included in the precise average',()=>{
  const a=row('2026-12-22',3),b=row('2026-12-23',4),c=row('2026-12-24',null,null,null)
  b.detail={attempt_at:'2026-12-22T23:00:00Z',wake_at:'2026-12-23T07:00:00Z',duration_min:445,latency_min:20,awake_min:15,wake_count:1,nap_min:null,late_caffeine:null,alcohol:null,notes:null}
  const s=sleepStats([a,b,c]);expect(s.recorded).toBe(2);expect(s.enough).toBe(2);expect(s.average).toBe(445);expect(s.exact).toBe(1)
})
it('loads history and shows missing and range-only readings without invented hours',async()=>{
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(new Date(2026,11,24,9))
  api.mockResolvedValueOnce({detailed_enabled:false,days:[row('2026-12-23',3),row('2026-12-24',null,null,null)]})
  render(<SleepProgress days={7}/>);await screen.findByText('точных записей нет');expect(screen.getByRole('button',{name:/23 дек.*7–8 ч/})).toBeTruthy();expect(screen.queryByText('+ Записать сон')).toBeNull()
})
it('records detailed sleep, calculates estimate, preserves the date and submits once',async()=>{
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(new Date(2026,11,24,9))
  api.mockResolvedValueOnce({detailed_enabled:true,days:[]}).mockResolvedValueOnce({date:'2026-12-24',duration_min:445})
  const saved=vi.fn(),close=vi.fn();render(<SleepDiaryEditor onClose={close} onSaved={saved}/>)
  await waitFor(()=>expect((screen.getByRole('button',{name:'Сохранить сон'}) as HTMLButtonElement).disabled).toBe(false))
  fireEvent.change(screen.getByLabelText('Когда пытался уснуть'),{target:{value:'23:00'}})
  fireEvent.change(screen.getByLabelText('Когда проснулся'),{target:{value:'07:00'}})
  fireEvent.change(screen.getByLabelText('Засыпание, мин'),{target:{value:'20'}})
  fireEvent.change(screen.getByLabelText('Просыпался, раз'),{target:{value:'1'}})
  fireEvent.change(screen.getByLabelText('Минут бодрствования суммарно'),{target:{value:'15'}})
  expect(screen.getByText('≈ 7 ч 25 мин')).toBeTruthy();fireEvent.click(screen.getByRole('button',{name:'Нормальный'}));fireEvent.click(screen.getByRole('button',{name:'Сохранить сон'}));await waitFor(()=>expect(saved).toHaveBeenCalledOnce());expect(close).toHaveBeenCalledOnce();expect(JSON.parse(api.mock.calls[1][1].body).quality).toBe(2)
})
it('shows only the current month and merges the quality and energy into the main poster',async()=>{
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(new Date(2026,11,24,9))
  api.mockResolvedValueOnce({detailed_enabled:true,days:[row('2026-11-30',3),row('2026-12-01',2),row('2026-12-24',3)]})
  render(<SleepProgress days={30}/>)
  await screen.findByText('декабрь 2026')
  expect(screen.queryByText('ноябрь 2026')).toBeNull()
  const poster=screen.getByRole('heading',{name:'Мой сон'}).closest('section')!
  expect(poster.textContent).toContain('крепкий сон')
  expect(poster.textContent).toContain('много сил')
  expect(screen.queryByRole('heading',{name:'Качество и энергия'})).toBeNull()
})
it('opens a full-screen editor instead of a bottom sheet',async()=>{
  api.mockResolvedValue({detailed_enabled:true,days:[]})
  const close=vi.fn()
  render(<SleepDiaryEditor onClose={close} onSaved={vi.fn()}/>)
  await waitFor(()=>expect((screen.getByRole('button',{name:'Сохранить сон'}) as HTMLButtonElement).disabled).toBe(false))
  expect(screen.getByRole('dialog',{name:'Дневник сна'}).classList.contains('sleep-editor-page')).toBe(true)
  expect(document.querySelector('.sheet-backdrop')).toBeNull()
  fireEvent.click(screen.getByRole('button',{name:'Назад'}))
  expect(close).toHaveBeenCalledOnce()
})

it('crosses New Year without displaying December rows in January',async()=>{
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(new Date(2027,0,1,9))
  api.mockResolvedValueOnce({detailed_enabled:false,days:[row('2026-12-31',4),row('2027-01-01',3),row('2027-01-02',4)]})
  render(<SleepProgress days={30}/>)
  await screen.findByText('январь 2027')
  expect(screen.getByRole('button',{name:/1 янв.*7–8 ч/})).toBeTruthy()
  expect(screen.queryByRole('button',{name:/31 дек/})).toBeNull()
  expect(screen.queryByRole('button',{name:/2 янв/})).toBeNull()
  expect(screen.queryByText('декабрь 2026')).toBeNull()
})
