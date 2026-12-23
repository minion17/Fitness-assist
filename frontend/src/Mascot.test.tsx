import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import MascotSettings, { Mascot } from './Mascot'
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
  expect(dayMascotEmotion({ progress: 120, hour: 20, trained: true })).toBe('celebrate')
  expect(dayMascotEmotion({ progress: 60, hour: 14, trained: true })).toBe('workout-done')
  expect(dayMascotEmotion({ progress: 5, hour: 23, restDay: true })).toBe('rest')
  expect(dayMascotEmotion({ progress: 5, hour: 21 })).toBe('sad')
  expect(dayMascotEmotion({ progress: 100, hour: 18, loading: true })).toBe('calm')
  for (const skin of MASCOT_SKINS.filter(skin => !skin.emotions)) expect(mascotImage(skin, 'sad')).toBe(skin.src)
})

test('night mode takes priority over progress, workout and loading and preserves selected skin',()=>{
 for(const hour of [23,0,1,5]){
   expect(dayMascotEmotion({progress:100,hour,trained:true})).toBe('rest')
   expect(dayMascotEmotion({progress:0,hour,loading:true})).toBe('rest')
 }
 expect(dayMascotEmotion({progress:100,hour:6})).toBe('celebrate')
 expect(dayMascotEmotion({progress:100,hour:22})).toBe('celebrate')
 expect(mascotImage(MASCOT_SKINS[0],'rest')).toContain('original-rest.webp')
 expect(mascotImage(MASCOT_SKINS[1],'rest')).toContain('lime-blink.webp')
 expect(mascotImage(MASCOT_SKINS[2],'rest')).toContain('black-blink.webp')
})

test('a sleeping NEXT cannot play an arrival wave or blink, even after the image loads',()=>{
 vi.useFakeTimers()
 const view=render(<Mascot emotion="rest" skin={MASCOT_SKINS[2]} />)
 const mascot=screen.getByRole('button',{name:'Некс: подмигнуть'})
 fireEvent.load(screen.getByRole('img',{name:'Некс'}))
 act(()=>vi.advanceTimersByTime(6000))
 fireEvent.click(mascot)
 expect(mascot.querySelector('.nex-motion')).toBeNull()
 expect(mascot.querySelector('.mascot-sleep-letters')).toBeTruthy()
 expect(screen.getByRole('img',{name:'Некс'}).getAttribute('src')).toContain('black-blink.webp')
 view.rerender(<Mascot emotion="happy" skin={MASCOT_SKINS[2]} />)
 expect(screen.getByRole('img',{name:'Некс'}).getAttribute('src')).toContain('black-happy.webp')
})
