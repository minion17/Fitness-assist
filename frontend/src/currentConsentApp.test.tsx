import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import App from './App'
import { api } from './telegram'

const identity = vi.hoisted(() => ({ id: 556, first_name: 'Тест' }))
vi.mock('./telegram', async (orig) => ({
  ...await orig<typeof import('./telegram')>(),
  api: vi.fn(), publicGet: vi.fn().mockResolvedValue([]), tgUser: identity,
  tg: { initData: 'fixture' },
}))
afterEach(() => {
  cleanup(); localStorage.clear(); sessionStorage.clear(); vi.resetAllMocks()
})

test('published consent refreshes old profile rather than forcing a new questionnaire', async () => {
  window.scrollTo = () => {}
  const date = new Date().toLocaleDateString('sv-SE')
  const profile = { sex: 'male', birth_year: 1998, height_cm: 182, weight_kg: 78,
    activity: 'moderate', goal: 'maintenance', targets: { calories: 2200, protein: 130, fat: 60, carbs: 280 } }
  const base = {
    auth: { id: identity.id, progress: { xp: 0, level: 1, level_xp: 0, level_xp_needed: 100 },
      profile: null, recommended_program: null, settings: {
        program_id: null, consent: false, health_consent: false, ai_consent: false,
        documents: true, documents_version: '2026-12-27', privacy_url: '/legal/privacy',
      } },
    food_day: { date, items: [], totals: { kcal: 0, protein_g: 0, fat_g: 0, carbs_g: 0 } },
    water: { ml: 0, goal_ml: 0 }, week: { streak: 0, days: [] }, workout_logs: [],
    measurements: [], achievements: { items: [], new: [], freezes: 0 },
    programs: [], quests: null, ai: { enabled: false },
  }
  let accepted = false
  let bootCalls = 0
  vi.mocked(api).mockImplementation(async path => {
    if (path === '/api/consent') { accepted = true; return { consent: true } as never }
    if (path.startsWith('/api/bootstrap')) {
      bootCalls++
      return (accepted ? { ...base, auth: { ...base.auth, profile,
        settings: { ...base.auth.settings, consent: true } }, water: { ml: 250, goal_ml: 2000 } } : base) as never
    }
    return null
  })
  render(<App/>)
  await screen.findByRole('heading', { name: 'Перед началом' })
  fireEvent.click(screen.getByRole('checkbox', { name: /Принимаю соглашение/ }))
  fireEvent.click(screen.getByRole('checkbox', { name: /Согласен на обработку/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Продолжить' }))
  await waitFor(() => expect(bootCalls).toBeGreaterThanOrEqual(2))
  expect(vi.mocked(api)).toHaveBeenCalledWith('/api/consent', expect.objectContaining({ body: JSON.stringify({ health:false, ai:false, terms:true, main:true, documents_version:'2026-12-27' }) }))
  expect(await screen.findByRole('button', { name: 'Профиль' })).toBeTruthy()
  expect(screen.queryByRole('heading', { name: 'Перед началом' })).toBeNull()
})
