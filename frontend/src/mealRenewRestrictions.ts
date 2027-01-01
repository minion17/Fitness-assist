import type { PlanInput, Dietary } from './mealPrototype'

const ALLERGIES: Record<string,string>={dairy:'молочное',eggs:'яйца',gluten:'глютен',nuts:'орехи',fish:'рыба'}
const EMPTY=new Set(['нет','нет аллергии','нет аллергий','нет ограничений','ничего','отсутствует','отсутствуют'])
const merge=(...values:(string|undefined)[])=>[...new Set(values.flatMap(v=>(v??'').split(',').map(x=>x.trim()).filter(x=>x&&!EMPTY.has(x.toLowerCase()))))].join(', ')
export function mandatoryAllergies(value:string, profile:{allergies?:readonly string[]|null}|null, consent:boolean) {
  return consent?merge(value,...(profile?.allergies??[]).map(a=>ALLERGIES[a]??a)):''
}
type Current={allergies?:string;disliked?:string;liked?:string;dietary_type?:Dietary;liked_recipe_ids?:string[];disliked_recipe_ids?:string[]}
export function renewRestrictions(input:PlanInput,latest:Current|null,profile:{allergies?:readonly string[]|null}|null,consent:boolean) {
  // A repeat does not authorize relaxing restrictions. To relax them,
  // explicitly edit the new questionnaire rather than reusing old menus.
  const order:Dietary[]=['omnivore','pescatarian','vegetarian','vegan']
  return {
    allergies:mandatoryAllergies(merge(input.allergies,latest?.allergies),profile,consent),
    disliked:merge(input.disliked,latest?.disliked),liked:latest?.liked??input.liked,
    dietary:order[Math.max(order.indexOf(input.dietary??'omnivore'),order.indexOf(latest?.dietary_type??'omnivore'))],
    likedRecipeIds:latest?.liked_recipe_ids??input.likedRecipeIds,
    dislikedRecipeIds:[...new Set([...(input.dislikedRecipeIds??[]),...(latest?.disliked_recipe_ids??[])])]
  }
}
