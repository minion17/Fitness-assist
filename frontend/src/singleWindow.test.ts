import { expect, test, vi } from 'vitest'

// the account comes from the signed string (telegram.ts), not from initDataUnsafe
const signed = (id: number) => new URLSearchParams({ user: JSON.stringify({ id }), hash: 'a'.repeat(64) }).toString()

test('ten windows opened by queued taps leave the newest one; an older session is not touched', async () => {
  const closed: string[] = []
  const channels: { close(): void }[] = []
  const open = async (name: string, at: number, user = 1) => {
    vi.resetModules()
    vi.stubGlobal('Telegram', { WebApp: { initData: signed(user), close: () => closed.push(name) } })
    const { keepOneWindow } = await import('./singleWindow')
    channels.push(keepOneWindow(at)!)
  }
  const now = 1_000_000
  await open('an hour ago', now - 3_600_000)
  await open('another account', now, 2)
  for (const i of [3, 0, 9, 1, 2, 4, 8, 5, 7, 6]) await open(`w${i}`, now + i * 400) // they don't start in order
  await vi.waitFor(() => expect(closed).toHaveLength(9))
  await new Promise(r => setTimeout(r, 50))
  expect(closed.sort()).toEqual(['w0', 'w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'w7', 'w8'])
  channels.forEach(c => c.close())
  vi.unstubAllGlobals()
})
