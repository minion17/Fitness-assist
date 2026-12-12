import { fireEvent, render, screen, waitFor, cleanup } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { findRecipeTemplates, recipeDraft } from './recipeDiscovery'
import { INGREDIENTS } from './mealCatalog'
import RecipeEditor from './Recipe'
import { api } from './telegram'
vi.mock('./telegram', () => ({ api: vi.fn(), postJson: (body: unknown) => ({ method: 'POST', body: JSON.stringify(body) }) }))
afterEach(() => { cleanup(); vi.clearAllMocks() })

it('находит существующие домашние блюда и готовые основы с весом порции', () => {
 expect(findRecipeTemplates('салат оливье домашний 150 г').map(r => r.id)).toContain('olivier-light')
 expect(findRecipeTemplates('рис вареный без масла 200 г').map(r => r.id)).toContain('plain-boiled-rice')
 expect(findRecipeTemplates('овсянка на воде домашняя').map(r => r.id)).toContain('oatmeal-water')
 expect(findRecipeTemplates('рис вареный без масла 150,5 г').map(r => r.id)).toContain('plain-boiled-rice')
 expect(findRecipeTemplates('щи домашние').length).toBeGreaterThan(0)
 expect(findRecipeTemplates('гречка сухая')).toEqual([])
 expect(findRecipeTemplates('сыр президент')).toEqual([])
})
it('не подменяет исходный продукт другой жирностью, брендом или состоянием', async () => {
 const t = findRecipeTemplates('рис вареный без масла')[0]
 const wrong = { ...INGREDIENTS.rice, id: 1, brand: null, kcal: 999 }
 const draft = await recipeDraft(t, async () => [wrong])
 expect(draft.ingredients).toEqual([])
 expect(draft.missingIngredients).toEqual([{ name: INGREDIENTS.rice.name, grams: 70 }])
})
it('создаёт новый рецепт только после указания готового выхода', async () => {
 const t = findRecipeTemplates('рис вареный без масла')[0]
 const draft = await recipeDraft(t, async () => [{ ...INGREDIENTS.rice, id: 1, brand: null }])
 const saved = vi.fn()
 render(<RecipeEditor draft={draft} onSaved={saved} onCancel={vi.fn()} />)
 fireEvent.click(screen.getByRole('button', { name: 'Сохранить рецепт' }))
 expect(screen.getByRole('alert').textContent).toContain('Взвесь готовое блюдо')
 expect(api).not.toHaveBeenCalled()
 fireEvent.change(screen.getByText('Вес готового, г').parentElement!.querySelector('input')!, { target: { value: '210' } })
 vi.mocked(api).mockResolvedValue({ id: 88, name: draft.name })
 fireEvent.click(screen.getByRole('button', { name: 'Сохранить рецепт' }))
 await waitFor(() => expect(saved).toHaveBeenCalled())
 const [url, options] = vi.mocked(api).mock.calls[0]
 expect(url).toBe('/api/recipes')
 expect(JSON.parse(String(options?.body))).toEqual({ name: draft.name, ingredients: [{ product_id: 1, grams: 70 }], cooked_g: 210, servings: null })
})
it('требует выбрать реальную карточку для неподтверждённого ингредиента', async () => {
 const draft = await recipeDraft(findRecipeTemplates('рис вареный без масла')[0], async () => [])
 render(<RecipeEditor draft={draft} onSaved={vi.fn()} onCancel={vi.fn()} />)
 fireEvent.click(screen.getByRole('button', { name: 'Сохранить рецепт' }))
 expect(screen.getByRole('alert').textContent).toContain('Выбери продукты')
 expect(api).not.toHaveBeenCalled()
 expect(screen.getByRole('button', { name: /Рис басмати.*выбрать продукт/ })).toBeTruthy()
})
