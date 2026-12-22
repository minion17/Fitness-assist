import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import Faq from './Faq'
import * as tg from './telegram'

afterEach(() => vi.restoreAllMocks())

test('the FAQ card opens a sheet: topics filter the questions, search narrows them, a tap shows the answer', async () => {
  vi.spyOn(tg, 'api').mockResolvedValue({
    topics: [{ id: 'a', title: 'Набор' }, { id: 'b', title: 'Сон' }],
    items: [{ id: 1, topic: 'a', q: 'Сколько белка?', a: 'Около 2 г на кг.' }, { id: 2, topic: 'b', q: 'Сколько спать?', a: '7–9 часов.' }],
  })
  render(<Faq />)
  fireEvent.click(screen.getByText('Частые вопросы?'))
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
})
