import { readdirSync } from 'node:fs'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import MascotSettings, { Mascot } from './Mascot'
import { dayMascotEmotion, MASCOT_EMOTIONS, MASCOT_SKINS, mascotImage, mascotLoop, readMascotSkin } from './mascotSkins'

afterEach(() => { cleanup(); vi.useRealTimers(); localStorage.removeItem('setly-mascot-skin') })

test('wardrobe previews the selected mascot, waves on tap and closes with Escape', () => {
  const close = vi.fn()
  render(<MascotSettings onClose={close} />)
  const mascot = screen.getByRole('button', { name: 'Некс: помахать' })
  fireEvent.click(mascot)
  const pulse = mascot.querySelector('.mascot-tap-glow')
  expect(mascot.querySelector('img')?.getAttribute('src')).toBe('/images/nex/white/happy.webp?v=test')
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
  expect(mascot.querySelector('img')?.getAttribute('src')).toBe('/images/nex/black/happy.webp?v=test')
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
  expect(mascot.querySelector('img')?.getAttribute('src')).toBe('/images/nex/white/celebrate.webp?v=test')
  fireEvent.click(mascot)
  expect(mascot.querySelector('img')?.getAttribute('src')).toBe('/images/nex/white/happy.webp?v=test')
  act(() => vi.advanceTimersByTime(2600))
  expect(mascot.querySelector('img')?.getAttribute('src')).toBe('/images/nex/white/celebrate.webp?v=test')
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
  expect(dayMascotEmotion({ progress: 60, hour: 23 })).toBe('rest')
  expect(dayMascotEmotion({ progress: 0, hour: 3 })).toBe('rest')
})

test('every skin has a loop and a still for every mood', () => {
  const files = new Set(readdirSync('public/images/nex', { recursive: true }).map(f => `/images/nex/${String(f).replaceAll('\\', '/')}?v=test`))
  for (const skin of MASCOT_SKINS) {
    for (const mood of [undefined, ...MASCOT_EMOTIONS.map(e => e.id)]) {
      if (mood !== 'rest') expect(files).toContain(mascotLoop(skin, mood))
      expect(files).toContain(mascotImage(skin, mood))
    }
    expect(files).toContain(mascotImage(skin, 'water'))
    if (skin.id === 'athlete') {
      expect(mascotLoop(skin, 'workout-done')).toContain('/athlete/gym.webp')
      expect(mascotLoop(skin, 'happy')).toContain('/athlete/wave.webp')
      expect(mascotLoop(skin, 'celebrate')).toContain('/athlete/party.webp')
      continue
    }
    for (const f of [`${skin.dir}/nap-body`, `${skin.dir}/nap-crest`, 'nap-pillow', 'nap-z']) expect(files).toContain(`/images/nex/${f}.webp?v=test`)
  }
})

test('sleeping NEX takes priority at night and retains the skin-specific sleeping loop', () => {
  for (const hour of [23, 0, 1, 5]) {
    expect(dayMascotEmotion({ progress: 100, hour, trained: true })).toBe('rest')
    expect(dayMascotEmotion({ progress: 0, hour, loading: true })).toBe('rest')
  }
  expect(dayMascotEmotion({ progress: 100, hour: 6 })).toBe('celebrate')
  expect(dayMascotEmotion({ progress: 100, hour: 22 })).toBe('celebrate')
  const view = render(<Mascot emotion="rest" skin={MASCOT_SKINS[2]} />)
  const mascot = screen.getByRole('button', { name: 'Некс: помахать' })
  fireEvent.click(mascot)
  const layers = [...mascot.querySelectorAll('.nex-nap img')]
  expect(layers.map(i => i.getAttribute('src'))).toContain('/images/nex/black/nap-body.webp?v=test')
  expect(mascot.querySelector('.nex-nap')?.hasAttribute('data-ready')).toBe(false) // the still shows until every layer is here
  layers.forEach(i => fireEvent.load(i))
  expect(mascot.querySelector('.nex-nap')?.hasAttribute('data-ready')).toBe(true)
  fireEvent.error(layers[0])
  expect(mascot.querySelector('img')?.getAttribute('src')).toBe('/images/nex/black/rest-still.webp?v=test')
  expect(mascot.querySelector('.mascot-tap-glow')).toBeNull()
  view.rerender(<Mascot emotion="happy" skin={MASCOT_SKINS[2]} />)
  expect(mascot.querySelector('img')?.getAttribute('src')).toBe('/images/nex/black/happy.webp?v=test')
})

test('failed animated resource uses still, hidden page and data saver skip loops',()=>{const original=Object.getOwnPropertyDescriptor(navigator,'connection'),visibility=Object.getOwnPropertyDescriptor(document,'visibilityState');Object.defineProperty(navigator,'connection',{configurable:true,value:{saveData:false}});Object.defineProperty(document,'visibilityState',{configurable:true,value:'visible'});try{const view=render(<Mascot emotion="happy"/>),image=()=>screen.getByAltText('Некс');expect(image().getAttribute('src')).toBe('/images/nex/white/happy.webp?v=test');fireEvent.error(image());expect(image().getAttribute('src')).toBe('/images/nex/white/happy-still.webp?v=test');fireEvent(window,new Event('online'));expect(image().getAttribute('src')).toBe('/images/nex/white/happy.webp?v=test');view.rerender(<Mascot emotion="calm"/>);expect(image().getAttribute('src')).toBe('/images/nex/white/calm.webp?v=test');Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'});fireEvent(document,new Event('visibilitychange'));expect(image().getAttribute('src')).toBe('/images/nex/white/calm-still.webp?v=test');Object.defineProperty(document,'visibilityState',{configurable:true,value:'visible'});fireEvent(document,new Event('visibilitychange'));expect(image().getAttribute('src')).toBe('/images/nex/white/calm.webp?v=test');view.unmount();Object.defineProperty(navigator,'connection',{configurable:true,value:{saveData:true}});render(<Mascot emotion="happy"/>);expect(image().getAttribute('src')).toBe('/images/nex/white/happy-still.webp?v=test')}finally{cleanup();if(original)Object.defineProperty(navigator,'connection',original);else Reflect.deleteProperty(navigator,'connection');if(visibility)Object.defineProperty(document,'visibilityState',visibility);else Reflect.deleteProperty(document,'visibilityState')}})
