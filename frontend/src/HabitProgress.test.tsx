import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import HabitProgress, {selectHabitRange} from './HabitProgress'

const {api} = vi.hoisted(() => ({api:vi.fn()}))
vi.mock('./telegram', () => ({api}))
afterEach(() => {cleanup();vi.resetAllMocks()})

const dates = ['2026-12-20','2026-12-21','2026-12-22','2026-12-23','2026-12-24','2026-12-25','2026-12-26']
const row = {id:1,title:'Чтение',emoji:'📖',archived:false,checked_dates:[dates[0],dates[6]],streak:1,known_from:dates[0],eligible_dates:[dates[0],dates[1]],eligible:2,completed:1,percent:50}

it('renders actual marks, known-schedule percentage, today ratio and legacy archive history',async()=>{
  api.mockResolvedValue({dates,habits:[row,{...row,id:2,title:'Старая привычка',archived:true,streak:null,checked_dates:[dates[0]],known_from:null,eligible_dates:[],eligible:0,completed:0,percent:null}], today_done:1,today_total:1,eligible:2,completed:1,eligible_calendar_days:2,percent:50})
  render(<HabitProgress days={7}/>)
  expect(await screen.findByText('Чтение')).toBeTruthy()
  expect(document.querySelector('.habit-history-today b')?.textContent).toBe('1 из 1 · 100%')
  expect(screen.getByText('Дней с известным расписанием: 2')).toBeTruthy()
  expect(screen.getAllByText('50%').length).toBeGreaterThan(0)
  expect(screen.getByLabelText(/20 декабря 2026 г.: выполнено/)).toBeTruthy()
  expect(screen.getByLabelText(/21 декабря 2026 г.: по расписанию, нет отметки/)).toBeTruthy()
  expect(screen.getByText('В архиве')).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:/Старая привычка/}))
  expect(screen.getByText('История расписания недоступна.')).toBeTruthy()
  expect(api).toHaveBeenCalledWith('/api/habits/history?days=7')
})
it('keeps missing data separate from empty history and refetches on period change', async()=>{
  api.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({dates,habits:[row],today_done:1,today_total:1,eligible:2,completed:1,eligible_calendar_days:2,percent:50}).mockResolvedValueOnce({dates,habits:[],today_done:0,today_total:0,eligible:0,completed:0,eligible_calendar_days:0,percent:null})
  const {rerender}=render(<HabitProgress days={7}/>)
  expect((await screen.findByRole('alert')).textContent).toContain('Не удалось загрузить привычки')
  fireEvent.click(screen.getByRole('button',{name:'Повторить'}))
  expect(await screen.findByText('Чтение')).toBeTruthy()
  rerender(<HabitProgress days={30}/>)
  expect(await screen.findByText('История привычек пока пуста')).toBeTruthy()
  expect(api).toHaveBeenCalledWith('/api/habits/history?days=30')
})

it('does not invent historical percentage when only the current day is known',async()=>{
  api.mockResolvedValue({dates,habits:[{...row,known_from:dates[6],eligible_dates:[],eligible:0,completed:0,percent:null}],today_done:1,today_total:1,eligible:0,completed:0,eligible_calendar_days:0,percent:null})
  render(<HabitProgress days={7}/>)
  expect(await screen.findByText(/Появится после первого завершённого дня/)).toBeTruthy()
  expect(screen.getByText(/Ранее — только отметки/)).toBeTruthy()
  expect(document.querySelector('.habit-history-today b')?.textContent).toBe('1 из 1 · 100%')
  expect(screen.queryByText('0%')).toBeNull()
})

 it('filters a selected week using eligible dates instead of copying the overall percentage',()=>{
  const data={dates,habits:[row],today_done:1,today_total:1,eligible:2,completed:1,eligible_calendar_days:2,percent:50}
  const result=selectHabitRange(data,{start:dates[0],end:dates[0]})
  expect(result.percent).toBe(100);expect(result.completed).toBe(1);expect(result.eligible).toBe(1);expect(result.today_total).toBe(0)
 })
