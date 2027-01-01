import { BUY, INGREDIENTS, RECIPES, SHOP_NAME } from './mealCatalog'
import { tagsOf, type Dietary } from './mealPrototype'
import { mandatoryAllergies } from './mealRenewRestrictions'

type Recipe=typeof RECIPES[number]
export type PantryPreferences={allergies?:string;disliked?:string;dietary_type?:Dietary;disliked_recipe_ids?:string[]}
export type PantryProfile={allergies?:readonly string[]|null}
export type PantryContext={canEdit:boolean;healthConsent:boolean;profile:PantryProfile|null}
export type PantryRestriction={excluded:Set<string>;recipes:Set<string>;error:string|null}
export type PantryMatch={recipe:Recipe;missing:string[];matched:number;total:number}
const normalize=(value:string)=>value.toLocaleLowerCase('ru').replace(/ё/g,'е').trim().replace(/\s+/gu,' ')
const known=(id:string)=>Object.prototype.hasOwnProperty.call(INGREDIENTS,id)
export const pantryIngredientId=(id:string)=>BUY[id]?.[0]??id
export const pantryLabel=(id:string)=>id.startsWith('custom:')?id.slice(7):SHOP_NAME[id]??INGREDIENTS[id]?.name??id
const catalogIds=[...new Set(RECIPES.flatMap(recipe=>recipe.ingredients.map(item=>pantryIngredientId(item.product))))]
const aliases:Record<string,string[]>={egg:['яйца','яйцо'],rawChicken:['курица','куриное филе'],rawTurkey:['индейка'],cabbage:['капуста'],rawCarrot:['морковка'],rawPotato:['картошка'],curd:['творог'],rice:['рис'],oil:['оливковое масло'],flour:['мука']}
const common=['egg','curd','rawCarrot','cabbage','rawPotato','rawChicken','rice','apple','banana','oats','tomato','oil']
export function pantryOptions(query:string){
  const words=normalize(query).split(' ').filter(Boolean)
  const options=catalogIds.map(id=>({id,label:pantryLabel(id)}))
  if(!words.length)return common.filter(id=>catalogIds.includes(id)).map(id=>({id,label:pantryLabel(id)}))
  const value=normalize(query)
  const searchable=(text:string)=>normalize(text).replace(/(?:^|\s)без\s+сахара(?=\s|$)/gu,' ')
  return options.filter(({id,label})=>words.every(word=>searchable([label,INGREDIENTS[id].name,...aliases[id]??[]].join(' ')).includes(word)))
    .sort((a,b)=>Number([b.label,...aliases[b.id]??[]].some(s=>normalize(s)===value))-Number([a.label,...aliases[a.id]??[]].some(s=>normalize(s)===value))||a.label.localeCompare(b.label,'ru'))
}
const dietaryTags:Record<Dietary,string[]>={omnivore:[],pescatarian:['meat','poultry','animalCollagen','gelatin'],vegetarian:['meat','poultry','fish','shellfish','animalCollagen','gelatin'],vegan:['meat','poultry','fish','shellfish','dairy','egg','honey','animalCollagen','gelatin']}
export function pantryRestrictions(preferences:PantryPreferences|null,profile:PantryProfile|null,healthConsent:boolean):PantryRestriction{
  const result:PantryRestriction={excluded:new Set<string>(),recipes:new Set(preferences?.disliked_recipe_ids??[]),error:null}
  const allergy=mandatoryAllergies(preferences?.allergies??'',profile,healthConsent)
  try {
    for(const tag of tagsOf(allergy))result.excluded.add(tag)
    if(allergy.trim())result.excluded.add('labelCheck')
    for(const tag of tagsOf(preferences?.disliked??''))result.excluded.add(tag)
    const diet=preferences?.dietary_type??'omnivore'
    if(!Object.prototype.hasOwnProperty.call(dietaryTags,diet))throw new Error('Неизвестный тип питания')
    for(const tag of dietaryTags[diet])result.excluded.add(tag)
  }catch{result.error='Не удалось однозначно распознать сохранённые ограничения. Проверь формулировки в анкете рациона; пока не подбираем блюда.'}
  return result
}
export function matchPantryRecipes(ids:readonly string[],restrictions:PantryRestriction):PantryMatch[]{
  if(restrictions.error)return []
  const available=new Set(ids.filter(known).map(pantryIngredientId))
  if(!available.size)return []
  return RECIPES.flatMap(recipe=>{
    if(restrictions.recipes.has(recipe.id))return []
    const tags=recipe.ingredients.flatMap(({product})=>[product,pantryIngredientId(product),...INGREDIENTS[product].tags,...INGREDIENTS[pantryIngredientId(product)].tags])
    if(tags.some(tag=>restrictions.excluded.has(tag)))return []
    const required=[...new Set(recipe.ingredients.map(({product})=>pantryIngredientId(product)))]
    const missing=required.filter(id=>!available.has(id))
    const matched=required.length-missing.length
    return matched&&missing.length<=2?[{recipe,missing,matched,total:required.length}]:[]
  }).sort((a,b)=>a.missing.length-b.missing.length||b.matched-a.matched||a.recipe.minutes-b.recipe.minutes||a.recipe.name.localeCompare(b.recipe.name,'ru'))
}
