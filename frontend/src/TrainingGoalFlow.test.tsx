import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import TrainingIntentPreview from './TrainingIntentPreview'
import { api } from './telegram'

vi.mock('./telegram', () => ({
  api: vi.fn(),
  postJson: (body: unknown) => ({ method: 'POST', body: JSON.stringify(body) }),
}))
afterEach(cleanup)
beforeEach(() => vi.clearAllMocks())
const click = (name: string) => fireEvent.click(screen.getByRole('button', {name}))
const finishGear=()=>{for(let i=0;i<5&&screen.queryByRole('heading',{name:'Инвентарь',level:1});i++)click('Далее')}
const source = {
  goal:'gain_muscle', priority:'bench' as const, equipment:['Штанга','Скамья'],
  cycle_weeks:8 as const, benchmarks:{bench:{reps:8,weight_kg:75}},
  session_minutes:45, schedule:{kind:'weekly' as const, weekdays:[0,2,4]},
}

it('opens the saved answers as a read-only summary before the wizard', () => {
  render(<TrainingIntentPreview profileGoal="fat_loss" profileSex="female" initialRequest={source} initiallyOpen onSave={vi.fn()} onCancel={vi.fn()} />)
  expect(screen.getByRole('heading',{name:'Основная цель'})).toBeTruthy()
  const summary = screen.getByRole('region',{name:'Текущие ответы'})
  expect(within(summary).getByRole('heading',{name:'Набрать мышцы'})).toBeTruthy()
  expect(within(summary).getAllByLabelText('Учтено')).toHaveLength(4)
  expect(within(summary).getByText('Данные взяты из сохранённого плана.')).toBeTruthy()
  expect(within(summary).queryByText('Штанга, Скамья')).toBeNull()
  expect(within(summary).queryByText(/75 кг/)).toBeNull()
  expect(screen.queryByRole('radio')).toBeNull()
  expect(screen.queryByRole('checkbox')).toBeNull()
  expect(api).not.toHaveBeenCalled()
})

it('shows the primary goal and NEXT together in one poster', () => {
  render(<TrainingIntentPreview profileGoal="maintenance" profileSex="male" sourceName="Мой план · Поддерживать форму" onSave={vi.fn()} onCancel={vi.fn()} />)
  const poster = screen.getByRole('region',{name:'Текущие ответы'}).querySelector('.intent-hero')!
  expect(poster).toBeTruthy()
  expect(within(poster as HTMLElement).getByRole('heading',{name:'Основная цель'})).toBeTruthy()
  expect(within(poster as HTMLElement).queryByRole('heading',{name:'Мои цели'})).toBeNull()
  expect(within(poster as HTMLElement).queryByText(/Сейчас ·/)).toBeNull()
  expect(poster.querySelector('.intent-goal-action')?.textContent).toBe('Поддержать')
  expect(poster.querySelector('.intent-goal-subject')?.textContent).toBe('форму')
  expect(within(poster as HTMLElement).getByRole('heading',{name:'Поддержать форму'})).toBeTruthy()
  expect(poster.querySelector('.day-mascot')).toBeTruthy()
  expect(screen.queryByText('ТВОЯ ЦЕЛЬ')).toBeNull()
  expect(document.querySelector('.intent-current-goal')).toBeNull()
})

it('walks through one step at a time, leaves the form for a plan, and preserves edits via the back button', async () => {
  vi.mocked(api).mockResolvedValue({goal_label:'Поддерживать форму',explanation:'Проверено',cycle_weeks:8,training_request:{...source,goal:'maintain',priority:'none',benchmarks:{},equipment:['Гиря','Гири']},
    days:[{name:'Всё тело A',estimated_minutes:35,exercises:[{exercise_id:7,name:'Гоблет-приседания',sets:2,reps:'8-12',rest_seconds:90}]}]})
  const save = vi.fn().mockResolvedValue(undefined)
  render(<TrainingIntentPreview profileGoal="maintenance" profileSex="male" initialRequest={source} initiallyOpen onSave={save} onCancel={vi.fn()}/>)
  click('Уточнить цели')
  expect(screen.getByRole('heading',{name:'Цель',level:1})).toBeTruthy()
  expect(screen.queryByRole('checkbox',{name:'Гиря'})).toBeNull()
  fireEvent.click(screen.getByRole('radio',{name:'Поддерживать форму'}))
  click('Далее')
  expect(screen.getByRole('heading',{name:'Силовой акцент',level:1})).toBeTruthy()
  fireEvent.change(screen.getByLabelText('Силовой приоритет'),{target:{value:'none'}})
  click('Далее')
  expect(screen.getByRole('heading',{name:'Инвентарь',level:1})).toBeTruthy()
  expect(screen.queryByText('Что есть под рукой?')).toBeNull()
  expect(screen.queryByRole('button',{name:'Без инвентаря'})).toBeNull()
  fireEvent.click(screen.getByRole('checkbox',{name:'Штанга'}))
  fireEvent.click(screen.getByRole('checkbox',{name:'Скамья'}))
  fireEvent.click(screen.getByRole('checkbox',{name:'Гиря'}))
  finishGear()
  expect(screen.getByRole('heading',{name:'Твой ритм',level:1})).toBeTruthy()
  click('Назад');click('Назад');click('Назад');click('Назад')
  expect(screen.getByRole('checkbox',{name:'Гиря'})).toHaveProperty('checked',true)
  finishGear()
  click('Показать план')
  await screen.findByRole('heading',{name:'Твой план'})
  expect(screen.queryByRole('heading',{name:'Твой ритм'})).toBeNull()
  expect(screen.getByText(/Гоблет-приседания/)).toBeTruthy()
  const poster = screen.getByRole('region', {name:'Постер программы'})
  expect(within(poster).getByText('Поддерживать форму')).toBeTruthy()
  expect(within(poster).getByText('разных тренировок')).toBeTruthy()
  expect(within(poster).getByText(/Всё тело A/)).toBeTruthy()
  expect(save).not.toHaveBeenCalled()
  click('Изменить')
  expect(screen.getByRole('radio',{name:'Поддерживать форму'})).toHaveProperty('checked',true)
  click('Далее'); click('Далее')
  expect(screen.getByRole('checkbox',{name:'Гиря'})).toHaveProperty('checked',true)
  finishGear(); click('Показать план')
  await screen.findByRole('heading',{name:'Твой план'})
  click('Готово')
  await waitFor(()=>expect(save).toHaveBeenCalledTimes(1))
})

