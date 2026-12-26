import { useState } from 'react'
import { haptic } from './haptics'
import { INGREDIENTS, PIECES, SEARCH_SITES, shopSearch, type SearchSite, type Shop } from './mealCatalog'
import type { MealPlan } from './mealPrototype'
import { api, postJson } from './telegram'
import { Chevron } from './ui'

const weight = (g: number) => {const grams=Math.ceil(g-1e-9);return grams>=1000?`${(grams/1000).toString().replace('.',',')} кг`:`${grams} г`}
/** Nominal piece weights are estimates. Always round UP to avoid promising less
 * than the recipe requires. Telegram's quantity field is limited to 20 chars. */
const qty = (id: string, g: number) => PIECES[id] ? `${Math.max(1,Math.ceil(g/PIECES[id]-1e-9))} шт` : weight(g)
const packQty=(item:MealPlan['shopping'][number])=>item.weightBasis==='drained'?`${item.packs} бан. × ${weight(item.packNetGrams??item.packGrams)} (≈ ${weight(item.packGrams)} без заливки в каждой)`:`${item.packs} уп. × ${weight(item.packGrams)}`

/** The list goes to a chat as one message with a button per item: in the family group whoever buys it ticks it off. */
function ShareList({ items, title }: { items: MealPlan['shopping']; title: string }) {
  const [chats, setChats] = useState<{ id: number; title: string }[] | null>(null)
  const [sent, setSent] = useState('')
  const [error, setError] = useState('')
  const open = () => api<{ id: number; title: string }[]>('/api/shopping/chats').then((r) => setChats(r ?? [])).catch(() => setError('Нет связи. Попробуй ещё раз'))
  const send = (groupId: number | null, where: string) => {
    haptic('success')
    setError('')
    api('/api/shopping/share', postJson({ group_id: groupId, title, items: items.map((i) => ({ name: i.product.slice(0, 60), qty: qty(i.productId, i.grams) })) }))
      .then(() => setSent(where)).catch(() => setError('Не отправилось. Попробуй ещё раз'))
  }
  if (sent) return <p className="sub pos" role="status">Список отправлен {sent}. Купленное отмечают прямо в сообщении, список обновится у всех.</p>
  if (!chats) return <><button className="btn btn-ghost share-list" onClick={open}>Отправить список в чат</button>{error && <p className="error" role="alert">{error}</p>}</>
  return (
    <div className="share-list-to">
      <p className="sub">Куда отправить? Покупки отмечаются кнопками прямо в сообщении.</p>
      {chats.map((c) => <button key={c.id} className="btn btn-ghost" onClick={() => send(c.id, `в чат «${c.title}»`)}>{c.title}</button>)}
      <button className="btn btn-ghost" onClick={() => send(null, 'тебе в чат с Nextly')}>Себе в чат с Nextly</button>
      {!chats.length && <p className="sub">Чтобы покупать вместе с семьёй, добавь Nextly в общий чат (команда /group в боте) и нажмите там «Участвую».</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  )
}

/** Sections in the order of a walk through a supermarket: produce at the door, chilled meat and fish at the back. */
const AISLES = ['Овощи', 'Фрукты и ягоды', 'Хлеб и выпечка', 'Крупы и гарниры', 'Бобовые', 'Масла и соусы', 'Соусы и приправы',
  'Орехи и семена', 'Сухофрукты', 'Молочные продукты', 'Яйца', 'Мясо и птица', 'Рыба и морепродукты']
const aisle = (c: string) => { const i = AISLES.indexOf(c); return i < 0 ? AISLES.length : i }

/** The whole list as text, one product per line: pasted into a shop's chat or a notes app, or read to Алиса in Лавка. */
function copyList(items: MealPlan['shopping'], done: (note: string) => void) {
  const text = items.map(i => `${i.product} — ${qty(i.productId,i.grams)}${PIECES[i.productId] ? ` (≈ ${weight(i.grams)} нужно)` : ''}; фасовка по смете: ${packQty(i)}`).join('\n')
  navigator.clipboard?.writeText(text).then(() => done('Список скопирован: вставь его в заметки или в чат с магазином.'), () => done('Не получилось скопировать. Отправь список в чат кнопкой ниже.'))
    ?? done('Не получилось скопировать. Отправь список в чат кнопкой ниже.')
}

export default function PlanShopping({ items: all, canShare = false, days, home = new Set(), onHome, shop = 'magnit' }: {
  items: MealPlan['shopping']; canShare?: boolean; days?: number; shop?: Shop // the plan's shop: its search is offered first
  home?: ReadonlySet<string>; onHome?: (productId: string) => void // what's already at home: off the bill and the shared list
}) {
  const [category, setCategory] = useState('')
  const [buyAt, setBuyAt] = useState<SearchSite>(shop)
  const [copied, setCopied] = useState('')
  const items = all.filter(i => !home.has(i.productId))
  const groups = new Map<string, typeof all>()
  for (const item of all) {
    const key = INGREDIENTS[item.productId]?.category ?? 'Другие продукты'
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(item)
  }
  const categories = [...groups.keys()].sort((a, b) => aisle(a) - aisle(b) || a.localeCompare(b, 'ru'))
  const filter = groups.has(category) ? category : ''
  return <><details className="meal-result-shopping plan-basket">
    <summary><span><small>На весь период</small><strong>Список продуктов</strong></span>
      <span className="plan-basket-count">{items.length} поз.{all.length > items.length ? ` · ${all.length - items.length} дома` : ''}</span><span className="plan-basket-chevron" aria-hidden="true"><Chevron /></span>
    </summary>
    {onHome && <p className="sub">Отметь, что уже есть дома: уберём из суммы и из списка для чата.</p>}
    {categories.length > 1 && <label className="basket-filter">Категория
      <select value={filter} onChange={e => setCategory(e.target.value)}>
        <option value="">Все продукты</option>{categories.map(c => <option key={c}>{c}</option>)}
      </select></label>}
    <div className="buy-online" role="radiogroup" aria-label="Где искать продукты онлайн">
      <span className="sub">Найти в магазине:</span>
      {(Object.keys(SEARCH_SITES) as SearchSite[]).map(s => <button type="button" key={s} role="radio" aria-checked={buyAt === s} onClick={() => setBuyAt(s)}>{SEARCH_SITES[s][0]}</button>)}
    </div>
    {categories.filter(c => !filter || c === filter).map(c => <section key={c}><h3>{c}</h3>
      <ul>{groups.get(c)!.map(item => {
        const have = home.has(item.productId)
        return <li key={item.product} className={have ? 'at-home' : undefined}>
          {onHome ? <label><input type="checkbox" checked={have} onChange={() => onHome(item.productId)} aria-label={`${item.product}: есть дома`} />{item.product}</label> : <span>{item.product}</span>}
          <strong>{have ? 'дома' : <>{qty(item.productId,item.grams)}<small className="basket-pack-qty">{PIECES[item.productId]?`${weight(item.grams)} нужно · `:''}{packQty(item)}</small></>}</strong>
          {!have && <a className="buy-link" href={shopSearch(buyAt, item.product)} target="_blank" rel="noreferrer" aria-label={`Найти «${item.product}»: ${SEARCH_SITES[buyAt][0]}`}>↗</a>}</li>
      })}</ul>
    </section>)}
    <p>Вес — для покупки сырых продуктов; пересчёт из приготовленного веса и вес одной штуки примерные. Количество округляется вверх, фасовка взята из сметы и может отличаться в магазине. ↗ открывает поиск продукта на сайте магазина: добавь нужный в корзину там.</p>
    {items.length > 0 && <button type="button" className="btn btn-ghost copy-list" onClick={() => copyList(items, setCopied)}>Скопировать весь список</button>}
    {copied && <p className="sub" role="status">{copied}</p>}
  </details>
  {canShare&&items.length>90&&<p className="sub">Для одного сообщения в боте доступно до 90 позиций. Скопируй полный список выше.</p>}
  {canShare && items.length > 0 && items.length<=90 && <ShareList items={items} title={days ? `Покупки на ${days} ${days === 1 ? 'день' : days < 5 ? 'дня' : 'дней'}` : 'Список покупок'} />}
  </>
}
