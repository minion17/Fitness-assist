import { useEffect, useState } from 'react'
import type { Product } from './types'
import './RetailCatalog.css'

const safeSource = (url: string) => { try { return new URL(url).protocol === 'https:' } catch { return false } }
const storageLabel = { frozen: 'замороженный продукт', chilled: 'охлаждённый продукт', ambient: 'без замораживания; температуру смотрите на упаковке' }
const preparationLabel = { raw: 'сырой продукт', ready: 'готовый продукт', requires_cooking: 'требуется приготовление' }
const quantity = (value: number | null | undefined) => value == null ? 'нет данных' : `${value.toLocaleString('ru-RU')} г`
export function RetailInfo({ product: p }: { product: Product }) {
  if (!p.retail_key) return null
  return <div className="retail-info">
    <p>{p.stores?.join(', ')}</p>
    <p>На 100 г · Сахар: {quantity(p.sugar_g)} · Соль: {quantity(p.salt_g)} · Клетчатка: {quantity(p.fiber_g)}</p>
    {p.storage_state && <p>Хранение: {storageLabel[p.storage_state]}</p>}
    {p.preparation_state && <p>Готовность: {preparationLabel[p.preparation_state]}</p>}
    {p.state_conflict && <p className="sub">Состояние в источниках различается — проверь упаковку.</p>}
    {p.manufacturer && <p>Производитель: {p.manufacturer}</p>}
    <p className="sub">Данные сверены с источником магазина. Упаковка и рецептура могут отличаться — сверяй этикетку.</p>
    <div className="retail-source-links">{p.sources?.filter((s) => safeSource(s.url)).map((s, i) => <a key={`${s.url}-${i}`} href={s.url} target="_blank" rel="noopener noreferrer">{s.store}{s.observed_date ? ` · ${s.observed_date}` : ''} ↗</a>)}</div>
    {p.barcode && <p>Штрихкод: {p.barcode}</p>}
  </div>
}

export default function RetailCatalog({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState('')
  const [rows, setRows] = useState<Product[]>([])
  const [status, setStatus] = useState<'idle' | 'loading' | 'done' | 'error'>('idle')
  const [selected, setSelected] = useState<number | null>(null)
  useEffect(() => {
    const text = q.trim()
    if (text.length < 2) { setRows([]); setStatus('idle'); return }
    const ctrl = new AbortController()
    setStatus('loading')
    const timer = setTimeout(() => {
      fetch(`/api/products/search?q=${encodeURIComponent(text)}&retail_only=true`, { signal: ctrl.signal })
        .then(async (r) => { if (!r.ok) throw new Error('search'); return await r.json() as Product[] })
        .then((items) => { if (!ctrl.signal.aborted) { setRows(items); setStatus('done') } })
        .catch(() => { if (!ctrl.signal.aborted) { setRows([]); setStatus('error') } })
    }, 250)
    return () => { clearTimeout(timer); ctrl.abort() }
  }, [q])
  return <div className="retail-catalog">
    <button className="link" onClick={onClose}>← Питание</button>
    <h1>Каталог продуктов</h1>
    <p className="sub">Один товар — список магазинов. Здесь доступны позиции, прошедшие проверку источников и КБЖУ; спорные карточки исключены.</p>
    <label className="field"><span>Найти продукт</span><input type="search" maxLength={100} value={q} onChange={(e) => { setQ(e.target.value); setSelected(null) }} placeholder="Молоко, гречка, название бренда" /></label>
    <p className="sub">Выбирай нужную жирность и состояние: сырой, варёный или готовый продукт. КБЖУ относятся к 100 г выбранного варианта.</p>
    {status === 'idle' && <p className="sub">Введи хотя бы две буквы.</p>}
    {status === 'loading' && <p role="status">Ищем…</p>}
    {status === 'error' && <p role="alert">Поиск недоступен. Проверь подключение к серверу.</p>}
    {status === 'done' && !rows.length && <div role="status"><p>Подтверждённых товаров по этому запросу пока нет.</p><p className="sub">Для домашнего блюда открой «Питание» → добавление еды → «Рецепт»: укажи ингредиенты и массу готового блюда. Для покупки можно добавить свой продукт по этикетке.</p></div>}
    {status === 'done' && rows.map((p) => <section className="card" key={p.id}>
      <button className="retail-result" onClick={() => setSelected(selected === p.id ? null : p.id)} aria-expanded={selected === p.id}>
        <strong>{p.name}</strong><span>{p.stores?.join(', ')}</span>
        <span>{p.kcal} ккал · Б {p.protein_g} · Ж {p.fat_g} · У {p.carbs_g} — на 100 г</span>
      </button>
      {selected === p.id && <RetailInfo product={p} />}
    </section>)}
    {status === 'done' && rows.length === 40 && <p className="sub">Показаны первые 40 совпадений. Уточни бренд или фасовку.</p>}
  </div>
}
