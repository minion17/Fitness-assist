import { Icon } from './icons'
import { useEffect, useRef, useState } from 'react'
import { forWhom, whyDish, type MealPlan, type PlanInput, type cookingAmounts } from './mealPrototype'
import { ingredientWeightState } from './mealCatalog'
import './MealDay.css'
import './FoodJan01.css'
import { useBack } from './back'
import { Chevron } from './ui'
import DishPhoto from './DishPhoto'
import RecipePhoto from './RecipePhoto'

type Day = MealPlan['days'][number]
type Meal = Day['meals'][number]
export const labels = { breakfast: 'Завтрак', lunch: 'Обед', snack: 'Перекус', dinner: 'Ужин' }
type Option = { meal: Meal; plan: MealPlan }

type CookingAmounts=ReturnType<typeof cookingAmounts>

export function RecipeCard({ meal, batch = false, error, onClose, options, onPick, swaps, onSwap, cookingAmounts }: {
  meal: Meal; batch?: boolean; error?: string; onClose: () => void
  options?: () => Option[] // other dishes for this meal, best first: shown on «Заменить блюдо»
  onPick?: (plan: MealPlan) => void
  swaps?: (productId: string) => { id: string; name: string }[] // what an ingredient can be swapped for
  onSwap?: (from: string, to: string) => void
  cookingAmounts?:CookingAmounts
}) {
  const [swapping, setSwapping] = useState<string | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const [choices, setChoices] = useState<Option[] | null>(null)
  const [failed, setFailed] = useState('')
  const openChoices = () => {
    try { setChoices(options!().slice(0, 3)); setFailed('') } catch (e) { setFailed(e instanceof Error ? e.message : 'Другого варианта не нашлось.') }
  }
  useEffect(() => {
    const element = dialog.current!
    const trigger = document.activeElement
    if (typeof element.showModal === 'function') element.showModal()
    else element.setAttribute('open', '')
    return () => {
      if (typeof element.close === 'function') element.close()
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true })
    }
  }, [])
  const steps = meal.instructions.split(/(?:^|\s)\d+\.\s+/).filter(Boolean)
  return <dialog ref={dialog} className="plan-recipe" aria-labelledby="plan-recipe-title"
    onCancel={event => { event.preventDefault(); onClose() }}
    onClick={event => { if (event.target === dialog.current) onClose() }}>
    <div className="plan-recipe-scroll">
      <button autoFocus className="plan-recipe-close" aria-label="Закрыть рецепт" onClick={onClose}>×</button>
      <div className="plan-recipe-body">
        <div className="plan-recipe-header"><RecipePhoto id={meal.id} name={meal.name}/><div>
        <span className="plan-slot">{labels[meal.meal]}{forWhom(meal) && ` · ${forWhom(meal)}`}{meal.minutes ? ` · ${meal.minutes} мин` : ''}</span>
        {meal.repeat && <p className="sub">{meal.meal === 'lunch' && !batch ? 'Это блюдо из вчерашней готовки.' : 'Приготовлено заранее, вместе с партией.'}</p>}
        <h2 id="plan-recipe-title">{meal.name}</h2></div></div>
        <dl className="plan-nutrients" aria-label="КБЖУ одной порции">
          {[[meal.nutrition.kcal, 'ккал'], [meal.nutrition.protein_g, 'белки, г'], [meal.nutrition.fat_g, 'жиры, г'], [meal.nutrition.carbs_g, 'углеводы, г']].map(([value, label]) =>
            <div key={label}><dt className="plan-accent-label">{label}</dt><dd className="plan-value">{value}</dd></div>)}
        </dl>
        <section className="meal-result-ingredients"><h3>Ингредиенты на порцию</h3>
          {meal.ingredients.map(i => {
            const alternatives = swaps && onSwap ? swaps(i.productId).filter(x=>!meal.ingredients.some(j=>j.productId===x.id)) : []
            return <div key={i.productId ?? i.product} className="ingredient-row">
              <span>{i.product}{ingredientWeightState(i.productId)&&<small className="ingredient-weight-state">{ingredientWeightState(i.productId)}</small>}</span><span>{i.grams} г{alternatives.length > 0 && <button className="link ingredient-swap" aria-expanded={swapping === i.productId}
                aria-label={`Заменить: ${i.product}`} onClick={() => setSwapping(swapping === i.productId ? null : i.productId)}>заменить</button>}</span>
              {swapping === i.productId && <span className="ingredient-swaps" role="group" aria-label={`Чем заменить: ${i.product}`}>
                {alternatives.map(a => <button key={a.id} className="chip" onClick={() => { onSwap!(i.productId, a.id); setSwapping(null) }}>{a.name}</button>)}</span>}
            </div>
          })}
          {cookingAmounts&&(cookingAmounts.portions>1||cookingAmounts.meals>1)&&<details className="recipe-batch-amounts">
            <summary>На всю готовку · {cookingAmounts.portions.toLocaleString('ru-RU')} взр. порц.</summary>
            <p className="sub">Сумма по {cookingAmounts.meals} {cookingAmounts.meals===1?'приёму':'приёмам'} пищи с учётом числа людей и детских порций.</p>
            {cookingAmounts.ingredients.map(i=><div className="ingredient-row" key={i.productId}><span>{i.product}{ingredientWeightState(i.productId)&&<small className="ingredient-weight-state">{ingredientWeightState(i.productId)}</small>}</span><span>{i.grams} г</span></div>)}
          </details>}
          {meal.swaps?.map(w => <p key={w.from} className="sub">Вместо «{w.from}» — «{w.to}». Если готовится по-другому, время смотри на упаковке.</p>)}
        </section>
        <section className="meal-result-steps"><h3>Как приготовить</h3><ol>{steps.map((text, i) => <li key={i}>{text}</li>)}</ol></section>
        {options && onPick && !choices && <button className="btn btn-ghost meal-result-replace" aria-label={`Заменить блюдо ${meal.name}`} onClick={openChoices}>
          {batch && (meal.meal === 'lunch' || meal.meal === 'dinner') ? 'Заменить во всей партии' : 'Заменить блюдо'}</button>}
        {choices && <section className="replace-choices" aria-label="Чем заменить">
          <h3>Чем заменить</h3>
          {choices.map(o => <button key={o.meal.id} className="replace-choice" onClick={() => { onPick!(o.plan); setChoices(null) }}>
            <DishPhoto id={o.meal.id} name={o.meal.name} />
            <span><strong>{o.meal.name}</strong><small>{o.meal.nutrition.kcal} ккал · Б {o.meal.nutrition.protein_g} г</small></span>
          </button>)}
          <button className="link" onClick={() => setChoices(null)}>Оставить как есть</button>
        </section>}
        {(failed || error) && <p role="alert">{failed || error}</p>}
      </div>
    </div>
  </dialog>
}

