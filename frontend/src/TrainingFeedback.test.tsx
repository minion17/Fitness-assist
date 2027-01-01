import {afterEach,it,expect,vi} from 'vitest'
import {act,cleanup,fireEvent,render,screen,within} from '@testing-library/react'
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

const day={id:2,day_name:'A',day_order:1,exercises:[{exercise_id:7,name:'Жим',sets:3,reps:'6-8',rest_seconds:120,notes:null}]}
const zero={recent_sets:0,previous_sets:0,recent_sessions:0,previous_sessions:0,planned_sets:3}
it('does not render a history card for first-session or empty feedback',async()=>{
  vi.mocked(api).mockResolvedValue([{exercise_id:7,code:'calibration',message:'Рабочий вес ещё не подтверждён',workload:zero}])
  const {container}=render(<TrainingFeedback programId={1} day={day}/>);await act(async()=>{})
  expect(container.querySelector('.training-feedback')).toBeNull()
})
it('shows safety independent of history without calling it past-workout advice',async()=>{
  vi.mocked(api).mockResolvedValue([{exercise_id:7,code:'review_required',message:'Условия изменились. Автоматическую нагрузку не назначаем.',next_target:null}])
  render(<TrainingFeedback programId={1} day={day}/>);
  expect(await screen.findByText('Условия изменились. Автоматическую нагрузку не назначаем.')).toBeTruthy()
  expect(screen.queryByText('Подсказки по прошлым тренировкам')).toBeNull()
})

it.each(['baseline','initial_confirmed','calibration'])('ignores a first-session %s assignment even if it prescribes three sets',async code=>{
 vi.mocked(api).mockResolvedValue([{exercise_id:7,code,message:'Начни с посильного веса',workload:zero}]);const {container}=render(<TrainingFeedback programId={1} day={day}/>);await act(async()=>{});expect(container.querySelector('.training-feedback')).toBeNull()
})
it('counts only recorded exercises and still renders an independent current-cardio warning',async()=>{
 const warning='Учтено недавнее интенсивное кардио на ноги; при усталости выбери посильный более лёгкий вариант.'
 vi.mocked(api).mockResolvedValue([{exercise_id:7,code:'ready',message:'Две записи',workload:{...zero,recent_sets:6,recent_sessions:2}},{exercise_id:8,code:'calibration',message:'Рабочий вес ещё не подтверждён. '+warning,workload:zero}]);render(<TrainingFeedback programId={1} day={{...day,exercises:[...day.exercises,{...day.exercises[0],exercise_id:8,name:'Ноги'}]}}/>);expect(await screen.findByText(warning)).toBeTruthy();expect(screen.getByText('Подсказки по прошлым тренировкам').closest('summary')?.querySelector('.training-history-count')?.textContent).toBe('1');expect(screen.queryByText(/Рабочий вес ещё не подтверждён/)).toBeNull()
})
it('keeps an older return warning even outside the two-week volume count',async()=>{
 vi.mocked(api).mockResolvedValue([{exercise_id:7,code:'return',message:'Этот день программы давно не повторялся.',workload:zero}]);render(<TrainingFeedback programId={1} day={day}/>);expect(await screen.findByText('Этот день программы давно не повторялся.')).toBeTruthy()
})
it('hides empty feedback',async()=>{
 vi.mocked(api).mockResolvedValue([]);const {container}=render(<TrainingFeedback programId={1} day={day}/>);await act(async()=>{});expect(container.querySelector('.training-feedback')).toBeNull()
})
