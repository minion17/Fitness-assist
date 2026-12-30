// Instant on-device product search; the server remains the final authority.
import { api, tgUser } from './telegram'
import type { Product } from './types'
import terms from './catalogSearchTerms.json'

const MAX_AGE = 24 * 3600e3
type Local = Product & { mine?: boolean }
type Store = { at: number; items: Local[] }
let mem: Store | null = null
let memKey: string | null = null
const accountKey = () => Number.isSafeInteger(tgUser?.id) && tgUser?.id !== 0 ? `setly-catalog-v2:${tgUser?.id}` : null

/** Products seen this session, enough to draw an entry before the server replies. */
const remembered = new Map<number, Product>()
export const known = { get(id: number) { store(); return remembered.get(id) }, get size() { store(); return remembered.size } }
function store(): Store {
  const key = accountKey()
  if (key !== memKey || !mem) {
    remembered.clear()
    memKey = key
    mem = null
    if (key) {
      try {
        const candidate = JSON.parse(localStorage.getItem(key) || 'null')
        if (candidate && typeof candidate.at === 'number' && Array.isArray(candidate.items)) mem = candidate
      } catch { /* broken or blocked */ }
    }
    // Never use the legacy unscoped cache: ownership of its records is unknown.
    mem ??= { at: 0, items: [] }
  }
  return mem
}
function save(s: Store) {
  const key = accountKey()
  if (!key) return
  store()
  mem = s
  try { localStorage.setItem(key, JSON.stringify(s)) } catch { /* full or private mode: memory only */ }
}
export function remember(p: Product) {
  store()
  if (accountKey()) remembered.set(p.id, p)
}
export function eaten(p: Product) {
  if (!accountKey()) return
  remember(p)
  const s = store()
  save({ ...s, items: [{ ...p, mine: true }, ...s.items.filter((i) => i.id !== p.id)] })
}
export async function syncCatalog(force = false) {
  const key = accountKey()
  if (!key || (!force && Date.now() - store().at < MAX_AGE)) return
  const items = await api<Local[]>('/api/products/local')
  if (items && key === accountKey()) save({ at: Date.now(), items })
}

const norm = (s: string) => s.toLocaleLowerCase('ru-RU').replaceAll('ё', 'е').replace(/[‐‑–—]/g, '-').trim()
const identity = new Map<string, string[]>(terms.identity.flatMap(group => group.map(word => [word, group] as [string, string[]])))
const exact = (word: string) => identity.has(word) || /^\d+(?:[.,]\d+)?%?$/.test(word)
const stem = (word: string) => {
  if (exact(word) || !/^[а-я]+$/.test(word)) return word
  const ending = terms.endings.find(e => word.endsWith(e) && word.length - e.length >= 3)
  return ending ? word.slice(0, -ending.length) : word
}
const variants = (word: string): string[] => {
  if (/^\d+[.,]\d+%?$/.test(word)) return [...new Set([word, word.replace(',', '.'), word.replace('.', ',')])]
  const mapped = (terms.english as Record<string, string>)[word]
  const synonyms = terms.synonyms as Record<string, string[]>
  return [...new Set([word, ...(identity.get(word) ?? []), ...(synonyms[word] ?? []), ...(mapped ? [mapped, ...(synonyms[mapped] ?? [])] : [])])]
}
const escape = (word: string) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const queryAliases = terms.identity.flatMap(group => group.slice(1).filter(alias => alias.includes(' ') || alias.includes('&') || /^\d+[a-zа-я]/.test(alias)).map(alias => [alias, group[0]] as const)).sort((a,b) => b[0].length-a[0].length)
const queryWords = (text: string) => {
  let query = norm(text).replace(/\bcottage\s+cheese\b/g, 'творог').replace(/\s*&\s*/g, ' & ')
  for (const [alias, canonical] of queryAliases) {
    query = query.replace(new RegExp(`(^|[^a-zа-я0-9])${escape(alias).replaceAll(' ', '\\s+')}(?=$|[^a-zа-я0-9])`, 'g'), (_match, prefix) => prefix + canonical)
  }
  return query.match(/без добавленного сахара|без сахара|[a-zа-я]+(?:-[a-zа-я0-9]+)*|\d+(?:[.,]\d+)?%?/g) ?? []
}
const boundary = '[^0-9a-zа-я]'
const hit = (q: string, name: string, whole = false, start = false) => {
  const body = escape(q)
  return new RegExp(`${start ? '^' : `(^|${boundary})`}${body}${whole || exact(q) ? `(${boundary}|$)` : ''}`).test(name)
}
const matches = (word: string, name: string) => variants(word).some(v => hit(stem(v), name))
export function wordHit(word: string, names: string[]) { return matches(norm(word), norm(names.join(' '))) }
const supplementsOnly = (words: string[], p: Product) => !(words.length === 1 && ['коллаген','collagen','креатин','creatine'].includes(words[0])) || p.category === 'Спортивное питание' || (Boolean(accountKey()) && p.category === 'Мои продукты')

export function localSearch(text: string, limit = 12): Product[] {
  const words = queryWords(text)
  if (!words.length || words.join('').length < 2) return []
  const hits: { p: Local; rank: number }[] = []
  const first = variants(words[0]!)
  for (const p of store().items) {
    const title = norm(p.name)
    const name = norm(`${p.name} ${p.brand ?? ''}`)
    if (!supplementsOnly(words, p) || !words.every(w => matches(w, name))) continue
    const tier = first.some(v => hit(v, title, true, true)) ? 0 : first.some(v => hit(v, name, true)) ? 4 : first.some(v => hit(stem(v), title, false, true)) ? 8 : 12
    hits.push({ p, rank: tier + (p.mine ? 0 : 2) + (p.brand ? 1 : 0) })
  }
  hits.sort((a, b) => a.rank - b.rank || a.p.name.length - b.p.name.length)
  return hits.slice(0, limit).map(h => h.p)
}
export function fits(p: Product, text: string): boolean {
  const words = queryWords(text)
  const name = norm(`${p.name} ${p.brand ?? ''}`)
  return words.length > 0 && supplementsOnly(words, p) && words.every(w => matches(w, name))
}
