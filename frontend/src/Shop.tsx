// The shop: XP buys a streak freeze and a name style. The level, league and ratings count all XP ever earned.
import { useEffect, useState } from 'react'
import { api, postJson } from './telegram'
import { useBack } from './back'
import { Icon } from './icons'
import { haptic } from './haptics'
import { Skeletons } from './ui'
import { nameStyle } from './nameStyle'

type Style = { code: string; title: string; price: number; level: number; owned: boolean }
export type ShopState = {
  available: number; earned: number; level: number; worn: string | null
  freeze: { price: number; have: number; max: number; blocked: string | null }
  styles: Style[]; earn: { title: string; xp: number }[]
}
const xp = (n: number) => `${n.toLocaleString('ru-RU')} XP`

export default function Shop({ name, onChanged, onBack }: { name: string; onChanged: () => void; onBack: () => void }) {
  useBack(onBack)
  const [s, setS] = useState<ShopState | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [sure, setSure] = useState<string | null>(null) // the item asked about: a purchase can't be undone
  useEffect(() => { api<ShopState>('/api/shop').then((r) => r ? setS(r) : setError('Магазин откроется в Telegram')).catch(() => setError('Нет связи. Попробуй через минуту')) }, [])

  async function act(path: 'buy' | 'wear', code: string | null) {
    setBusy(true); setError(''); setSure(null)
    try {
      const r = await api<ShopState>(`/api/shop/${path}`, postJson({ code }))
      if (r) { setS(r); haptic('success'); onChanged() }
    } catch (e) { setError(e instanceof Error ? e.message : 'Не получилось. Попробуй ещё раз') }
    setBusy(false)
  }
  const buy = (code: string, title: string, price: number) => sure === code
    ? <div className="shop-sure" role="group" aria-label={`Купить: ${title}`}>
        <button className="btn" disabled={busy} onClick={() => act('buy', code)}>Купить за {xp(price)}</button>
        <button className="link" onClick={() => setSure(null)}>Отмена</button></div>
    : <button className="shop-price" disabled={busy || !s || s.available < price} aria-label={`${title}: ${xp(price)}`} onClick={() => setSure(code)}>{xp(price)}</button>

  return <>
    <div className="card-head"><h1>Магазин</h1><button className="link" onClick={onBack}>← Профиль</button></div>
    {error && <p className="error" role="alert">{error}</p>}
    {!s && !error && <Skeletons rows={3} />}
    {s && <>
      <section className="card shop-balance">
        <span className="sub">Можно потратить</span>
        <strong>{xp(s.available)}</strong>
        <p className="sub">Всего заработано {xp(s.earned)}. Покупки не снижают уровень, лигу и место в рейтинге.</p>
      </section>
      <section className="card shop-item">
        <Icon name="flame" size={26} />
        <div><b>Заморозка серии</b><small>Прикроет один пропущенный день. {s.freeze.blocked ?? `Сейчас ${s.freeze.have} из ${s.freeze.max}`}</small></div>
        {!s.freeze.blocked && buy('freeze', 'Заморозка серии', s.freeze.price)}
      </section>
      <section className="card shop-styles">
        <h2>Стиль <em>имени</em></h2>
        <p className="sub">Его видят друзья и соперники по лиге, а у твоей аватарки появится такое же кольцо.</p>
        {s.styles.map((i) => <div className="shop-item" key={i.code}>
          <i className={`shop-ring style-${i.code}`} aria-hidden="true" />
          <div><b className={nameStyle(i.code)}>{name}</b><small>{i.title}{i.owned ? '' : `, бесплатно с ${i.level} уровня`}</small></div>
          {i.owned
            ? <button className="shop-price" aria-pressed={s.worn === i.code} aria-label={`${i.title}: ${s.worn === i.code ? 'снять' : 'надеть'}`} disabled={busy} onClick={() => act('wear', s.worn === i.code ? null : i.code)}>{s.worn === i.code ? 'Снять' : 'Надеть'}</button>
            : buy(i.code, i.title, i.price)}
        </div>)}
      </section>
      <section className="card shop-earn">
        <h2>За что дают <em>XP</em></h2>
        <ul>{s.earn.map((e) => <li key={e.title}><span>{e.title}</span><b>+{e.xp}</b></li>)}</ul>
      </section>
    </>}
  </>
}
