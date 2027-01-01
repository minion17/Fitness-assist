import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import WeekRecap from './WeekRecap'
import { summarizeWeek, weightChange, countWeekMetric } from './weekRecapData'
import { shareStory, saveWeekStory } from './story'

vi.mock('./story',()=>({canStory:()=>true,shareStory:vi.fn(),saveWeekStory:vi.fn()}))
const rows=Array.from({length:7},(_,i)=>({date:`2026-12-${21+i}`,kcal:i===3?743:i===1?600:0,goal:2145,water_ml:i===1?2000:i===3?2200:0,workouts:i===1||i===3?1:0}))
afterEach(()=>{cleanup();vi.resetAllMocks()})

test('partial records are truthful, no fake best day and missing weight is not zero',()=>{
  const s=summarizeWeek(rows,2145,5,null)
  expect(s).toMatchObject({norm:0,foodDays:2,workouts:2,activeDays:2,avgKcal:672,water:2.1,waterDays:2,best:null,weightDelta:null})
  expect(summarizeWeek(rows.map(r=>({...r,kcal:0,water_ml:0})),2145,0,null)).toMatchObject({norm:null,water:null,best:null})
  expect(weightChange([{measured_on:'2026-12-20',weight_kg:88},{measured_on:'2026-12-21',weight_kg:80.5},{measured_on:'2026-12-27',weight_kg:80.3}],rows[0].date,rows[6].date)).toBe(-.2)
})

test('preview has no outward request; click asks only for chosen period and format',async()=>{
  vi.mocked(shareStory).mockResolvedValue('png')
  render(<WeekRecap days={rows} goal={2145} streak={5} weightDelta={null} onClose={vi.fn()}/>)
  expect(screen.queryByText(/Ближе всего к норме/)).toBeNull()
  expect(screen.getByLabelText('Постер итогов недели').querySelector('[aria-label="2,1"]')).toBeTruthy()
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
  expect([...poster.querySelectorAll('.week-poster-metrics > div[data-accent] b')].map(e=>e.getAttribute('aria-label'))).toEqual(['2','2','2,1'])
  expect(poster.querySelector('.week-poster-metrics > div:last-child')?.hasAttribute('data-accent')).toBe(false)
})

test('cinematic poster removes the weekly rhythm and counts actual metrics from zero',()=>{
  render(<WeekRecap days={rows} goal={2145} streak={5} weightDelta={-.2} onClose={vi.fn()}/>)
  const poster=screen.getByLabelText('Постер итогов недели')
  expect(screen.queryByText('Ритм недели')).toBeNull()
  expect(screen.getByText('Ударных дней')).toBeTruthy()
  expect(screen.queryByText('Дней подряд')).toBeNull()
  expect(poster.querySelectorAll('.week-metric-number .icon + b')).toHaveLength(4)
  expect(poster.querySelectorAll('.week-metric-label .icon')).toHaveLength(0)
  expect(poster.querySelector('.week-chart')).toBeNull()
  expect([...poster.querySelectorAll('.week-poster-metrics > div')].map(e=>e.getAttribute('data-tone'))).toEqual(['training','streak','water','weight'])
  expect([...poster.querySelectorAll('.week-poster-metrics b')].map(e=>e.textContent)).toEqual(['0','0','0','0'])
  expect(poster.querySelector('.week-poster-hero time')?.textContent).toMatch(/21–27.*2026/)
  expect(poster.querySelector('.week-poster-brand time')).toBeNull()
  fireEvent.click(screen.getByRole('checkbox'))
  expect([...poster.querySelectorAll('.week-poster-metrics b')].map(e=>e.textContent)).toEqual(['2','2','2,1','-0,2'])
})
test('counter is staggered, monotonic, formats decimals/sign and never invents missing values',()=>{
  expect(countWeekMetric(12,0,0,0)).toBe('0')
  expect(countWeekMetric(12,1400,0,0)).not.toBe('0')
  expect(countWeekMetric(12,3000,0,0)).toBe('12')
  expect(countWeekMetric(12,1050,3,0)).toBe('0')
  expect(countWeekMetric(null,3000,3,1,true)).toBe('—')
  expect(countWeekMetric(-.2,0,3,1,true)).toBe('0')
  expect(countWeekMetric(-.2,3000,3,1,true)).toBe('-0,2')
  expect(countWeekMetric(.2,3000,3,1,true)).toBe('+0,2')
})
test('entrance animation is opt-out and poster remains available without motion',()=>{
  render(<WeekRecap days={rows} goal={2145} streak={5} weightDelta={null} onClose={vi.fn()}/>)
  const poster=screen.getByLabelText('Постер итогов недели')
  expect(poster.dataset.motion).toBe('on')
  fireEvent.click(screen.getByRole('checkbox'))
  expect(poster.dataset.motion).toBe('off')
  expect(screen.getByText('2,1')).toBeTruthy()
})

test('counts active days inside the selected week, not an ongoing streak or freeze-only day',()=>{
  const partial=rows.map((r,i)=>({...r,habits:i===2?1:0,frozen:i===0||i===2}))
  expect(summarizeWeek(partial,2145,55,null).strikeDays).toBe(3)
  expect(summarizeWeek(partial.map(r=>({...r,strike:false})),2145,55,null).strikeDays).toBe(0)
})

test('weekly recap is a real keyboard modal: initial focus, focus loop, Escape and focus return',()=>{
 const trigger=document.createElement('button');document.body.appendChild(trigger);trigger.focus()
 const close=vi.fn()
 const view=render(<WeekRecap days={rows} goal={2145} streak={5} weightDelta={null} onClose={close}/>)
 const closeButton=screen.getByRole('button',{name:'Закрыть'})
 expect(document.activeElement).toBe(closeButton)
 screen.getByRole('button',{name:'Дальше'}).focus()
 fireEvent.keyDown(screen.getByRole('dialog'),{key:'Tab'})
 expect(document.activeElement).toBe(closeButton)
 fireEvent.keyDown(window,{key:'Escape'})
 expect(close).toHaveBeenCalledOnce()
 view.unmount()
 expect(document.activeElement).toBe(trigger)
 trigger.remove()
})

test('while preparing a file, keyboard focus stays in the dialog and Escape cannot cancel a pending export',async()=>{
 let finish!:(value:'png')=>void
 vi.mocked(saveWeekStory).mockImplementation(()=>new Promise<'png'>(resolve=>{finish=resolve}))
 const close=vi.fn()
 render(<WeekRecap days={rows} goal={2145} streak={5} weightDelta={null} onClose={close}/>)
 const save=screen.getByRole('button',{name:'Сохранить постер'})
 save.focus();fireEvent.click(save)
 const dialog=screen.getByRole('dialog')
 expect(document.activeElement).toBe(dialog)
 fireEvent.keyDown(dialog,{key:'Tab'})
 expect(document.activeElement).toBe(dialog)
 fireEvent.keyDown(window,{key:'Escape'})
 expect(close).not.toHaveBeenCalled()
 finish('png')
 await screen.findByText(/статичный PNG/)
 fireEvent.keyDown(window,{key:'Escape'})
 expect(close).toHaveBeenCalledOnce()
})
