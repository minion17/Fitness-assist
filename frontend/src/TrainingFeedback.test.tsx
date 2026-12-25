import {afterEach,it,expect,vi} from 'vitest'
import {cleanup,render,screen} from '@testing-library/react'
import {api} from './telegram'
import TrainingFeedback from './TrainingFeedback'
vi.mock('./telegram',()=>({api:vi.fn()}))
afterEach(cleanup)
it('shows observed two-week movement counts separately from today’s planned dose',async()=>{
  vi.mocked(api).mockResolvedValue([{exercise_id:7,code:'recent_hard_hold',message:'Сегодня без прибавки.',next_target:null,workload:{recent_sets:6,previous_sets:4,recent_sessions:2,previous_sessions:1,planned_sets:3}}])
  render(<TrainingFeedback programId={1} day={{id:2,day_name:'A',day_order:1,exercises:[{exercise_id:7,name:'Жим',sets:3,reps:'6-8',rest_seconds:120,notes:null}]}}/>)
  expect(await screen.findByText('Сегодня без прибавки.',{exact:false})).toBeTruthy()
  expect(screen.getByText(/Записано за 7 дней: 6 подх. · за предыдущие 7: 4 · сегодня по плану: 3/)).toBeTruthy()
})
