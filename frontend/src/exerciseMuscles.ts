import exerciseIndex from 'virtual:exercise-index'
import exerciseCatalog from '../../content/exercises/exercises.json'

// main muscles by exercise name, from the bundled catalogs (the same names the programs use)
export const MUSCLES_BY_NAME = new Map<string, string[]>([
  ...exerciseCatalog.map((e) => [e.name.toLocaleLowerCase('ru-RU'), (e as { primary_muscles?: string[] }).primary_muscles ?? []] as [string, string[]]),
  ...Object.entries(exerciseIndex).map(([name, [, primary]]) => [name.toLocaleLowerCase('ru-RU'), primary] as [string, string[]])])
