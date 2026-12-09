import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import MascotSettings from './Mascot'
import { readMascotSkin } from './mascotSkins'

afterEach(() => { cleanup(); localStorage.removeItem('setly-mascot-skin') })

test('wardrobe previews the selected mascot, replays its wink and closes with Escape', () => {
  const close = vi.fn()
  render(<MascotSettings onClose={close} />)
  const mascot = screen.getByRole('button', { name: 'Персонаж SETLY: подмигнуть' })
  fireEvent.click(mascot)
  const wink = mascot.querySelector('.mascot-wink')
  expect(wink).toBeTruthy()
  fireEvent.click(mascot)
  expect(mascot.querySelector('.mascot-wink')).not.toBe(wink)
  const skin = screen.getByRole('button', { name: 'Образ: Классический' })
  fireEvent.click(skin)
  expect(skin.getAttribute('aria-pressed')).toBe('true')
  expect(localStorage.getItem('setly-mascot-skin')).toBe('original')
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(close).toHaveBeenCalledOnce()
})

test('a removed or unknown skin falls back to the original instead of a broken image', () => {
  localStorage.setItem('setly-mascot-skin', 'removed-skin')
  expect(readMascotSkin().src).toBe('/images/mascot/setly-original.png')
})
