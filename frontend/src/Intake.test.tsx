import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import IntakeCard from './Intake'
import * as tg from './telegram'

afterEach(() => { cleanup(); vi.restoreAllMocks() })

it('без согласия на здоровье анкету не показываем, а предлагаем его включить; после согласия форма сохраняется и отправляет PDF', async () => {
  const calls: string[] = []
  vi.spyOn(tg, 'api').mockImplementation(async (url: string, init?: RequestInit) => {
    calls.push(`${init?.method ?? 'GET'} ${url}`)
    return url === '/api/intake' && !init ? { health_consent: false, data: null } : { ok: true }
  })
  render(<IntakeCard />)
  fireEvent.click(screen.getByText('Заполнить анкету'))
  await screen.findByText(/нужно отдельное согласие/)
  expect(screen.queryByText('Спортивный опыт')).toBeNull()
  fireEvent.click(screen.getByText('Разрешить и заполнить'))
  await screen.findByText('Спортивный опыт')
  fireEvent.click(screen.getByText('+ Добавить вид спорта'))
  fireEvent.change(screen.getByLabelText('Вид спорта'), { target: { value: 'Футбол' } })
  fireEvent.click(screen.getByRole('button', { name: 'Давление' }))
  fireEvent.click(screen.getByText('Сохранить и прислать PDF'))
  await waitFor(() => expect(screen.getByText(/Готовим PDF/)).toBeTruthy())
  expect(calls).toEqual(['GET /api/intake', 'POST /api/consent', 'PUT /api/intake', 'POST /api/intake/pdf'])
})
