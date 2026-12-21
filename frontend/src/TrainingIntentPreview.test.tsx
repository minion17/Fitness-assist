import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import TrainingIntentPreview from './TrainingIntentPreview'
import { api } from './telegram'

vi.mock('./telegram', () => ({
  api: vi.fn(),
  postJson: (body: unknown) => ({ method: 'POST', body: JSON.stringify(body) }),
}))

it('sends only checked equipment, previews the priority, and saves only when asked', async () => {
  vi.mocked(api).mockResolvedValue({
    goal_label: 'Поддерживать форму', explanation: 'Без обязательной прибавки',
    days: [{ name: 'Всё тело', estimated_minutes: 25, exercises: [
      { exercise_id: 7, name: 'Жим штанги лежа', sets: 2, reps: '6-8', rest_seconds: 120, priority: true },
    ] }],
  })
  const save = vi.fn().mockResolvedValue(undefined)
  render(<TrainingIntentPreview profileGoal="maintenance" onSave={save} />)
  fireEvent.click(screen.getByText('Собрать под себя · тестовый подбор'))
  fireEvent.change(screen.getByLabelText('Силовой приоритет'), { target: { value: 'bench' } })
  fireEvent.click(screen.getByLabelText('Штанга'))
  fireEvent.click(screen.getByRole('button', { name: 'Показать план' }))
  expect(api).toHaveBeenCalledWith('/api/programs/generate/preview', {
    method: 'POST', body: JSON.stringify({ goal: 'maintain', priority: 'bench', equipment: ['Штанга'] }),
  })
  expect(await screen.findByText('Жим штанги лежа')).toBeTruthy()
  expect(save).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить новой программой' }))
  await waitFor(() => expect(save).toHaveBeenCalledWith({
    adaptive: true, name: 'Мой план · Поддерживать форму', days: [{ name:'Всё тело', exercises:[
      { exercise_id:7, sets:2, reps:'6-8', rest_seconds:120 },
    ] }],
  }))
})
