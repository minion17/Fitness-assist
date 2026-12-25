import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import Faq from './Faq'
import * as tg from './telegram'

afterEach(() => vi.restoreAllMocks())

test('FAQ page: topics filter the questions, search narrows them, a tap shows the answer', async () => {
  vi.spyOn(tg, 'api').mockResolvedValue({
    topics: [{ id: 'a', title: 'Набор' }, { id: 'b', title: 'Сон' }],
    items: [{ id: 1, topic: 'a', q: 'Сколько белка?', a: 'Около 2 г на кг.', src: 'Sports Medicine, 2022', mine: 'Твоя норма 157 г.' }, { id: 2, topic: 'b', q: 'Сколько спать?', a: '7–9 часов.' }],
  })
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  const back = vi.fn()
  render(<Faq onBack={back} />)
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.getByRole('heading', { name: 'Частые вопросы?' })).toBeTruthy()
  expect(document.querySelector('.faq-nex image')).toBeTruthy()
  expect(document.querySelector('.faq-nex circle')).toBeNull()
  await screen.findByText('Выбери тему')
  expect(screen.queryByText('Сколько спать?')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Сон' }))
  expect(screen.queryByText('Сколько белка?')).toBeNull()
  expect(screen.getByText('Сколько спать?')).toBeTruthy()
  fireEvent.change(screen.getByLabelText('Поиск по вопросам'), { target: { value: 'белк' } })
  fireEvent.click(screen.getByRole('button', { name: 'Искать во всех темах' }))
  expect(screen.getByText('Сколько белка?')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Все темы' }))
  fireEvent.click(screen.getByRole('button', { name: 'Все вопросы' }))
  expect(screen.getByText('Сколько спать?')).toBeTruthy()
  fireEvent.change(screen.getByLabelText('Поиск по вопросам'), { target: { value: 'белк' } })
  expect(screen.queryByText('Сколько спать?')).toBeNull()
  fireEvent.click(screen.getByText('Сколько белка?'))
  await waitFor(() => expect(screen.getByText('Около 2 г на кг.')).toBeTruthy())
  expect(screen.getByText('Исследование: Sports Medicine, 2022')).toBeTruthy()
  expect(screen.getByText('Твоя норма 157 г.')).toBeTruthy()
  const question = screen.getByRole('button', { name: 'Сколько белка?' })
  expect(question.getAttribute('aria-expanded')).toBe('true')
  fireEvent.click(question)
  expect(question.getAttribute('aria-expanded')).toBe('false')
  fireEvent.click(screen.getByRole('button', { name: /Назад/ }))
  expect(back).toHaveBeenCalledOnce()
})
