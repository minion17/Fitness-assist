import {render,screen,fireEvent,cleanup} from '@testing-library/react'
import {afterEach,describe,expect,it} from 'vitest'
import ProgramPassport from './ProgramPassport'
import type {Program} from './types'
afterEach(cleanup)

const base:Program={id:1,name:'QA',goal:'maintain',level:'advanced',days_per_week:1,description:null,
  days:[{id:10,day_name:'A',day_order:1,estimated_minutes:30,exercises:[]}]}

describe('passport workout time',()=>{
  it('labels the original estimate separately from recorded session time',async()=>{
    render(<ProgramPassport title="QA" program={{...base,days:[{...base.days[0],duration_history:{
      sample_count:3,last_minutes:50,median_minutes:40,min_minutes:32,max_minutes:50}}]}}/>)
    expect(screen.getByText(/Плановая оценка: ≈ 30 мин/)).toBeTruthy()
    expect(screen.getByText(/По журналу: 40 мин · 32–50 мин/)).toBeTruthy()
    expect(screen.getByText(/Последнее занятие: 50 мин/)).toBeTruthy()
    fireEvent.click(screen.getByText('A'))
    expect(await screen.findByText(/Не сокращай отдых/)).toBeTruthy()
  })
  it('does not show a personal range for a single session',()=>{
    render(<ProgramPassport title="QA" program={{...base,days:[{...base.days[0],duration_history:{sample_count:1,last_minutes:48}}]}}/>)
    expect(screen.getByText(/Последнее занятие: 48 мин/)).toBeTruthy()
    expect(screen.getByText(/Для диапазона нужно не менее 3/)).toBeTruthy()
    expect(screen.queryByText(/По журналу:/)).toBeNull()
  })
})
