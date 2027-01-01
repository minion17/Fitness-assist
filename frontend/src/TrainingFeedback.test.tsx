import {afterEach,it,expect,vi} from 'vitest'
import {cleanup,fireEvent,render,screen,within} from '@testing-library/react'
import {api} from './telegram'
import TrainingFeedback from './TrainingFeedback'
vi.mock('./telegram',()=>({api:vi.fn()}))
afterEach(cleanup)
it('shows observed two-week movement counts separately from today’s planned dose',async()=>{
  vi.mocked(api).mockResolvedValue([{exercise_id:7,code:'recent_hard_hold',message:'Сегодня без прибавки.',next_target:null,workload:{recent_sets:6,previous_sets:4,recent_sessions:2,previous_sessions:1,planned_sets:3}}])
  render(<TrainingFeedback programId={1} day={{id:2,day_name:'A',day_order:1,exercises:[{exercise_id:7,name:'Жим',sets:3,reps:'6-8',rest_seconds:120,notes:null}]}}/>)
  expect(await screen.findByText('Сегодня без прибавки.',{exact:false})).toBeTruthy()
  const heading=screen.getByText('Подсказки по прошлым тренировкам')
  const details=heading.closest('details')!
  expect(details.open).toBe(false)
  fireEvent.click(heading.closest('summary')!)
  expect(details.open).toBe(true)
  const workload=within(screen.getByRole('group',{name:'Подходы: записи и план'}))
  expect(workload.getByText('Последние 7 дн.')).toBeTruthy()
  expect(workload.getByText('Предыдущие 7 дн.')).toBeTruthy()
  expect(workload.getByText('План сегодня')).toBeTruthy()
  expect(workload.getByText('6')).toBeTruthy()
  expect(workload.getByText('4')).toBeTruthy()
  expect(workload.getByText('3')).toBeTruthy()
})
it('shows the exact phase safety explanation when no automatic weight is provided',async()=>{
  const message='Подходов стало больше; прежний вес не подставляем автоматически. Сегодня отмечен короткий сон.'
  vi.mocked(api).mockResolvedValue([{exercise_id:7,code:'phase_transition',message,next_target:null}])
  render(<TrainingFeedback programId={1} day={{id:2,day_name:'A',day_order:1,exercises:[{exercise_id:7,name:'Жим',sets:3,reps:'6-8',rest_seconds:120,notes:null}]}}/>)
  const heading=await screen.findByText('Подсказки по прошлым тренировкам')
  fireEvent.click(heading.closest('summary')!)
  expect(screen.getByText(message)).toBeTruthy()
  expect(screen.queryByText('Цель на подходы')).toBeNull()
})
