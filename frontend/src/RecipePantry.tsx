import { useEffect, useMemo, useState } from 'react'
import { api } from './telegram'
import { accountOwner } from './accountCache'
import { Icon } from './icons'
import { Chevron } from './ui'
import { Mascot } from './Mascot'
import DishPhoto from './DishPhoto'
import { matchPantryRecipes, pantryLabel, pantryOptions, pantryRestrictions, type PantryContext, type PantryMatch, type PantryPreferences } from './pantryRecipes'
import type { RECIPES } from './mealCatalog'
import './RecipePantry.css'

type Recipe=typeof RECIPES[number]
const noun=(n:number)=>n%100>=11&&n%100<=14?'продуктов':n%10===1?'продукт':n%10>=2&&n%10<=4?'продукта':'продуктов'
function Matches({title,results,onRecipe}:{title:string;results:PantryMatch[];onRecipe:(r:Recipe)=>void}){
  const [limit,setLimit]=useState(12)
  return <section className="pantry-results" aria-label={title}>
    <div className="pantry-section-head"><h2>{title}</h2><strong>{results.length}</strong></div>
    {results.slice(0,limit).map(({recipe,missing,matched,total})=><button type="button" className="pantry-result" key={recipe.id} onClick={()=>onRecipe(recipe)}>
      <DishPhoto className="pantry-dish" id={recipe.id} name={recipe.name}/>
      <div className="pantry-result-copy"><strong>{recipe.name}</strong><small>{recipe.minutes} мин · {matched} из {total} {noun(total)}</small><span className={missing.length?'pantry-missing':'pantry-ready'}>{missing.length?<><b>Не хватает:</b> {missing.map(pantryLabel).join(', ')}</>:<><Icon name="tick" size={14}/> Все ингредиенты есть</>}</span></div><Chevron dir="right"/>
    </button>)}
    {results.length>limit&&<button type="button" className="rb-load" onClick={()=>setLimit(n=>n+12)}>Показать ещё · {results.length-limit}</button>}
  </section>
}
export function PantryEntry({onOpen}:{onOpen:()=>void}){
  return <button type="button" className="pantry-entry" aria-label="Что приготовить из того, что есть дома" onClick={onOpen}><span className="pantry-entry-icon"><Icon name="utensils" size={23}/></span><span><small>NEX · НАХОДКИ НА КУХНЕ</small><strong>Что приготовить <em>из того, что есть дома?</em></strong></span><Chevron dir="right"/></button>
}
export default function RecipePantry({items,setItems,context,onRecipe}:{items:string[];setItems:(ids:string[])=>void;context?:PantryContext;onRecipe:(r:Recipe)=>void}){
  const owner=accountOwner()
  const [loadedOwner,setLoadedOwner]=useState<number|null>(owner)
  const [query,setQuery]=useState('')
  const [retry,setRetry]=useState(0)
  const [preferences,setPreferences]=useState<PantryPreferences|null>(null)
  const [status,setStatus]=useState<'ready'|'loading'|'error'>(context?.canEdit?'loading':'ready')
  useEffect(()=>{
    if(!context?.canEdit){setStatus('ready');setPreferences(null);return}
    let active=true;setStatus('loading');setPreferences(null)
    api<PantryPreferences|null>('/api/meal-preferences').then(data=>{if(active&&owner===accountOwner()){setPreferences(data);setLoadedOwner(owner);setStatus('ready')}}).catch(()=>{if(active&&owner===accountOwner())setStatus('error')})
    return ()=>{active=false}
  },[context?.canEdit,context?.healthConsent,retry,owner])
  const restrictions=useMemo(()=>pantryRestrictions(preferences,context?.profile??null,Boolean(context?.healthConsent)),[preferences,context?.profile,context?.healthConsent])
  const ready=status==='ready'&&(!context?.canEdit||loadedOwner===owner)
  const results=useMemo(()=>ready?matchPantryRecipes(items,restrictions):[],[items,restrictions,ready])
  const full=results.filter(item=>item.missing.length===0),partial=results.filter(item=>item.missing.length>0)
  const allOptions=pantryOptions(query)
  const options=allOptions.filter(o=>!items.includes(o.id))
  const trimmed=query.trim().replace(/\s+/g,' ')
  const customId='custom:'+trimmed.toLocaleLowerCase('ru')
  const add=(id:string)=>{if(items.length<80&&!items.includes(id)){setItems([...items,id]);setQuery('')}}
  return <>
    <header className="pantry-poster"><div><span className="rb-kicker">NEX · ТВОЯ КУХНЯ</span><h1>Что есть <em>дома?</em></h1><p>Собери продукты. Я найду блюда из нашей книги.</p></div><div className="pantry-poster-art"><Mascot emotion="eating" decorative/></div></header>
    <section className="pantry-picker" aria-label="Продукты дома">
      <div className="pantry-section-head"><h2>Твои продукты</h2><strong>{items.length}</strong></div>
      {items.length>0&&<div className="pantry-picked">{items.map(id=><button type="button" key={id} aria-label={'Убрать '+pantryLabel(id)} onClick={()=>setItems(items.filter(i=>i!==id))}><span>{pantryLabel(id)}{id.startsWith('custom:')&&<small>нет в каталоге</small>}</span><Icon name="close" size={15}/></button>)}</div>}
      <label className="rb-search pantry-search"><Icon name="search" size={20}/><input aria-label="Найти продукт" type="search" value={query} maxLength={70} placeholder="Например, морковь" onChange={e=>setQuery(e.currentTarget.value)}/>{query&&<button type="button" aria-label="Очистить название продукта" onClick={()=>setQuery('')}><Icon name="close" size={18}/></button>}</label>
      <p className="pantry-picker-caption">{trimmed?'Уточни продукт':'Часто есть дома'}</p>
      <div className="pantry-options">{options.slice(0,12).map(({id,label})=><button type="button" key={id} disabled={items.length>=80} aria-label={'Добавить '+label} onClick={()=>add(id)}>{label}<Icon name="plus" size={14}/></button>)}</div>
      {trimmed&&!options.length&&allOptions.length>0&&<p className="pantry-note">Найденные продукты уже в списке.</p>}
      {trimmed&&!allOptions.length&&<div className="pantry-unknown"><p>По этому названию нет отдельного продукта в книге. Он не будет считаться совпадением.</p><button type="button" disabled={items.length>=80||items.includes(customId)} onClick={()=>add(customId)}>Добавить свой продукт: {trimmed}</button></div>}
      {items.length>0&&<button type="button" className="pantry-clear" onClick={()=>setItems([])}>Очистить список</button>}
      {items.length>=80&&<p className="pantry-note">Достигнут предел списка: 80 продуктов.</p>}
    </section>

    {(status==='loading'||context?.canEdit&&loadedOwner!==owner&&status!=='error')?<p className="pantry-note" role="status">Проверяю сохранённые ограничения…</p>:status==='error'?<div className="pantry-note" role="alert">Не удалось проверить сохранённые ограничения. Подбор временно недоступен. <button type="button" onClick={()=>setRetry(n=>n+1)}>Повторить</button></div>:restrictions.error?<p className="pantry-note" role="alert">{restrictions.error}</p>:<>
      <details className="pantry-explainer"><summary>Проверяем состав, не количество. {context?.canEdit&&context.healthConsent?'Учли анкету.':'Аллергии не учтены.'} <Chevron dir="down"/></summary><p>Перед готовкой проверь порции, соль, воду, специи и состояние продуктов. Не считаем масло и другие ингредиенты имеющимися автоматически. Проверяй этикетки и возможный контакт с аллергенами; подбор не гарантирует безопасность.</p></details>
      {!items.length?<div className="pantry-empty"><Icon name="leaf" size={24}/><strong>Начни с продуктов</strong><span>Выбери хотя бы один, чтобы увидеть реальные рецепты.</span></div>:!results.length?<div className="pantry-empty"><strong>Пока нет подходящих блюд</strong><span>Добавь ещё продукты или уточни их вид. Показываем только блюда, для которых не хватает максимум двух ингредиентов.</span></div>:<>
        <div className="pantry-overview" aria-live="polite"><div><strong>{full.length}</strong><span>все продукты есть</span></div><div><strong>{partial.length}</strong><span>нужно ещё 1–2</span></div></div>
        {full.length>0&&<Matches title="Можно приготовить" results={full} onRecipe={onRecipe}/>}
        {partial.length>0&&<Matches title="Не хватает 1–2 продуктов" results={partial} onRecipe={onRecipe}/>}
      </>}
    </>}
  </>
}
