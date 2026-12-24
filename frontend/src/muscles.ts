// Muscle groups of the exercise library (free-exercise-db keys) with Russian names.

export type Muscle = 'neck' | 'traps' | 'shoulders' | 'chest' | 'biceps' | 'triceps' | 'forearms' | 'lats' | 'middle back'
  | 'lower back' | 'abdominals' | 'glutes' | 'abductors' | 'adductors' | 'quadriceps' | 'hamstrings' | 'calves'

export const MUSCLES: Record<Muscle, string> = {
  chest: 'Грудь', shoulders: 'Плечи', biceps: 'Бицепс', triceps: 'Трицепс', forearms: 'Предплечья',
  abdominals: 'Пресс', lats: 'Широчайшие', 'middle back': 'Середина спины', 'lower back': 'Поясница', traps: 'Трапеции',
  neck: 'Шея', glutes: 'Ягодицы', quadriceps: 'Квадрицепс', hamstrings: 'Бицепс бедра', adductors: 'Приводящие бедра',
  abductors: 'Отводящие бедра', calves: 'Икры',
}

/** Groups for the filter chips, top to bottom. */
export const MUSCLE_GROUPS: { title: string; muscles: Muscle[] }[] = [
  { title: 'Верх', muscles: ['chest', 'shoulders', 'traps', 'neck'] },
  { title: 'Руки', muscles: ['biceps', 'triceps', 'forearms'] },
  { title: 'Спина', muscles: ['lats', 'middle back', 'lower back'] },
  { title: 'Корпус', muscles: ['abdominals'] },
  { title: 'Ноги', muscles: ['glutes', 'quadriceps', 'hamstrings', 'adductors', 'abductors', 'calves'] },
]
