import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import TrainingIntentPreview from './TrainingIntentPreview'
import { api } from './telegram'

vi.mock('./telegram', () => ({api:vi.fn(),postJson:(body:unknown)=>({method:'POST',body:JSON.stringify(body)})}))
afterEach(cleanup)
const next=()=>fireEvent.click(screen.getByRole('button',{name:'Далее'}))

it('retains workload when changing priority and includes it in preview and verification',async()=>{
  const athlete_load={hard_sessions:{running:3,combat:1},recent_strength_days:2,recent_working_sets:18}
  const request={goal:'maintain',priority:'bench',equipment:[],cycle_weeks:8,benchmarks:{},athlete_load}
  vi.mocked(api).mockResolvedValue({goal_label:'Поддерживать форму',explanation:'С учётом нагрузки',cycle_weeks:8,training_request:request,
    days:[{name:'День A',estimated_minutes:25,exercises:[{exercise_id:7,name:'Присед',sets:2,reps:'8',rest_seconds:120}]}]})
  const save=vi.fn().mockResolvedValue(undefined)
  render(<TrainingIntentPreview initiallyOpen profileGoal="maintenance" onSave={save}/>)
  fireEvent.click(screen.getByRole('button',{name:'Уточнить цели'}));next()
  fireEvent.click(screen.getByText('Другой спорт и текущая нагрузка'))
  fireEvent.change(screen.getByLabelText('Тяжёлый бег, раз в неделю'),{target:{value:'3'}})
  fireEvent.change(screen.getByLabelText('Тяжёлые единоборства, раз в неделю'),{target:{value:'1'}})
  fireEvent.change(screen.getByLabelText('Силовые занятия, раз в неделю'),{target:{value:'2'}})
  fireEvent.change(screen.getByLabelText('Рабочие подходы за неделю'),{target:{value:'18'}})
  fireEvent.change(screen.getByLabelText('Силовой приоритет'),{target:{value:'bench'}})
  next();for(let i=0;i<5&&screen.queryByRole('heading',{name:'Инвентарь',level:1});i++)next()
  fireEvent.click(screen.getByRole('button',{name:'Показать план'}))
  await screen.findByText('Присед')
  expect(JSON.parse(vi.mocked(api).mock.calls.at(-1)![1]!.body as string).athlete_load).toEqual(athlete_load)
  fireEvent.click(screen.getByRole('button',{name:'Готово'}))
  await waitFor(()=>expect(save).toHaveBeenCalledWith(expect.objectContaining({
    training_request:request,training_intake:expect.objectContaining({athlete_load})
  })))
  const row=(await screen.findByText('Текущая нагрузка')).closest('div')!
  expect(within(row).getByLabelText('Учтено')).toBeTruthy()
  expect(screen.queryByText(/Бег: 3/)).toBeNull()
})

it('reopens saved answers without forcing unreported values',()=>{
  render(<TrainingIntentPreview initiallyOpen startEditing profileGoal="maintenance" onSave={vi.fn()}
    initialRequest={{goal:'maintain',priority:'none',equipment:[],cycle_weeks:8,benchmarks:{},athlete_load:{hard_sessions:{running:3},recent_working_sets:22}}} />)
  next();fireEvent.click(screen.getByText('Другой спорт и текущая нагрузка'))
  expect((screen.getByLabelText('Тяжёлый бег, раз в неделю') as HTMLInputElement).value).toBe('3')
  expect((screen.getByLabelText('Тяжёлые единоборства, раз в неделю') as HTMLInputElement).value).toBe('')
  expect((screen.getByLabelText('Рабочие подходы за неделю') as HTMLInputElement).value).toBe('22')
})

it('keeps saved workload visible when opening a new strength goal from an existing program',()=>{
  render(<TrainingIntentPreview initiallyOpen startEditing profileGoal="maintenance" onSave={vi.fn()}
    initialIntake={{priority:'bench',benchmarks:{bench:{weight_kg:70,reps:6}}}}
    initialRequest={{goal:'maintain',priority:'none',equipment:[],cycle_weeks:8,benchmarks:{},athlete_load:{hard_sessions:{running:3}}}} />)
  next();fireEvent.click(screen.getByText('Другой спорт и текущая нагрузка'))
  expect((screen.getByLabelText('Тяжёлый бег, раз в неделю') as HTMLInputElement).value).toBe('3')
})
