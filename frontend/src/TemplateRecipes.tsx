import { useState } from 'react'
import { findRecipeTemplates, recipeDraft, type Template } from './recipeDiscovery'
import type { RecipeDraft } from './Recipe'
import type { Product } from './types'
import { api } from './telegram'

export default function TemplateRecipes({ query, onDraft }: { query: string; onDraft: (draft: RecipeDraft) => void }) {
 const recipes = findRecipeTemplates(query)
 const [busy, setBusy] = useState(false)
 const [error, setError] = useState('')
 async function open(r: Template) {
  setBusy(true); setError('')
  try {
   const draft = await recipeDraft(r, async name => await api<Product[]>(`/api/products/search?q=${encodeURIComponent(name)}&quiet=1`) ?? [])
   onDraft(draft)
  } catch (e) { setError(e instanceof Error ? e.message : 'Не удалось загрузить ингредиенты') }
  finally { setBusy(false) }
 }
 if (!recipes.length) return null
 return <section aria-label="Шаблоны домашних блюд">
  <h3>Домашние блюда</h3><p className="sub">Выбери рецепт, уточни состав и взвесь готовое блюдо.</p>
  {recipes.map(r => <button type="button" className="row row-btn" disabled={busy} key={r.id} onClick={() => open(r)}><span className="row-main">{r.name}</span><span className="row-end">Уточнить состав</span></button>)}
  {busy && <p role="status">Проверяем ингредиенты…</p>}
  {error && <p role="alert" className="error">{error}</p>}
 </section>
}
