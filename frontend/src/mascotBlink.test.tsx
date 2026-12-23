import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { Mascot } from './Mascot'
import { MASCOT_SKINS } from './mascotSkins'
let intersect: (visible: boolean) => void
let reduced = false
beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(Math, 'random').mockReturnValue(.5)
  vi.stubGlobal('matchMedia', () => ({ matches: reduced, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
  vi.stubGlobal('IntersectionObserver', class {
    constructor(cb: (entries: { isIntersecting: boolean }[]) => void) { intersect = visible => cb([{ isIntersecting: visible }]) }
    observe() { intersect(true) }
    disconnect() {}
  })
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); reduced = false })
function loadArtwork(button: HTMLElement) {
  fireEvent.load(button.querySelector('img')!)
}
function open(skin = MASCOT_SKINS[0]) {
  render(<Mascot skin={skin} emotion="happy" />)
  const b = screen.getByRole('button')
  loadArtwork(b)
  const arrival = b.querySelector('.nex-motion')
  if (arrival) fireEvent.load(arrival)
  act(() => vi.advanceTimersByTime(skin.waveMs ?? 1160))
  return b
}
test.each(MASCOT_SKINS)('$id keeps its poster until the transparent animation loads', skin => {
  render(<Mascot skin={skin} />)
  const b = screen.getByRole('button')
  loadArtwork(b)
  const poster = b.querySelector('img')!
  const wave = b.querySelector('.nex-motion')!
  expect(wave.getAttribute('src')).toContain(skin.id + '-wave.webp')
  expect(poster.style.opacity).toBe('1')
  fireEvent.load(wave)
  expect(poster.style.opacity).toBe('0')
  act(() => vi.advanceTimersByTime(skin.waveMs ?? 1160))
  expect(poster.style.opacity).toBe('1')
})
test.each([['celebrate', 'party'], ['workout-done', 'gym']] as const)('%s uses its own rendered scene', (emotion, name) => {
  render(<Mascot emotion={emotion} />)
  const b = screen.getByRole('button')
  loadArtwork(b)
  expect(b.querySelector('.nex-motion')?.getAttribute('src')).toContain(name + '.webp')
})
test.each(MASCOT_SKINS)('$id blinks after arrival, then at a randomized 3–5 second interval', skin => {
  const b = open(skin)
  act(() => vi.advanceTimersByTime(1499)); expect(b.getAttribute('data-eye-motion')).not.toBe('blink')
  act(() => vi.advanceTimersByTime(1)); expect(b.getAttribute('data-eye-motion')).toBe('blink')
  act(() => vi.advanceTimersByTime(155)); expect(b.getAttribute('data-eye-motion')).toBe('idle')
  act(() => vi.advanceTimersByTime(4000)); expect(b.getAttribute('data-eye-motion')).toBe('blink')
})
test.each(MASCOT_SKINS)('$id tap animates one eye without replacing the image', skin => {
  const b = open(skin); const src = b.querySelector('img')!.getAttribute('src')
  fireEvent.click(b); expect(b.getAttribute('data-eye-motion')).toBe('wink'); expect(b.querySelector('img')!.getAttribute('src')).toBe(src)
})
test.each(MASCOT_SKINS)('$id leaving the viewport cancels blinking and returning starts a fresh arrival delay', skin => {
  const b = open(skin); act(() => intersect(false)); act(() => vi.advanceTimersByTime(10000)); expect(b.getAttribute('data-eye-motion')).toBe('idle')
  expect(b.getAttribute('data-motion-active')).toBe('false')
  act(() => intersect(true)); act(() => vi.advanceTimersByTime(1500)); expect(b.getAttribute('data-eye-motion')).toBe('blink')
  expect(b.getAttribute('data-motion-active')).toBe('true')
})
test.each(MASCOT_SKINS)('$id stops timers when hidden and respects reduced motion', skin => {
  const b = open(skin); const visibility = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
  fireEvent(document, new Event('visibilitychange')); act(() => vi.advanceTimersByTime(10000)); expect(b.getAttribute('data-eye-motion')).toBe('idle')
  visibility.mockReturnValue(false); fireEvent(document, new Event('visibilitychange')); act(() => vi.advanceTimersByTime(1500)); expect(b.getAttribute('data-eye-motion')).toBe('blink')
  cleanup(); reduced = true; const quiet = open(skin); act(() => vi.advanceTimersByTime(10000)); fireEvent.click(quiet); expect(quiet.getAttribute('data-eye-motion')).toBe('idle')
  expect(quiet.getAttribute('data-motion-active')).toBe('false')
})

test.each(MASCOT_SKINS)('$id replays the matching animation on tap', skin => {
  const b = open(skin)
  fireEvent.click(b)
  const wave = b.querySelector('.nex-motion')
  expect(wave?.getAttribute('src')).toContain(skin.id + '-wave.webp')
  fireEvent.click(b)
  expect(b.querySelector('.nex-motion')).not.toBe(wave)
})

test('switching skins during a wink resets motion and starts a fresh arrival delay', () => {
  const { rerender } = render(<Mascot skin={MASCOT_SKINS[1]} />)
  const button = screen.getByRole('button')
  loadArtwork(button)
  fireEvent.click(button)
  expect(button.getAttribute('data-eye-motion')).toBe('wink')
  rerender(<Mascot skin={MASCOT_SKINS[2]} />)
  expect(button.getAttribute('data-eye-motion')).toBe('idle')
  act(() => vi.advanceTimersByTime(6000))
  expect(button.getAttribute('data-eye-motion')).toBe('idle')
  loadArtwork(button)
  act(() => vi.advanceTimersByTime(1160 + 1499))
  expect(button.getAttribute('data-eye-motion')).toBe('idle')
  act(() => vi.advanceTimersByTime(1))
  expect(button.getAttribute('data-eye-motion')).toBe('blink')
})
