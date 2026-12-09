// «Nextly на экране телефона»: offered on Home from the 3rd day of use, once, where Telegram can add the icon.
import { useEffect, useState } from 'react'
import { addToHomeScreen, homeScreenStatus } from './device'
import { tg } from './telegram'

const FIRST = 'nextly-first-open'
const DONE = 'nextly-home-screen-offer'
const DAYS = 2 // full days since the first open: by then the app is a habit worth an icon

export default function HomeScreenOffer() {
  const [show, setShow] = useState(false)
  useEffect(() => {
    let first = 0
    try {
      if (localStorage.getItem(DONE)) return
      first = Number(localStorage.getItem(FIRST)) || Date.now()
      localStorage.setItem(FIRST, String(first))
    } catch { return }
    if (Date.now() - first < DAYS * 864e5) return
    homeScreenStatus().then(s => setShow(s === 'missed'))
  }, [])
  useEffect(() => {
    const added = () => close()
    tg?.onEvent?.('homeScreenAdded', added)
    return () => tg?.offEvent?.('homeScreenAdded', added)
  }, [])
  const close = () => { setShow(false); try { localStorage.setItem(DONE, '1') } catch { /* private mode */ } }
  if (!show) return null
  return <section className="card home-screen-offer">
    <span><b>Nextly на экране телефона</b><small className="sub">Открывай одним касанием, как обычное приложение</small></span>
    <button className="btn btn-side" onClick={() => { addToHomeScreen(); close() }}>Добавить</button>
    <button className="icon-btn" aria-label="Не сейчас" onClick={close}>✕</button>
  </section>
}
