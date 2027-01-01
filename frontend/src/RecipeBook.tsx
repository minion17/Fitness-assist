import { useMemo, useRef, useState, useEffect, type ReactNode } from 'react'
import { INGREDIENTS, RECIPES, ingredientWeightState } from './mealCatalog'
import DishPhoto, { dishPhoto } from './DishPhoto'
import RecipePhoto from './RecipePhoto'
import { Icon, type IconName } from './icons'
import { Chevron } from './ui'
import { useBack } from './back'
import { Mascot } from './Mascot'
import './RecipeBook.css'
import RecipePantry, { PantryEntry } from './RecipePantry'
import type { PantryContext } from './pantryRecipes'
import { accountOwner } from './accountCache'

type Recipe = typeof RECIPES[number]
type Category = 'breakfast' | 'soup' | 'main' | 'salad' | 'snack' | 'baking' | 'dessert' | 'drink'
type Filter = 'all' | Category
type Calories = 'all' | 'low' | 'medium' | 'high'
type Composition = 'all' | 'meat' | 'fish' | 'without'
type RecipeFilters = {calories:Calories;composition:Composition}
const defaultFilters:RecipeFilters={calories:'all',composition:'all'}
const recipeOptions = {
  calories: [{value:'all',label:'Любая'},{value:'low',label:'До 300 ккал'},{value:'medium',label:'300–500 ккал'},{value:'high',label:'Больше 500 ккал'}],
  composition: [{value:'all',label:'Любой состав'},{value:'meat',label:'С мясом'},{value:'fish',label:'С рыбой / морепродуктами'},{value:'without',label:'Без мяса и рыбы'}],
} as const
const filterLabels = { calories:'Калорийность порции', composition:'Состав блюда' } as const
type FilterKey = keyof RecipeFilters
export const categories: { id: Category; title: string; caption: string; cover: string; icon: IconName }[] = [
  { id: 'breakfast', title: 'Завтраки', caption: 'Начни день', cover: 'shakshuka', icon: 'sunrise' },
  { id: 'soup', title: 'Первые блюда', caption: 'Супы и бульоны', cover: 'chicken-noodle-soup', icon: 'utensils' },
  { id: 'main', title: 'Вторые блюда', caption: 'Обед и ужин', cover: 'chicken-pilaf', icon: 'utensils' },
  { id: 'salad', title: 'Салаты', caption: 'Свежие сочетания', cover: 'feta-chickpea-salad', icon: 'leaf' },
  { id: 'snack', title: 'Перекусы', caption: 'Между приёмами', cover: 'hummus-toast', icon: 'apple' },
  { id: 'baking', title: 'Выпечка', caption: 'Домашние рецепты', cover: 'oat-banana-bread', icon: 'flame' },
  { id: 'dessert', title: 'Десерты', caption: 'Сладкие идеи', cover: 'cheesecake-cup-berries', icon: 'heart' },
  { id: 'drink', title: 'Коктейли', caption: 'Смузи и напитки', cover: 'soy-protein-shake', icon: 'drop' },
]
const exact=(ids:string)=>new Set(ids.split(' '))
// Dish-type metadata from canonical recipe IDs, not nutrient thresholds or a person's goals.
const BAKING=exact('curd-casserole curd-oats-casserole pear-curd-casserole mug-curd-cake protein-oat-muffins egg-white-muffins oat-banana-cookies oat-banana-bread cabbage-lavash-pie lavash-pizza-chicken curd-herb-flatbread')
const DESSERT=exact('protein-pudding-berries curd-protein-pudding protein-nice-cream mug-curd-cake chia-pudding date-energy-balls baked-apple-walnut baked-apple-curd banana-cocoa-icecream oat-banana-cookies curd-apricot-dessert avocado-chocolate-pudding chia-soy-apricot chia-ryazhenka-cherry cherry-curd-mousse cheesecake-cup-berries no-bake-cocoa-oat-bites protein-cocoa-cream curd-casserole curd-oats-casserole pear-curd-casserole dates-peanut-stuffed oat-banana-bread')
const SALADS=exact('beet-prune-salad beet-brynza seaweed-egg-salad cucumber-tomato-sourcream caprese egg-potato-cucumber olivier-light vinaigrette beef-green-beans mimosa-light caesar-chicken chinese-cabbage-chicken bean-chicken-croutons celery-apple-chicken shopska-chicken beet-pomegranate-salad')
const DRINKS=exact('berry-kissel kefir-ayran-cucumber ryazhenka-banana-cocoa')
export function classifyRecipe(r:Recipe):Category[]{
  const groups:Category[]=[]
  if(r.meal==='breakfast') groups.push('breakfast')
  if(r.meal==='snack') groups.push('snack')
  const soup=/(^|-)(soup|chowder|borscht|shchi|ukha|solyanka|okroshka|ramen|pho)(-|$)/.test(r.id)
  if(soup) groups.push('soup')
  if(SALADS.has(r.id)||(/(^|-)salad(-|$)/.test(r.id)&&/салат/i.test(r.name)&&!/(?:с салатом|с овощным салатом)/i.test(r.name))) groups.push('salad')
  if(BAKING.has(r.id)||/(^|-)(muffins|cookies|pizza)(-|$)/.test(r.id)) groups.push('baking')
  if(DESSERT.has(r.id)||/(^|-)(dessert|pudding|icecream|mousse|cheesecake)(-|$)/.test(r.id)) groups.push('dessert')
  if(DRINKS.has(r.id)||/(^|-)(shake|smoothie)(-|$)/.test(r.id)&&!r.id.includes('bowl')) groups.push('drink')
  if(['main','lunch','dinner'].includes(r.meal)&&!soup) groups.push('main')
  return groups.length?groups:['main']
}
const normalize=(value:string)=>value.toLocaleLowerCase('ru').replace(/ё/g,'е').trim()
const indexed=RECIPES.map(recipe=>({recipe,groups:classifyRecipe(recipe),search:normalize([recipe.name,...recipe.ingredients.map(i=>INGREDIENTS[i.product].name)].join(' '))}))
function matchesFilters(recipe:Recipe,filters:RecipeFilters){
  const kcal=Math.round(recipeNutrition(recipe).kcal)
  if(filters.calories !== 'all' && filters.calories !== (kcal<300?'low':kcal>500?'high':'medium'))return false
  const tags=new Set(recipe.ingredients.flatMap(i=>INGREDIENTS[i.product].tags))
  const meat=tags.has('meat')||tags.has('poultry'),fish=tags.has('fish')||tags.has('shellfish')
  if(filters.composition==='meat')return meat
  if(filters.composition==='fish')return fish
  if(filters.composition==='without')return !meat&&!fish&&!tags.has('animalCollagen')
  return true
}
export function searchRecipes(category:Filter, query:string,filters:RecipeFilters=defaultFilters){
  const words=normalize(query).split(/\s+/).filter(Boolean)
  return indexed.filter(item=>(category==='all'||item.groups.includes(category))&&words.every(word=>item.search.includes(word))&&matchesFilters(item.recipe,filters)).map(item=>item.recipe)
}
const keys=['kcal','protein_g','fat_g','carbs_g'] as const
export function recipeNutrition(recipe:Recipe,portions=1){
  const totals={kcal:0,protein_g:0,fat_g:0,carbs_g:0}
  for(const item of recipe.ingredients) for(const key of keys) totals[key]+=INGREDIENTS[item.product][key]*item.grams*portions/100
  return totals
}
const number=(n:number)=>Math.round(n*10)/10
const cover=(id:string)=>RECIPES.find(r=>r.id===id)!
const portionLabel=(n:number)=>`${n} ${n===1?'порция':n<=4?'порции':'порций'}`
export default function RecipeBook({onBack,ideas,pantryContext}:{onBack:()=>void;ideas?:ReactNode;pantryContext?:PantryContext}){
  const [pantryOpen,setPantryOpen]=useState(false),[pantryItems,setPantryItems]=useState<string[]>([])
  const owner=accountOwner(), pantryOwner=useRef(owner)
  useEffect(()=>{if(pantryOwner.current!==owner){setPantryItems([]);setPantryOpen(false);pantryOwner.current=owner}},[owner])
  const [category,setCategory]=useState<Filter>('all'),[query,setQuery]=useState(''),[selected,setSelected]=useState<Recipe|null>(null),[portions,setPortions]=useState(1),[limit,setLimit]=useState(24),[browseAll,setBrowseAll]=useState(false),[directionsOpen,setDirectionsOpen]=useState(false),[filters,setFilters]=useState<RecipeFilters>(defaultFilters)
  const top=useRef<HTMLDivElement>(null),listScroll=useRef<number>(0)
  const [openFilter,setOpenFilter]=useState<FilterKey|null>(null)
  const filterArea=useRef<HTMLDivElement>(null)
  const filterTriggers=useRef<Partial<Record<FilterKey,HTMLButtonElement|null>>>({})
  const closeFilter=(restore=false)=>{if(restore&&openFilter)filterTriggers.current[openFilter]?.focus();setOpenFilter(null)}
  useEffect(()=>{
    if(!openFilter)return
    const outside=(event:PointerEvent)=>{if(!filterArea.current?.contains(event.target as Node))setOpenFilter(null)}
    document.addEventListener('pointerdown',outside)
    return ()=>document.removeEventListener('pointerdown',outside)
  },[openFilter])
  const showResults=browseAll||category!=='all'||Boolean(query.trim())
  const goBack=()=>{if(openFilter){closeFilter(true);return}if(selected){setSelected(null);return}if(pantryOpen){setPantryOpen(false);listScroll.current=0;window.scrollTo?.({top:0});return}if(showResults){setBrowseAll(false);setCategory('all');setQuery('');setFilters(defaultFilters);setLimit(24);listScroll.current=0;window.scrollTo?.({top:0});return}onBack()}
  useBack(goBack)
  useEffect(()=>{if(selected)top.current?.scrollIntoView?.({block:'start'});else if(listScroll.current)window.scrollTo?.({top:listScroll.current});else top.current?.scrollIntoView?.({block:'start'})},[selected])
  const results=useMemo(()=>showResults?searchRecipes(category,query,filters).sort((a,b)=>Number(!!dishPhoto(b.id))-Number(!!dishPhoto(a.id))):[],[category,query,showResults,filters])
  const setFilter=(id:Filter)=>{setOpenFilter(null);setCategory(id);setBrowseAll(id==='all');setLimit(24)}
  const select=(r:Recipe)=>{setOpenFilter(null);listScroll.current=window.scrollY;setPortions(1);setDirectionsOpen(false);setSelected(r)}
  if(selected){
    const nutrition=recipeNutrition(selected,portions),steps=selected.instructions.split(/(?:^|\s)\d+\.\s+/).filter(Boolean)
    return <div className="recipe-book" ref={top}>
      <button className="rb-back" onClick={goBack} type="button"><Chevron dir="left"/> К рецептам</button>
      <div className="rb-hero rb-poster-detail"><RecipePhoto id={selected.id} name={selected.name}/><div className="rb-hero-copy"><span className="rb-kicker"><Icon name="book" size={14}/> NEX · КНИГА РЕЦЕПТОВ</span><h1>{selected.name}</h1><div className="rb-detail-meta"><span className="rb-time"><Icon name="clock" size={15}/> ≈ {selected.minutes} мин</span><span className="rb-time"><Icon name="utensils" size={15}/> {selected.ingredients.length} ингредиентов</span></div></div></div>
      <section className="rb-panel"><div className="rb-portion-row"><div><h2>Порции</h2></div><div className="rb-stepper"><button aria-label="Убрать порцию" disabled={portions===1} onClick={()=>setPortions(p=>Math.max(1,p-1))}>−</button><strong>{portionLabel(portions)}</strong><button aria-label="Добавить порцию" disabled={portions===12} onClick={()=>setPortions(p=>Math.min(12,p+1))}>+</button></div></div><dl className="rb-macros" aria-label="Примерный КБЖУ всех порций">{keys.map((key,i)=><div key={key}><dt>{['ккал','белки, г','жиры, г','углеводы, г'][i]}</dt><dd>{number(nutrition[key]).toLocaleString('ru-RU')}</dd></div>)}</dl><p>≈ Расчёт по ингредиентам; фактическое КБЖУ зависит от продуктов и приготовления.</p></section>
      {pantryOpen&&selected.ingredients.some(i=>ingredientWeightState(i.product)==='готовый вес')&&<p className="pantry-note">Если продукт указан готовым весом, предварительно приготовь его. Сверь нужное количество для выбранных порций.</p>}
      <section className="rb-panel rb-ingredients"><h2>Ингредиенты <em>на {portions===1?'1 порцию':portionLabel(portions)}</em></h2>{selected.ingredients.map((item,i)=><div className="rb-ingredient" key={`${item.product}-${i}`}><span>{INGREDIENTS[item.product].name}{ingredientWeightState(item.product)&&<small>{ingredientWeightState(item.product)}</small>}</span><b>{number(item.grams*portions).toLocaleString('ru-RU')} г</b></div>)}</section>
      <section className="rb-panel rb-directions"><h2><button type="button" className="rb-directions-toggle" aria-expanded={directionsOpen} aria-controls="rb-preparation" onClick={()=>setDirectionsOpen(open=>!open)}><span className="rb-directions-label"><Icon name="utensils" size={19}/><span>Как приготовить</span></span><span className="rb-directions-meta"><span>{steps.length} {steps.length===1?"шаг":steps.length<=4?"шага":"шагов"}</span><Chevron dir="down"/></span></button></h2><div id="rb-preparation" hidden={!directionsOpen}>{directionsOpen&&<><ol className="rb-steps">{steps.map((step,i)=><li key={i}><span aria-hidden="true">{i+1}</span><p>{step}</p></li>)}</ol>{portions>1&&<p className="rb-portion-note">В шагах могут быть указаны количества на одну порцию. При увеличении объёма готовки время может измениться.</p>}</>}</div></section>
    </div>
  }
  if(pantryOpen)return <div className="recipe-book recipe-pantry" ref={top}><button className="rb-back" type="button" onClick={goBack}><Chevron dir="left"/> К книге рецептов</button><RecipePantry items={pantryItems} setItems={setPantryItems} context={pantryContext} onRecipe={select}/></div>
  return <div className="recipe-book" ref={top}>
    <button className="rb-back" onClick={goBack} type="button"><Chevron dir="left"/> {showResults?'К категориям':'Питание'}</button>
    <header className="rb-poster"><div className="rb-poster-copy"><span className="rb-kicker"><Icon name="book" size={14}/> NEX · ПИТАНИЕ</span><h1>Книга <em>рецептов</em></h1><div className="rb-poster-count"><strong>{RECIPES.length}</strong><span>рецептов</span></div></div><div className="rb-poster-art"><Mascot emotion="eating" decorative/></div></header>
    <label className="rb-search"><Icon name="search" size={20}/><input type="search" placeholder="Блюдо или ингредиент" aria-label="Поиск рецептов" value={query} onChange={e=>{setOpenFilter(null);setQuery(e.currentTarget.value);setLimit(24)}}/>{query&&<button aria-label="Очистить поиск" onClick={()=>{setQuery('');setLimit(24)}}><Icon name="close" size={18}/></button>}</label>
    {!showResults&&<PantryEntry onOpen={()=>{setOpenFilter(null);setPantryOpen(true);listScroll.current=0;window.scrollTo?.({top:0})}}/>}
    {!showResults?<section className="rb-category-section" aria-label="Категории рецептов"><div className="rb-section-head"><h2>Категории</h2></div><div className="rb-categories">{categories.map(group=><button type="button" className="rb-category" data-category={group.id} key={group.id} onClick={()=>setFilter(group.id)}><div className="rb-category-visual"><DishPhoto className="rb-category-photo" id={group.cover} name={cover(group.cover)?.name??group.title}/></div><div className="rb-category-copy"><strong>{group.title}</strong></div><span className="rb-category-chevron"><Chevron dir="right"/></span></button>)}</div><button className="rb-all-recipes" type="button" onClick={()=>setFilter('all')}><span className="rb-all-icon"><Icon name="book" size={20}/></span><strong>Все рецепты</strong><Chevron dir="right"/></button></section>:<div className="rb-filter" role="group" aria-label="Фильтры">{[{id:'all' as Filter,title:'Все'},...categories].map(group=><button type="button" key={group.id} aria-pressed={category===group.id} onClick={()=>setFilter(group.id)}>{group.title}</button>)}</div>}
    {!showResults&&ideas}
    {showResults&&<>
    <div className="rb-extra-filters" ref={filterArea}>
      <div className="rb-extra-fields">
        {(['calories','composition'] as const).map(key=>{
          const label=recipeOptions[key].find(option=>option.value===filters[key])?.label
          return <div className="rb-filter-field" key={key}>
            <span className="rb-filter-caption">{filterLabels[key]}</span>
            <button type="button" className="rb-filter-trigger" ref={node=>{filterTriggers.current[key]=node}} aria-label={filterLabels[key]+': '+label} aria-expanded={openFilter===key} aria-controls={openFilter===key?'rb-filter-options':undefined} onClick={()=>setOpenFilter(current=>current===key?null:key)}>
              <span>{label}</span><Chevron dir="down"/>
            </button>
          </div>
        })}
      </div>
      {openFilter&&<div id="rb-filter-options" className="rb-filter-options" role="group" aria-label={filterLabels[openFilter]}>
        <div className="rb-filter-options-heading"><span>{filterLabels[openFilter]}</span><button type="button" className="rb-filter-close" onClick={()=>closeFilter(true)} aria-label="Закрыть фильтр"><Icon name="close" size={17}/></button></div>
        {recipeOptions[openFilter].map(option=><button type="button" className="rb-filter-option" key={option.value} aria-pressed={filters[openFilter]===option.value} onClick={()=>{setFilters(previous=>({...previous,[openFilter]:option.value}));setLimit(24);closeFilter(true)}}><span>{option.label}</span><span className="rb-filter-option-check" aria-hidden="true">{filters[openFilter]===option.value?'✓':''}</span></button>)}
      </div>}
      {(filters.calories!=='all'||filters.composition!=='all')&&<button type="button" className="rb-filter-reset" onClick={()=>{setOpenFilter(null);setFilters(defaultFilters);setLimit(24)}}>Сбросить</button>}
      {filters.composition==='without'&&<p>По базовому составу. Проверяй этикетки готовых продуктов и сыров.</p>}
    </div>
    <div className="rb-results-heading"><h2>{category==='all'?(query.trim()?'Результаты':'Все рецепты'):categories.find(c=>c.id===category)?.title}</h2><span>{results.length} {results.length%100>=11&&results.length%100<=14?'блюд':results.length%10===1?'блюдо':results.length%10>=2&&results.length%10<=4?'блюда':'блюд'}</span></div>
    {results.length? <section className="rb-results" aria-label="Рецепты">{results.slice(0,limit).map(r=><button type="button" className="rb-item" key={r.id} onClick={()=>select(r)}><DishPhoto className="rb-item-photo" id={r.id} name={r.name}/><span className="rb-item-copy"><strong>{r.name}</strong><small><b>{Math.round(recipeNutrition(r).kcal)}</b> ккал <i/> <Icon name="clock" size={13}/> {r.minutes} мин</small></span><span className="rb-item-go"><Chevron dir="right"/></span></button>)}</section>:<p className="rb-empty">Ничего не найдено. Попробуй другое название, ингредиент или фильтры.</p>}
    {limit<results.length&&<button type="button" className="rb-load" onClick={()=>setLimit(n=>n+24)}>Показать ещё · {results.length-limit}</button>}
    </>}
  </div>
}
