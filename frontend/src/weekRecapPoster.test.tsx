import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import WeekRecap from './WeekRecap'
import { summarizeWeek, weightChange } from './weekRecapData'
import { shareStory, saveWeekStory } from './story'

vi.mock('./story',()=>({canStory:()=>true,shareStory:vi.fn(),saveWeekStory:vi.fn()}))
const rows=Array.from({length:7},(_,i)=>({date:`2026-12-${21+i}`,kcal:i===3?743:i===1?600:0,goal:2145,water_ml:i===1?2000:i===3?2200:0,workouts:i===1||i===3?1:0}))
afterEach(()=>{cleanup();vi.resetAllMocks()})

test('partial records are truthful, no fake best day and missing weight is not zero',()=>{
  const s=summarizeWeek(rows,2145,5,null)
  expect(s).toMatchObject({norm:0,foodDays:2,workouts:2,water:2.1,waterDays:2,best:null,weightDelta:null})
  expect(summarizeWeek(rows.map(r=>({...r,kcal:0,water_ml:0})),2145,0,null)).toMatchObject({norm:null,water:null,best:null})
  expect(weightChange([{measured_on:'2026-12-20',weight_kg:88},{measured_on:'2026-12-21',weight_kg:80.5},{measured_on:'2026-12-27',weight_kg:80.3}],rows[0].date,rows[6].date)).toBe(-.2)
})

test('preview has no outward request; click asks only for chosen period and format',async()=>{
  vi.mocked(shareStory).mockResolvedValue('png')
  render(<WeekRecap days={rows} goal={2145} streak={5} weightDelta={null} onClose={vi.fn()}/>)
  expect(screen.queryByText(/Ближе всего к норме/)).toBeNull()
  expect(screen.getByText('2,1')).toBeTruthy()
  expect(screen.getByLabelText('Постер итогов недели').querySelector('.week-poster-metrics > div:last-child b')?.textContent).toBe('—')
  expect(shareStory).not.toHaveBeenCalled()
  expect(saveWeekStory).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button',{name:'В историю'}))
  await waitFor(()=>expect(shareStory).toHaveBeenCalledWith(expect.objectContaining({kind:'week',week_end:'2026-12-27',motion:true})))
  expect(await screen.findByText(/статичный PNG/)).toBeTruthy()
})

test('explicit save and error state; no false publishing claim',async()=>{
  vi.mocked(saveWeekStory).mockRejectedValue(new Error('Нет связи'))
  render(<WeekRecap days={rows} goal={2145} streak={5} weightDelta={null} onClose={vi.fn()}/>)
  fireEvent.click(screen.getByRole('checkbox'))
  fireEvent.click(screen.getByRole('button',{name:'Сохранить постер'}))
  await waitFor(()=>expect(saveWeekStory).toHaveBeenCalledWith(expect.objectContaining({motion:false})))
  expect((await screen.findByRole('alert')).textContent).toContain('Нет связи')
  expect(shareStory).not.toHaveBeenCalled()
})

test.each(['original','lime','black'])('weekly poster uses the chosen mascot background (%s)',(skin)=>{
  localStorage.setItem('setly-mascot-skin',skin)
  render(<WeekRecap days={rows} goal={2145} streak={5} weightDelta={null} onClose={vi.fn()}/>)
  const poster=screen.getByLabelText('Постер итогов недели')
  expect(poster.getAttribute('data-skin')).toBe(skin)
  expect(poster.style.getPropertyValue('--week-gym')).toContain('/images/week-posters/'+skin+'.webp')
  localStorage.removeItem('setly-mascot-skin')
})

test('actual metrics have an accent but unknown weight is neutral, date remains explicit',()=>{
  render(<WeekRecap days={rows} goal={2145} streak={5} weightDelta={null} onClose={vi.fn()}/>)
  const poster=screen.getByLabelText('Постер итогов недели')
  expect(poster.querySelector('time')?.textContent).toMatch(/21–27.*2026/)
  expect([...poster.querySelectorAll('.week-poster-metrics > div[data-accent] b')].map(e=>e.textContent)).toEqual(['2','5','2,1'])
  expect(poster.querySelector('.week-poster-metrics > div:last-child')?.hasAttribute('data-accent')).toBe(false)
})

test('weekly chart represents three independent recorded activities without a dominant calorie ring',()=>{
  render(<WeekRecap days={rows} goal={2145} streak={5} weightDelta={null} onClose={vi.fn()}/>)
  const chart=screen.getByRole('group',{name:'Тренировки, вода и питание по дням'})
  expect(chart.querySelectorAll('.week-chart-day')).toHaveLength(7)
  expect(chart.querySelectorAll('.week-chart-workout[data-active]')).toHaveLength(2)
  expect(chart.querySelectorAll('.week-chart-water i[data-active]')).toHaveLength(2)
  expect(chart.querySelectorAll('.week-chart-food[data-status="logged"]')).toHaveLength(2)
  expect(screen.queryByText('Дней в норме')).toBeNull()
})

test('date belongs to the headline, graph identifies values directly and old legend is absent',()=>{
  render(<WeekRecap days={rows} goal={2145} streak={5} weightDelta={null} onClose={vi.fn()}/>)
  const poster=screen.getByLabelText('Постер итогов недели')
  expect(poster.querySelector('.week-poster-hero time')?.textContent).toMatch(/21–27.*2026/)
  expect(poster.querySelector('.week-poster-brand time')).toBeNull()
  expect(screen.getByText('% цели')).toBeTruthy()
  expect(screen.getByText('28%')).toBeTruthy()
  expect(screen.getByText('35%')).toBeTruthy()
  expect(screen.queryByText(/питание в норме/i)).toBeNull()
  expect(screen.queryByText(/ДНЕВНИК \/ ТРЕНИРОВКИ/)).toBeNull()
})
test('entrance animation is opt-out and poster remains available without motion',()=>{
  render(<WeekRecap days={rows} goal={2145} streak={5} weightDelta={null} onClose={vi.fn()}/>)
  const poster=screen.getByLabelText('Постер итогов недели')
  expect(poster.dataset.motion).toBe('on')
  fireEvent.click(screen.getByRole('checkbox'))
  expect(poster.dataset.motion).toBe('off')
  expect(screen.getByText('2,1')).toBeTruthy()
})
