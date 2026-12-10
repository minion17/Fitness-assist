import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { Mascot } from './Mascot'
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
function open() { render(<Mascot emotion="happy" />); const b = screen.getByRole('button'); fireEvent.load(b.querySelector('img')!); return b }
test('blinks after arrival, then at a randomized 3–5 second interval', () => {
  const b = open()
  act(() => vi.advanceTimersByTime(1499)); expect(b.getAttribute('data-eye-motion')).not.toBe('blink')
  act(() => vi.advanceTimersByTime(1)); expect(b.getAttribute('data-eye-motion')).toBe('blink')
  act(() => vi.advanceTimersByTime(400)); expect(b.getAttribute('data-eye-motion')).toBe('idle')
  act(() => vi.advanceTimersByTime(4000)); expect(b.getAttribute('data-eye-motion')).toBe('blink')
})
test('a tap animates one eye without replacing the emotion image', () => {
  const b = open(); const src = b.querySelector('img')!.getAttribute('src')
  fireEvent.click(b); expect(b.getAttribute('data-eye-motion')).toBe('wink'); expect(b.querySelector('img')!.getAttribute('src')).toBe(src)
})
test('leaving the viewport cancels blinking and returning starts a fresh arrival delay', () => {
  const b = open(); act(() => intersect(false)); act(() => vi.advanceTimersByTime(10000)); expect(b.getAttribute('data-eye-motion')).toBe('idle')
  act(() => intersect(true)); act(() => vi.advanceTimersByTime(1500)); expect(b.getAttribute('data-eye-motion')).toBe('blink')
})
test('hidden documents stop timers and reduced motion never schedules them', () => {
  const b = open(); const visibility = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
  fireEvent(document, new Event('visibilitychange')); act(() => vi.advanceTimersByTime(10000)); expect(b.getAttribute('data-eye-motion')).toBe('idle')
  visibility.mockReturnValue(false); fireEvent(document, new Event('visibilitychange')); act(() => vi.advanceTimersByTime(1500)); expect(b.getAttribute('data-eye-motion')).toBe('blink')
  cleanup(); reduced = true; const quiet = open(); act(() => vi.advanceTimersByTime(10000)); fireEvent.click(quiet); expect(quiet.getAttribute('data-eye-motion')).toBe('idle')
})

test('calm eyes use the approved smiling artwork rather than enlarged synthetic ovals', () => {
  render(<Mascot emotion="calm" />)
  const button = screen.getByRole('button')
  const eyes = button.querySelectorAll('.mascot-led-eye image')
  expect(eyes.length).toBe(2)
  for (const eye of eyes) expect(eye.getAttribute('href')).toBe('/images/mascot/nex-white.png')
})
