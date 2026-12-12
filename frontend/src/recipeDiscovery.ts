import { INGREDIENTS, RECIPES } from './mealCatalog'
import type { Product } from './types'
import type { RecipeDraft } from './Recipe'

export type Template = typeof RECIPES[number]
const norm = (s: string) => s.toLowerCase().replaceAll('ё', 'е').replace(/[^а-яa-z0-9 ]/gu, ' ').replace(/\s+/g, ' ').trim()
const aliases: Record<string, string[]> = {
 'plain-boiled-potato': ['картофель отварной без масла'],
 'home-potato-mash': ['пюре картофельное'],
 'home-plain-omelette': ['омлет'],
 'home-wheat-pancakes': ['блины'],
 'home-carbonara-ham': ['паста карбонара'],
 'home-plain-meatballs': ['тефтели'],
 'home-millet-milk': ['каша пшенная на молоке'],
 'plain-baked-mackerel': ['скумбрия запеченная'],
 'plain-boiled-rice': ['рис вареный без масла'],
 'oatmeal-water': ['овсяная каша на воде', 'овсянка на воде', 'каша овсяная готовая'],
 'plain-boiled-chicken': ['курица филе вареное', 'куриная грудка отварная'],
 'plain-cooked-pasta': ['макароны вареные без масла'],
 'plain-cooked-buckwheat': ['гречка вареная на воде'],
 'plain-cooked-barley': ['перловка вареная'],
 'plain-baked-potato': ['картофель печеный'],
 'steamed-chicken-cutlets': ['котлеты куриные'],
 'shuba-light': ['сельдь под шубой'],
 'vinaigrette': ['винегрет'], 'olivier-light': ['оливье'],
}
export function findRecipeTemplates(query: string): Template[] {
 const q = norm(query.replace(/\d+(?:[.,]\d+)?\s*(?:кг|гр|г|мл|л)(?![а-я])/giu, ''))
  .split(' ').filter(w => !['домашний', 'домашняя', 'домашнее', 'домашние', 'салат'].includes(w)).join(' ')
 if (q.length < 2) return []
 return RECIPES.filter(r => [r.name, ...(aliases[r.id] ?? [])].some(name => {
  const n = norm(name)
  return n === q || n.startsWith(q + ' ')
 })).slice(0, 5)
}
/** Resolve exact ingredient identities, never substitute a similar brand or a raw/cooked state. */
export async function recipeDraft(template: Template, search: (name: string) => Promise<Product[]>): Promise<RecipeDraft> {
 const ingredients = await Promise.all(template.ingredients.map(async i => {
  const source = INGREDIENTS[i.product]
  const rows = await search(source.name)
  const p = rows.find(p => norm(p.name) === norm(source.name) &&
   (['kcal', 'protein_g', 'fat_g', 'carbs_g'] as const).every(k => Math.abs(p[k] - source[k]) < .001))
  if (!p) return { missing: { name: source.name, grams: i.grams } }
  return { resolved: { product_id: p.id, name: p.name, grams: i.grams, kcal: p.kcal, protein_g: p.protein_g, fat_g: p.fat_g, carbs_g: p.carbs_g } }
 }))
 return { name: template.name, ingredients: ingredients.flatMap(i => i.resolved ? [i.resolved] : []), missingIngredients: ingredients.flatMap(i => i.missing ? [i.missing] : []), instructions: template.instructions, requireYield: true }
}