/** A dish cooked today and how many meals it makes (today's and the portions kept for later ones). */
export type Cook = { name: string; minutes?: number; meals: number }

export default function MealDay({ day, batch, error, options, onPick, onBack, onClearError, onRebuild, cooking = [], swaps, onSwap, input = null, locked, onLock, amounts }: {
  day: Day; batch: boolean; error: string; options: (index: number) => Option[]; onPick: (plan: MealPlan) => void; onBack: () => void; onClearError: () => void
  onRebuild?: () => void // every dish of the day swapped at once
  cooking?: Cook[]
  swaps?: (productId: string) => { id: string; name: string }[]
  onSwap?: (index: number, from: string, to: string) => void
  input?: PlanInput | null // for «почему это блюдо»
  amounts?: (index:number)=>CookingAmounts
  locked?: (slot: Meal['meal']) => boolean; onLock?: (slot: Meal['meal']) => void // 🔒: «Перемешать» keeps the dish
}) {
  useBack(onBack)
  const [active, setActive] = useState<number | null>(null)
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => { title.current?.focus() }, [])
  return <div className="meal-plan">
    <div className="meal-plan-heading"><div><span className="plan-slot">Рацион</span><h1 ref={title} tabIndex={-1}><span className="plan-accent-label">День</span> <span className="plan-value">{day.day}</span></h1></div><button className="link" onClick={onBack}>Назад</button></div>
    <p className="plan-day-total"><span className="plan-day-total-energy">≈ <b className="plan-value">{day.totals.kcal}</b> <span className="plan-accent-label">ккал</span></span><span className="plan-day-total-macros"><span><span className="plan-accent-label">Б</span> <b className="plan-value">{day.totals.protein_g}</b> г</span><span><span className="plan-accent-label">Ж</span> <b className="plan-value">{day.totals.fat_g}</b> г</span><span><span className="plan-accent-label">У</span> <b className="plan-value">{day.totals.carbs_g}</b> г</span></span></p>
    <CookingPlan cooking={cooking} />
    <div className="plan-day-menu">{day.meals.map((meal, index) => {
      const why = whyDish(meal, input)
      const on = locked?.(meal.meal) ?? false
      return <div className="plan-meal-row" key={meal.meal}>
        <button className="plan-meal-link" aria-label={`Открыть ${labels[meal.meal]} — ${meal.name}`} onClick={() => setActive(index)}>
          <DishPhoto id={meal.id} name={meal.name} />
          <span className="plan-meal-copy"><span className="plan-slot">{labels[meal.meal]}</span><strong>{meal.name}</strong><small><b className="plan-value">{meal.nutrition.kcal}</b> ккал{meal.minutes && !meal.repeat ? <> · <b className="plan-value">{meal.minutes}</b> мин</> : ''}{meal.repeat ? (meal.meal === 'lunch' && !batch ? ' · вчерашний ужин' : ' · из партии') : ''}{forWhom(meal) && ` · ${forWhom(meal)}`}</small>
            {why.length > 0 && <small className="plan-why">{why.join(' · ')}</small>}</span>
          <span className="plan-arrow" aria-hidden="true"><Chevron dir="right" /></span>
        </button>
        {onLock && <button className={on ? 'plan-lock on' : 'plan-lock'} aria-pressed={on} aria-label={`${on ? 'Открепить' : 'Закрепить'}: ${meal.name}`} onClick={() => onLock(meal.meal)}><Icon name={on ? 'lock' : 'unlock'} size={18} /></button>}
      </div>
    })}</div>
    {onLock && <p className="sub">Замок — оставить блюдо, когда нажмёшь «Перемешать» в рационе.</p>}
    {onRebuild && <button className="btn btn-ghost plan-rebuild" onClick={onRebuild}>Пересобрать день</button>}
    {error && active === null && <p role="alert">{error}</p>}
    {onRebuild && <p className="sub">Все блюда дня заменятся другими. Если ужин был на 2 порции или из партии, он поменяется и в соседних днях.</p>}
    {active !== null && <RecipeCard meal={day.meals[active]} batch={batch} error={error}
      onClose={() => { setActive(null); onClearError() }} options={() => options(active)} onPick={onPick}
      cookingAmounts={amounts?.(active)} swaps={swaps} onSwap={onSwap && ((from, to) => onSwap(active, from, to))} />}
  </div>
}

