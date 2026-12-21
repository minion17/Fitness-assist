import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import TrainingIntentPreview from './TrainingIntentPreview'
import { api } from './telegram'

vi.mock('./telegram', () => ({
  api: vi.fn(),
  postJson: (body: unknown) => ({ method: 'POST', body: JSON.stringify(body) }),
}))

afterEach(cleanup)

it('sends only checked equipment, previews the priority, and saves only when asked', async () => {
  vi.mocked(api).mockResolvedValue({
    goal_label: 'Поддерживать форму', explanation: 'Без обязательной прибавки', cycle_weeks: 8,
    strength_target: { exercise_id: 7, reps: 8, weight_kg: 75 },
    days: [{ name: 'Всё тело', estimated_minutes: 25, exercises: [
      { exercise_id: 7, name: 'Жим штанги лежа', sets: 2, reps: '6-8', rest_seconds: 120, priority: true, load_step_kg: 2.5 },
    ] }],
  })
  const save = vi.fn().mockResolvedValue(undefined)
  render(<TrainingIntentPreview profileGoal="maintenance" onSave={save} />)
  fireEvent.click(screen.getByText('Собрать адаптивную программу'))
  fireEvent.change(screen.getByLabelText('Силовой приоритет'), { target: { value: 'bench' } })
  fireEvent.click(screen.getByLabelText('Штанга'))
  fireEvent.change(screen.getByLabelText('Минимальный шаг общего веса штанги'), { target: { value: '2.5' } })
  fireEvent.click(screen.getByText('Задать измеримую цель'))
  fireEvent.change(screen.getByLabelText('Целевой вес штанги, кг'), { target: { value: '75' } })
  fireEvent.change(screen.getByLabelText('Сколько повторов в подходе'), { target: { value: '8' } })
  fireEvent.click(screen.getByRole('button', { name: 'Показать план' }))
  expect(api).toHaveBeenCalledWith('/api/programs/generate/preview', {
    method: 'POST', body: JSON.stringify({ goal: 'maintain', priority: 'bench', equipment: ['Штанга'], cycle_weeks: 8, barbell_step_kg: 2.5, target_reps: 8, target_weight_kg: 75 }),
  })
  expect(await screen.findByText('Жим штанги лежа')).toBeTruthy()
  expect(save).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить новой программой' }))
  await waitFor(() => expect(save).toHaveBeenCalledWith({
    adaptive: true, training_intake:{ priority:"bench", benchmarks:{}, target_reps:8, target_weight_kg:75 }, cycle_weeks: 8, strength_target: { exercise_id: 7, reps: 8, weight_kg: 75 }, name: 'Мой план · Поддерживать форму', days: [{ name:'Всё тело', exercises:[
      { exercise_id:7, sets:2, reps:'6-8', rest_seconds:120, load_step_kg: 2.5 },
    ] }],
  }))
})

it('shows saved strength benchmarks and changes questions immediately with the focus', () => {
  render(<TrainingIntentPreview profileGoal="maintenance" onSave={vi.fn()} initialIntake={{
    priority:'powerlifting', benchmarks:{bench:{reps:8,weight_kg:60}},
  }} />)
  expect((screen.getByLabelText('Жим лёжа: текущий вес, кг') as HTMLInputElement).value).toBe('60')
  expect(screen.getByLabelText('Присед: текущие повторы')).toBeTruthy()
  expect(screen.getByLabelText('Становая тяга: текущие повторы')).toBeTruthy()
  fireEvent.change(screen.getByLabelText('Силовой приоритет'), { target: { value: 'pushups' } })
  expect(screen.queryByLabelText('Жим лёжа: текущий вес, кг')).toBeNull()
  expect(screen.getByLabelText('Отжимания: текущие повторы')).toBeTruthy()
})
