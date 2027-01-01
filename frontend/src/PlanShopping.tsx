import { useState } from 'react'
import { Icon } from './icons'
import { plural } from './plural'
import './FoodJan01.css'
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
function byAisle(items: MealPlan['shopping']) {
  const groups = new Map<string, MealPlan['shopping']>()
  for (const item of items) {
    const key = INGREDIENTS[item.productId]?.category ?? 'Другие продукты'
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(item)
  }
  return [...groups.entries()].sort(([a],[b]) => aisle(a) - aisle(b) || a.localeCompare(b, 'ru'))
}

/** Copy the actual shopping basket (not the currently visible filter) as readable notes.
 * The same quantities/pack assumptions as the displayed list are preserved. */
export function shoppingText(items: MealPlan['shopping'], days?: number) {
  const title = days ? `Покупки на ${days} ${plural(days, 'день', 'дня', 'дней')}` : 'Список покупок'
  return [title, ...byAisle(items).map(([category, rows]) => [category, ...rows.map(i =>
    `${i.product} — ${qty(i.productId,i.grams)}${PIECES[i.productId] ? ` (≈ ${weight(i.grams)} нужно)` : ''}; фасовка по смете: ${packQty(i)}`
  )].join('\n'))].join('\n\n')
}

export default function PlanShopping({ items: all, canShare = false, days, home = new Set(), onHome, shop = 'magnit' }: {
  items: MealPlan['shopping']; canShare?: boolean; days?: number; shop?: Shop // the plan's shop: its search is offered first
  home?: ReadonlySet<string>; onHome?: (productId: string) => void // what's already at home: off the bill and the shared list
}) {
  const [category, setCategory] = useState('')
  const [buyAt, setBuyAt] = useState<SearchSite>(shop)
  const [copied, setCopied] = useState('')
  const [manualCopy, setManualCopy] = useState(false)
  const items = all.filter(i => !home.has(i.productId))
  const groups=byAisle(all)
  const categories=groups.map(([category])=>category)
  const filter = categories.includes(category) ? category : ''
  const text=shoppingText(items,days)
  const title=days ? `Покупки на ${days} ${plural(days, 'день', 'дня', 'дней')}` : 'Список покупок'
  async function copyList() {
    try {
      if(!navigator.clipboard?.writeText)throw Error('clipboard unavailable')
      await navigator.clipboard.writeText(text)
      setManualCopy(false)
      setCopied('Список скопирован. Можно вставить в заметки.')
    }catch{
      setManualCopy(true)
      setCopied('Буфер обмена недоступен. Выдели текст ниже и скопируй вручную.')
    }
  }
  return <details className="meal-result-shopping plan-basket jan-food-basket">
    <summary><span><small>На весь период</small><strong>Список продуктов</strong></span>
      <span className="plan-basket-count"><b className="plan-value">{items.length}</b> {plural(items.length,'позиция','позиции','позиций')}{all.length > items.length ? <small><b className="plan-value">{all.length-items.length}</b> дома</small> : ''}</span><span className="plan-basket-chevron" aria-hidden="true"><Chevron /></span>
    </summary>
    <div className="basket-tools">
      {onHome && <p>Отметь продукты, которые уже есть дома. Их стоимость и позиции будут исключены из списка покупок.</p>}
      {items.length > 0 && <button type="button" className="btn btn-ghost copy-list" onClick={()=>void copyList()}><Icon name="list" size={18}/><span>Скопировать весь список</span></button>}
      {copied && <p className="basket-copy-message" role="status">{copied}</p>}
      {manualCopy&&items.length>0&&<textarea className="basket-copy-text" aria-label="Текст списка покупок" value={text} readOnly rows={7} onFocus={e=>e.currentTarget.select()}/>}
      {canShare&&items.length>90&&<p>В одно сообщение в боте помещается до 90 позиций. Скопируй полный список выше.</p>}
      {canShare && items.length > 0 && items.length<=90 && <ShareList items={items} title={title} />}
    </div>
    {categories.length > 1 && <label className="basket-filter">Категория
      <select value={filter} onChange={e => setCategory(e.target.value)}>
        <option value="">Все продукты</option>{categories.map(c => <option key={c}>{c}</option>)}
      </select></label>}
    <div className="buy-online" role="radiogroup" aria-label="Где искать продукты онлайн">
      <span className="sub">Найти в магазине:</span>
      {(Object.keys(SEARCH_SITES) as SearchSite[]).map(s => <button type="button" key={s} role="radio" aria-checked={buyAt === s} onClick={() => setBuyAt(s)}>{SEARCH_SITES[s][0]}</button>)}
    </div>
    {groups.filter(([c]) => !filter || c === filter).map(([c,products]) => <section key={c}><h3>{c}<span className="plan-value">{products.filter(item=>!home.has(item.productId)).length}</span></h3>
      <ul>{products.map(item => {
        const have = home.has(item.productId)
        return <li key={item.productId} className={have ? 'at-home' : undefined}>
          {onHome ? <label className="basket-item-name"><input type="checkbox" checked={have} onChange={() => {onHome(item.productId);setCopied('');setManualCopy(false)}} aria-label={`${item.product}: есть дома`} /><span>{item.product}</span></label> : <span className="basket-item-name">{item.product}</span>}
          <div className={`basket-item-amount${onHome?' with-checkbox':''}`}><strong>{have ? 'Дома' : qty(item.productId,item.grams)}</strong>{!have&&<small className="basket-pack-qty">{PIECES[item.productId]?`${weight(item.grams)} нужно · `:''}{packQty(item)}</small>}</div>
          {!have && <a className="buy-link" href={shopSearch(buyAt, item.product)} target="_blank" rel="noreferrer" aria-label={`Найти «${item.product}»: ${SEARCH_SITES[buyAt][0]}`}>↗</a>}</li>
      })}</ul>
    </section>)}
    {!items.length&&<p role="status">Все продукты уже дома.</p>}
    <p className="basket-estimate-note">Вес — для покупки сырых продуктов; пересчёт из приготовленного веса и вес одной штуки примерные. Количество округляется вверх, фасовка взята из сметы и может отличаться в магазине. ↗ открывает поиск продукта на сайте магазина: добавь нужный в корзину там.</p>
  </details>
}
