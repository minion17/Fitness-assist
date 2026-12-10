import { Icon } from './icons'
// «Что тебе нравится?» as a deck: one dish at a time, swipe right (or ❤️) for «хочу чаще», left (or ✕) for «не моё».
import { useRef, useState } from 'react'
import DishPhoto from './DishPhoto'

type Dish = { id: string; name: string; meal: string }
type Vote = 'like' | 'dislike'
const KIND: Record<string, string> = { breakfast: 'Завтрак', snack: 'Перекус', lunch: 'Обед', dinner: 'Ужин', main: 'Обед или ужин' }
const ROUND = 15 // a round of cards; «Ещё блюда» deals the next
const FLING = 80 // px of drag that counts as a swipe

/** Breakfasts, mains and snacks in turn, so the first cards already show all kinds. */
function deal(recipes: Dish[], skip: ReadonlySet<string>): Dish[] {
  const groups = ['breakfast', 'main', 'snack'].map(k => recipes.filter(r => !skip.has(r.id) && (k === 'main' ? r.meal !== 'breakfast' && r.meal !== 'snack' : r.meal === k)))
  const out: Dish[] = []
  for (let i = 0; groups.some(g => g[i]); i++) for (const g of groups) if (g[i]) out.push(g[i])
  return out.slice(0, ROUND)
}

export default function TasteDeck({ recipes, liked, disliked, onVote }: {
  recipes: Dish[]; liked: string[]; disliked: string[]; onVote: (id: string, vote: Vote | null) => void
}) {
  const [deck, setDeck] = useState(() => deal(recipes, new Set([...liked, ...disliked])))
  const [at, setAt] = useState(0)
  const [dx, setDx] = useState(0)
  const start = useRef<number | null>(null)
  const card = deck[at]
  const vote = (v: Vote) => { if (!card) return; onVote(card.id, v); setAt(at + 1); setDx(0) }
  const undo = () => { if (!at) return; onVote(deck[at - 1].id, null); setAt(at - 1) }
  if (!card) {
    const more = deal(recipes, new Set([...liked, ...disliked, ...deck.map(d => d.id)]))
    return <div className="taste-deck taste-done" role="status">
      <p><b>Готово!</b> Хочу: {liked.length} · не моё: {disliked.length}</p>
      {more.length > 0 && <button className="btn btn-ghost" onClick={() => { setDeck(more); setAt(0) }}>Ещё блюда</button>}
      {at > 0 && <button className="link" onClick={undo}>Вернуть последнее</button>}
    </div>
  }
  return <div className="taste-deck">
    <div className="taste-card" style={{ transform: `translateX(${dx}px) rotate(${dx / 20}deg)` }}
      onPointerDown={e => { start.current = e.clientX; (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId) }}
      onPointerMove={e => { if (start.current !== null) setDx(e.clientX - start.current) }}
      onPointerUp={() => { start.current = null; if (dx > FLING) vote('like'); else if (dx < -FLING) vote('dislike'); else setDx(0) }}
      onPointerCancel={() => { start.current = null; setDx(0) }}>
      <DishPhoto id={card.id} name={card.name} alt={`Блюдо: ${card.name}`} />
      {dx > 20 && <i className="taste-stamp like" aria-hidden="true">Хочу</i>}
      {dx < -20 && <i className="taste-stamp nope" aria-hidden="true">Не моё</i>}
      <span className="taste-card-copy"><small>{KIND[card.meal] ?? ''} · {at + 1} из {deck.length}</small><strong>{card.name}</strong></span>
    </div>
    <div className="taste-actions">
      <button className="taste-btn nope" aria-label={`Не моё: ${card.name}`} onClick={() => vote('dislike')}><Icon name="close" size={24} /></button>
      {at > 0 && <button className="link" onClick={undo}>Отменить</button>}
      <button className="taste-btn like" aria-label={`Хочу чаще: ${card.name}`} onClick={() => vote('like')}><Icon name="heart" size={24} filled /></button>
    </div>
  </div>
}
