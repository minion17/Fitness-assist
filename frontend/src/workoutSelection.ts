import type { LibExercise } from './Library'
import type { ProfileData } from './profile'
import type { Muscle } from './muscles'

export const EQUIPMENT: Record<string, string[]> = {
  bodyweight: ['Собственный вес', 'Коврик'], dumbbells: ['Гантели', 'Гантель'],
  barbell: ['Штанга'], bench: ['Скамья'], kettlebell: ['Гиря', 'Гири'],
  pullup_bar: ['Турник'], machine: ['Тренажёр'],
  cable_machine: ['Блок'], band: ['Резина'], rack: ['Стойки'], dips: ['Брусья'], low_bar: ['Низкая перекладина'], ez_bar: ['EZ-гриф'], expander: ['Эспандер'], roman_chair: ['Римский стул'],
}
export const normalizeExercise = (s: string) => s.toLocaleLowerCase('ru-RU').replaceAll('ё', 'е').trim()
const synonyms: Record<string, string[]> = {
  'армейский жим': ['жим над головой', 'жим стоя'], 'молотки': ['молотковые сгибания', 'бицепс'],
  'скручивания': ['пресс'], 'подтягивания': ['подтягивание'], 'гоблет': ['кубковый присед'],
  'ягодичный мост': ['хип траст', 'hip thrust'], 'жим ногами': ['leg press'],
}
export function matchesExercise(e: Pick<LibExercise, 'name' | 'aliases'>, query: string) {
  const name = normalizeExercise(e.name)
  const text = [name, ...(e.aliases ?? []), ...Object.entries(synonyms).filter(([key]) => name.includes(key)).flatMap(([, values]) => values)].join(' ')
  return normalizeExercise(query).split(/\s+/).every(word => normalizeExercise(text).includes(word))
}
export function availableExercise(e: LibExercise, equipment: string[]) {
  const have = new Set(['Собственный вес', 'Коврик', ...equipment.flatMap(code => EQUIPMENT[code] ?? [])])
  // Unknown gear is not evidence that an exercise needs no equipment.
  if (/жим штанги л[её]жа|приседания со штангой/i.test(e.name) && !have.has('Стойки')) return false
  return e.equipment.every(item => have.has(item === 'Тренажёр' && /блок|кроссовер/i.test(e.name) ? 'Блок' : item)) && !(e.equipment.length === 0 && !e.is_bodyweight && /трэп|тренаж|штанг|гантел|гиря|гири/i.test(e.name))
}
function movement(e: LibExercise): string | null {
  const name = normalizeExercise(e.name)
  for (const [pattern, kind] of [
    [/планк|удерж|вис на|прогулк/, 'hold'], [/станов|румын|на прямых ногах/, 'hinge'],
    [/жим|отжиман/, 'press'], [/мах|развед/, 'raise'], [/сгиб|молот/, 'curl'],
    [/разгиб/, 'extension'], [/присед/, 'squat'], [/выпад|зашаг/, 'lunge'],
    [/тяга|подтягив/, 'pull'], [/скручив|подъем ног/, 'core'],
  ] as const) if (pattern.test(name)) return kind
  return null
}
export const similarMovement = (a: LibExercise, b: LibExercise) => Boolean(movement(a)) && movement(a) === movement(b) && a.mechanic === b.mechanic
const preferred = ['Жим гантелей сидя', 'Махи гантелями в стороны', 'Молотки с гантелями', 'Подъём штанги на бицепс', 'Разгибание рук на блоке', 'Французский жим', 'Жим ногами в тренажёре', 'Сгибание ног в тренажёре', 'Ягодичный мост', 'Отжимания от пола', 'Приседания с собственным весом', 'Тяга гантели в наклоне', 'Тяга верхнего блока к груди']
const preferredRank = (e: LibExercise) => { const i = preferred.indexOf(e.name); return i < 0 ? 100 : i }
const ranks: Record<string, number> = { beginner: 0, intermediate: 1, advanced: 2, expert: 2 }
export function workoutCandidates(all: LibExercise[], muscle: Muscle, profile: ProfileData | null, equipment = profile?.equipment ?? ['bodyweight']) {
  return all.filter(e => {
    const name = normalizeExercise(e.name)
    if ((name === 'отжимания' || /отжимания от пола|обратные отжимания/.test(name)) && !['10_20','gt20'].includes(profile?.pushups ?? '')) return false
    if (/подтягивания/.test(name) && !/с резин|с помощ|австралийск|лопатк/.test(name) && !['6_10','gt10'].includes(profile?.pullups ?? '')) return false
    if (/отжимания.*брусьях/.test(name)) return false // old intake has no dip benchmark; manual selection remains available
    return (e.category === 'strength' || !e.category) && e.primary.includes(muscle)
    && (ranks[e.difficulty] ?? 2) <= (ranks[profile?.experience ?? 'beginner'] ?? 0)
    && availableExercise(e, equipment)
  })
    .sort((a, b) => preferredRank(a) - preferredRank(b) || Number(b.mechanic === 'compound') - Number(a.mechanic === 'compound') || a.name.length - b.name.length)
}
export function exercisePrescription(e: LibExercise, profile: ProfileData | null) {
  const seconds = e.unit === 'seconds' || e.category === 'stretching' || e.category === 'cardio' || /планка|удержание|прогулка|вис на/i.test(e.name)
  const name=normalizeExercise(e.name)
  let reps='8-12'
  if (name==='отжимания' || /отжимания от пола/.test(name)) reps=profile?.pushups==='gt20'?'8-12':profile?.pushups==='10_20'?'4-8':'3-5'
  if (/подтягивания/.test(name) && !/с резин|с помощ|австралийск|лопатк/.test(name)) reps=profile?.pullups==='gt10'?'5-8':profile?.pullups==='6_10'?'3-4':'1-3'
  if (/отжимания.*брусьях/.test(name)) reps='1-3'
  return { sets: !profile?.experience || profile.experience === 'beginner' ? 2 : 3, reps: seconds ? '20-30' : reps,
    rest_seconds: seconds ? 60 : e.mechanic === 'compound' ? 120 : 90, unit: seconds ? 'seconds' as const : 'reps' as const }
}
export function pickWorkout(all: LibExercise[], muscles: Muscle[], profile: ProfileData | null, equipment?: string[]) {
  // Give each chosen muscle one place before adding a second exercise to any group.
  const minutes = profile?.session_minutes ?? 45
  const limit = Math.max(1, Math.min(6, Math.floor((minutes - 5) / 7)))
  const lists = muscles.map(m => workoutCandidates(all, m, profile, equipment))
  const chosen: LibExercise[] = []
  for (let round = 0; round < 2; round++) for (const list of lists) {
    const next = list.find(e => !chosen.some(x => x.id === e.id))
    if (next && chosen.length < limit) chosen.push(next)
  }
  return chosen
}
