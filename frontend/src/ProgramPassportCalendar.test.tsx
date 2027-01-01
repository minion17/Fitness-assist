import {afterEach,expect,it,vi} from 'vitest'
import {cleanup,render,screen} from '@testing-library/react'
import ProgramPassport from './ProgramPassport'
import {api} from './telegram'
import type {Program} from './types'
vi.mock('./telegram',()=>({api:vi.fn()}))
afterEach(cleanup)
it('shows actual performed assignment count and forecasts only remaining weeks',async()=>{
  vi.mocked(api).mockResolvedValue({weeks:[{from:'2026-12-21',to:'2026-12-27',sessions:1,sets_by_role:{press:3},total_working_sets:3}]})
  const program={id:10,name:'QA',goal:'nextly_adaptive_v1',level:'advanced',days_per_week:2,description:null,is_personal:true,
    days:[{id:1,day_name:'A',day_order:1,exercises:[]},{id:2,day_name:'B',day_order:2,exercises:[]}],
    cycle:{weeks:4,completed_rounds:1,next_day_id:2,completed_by_day:{1:2,2:1}},
    schedule:{kind:'weekly',weekdays:[0,3],next_date:'2026-12-21'}} satisfies Program
  render(<ProgramPassport program={program} title="QA"/>)
  expect(screen.getByText('3 из 8 · 38%')).toBeTruthy()
  expect(screen.getByRole('progressbar',{name:'Выполненные занятия программы'}).getAttribute('aria-valuenow')).toBe('3')
  expect(await screen.findByText('Нагрузка оставшихся недель')).toBeTruthy()
  expect(vi.mocked(api)).toHaveBeenCalledWith('/api/programs/10/calendar')
})
