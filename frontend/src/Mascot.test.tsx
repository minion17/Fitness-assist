import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import MascotSettings from './Mascot'
import { dayMascotEmotion, MASCOT_SKINS, mascotImage, readMascotSkin } from './mascotSkins'

afterEach(() => { cleanup(); vi.useRealTimers(); localStorage.removeItem('setly-mascot-skin') })

test('wardrobe previews the selected mascot, replays its wink and closes with Escape', () => {
  const close = vi.fn()
  render(<MascotSettings onClose={close} />)
  const mascot = screen.getByRole('button', { name: 'Некс: подмигнуть' })
  fireEvent.click(mascot)
  const pulse = mascot.querySelector('.mascot-tap-glow')
  expect(mascot.querySelector('img')?.getAttribute('src')).toBe('/images/mascot/v3/original-happy.webp')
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
  expect(readMascotSkin().src).toBe('/images/mascot/v3/original-happy.webp')
})

test('changing skin persists it and the preview keeps its colour on tap', () => {
  render(<MascotSettings onClose={() => {}} />)
  fireEvent.click(screen.getByRole('button', { name: 'Образ: Чёрный' }))
  expect(localStorage.getItem('setly-mascot-skin')).toBe('black')
  const mascot = screen.getByRole('button', { name: 'Некс: подмигнуть' })
  fireEvent.click(mascot)
  expect(mascot.querySelector('img')?.getAttribute('src')).toBe('/images/mascot/v3/black-happy.webp')
  expect(screen.queryByRole('group', { name: 'Предпросмотр эмоций' })).toBeNull()
  cleanup()
  render(<MascotSettings onClose={() => {}} />)
  expect(screen.getByRole('button', { name: 'Образ: Чёрный' }).getAttribute('aria-pressed')).toBe('true')
})

test('preview emotion returns after the temporary tap reaction', () => {
  vi.useFakeTimers()
  render(<MascotSettings onClose={() => {}} />)
  fireEvent.click(screen.getByRole('button', { name: 'Праздник' }))
  const mascot = screen.getByRole('button', { name: 'Некс: подмигнуть' })
  expect(mascot.querySelector('img')?.getAttribute('src')).toContain('v3/original-celebrate.webp')
  fireEvent.click(mascot)
  act(() => vi.advanceTimersByTime(900))
  expect(mascot.querySelector('img')?.getAttribute('src')).toContain('v3/original-celebrate.webp')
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
  for (const skin of MASCOT_SKINS.filter(skin => !skin.emotions)) expect(mascotImage(skin, 'sad')).toBe(skin.src)
})

test('athlete keeps its outfit across reload, scene changes and replays', () => {
  const mount = () => render(<MascotSettings onClose={() => {}} />)
  const first = mount()
  fireEvent.click(screen.getByRole('button', { name: 'Образ: Спортсмен' }))
  first.unmount()
  mount()
  const skin = readMascotSkin()
  expect(skin.id).toBe('athlete')
  for (const [button, clip] of [['Гантели', 'gym'], ['Кубок', 'party'], ['Кубок', 'party'], ['Приветствие', 'wave']]) {
    fireEvent.click(screen.getByRole('button', { name: button }))
    const nex = screen.getByRole('button', { name: 'Некс: подмигнуть' })
    const poster = nex.querySelector('img')!
    expect(poster.getAttribute('src')).toContain('v3/athlete-')
    fireEvent.load(poster)
    expect(nex.querySelector('.nex-motion')?.getAttribute('src')).toContain('athlete-' + clip + '.webp')
  }
})
