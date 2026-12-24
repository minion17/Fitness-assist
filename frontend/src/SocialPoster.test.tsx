import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import Month from './Month'
import League from './League'
import Challenges from './Challenges'
import { api } from './telegram'
vi.mock('./telegram', () => ({ api: vi.fn(), postJson: (b: unknown) => ({ method: 'POST', body: JSON.stringify(b) }), tg: undefined, tgUser: undefined }))
vi.mock('./story', () => ({ canStory: () => false, shareStory: vi.fn() }))
const mock = vi.mocked(api)
beforeEach(() => { mock.mockReset() })
afterEach(cleanup)

test('month: poster shows real progress, target and reward, and join updates it', async () => {
  const b = { emoji: '🔥', title: 'Месяц движения', goal: 20, unit: 'с тренировкой', hint: 'Тренируйся', month: '2026-12-01', ends_at: '2026-12-31T23:59:59Z', joined: false, total: 12, top: [], friends: [], me: null, last: null }
  mock.mockImplementation(async (path) => path.endsWith('/join') ? { ...b, joined: true, me: { rank: 7, score: 5, top_percent: 60 } } : b)
  render(<Month />)
  fireEvent.click(await screen.findByRole('button', { name: 'Участвовать' }))
  expect(await screen.findByRole('progressbar', { name: 'Прогресс челленджа' })).toHaveProperty('max', 20)
  expect(screen.getByText('25%')).toBeTruthy()
  expect(screen.getByText('+100 XP')).toBeTruthy()
})
test('league: personal position and XP, promotion/relegation identified without relying on color', async () => {
  mock.mockResolvedValue({ tier: 0, tier_name: 'Бронза', next_tier: 'Серебро', ends_at: '2027-01-01T00:00:00Z', promote: 1, demote: 1, members: [{ rank: 1, name: 'Ты', xp: 125, me: true }, { rank: 2, name: 'Аня', xp: 55, me: false }] })
  render(<League />)
  expect(await screen.findByText('Моё место')).toBeTruthy()
  expect(screen.getByText(/Зона повышения/)).toBeTruthy()
  expect(screen.getByText(/Зона понижения/)).toBeTruthy()
})
test('group challenge: failed creation keeps input and chosen friends', async () => {
  mock.mockImplementation(async (_path, opts) => { if (opts) throw new Error('Сеть недоступна'); return [] })
  render(<Challenges friends={[{ id: 2, name: 'Аня' }]} />)
  fireEvent.click(await screen.findByRole('button', { name: '+ Новый' }))
  fireEvent.click(screen.getByRole('button', { name: 'Аня' }))
  fireEvent.click(screen.getByRole('button', { name: 'Позвать (1)' }))
  await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Сеть недоступна'))
  expect(screen.getByRole('textbox', { name: 'Название челленджа' })).toBeTruthy()
})

test('social navigation: the friends area can be opened directly without scrolling the league ranking', async () => {
  const { default: Progress } = await import('./Progress')
  mock.mockImplementation(async (path) => path === '/api/league' ? {
    tier: 0, tier_name: 'Бронза', next_tier: 'Серебро', ends_at: '2027-01-01T00:00:00Z', promote: 5, demote: 0, members: []
  } : path === '/api/friends' ? { invite_link: null, board: [] } : path === '/api/duels' ? [] : null)
  render(<Progress canEdit achievements={[]} freezes={0} body={null} start="friends"/>)
  expect(await screen.findByRole('region', {name:'Друзья'})).toBeTruthy()
  expect(screen.queryByRole('region', {name:'Лига недели'})).toBeNull()
  fireEvent.click(screen.getByRole('button', {name:'Друзья'}))
  fireEvent.click(screen.getByRole('button', {name:'Лига'}))
  expect(await screen.findByRole('region', {name:'Лига недели'})).toBeTruthy()
  expect(screen.queryByRole('region', {name:'Друзья'})).toBeNull()
})
