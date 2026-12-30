import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import Shop, { type ShopState } from './Shop'
import { api } from './telegram'

vi.mock('./telegram', async (orig) => ({ ...await orig<typeof import('./telegram')>(), api: vi.fn() }))
afterEach(() => { cleanup(); vi.resetAllMocks() })
const state: ShopState = { available: 900, earned: 5400, level: 13, worn: null, freeze: { price: 300, have: 0, max: 2, blocked: null },
  styles: [{ code: 'neon', title: 'Неон', price: 800, level: 10, owned: true }, { code: 'flame', title: 'Пламя', price: 1000, level: 15, owned: false }],
  earn: [{ title: 'Норма воды', xp: 10 }] }

test('buying asks first, spends once and refreshes; too expensive is disabled', async () => {
  const changed = vi.fn()
  vi.mocked(api).mockResolvedValueOnce(state).mockResolvedValueOnce({ ...state, available: 600, freeze: { ...state.freeze, have: 1, blocked: 'Следующую можно купить через 7 дн.' } })
  render(<Shop name="Егор" onChanged={changed} onBack={vi.fn()} />)
  const freeze = await screen.findByRole('button', { name: /Заморозка серии: 300/ })
  expect((screen.getByRole('button', { name: /Пламя/ }) as HTMLButtonElement).disabled).toBe(true)
  fireEvent.click(freeze)
  expect(api).toHaveBeenCalledTimes(1) // nothing is spent by the first tap
  fireEvent.click(screen.getByRole('button', { name: 'Купить за 300 XP' }))
  await waitFor(() => expect(changed).toHaveBeenCalledOnce())
  expect(api).toHaveBeenLastCalledWith('/api/shop/buy', expect.objectContaining({ body: JSON.stringify({ code: 'freeze' }) }))
  expect(screen.getByText('600 XP')).toBeTruthy()
  expect(screen.getByText(/через 7 дн/)).toBeTruthy()
})
