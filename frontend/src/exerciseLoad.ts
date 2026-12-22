import catalog from '../../content/exercises/exercises.json'
import library from 'virtual:exercise-index'

type ExerciseLoadInfo = { name: string; is_bodyweight?: boolean; source_id?: string | null; planned_weights?: (number | null)[] | null }
const normalize = (name: string) => name.toLocaleLowerCase('ru-RU').replace(/ё/g, 'е').trim()
const bodyweightByName = new Map<string, boolean>([
  ...Object.entries(library).map(([name, [, , , bodyweight]]) => [normalize(name), bodyweight] as [string, boolean]),
  ...catalog.map(e => [normalize(e.name), e.is_bodyweight] as [string, boolean]),
])

/** Weighted calisthenics are distinct exercises. Their kilograms mean added load only. */
export function exerciseLoad(exercise: ExerciseLoadInfo): 'bodyweight' | 'additional' | 'external' {
  const name = normalize(exercise.name)
  if ((exercise.source_id === "Pullups" || exercise.source_id === "Parallel_Bar_Dip") && exercise.planned_weights?.some(w => w != null && w > 0)) return "additional"
  if (/(подтягив|отжиман|брусь|подъем.*ног|скручив|pull.?up|push.?up|dip|crunch)/i.test(name)
    && /(с весом|жилет|отягощ|дополнительн|weighted)/i.test(name)) return 'additional'
  return (exercise.is_bodyweight ?? bodyweightByName.get(name)) === true ? 'bodyweight' : 'external'
}
export const usesWeight = (exercise: ExerciseLoadInfo) => exerciseLoad(exercise) !== 'bodyweight'
export const weightLabel = (exercise: ExerciseLoadInfo) => exerciseLoad(exercise) === 'additional' ? 'Доп. вес' : 'Вес'
