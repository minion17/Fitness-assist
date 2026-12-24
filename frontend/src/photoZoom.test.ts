import { expect, test } from 'vitest'
import { MAX, settle, zoomAt } from './photoZoom'

const phone = { w: 390, h: 844 }, wide = { w: 900, h: 600 }

test('zooming keeps the point under the fingers in place', () => {
  const z = zoomAt({ s: 1, x: 0, y: 0 }, 2, 100, -50)
  expect(z).toEqual({ s: 2, x: -100, y: 50 }) // the spot 100 px right of the centre is still there
  expect(zoomAt(z, 1, 100, -50)).toEqual({ s: 1, x: 0, y: 0 })
  expect(zoomAt(z, 50, 0, 0).s).toBe(MAX)
})

test('a photo is never dragged off its edge, and the side that fits stays centred', () => {
  expect(settle({ s: 2, x: 9999, y: 9999 }, wide, phone)).toEqual({ s: 2, x: 195, y: 0 })
  expect(settle({ s: 0.3, x: 40, y: 40 }, wide, phone)).toEqual({ s: 1, x: 0, y: 0 })
})
