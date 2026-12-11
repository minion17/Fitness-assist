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
  fireEvent.load(button.querySelector('.mascot-face-plate')!)
  fireEvent.load(button.querySelector('.mascot-body-base')!)
}
function open(skin = MASCOT_SKINS[0]) { render(<Mascot skin={skin} emotion="happy" />); const b = screen.getByRole('button'); loadArtwork(b); return b }
test.each(MASCOT_SKINS)('$id keeps the original fallback until its separated body is loaded', skin => {
  render(<Mascot skin={skin} />)
  const b = screen.getByRole('button')
  fireEvent.load(b.querySelector('img')!)
  fireEvent.load(b.querySelector('.mascot-face-plate')!)
  act(() => vi.advanceTimersByTime(6000))
  expect(b.getAttribute('data-motion-active')).toBe('false')
  expect(b.querySelector('img')!.style.opacity).toBe('1')
  fireEvent.load(b.querySelector('.mascot-body-base')!)
  expect(b.querySelector('img')!.style.opacity).toBe('0')
  expect(b.getAttribute('data-motion-active')).toBe('true')
})
test.each(MASCOT_SKINS)('$id waits for its face underlay before starting the arrival blink', skin => {
  render(<Mascot skin={skin} />)
  const button = screen.getByRole('button')
  fireEvent.load(button.querySelector('img')!)
  fireEvent.load(button.querySelector('.mascot-body-base')!)
  act(() => vi.advanceTimersByTime(10000))
  expect(button.getAttribute('data-eye-motion')).toBe('idle')
  fireEvent.load(button.querySelector('.mascot-face-plate')!)
  act(() => vi.advanceTimersByTime(1499))
  expect(button.getAttribute('data-eye-motion')).toBe('idle')
  act(() => vi.advanceTimersByTime(1))
  expect(button.getAttribute('data-eye-motion')).toBe('blink')
})
test.each(MASCOT_SKINS)('$id blinks after arrival, then at a randomized 3–5 second interval', skin => {
  const b = open(skin)
  act(() => vi.advanceTimersByTime(1499)); expect(b.getAttribute('data-eye-motion')).not.toBe('blink')
  act(() => vi.advanceTimersByTime(1)); expect(b.getAttribute('data-eye-motion')).toBe('blink')
  act(() => vi.advanceTimersByTime(400)); expect(b.getAttribute('data-eye-motion')).toBe('idle')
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

test.each(MASCOT_SKINS)('$id replays its independent hand gesture on tap and keeps its original arm artwork', skin => {
  const b = open(skin)
  const gesture = b.querySelector('.mascot-body-reaction')
  expect(gesture).not.toBeNull()
  expect(b.querySelectorAll('.mascot-arm image')).toHaveLength(2)
  for (const image of b.querySelectorAll('.mascot-arm image')) expect(image.getAttribute('href')).toBe(skin.src)
  fireEvent.click(b)
  expect(b.querySelector('.mascot-body-reaction')).not.toBe(gesture)
  expect(b.getAttribute('data-eye-motion')).toBe('wink')
})

test('calm eyes use the approved smiling artwork rather than enlarged synthetic ovals', () => {
  render(<Mascot emotion="calm" />)
  const button = screen.getByRole('button')
  const eyes = button.querySelectorAll('.mascot-led-eye image')
  expect(eyes.length).toBe(2)
  for (const eye of eyes) expect(eye.getAttribute('href')).toBe('/images/mascot/nex-white.png')
})

test.each(['lime', 'black'])('%s blinks and winks using its own original eyes, even with a day emotion', id => {
  const skin = MASCOT_SKINS.find(item => item.id === id)!
  render(<Mascot skin={skin} emotion="sad" />)
  const button = screen.getByRole('button', { name: 'Некс: подмигнуть' })
  loadArtwork(button)
  const eyes = button.querySelectorAll('.mascot-led-eye image')
  expect(eyes.length).toBe(2)
  for (const eye of eyes) expect(eye.getAttribute('href')).toBe(`/images/mascot/nex-${id}.png`)
  act(() => vi.advanceTimersByTime(1500))
  expect(button.getAttribute('data-eye-motion')).toBe('blink')
  act(() => vi.advanceTimersByTime(400))
  fireEvent.click(button)
  expect(button.getAttribute('data-eye-motion')).toBe('wink')
  expect(button.querySelector('img')!.getAttribute('src')).toBe(`/images/mascot/nex-${id}.png`)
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
  act(() => vi.advanceTimersByTime(1499))
  expect(button.getAttribute('data-eye-motion')).toBe('idle')
  act(() => vi.advanceTimersByTime(1))
  expect(button.getAttribute('data-eye-motion')).toBe('blink')
})
