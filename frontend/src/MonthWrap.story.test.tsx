import {StrictMode} from 'react'
import {cleanup, fireEvent, render, screen, waitFor} from '@testing-library/react'
import {afterEach, expect, it, vi} from 'vitest'
const mock=vi.hoisted(()=>({api:vi.fn(),save:vi.fn()}))
vi.mock('./telegram',()=>({api:mock.api}))
vi.mock('./story',()=>({canStory:()=>false,shareStory:vi.fn(),saveMonthStory:mock.save}))
vi.mock('./accountCache',()=>({accountOwner:()=>7}))
import MonthWrap from './MonthWrap'
const data={month:'2024-02',title:'февраль',complete:true,days:29,start:'2024-02-01',end:'2024-02-29',
  workouts:4,minutes:180,tonnage:900,record:null,record_count:0,logged_days:8,in_norm:0,protein_avg:0,
  breakfast:null,weight:null,water_l:3.5,water_days:2,active_days:10,strike_days:3,habits:0,food_highlight:{names:['Суп'],times:4,tied:false}}
afterEach(()=>{cleanup();vi.clearAllMocks()})
it('selected month stays selected and skips to its true poster for a user-initiated save',async()=>{
  mock.api.mockResolvedValue(data);mock.save.mockResolvedValue('png')
  const close=vi.fn()
  render(<MonthWrap month="2024-02" onClose={close}/>)
  await waitFor(()=>expect(mock.api).toHaveBeenCalledWith('/api/month-wrap?month=2024-02'))
  await screen.findByText('01.02.24 – 29.02.24')
  fireEvent.click(screen.getByRole('button',{name:'К постеру'}))
  expect(screen.getByRole('region',{name:'Постер итогов месяца'})).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'Сохранить постер'}))
  await waitFor(()=>expect(mock.save).toHaveBeenCalledWith(expect.objectContaining({kind:'wrap',month:'2024-02'})))
  fireEvent.click(screen.getByRole('button',{name:'Закрыть итоги'}));expect(close).toHaveBeenCalled()
})
it('keeps secondary evidence collapsed and removes small metric notes from final poster',async()=>{
 mock.api.mockResolvedValue({...data,record:{exercise:'Жим лёжа',kg:77.5,step:7.5},record_count:1})
 render(<MonthWrap month="2024-02" onClose={()=>{}}/>)
 fireEvent.click(await screen.findByRole('button',{name:'Начать'}))
 const chapter=screen.getByRole('article')
 expect(chapter.querySelector('details')?.open).toBe(false)
 expect(chapter.querySelector('.month-story-narration')?.textContent).toContain('77,5 кг')
 expect(chapter.querySelector('ul.month-story-details')).toBeNull()
 fireEvent.click(screen.getByRole('button',{name:'К постеру'}))
 expect(screen.getByRole('region',{name:'Постер итогов месяца'}).querySelectorAll('.month-story-poster-metric small')).toHaveLength(0)
})

it('while the private poster is prepared, the modal traps Tab even when every control is disabled',async()=>{
 mock.api.mockResolvedValue(data)
 let finish!:(value:string)=>void
 mock.save.mockImplementation(()=>new Promise<string>(resolve=>{finish=resolve}))
 const close=vi.fn()
 render(<MonthWrap month="2024-02" onClose={close} onMonthChange={()=>{}}/>)
 fireEvent.click(await screen.findByRole('button',{name:'К постеру'}))
 const save=screen.getByRole('button',{name:'Сохранить постер'})
 save.focus();fireEvent.click(save)
 const dialog=screen.getByRole('dialog')
 expect((save as HTMLButtonElement).disabled).toBe(true)
 fireEvent.keyDown(dialog,{key:'Tab'})
 expect(document.activeElement).toBe(dialog)
 fireEvent.keyDown(window,{key:'Escape'})
 expect(close).not.toHaveBeenCalled()
 finish('png')
 await screen.findByText(/Постер подготовлен/)
 expect(screen.getByRole('button',{name:'Закрыть итоги'}).hasAttribute('disabled')).toBe(false)
})

it('sets focus after StrictMode replays the mount effect, and restores the opener on close',async()=>{
 mock.api.mockResolvedValue(data)
 const opener=document.createElement('button');document.body.appendChild(opener);opener.focus()
 const view=render(<StrictMode><MonthWrap month="2024-02" onClose={()=>{}}/></StrictMode>)
 expect(document.activeElement).toBe(screen.getByRole('button',{name:'Закрыть итоги'}))
 view.unmount()
 expect(document.activeElement).toBe(opener)
 opener.remove()
})
