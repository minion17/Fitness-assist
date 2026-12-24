/** Where a full-screen photo stands: its scale over «fits the screen», and the shift of its centre in pixels. */
export type Zoom = { s: number; x: number; y: number }
type Size = { w: number; h: number }
export const MAX = 5
const between = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

export const fit = (photo: Size, box: Size) => Math.min(box.w / photo.w, box.h / photo.h)

/** Never smaller than the screen allows, never dragged past its own edge: no empty bands beside a large photo. */
export function settle(z: Zoom, photo: Size, screen: Size): Zoom {
  const s = between(z.s, 1, MAX), k = fit(photo, screen) * s
  const dx = Math.max(0, (photo.w * k - screen.w) / 2), dy = Math.max(0, (photo.h * k - screen.h) / 2)
  return { s, x: between(z.x, -dx, dx) + 0, y: between(z.y, -dy, dy) + 0 }
}

/** To the scale `s`, keeping the point under the fingers (from the screen's centre) where it is. */
export const zoomAt = (z: Zoom, s: number, px: number, py: number): Zoom => {
  const k = between(s, 1, MAX) / z.s
  return { s: z.s * k, x: px - (px - z.x) * k, y: py - (py - z.y) * k }
}
