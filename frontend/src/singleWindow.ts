import { tg, tgUser } from './telegram'

/** Without a connection Telegram keeps every tap on «Открыть приложение» and opens a window for each one when it's back.
 *  The windows find each other here: of those opened within BURST_MS only the newest (the one on top) stays. */
const BURST_MS = 30_000

export function keepOneWindow(opened = performance.timeOrigin, id = Math.random()) {
  if (!tg?.close || !tgUser || typeof BroadcastChannel === 'undefined') return
  const channel = new BroadcastChannel(`nextly-window-${tgUser.id}`) // per account: Telegram can hold several
  const hello = () => channel.postMessage({ opened, id })
  channel.onmessage = ({ data }: MessageEvent<{ opened: number; id: number }>) => {
    const newer = data.opened - opened || data.id - id
    if (newer < 0) hello() // an older window that started late: let it know about this one
    else if (data.opened - opened < BURST_MS) {
      channel.close()
      tg!.disableClosingConfirmation?.() // an open workout asks before closing; a duplicate must not
      tg!.close!()
    }
  }
  hello()
  return channel
}
