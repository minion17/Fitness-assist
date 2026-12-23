import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import TrainingBlockReview from './TrainingBlockReview'
import { api } from './telegram'
vi.mock('./telegram', () => ({ api:vi.fn() }))
afterEach(cleanup)
const draft={name:'Следующий блок',source_program_id:2,adaptive:true,cycle_weeks:4,days:[{name:'A',exercises:[{exercise_id:5,sets:2,reps:'6-8',rest_seconds:60,planned_weights:[62.5,62.5]}]}]}
const preview={completed:true,goal_reached:false,days:[{name:'A',exercises:[{exercise_id:5,name:'Жим',first:{weight_kg:50,total_reps:16,assistance:null},last:{weight_kg:60,total_reps:16,assistance:null},trend:'more_weight',code:'ready',message:'Два занятия с запасом'}]}],draft}
it('loads the factual review, shows planned load, and creates only on explicit save',async()=>{
  vi.mocked(api).mockResolvedValue(preview)
  const save=vi.fn().mockResolvedValue(undefined)
  render(<TrainingBlockReview programId={2} onSave={save} onNewGoal={vi.fn()}/>)
  fireEvent.click(screen.getByRole('button',{name:'Посмотреть итоги блока'}))
  await screen.findByText('Жим')
  expect(api).toHaveBeenCalledWith('/api/programs/2/block-review')
  expect(screen.getByText(/50 кг.*60 кг/)).toBeTruthy()
  expect(screen.getByText(/62,5 кг/)).toBeTruthy()
  expect(save).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button',{name:'Начать следующий блок'}))
  await waitFor(()=>expect(save).toHaveBeenCalledWith(draft))
})
it('does not create the old goal when reached early',async()=>{
  const achieved={priority:"bench",benchmarks:{bench:{reps:8,weight_kg:75}}}
  vi.mocked(api).mockResolvedValue({...preview,completed:false,goal_reached:true,draft:null,next_intake:achieved})
  const next=vi.fn(), save=vi.fn()
  render(<TrainingBlockReview programId={2} onSave={save} onNewGoal={next}/>)
  fireEvent.click(screen.getByRole('button',{name:'Посмотреть итоги блока'}))
  await screen.findByText(/Цель достигнута/)
  expect(screen.queryByRole('button',{name:'Начать следующий блок'})).toBeNull()
  fireEvent.click(screen.getByRole('button',{name:'Выбрать новую цель'}))
  expect(next).toHaveBeenCalledWith(achieved)
  expect(save).not.toHaveBeenCalled()
})
