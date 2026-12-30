import { beforeEach, expect, test } from 'vitest'
import { restSoundOn, setRestSound, setSounds, soundsOn } from './haptics'

beforeEach(() => localStorage.clear())
test('the rest signal is on by default, the click is off, and an earlier "no sounds" is respected', () => {
  expect([restSoundOn(), soundsOn()]).toEqual([true, false])
  setSounds(false)
  expect(restSoundOn()).toBe(false)
  setRestSound(true)
  expect([restSoundOn(), soundsOn()]).toEqual([true, false])
})
