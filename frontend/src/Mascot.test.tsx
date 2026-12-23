import { readdirSync } from 'node:fs'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import MascotSettings from './Mascot'
import { dayMascotEmotion, MASCOT_EMOTIONS, MASCOT_SKINS, mascotImage, mascotLoop, readMascotSkin } from './mascotSkins'

afterEach(() => { cleanup(); vi.useRealTimers(); localStorage.removeItem('setly-mascot-skin') })

test('wardrobe previews the selected mascot, waves on tap and closes with Escape', () => {
  const close = vi.fn()
  render(<MascotSettings onClose={close} />)
  const mascot = screen.getByRole('button', { name: 'Некс: помахать' })
  fireEvent.click(mascot)
  const pulse = mascot.querySelector('.mascot-tap-glow')
  expect(mascot.querySelector('img')?.getAttribute('src')).toBe('/images/nex/white/happy.webp')
  fireEvent.click(mascot)
  expect(mascot.querySelector('.mascot-tap-glow')).not.toBe(pulse)
  const skin = screen.getByRole('button', { name: 'Образ: Классический' })
  fireEvent.click(skin)
  expect(skin.getAttribute('aria-pressed')).toBe('true')
  expect(localStorage.getItem('setly-mascot-skin')).toBe('original')
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(close).toHaveBeenCalledOnce()
})

test('a removed or unknown skin falls back to the original instead of a broken image', () => {
  localStorage.setItem('setly-mascot-skin', 'removed-skin')
  expect(readMascotSkin().id).toBe('original')
})

test('changing skin persists it and the preview keeps its colour on tap', () => {
  render(<MascotSettings onClose={() => {}} />)
  fireEvent.click(screen.getByRole('button', { name: 'Образ: Чёрный' }))
  expect(localStorage.getItem('setly-mascot-skin')).toBe('black')
  const mascot = screen.getByRole('button', { name: 'Некс: помахать' })
  fireEvent.click(mascot)
  expect(mascot.querySelector('img')?.getAttribute('src')).toBe('/images/nex/black/happy.webp')
  expect(screen.getByRole('group', { name: 'Предпросмотр эмоций' })).toBeTruthy()
  cleanup()
  render(<MascotSettings onClose={() => {}} />)
  expect(screen.getByRole('button', { name: 'Образ: Чёрный' }).getAttribute('aria-pressed')).toBe('true')
})

test('preview emotion returns after the temporary tap reaction', () => {
  vi.useFakeTimers()
  render(<MascotSettings onClose={() => {}} />)
  fireEvent.click(screen.getByRole('button', { name: 'Праздник' }))
  const mascot = screen.getByRole('button', { name: 'Некс: помахать' })
  expect(mascot.querySelector('img')?.getAttribute('src')).toBe('/images/nex/white/celebrate.webp')
  fireEvent.click(mascot)
  expect(mascot.querySelector('img')?.getAttribute('src')).toBe('/images/nex/white/happy.webp')
  act(() => vi.advanceTimersByTime(2600))
  expect(mascot.querySelector('img')?.getAttribute('src')).toBe('/images/nex/white/celebrate.webp')
})

test('morning starts calmly, completed days celebrate and rest is never treated as failure', () => {
  expect(dayMascotEmotion({ progress: 5, hour: 8 })).toBe('calm')
  expect(dayMascotEmotion({ progress: 35, hour: 12 })).toBe('encouraging')
  expect(dayMascotEmotion({ progress: 75, hour: 16 })).toBe('happy')
  expect(dayMascotEmotion({ progress: 120, hour: 23, trained: true })).toBe('celebrate')
  expect(dayMascotEmotion({ progress: 60, hour: 14, trained: true })).toBe('workout-done')
  expect(dayMascotEmotion({ progress: 5, hour: 23, restDay: true })).toBe('rest')
  expect(dayMascotEmotion({ progress: 5, hour: 21 })).toBe('sad')
  expect(dayMascotEmotion({ progress: 100, hour: 23, loading: true })).toBe('calm')
  expect(dayMascotEmotion({ progress: 60, hour: 23 })).toBe('rest')
  expect(dayMascotEmotion({ progress: 0, hour: 3 })).toBe('rest')
})

test('every skin has a loop and a still for every mood', () => {
  const files = new Set(readdirSync('public/images/nex', { recursive: true }).map(f => `/images/nex/${String(f).replaceAll('\\', '/')}`))
  for (const skin of MASCOT_SKINS) {
    for (const mood of [undefined, ...MASCOT_EMOTIONS.map(e => e.id)]) {
      expect(files).toContain(mascotLoop(skin, mood))
      expect(files).toContain(mascotImage(skin, mood))
    }
    expect(files).toContain(mascotImage(skin, 'water'))
  }
})
