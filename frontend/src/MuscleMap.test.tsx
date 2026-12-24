import { cleanup, render } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import { BodySex } from './bodyShape'
import { FIGURE } from './muscleFigure'
import MuscleMap from './MuscleMap'

afterEach(cleanup)

test('the map draws the body of the profile sex, a man without a profile', () => {
  const outline = (ui: React.ReactNode) => { const { container, unmount } = render(ui); const d = container.querySelector('.muscle-base path')!.getAttribute('d'); unmount(); return d }
  expect(outline(<MuscleMap primary={['chest']} />)).toBe(FIGURE.male.front.outline)
  expect(outline(<BodySex value="female"><MuscleMap primary={['chest']} /></BodySex>)).toBe(FIGURE.female.front.outline)
})

test('both figures highlight the same muscles', () => {
  for (const side of ['front', 'back'] as const) expect(Object.keys(FIGURE.female[side].zones).sort()).toEqual(Object.keys(FIGURE.male[side].zones).sort())
})