/** When something is cooked for several meals: the longest first, the rest while it cooks, how much goes into containers. */
function CookingPlan({ cooking }: { cooking: Cook[] }) {
  if (!cooking.some(c => c.meals > 1)) return null
  const order = [...cooking].sort((a, b) => (b.minutes ?? 0) - (a.minutes ?? 0))
  const kept = cooking.reduce((n, c) => n + c.meals - 1, 0)
  const far = cooking.some(c => c.meals > 3)
  return <section className="cooking-plan" aria-label="План готовки">
    <h2>Готовка сегодня</h2>
    <ol>{order.map((c, i) => <li key={c.name}><strong>{c.name}</strong>
      <small>{c.minutes ? `${c.minutes} мин · ` : ''}{c.meals > 1 ? `на ${c.meals} ${c.meals < 5 ? 'приёма' : 'приёмов'} пищи` : 'на сейчас'}{i === 0 && order.length > 1 ? ' · начни с него, остальное — пока готовится' : ''}</small></li>)}</ol>
    {kept > 0 && <p className="sub">Разложи по контейнерам на {kept} {kept === 1 ? 'следующий приём пищи' : kept < 5 ? 'следующих приёма пищи' : 'следующих приёмов пищи'}, когда остынет.{far ? ' Что съешь позже чем через 3 дня — в морозилку.' : ''}</p>}
  </section>
}