it('discarding draft edits restores the actual saved answers without an API call', () => {
  render(<TrainingIntentPreview profileGoal="maintenance" initialRequest={source} initiallyOpen onSave={vi.fn()} onCancel={vi.fn()} />)
  click('Уточнить цели')
  fireEvent.click(screen.getByRole('radio',{name:'Поддерживать форму'}))
  click('Отменить изменения')
  expect(screen.getByRole('region',{name:'Текущие ответы'}).textContent).toContain('Набрать мышцы')
  click('Уточнить цели')
  expect(screen.getByRole('radio',{name:'Набрать мышцы'})).toHaveProperty('checked',true)
  expect(api).not.toHaveBeenCalled()
})

it('validates the current step and keeps answers when the preview request fails',async()=>{
  vi.mocked(api).mockRejectedValueOnce(new Error('Нет связи')).mockResolvedValueOnce({
    goal_label:'Набрать мышцы',explanation:'План',cycle_weeks:8,training_request:source,days:[],
  })
  render(<TrainingIntentPreview profileGoal="maintenance" initialRequest={source} initiallyOpen onSave={vi.fn()} onCancel={vi.fn()}/>)
  click('Уточнить цели');click('Далее')
  fireEvent.change(screen.getByLabelText('Жим лёжа: текущие повторы'),{target:{value:''}})
  click('Далее')
  expect(screen.getByRole('alert').textContent).toContain('укажи результат целиком')
  expect(screen.getByRole('heading',{name:'Силовой акцент',level:1})).toBeTruthy()
  fireEvent.change(screen.getByLabelText('Жим лёжа: текущие повторы'),{target:{value:'8'}})
  click('Далее');finishGear()
  fireEvent.click(screen.getByRole('checkbox',{name:'Ср'}));fireEvent.click(screen.getByRole('checkbox',{name:'Пт'}))
  click('Показать план')
  expect(screen.getByRole('alert').textContent).toContain('от 2 до 4 дней')
  expect(api).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('checkbox',{name:'Ср'}))
  click('Показать план')
  expect(await screen.findByRole('alert')).toHaveProperty('textContent','Нет связи')
  expect(screen.getByRole('checkbox',{name:'Ср'})).toHaveProperty('checked',true)
  click('Показать план')
  expect(await screen.findByRole('heading',{name:'Твой план'})).toBeTruthy()
})

it('a failed save leaves the confirmed preview visible and available for retry',async()=>{
  vi.mocked(api).mockResolvedValue({goal_label:'Набрать мышцы',explanation:'План',cycle_weeks:8,training_request:source,days:[]})
  const save=vi.fn().mockRejectedValue(new Error('Не сохранилось'))
  render(<TrainingIntentPreview profileGoal="maintenance" initialRequest={source} initiallyOpen onSave={save} onCancel={vi.fn()}/>)
  click('Уточнить цели');click('Далее');click('Далее');finishGear();click('Показать план')
  await screen.findByRole('heading',{name:'Твой план'})
  click('Готово')
  expect(await screen.findByRole('alert')).toHaveProperty('textContent','Не сохранилось')
  expect(screen.getByRole('heading',{name:'Твой план'})).toBeTruthy()
  expect(screen.getByRole('button',{name:'Готово'})).toHaveProperty('disabled',false)
  expect(save).toHaveBeenCalledTimes(1)
})
