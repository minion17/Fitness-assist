// Demo data shown outside Telegram (no account), so the UI can be previewed in a browser.
import type { FoodDay, Measurement } from './types'
import type { Achievement } from './Progress'

const p = (id: number, name: string, kcal: number, protein_g: number, fat_g: number, carbs_g: number) =>
  ({ id, name, brand: null, category: null, kcal, protein_g, fat_g, carbs_g })

export const demoFoodDay: FoodDay = {
  date: '',
  items: [
    { id: 1, meal_type: 'breakfast', amount_g: 250, logged_at: '', product: p(1, 'Овсянка на молоке', 102, 3.2, 3.6, 14.2), kcal: 255, protein_g: 8, fat_g: 9, carbs_g: 35.5 },
    { id: 2, meal_type: 'lunch', amount_g: 150, logged_at: '', product: p(2, 'Куриная грудка', 165, 31, 3.6, 0), kcal: 248, protein_g: 46.5, fat_g: 5.4, carbs_g: 0 },
    { id: 3, meal_type: 'lunch', amount_g: 200, logged_at: '', product: p(3, 'Рис отварной', 130, 2.7, 0.3, 28), kcal: 260, protein_g: 5.4, fat_g: 0.6, carbs_g: 56 },
  ],
  totals: { kcal: 763, protein_g: 59.9, fat_g: 15, carbs_g: 91.5 },
}

export const demoMeasurements: Measurement[] = [
  { id: 3, measured_on: '2026-10-27', weight_kg: 78.4, waist_cm: 84, chest_cm: 101, hips_cm: 97, body_fat_pct: 17 },
  { id: 2, measured_on: '2026-10-20', weight_kg: 79.1, waist_cm: 85, chest_cm: null, hips_cm: null, body_fat_pct: null },
  { id: 1, measured_on: '2026-10-13', weight_kg: 79.6, waist_cm: null, chest_cm: null, hips_cm: null, body_fat_pct: null },
]

export const profile = { age: 27, height: 182, weight: 78.4, goal: 'Снижение веса' }

// Guest preview of the award catalog. Personal progress comes from the authenticated API.
export const demoAchievements: Achievement[] = [
  {
    "code": "first_water",
    "icon": "💧",
    "title": "Первая вода",
    "hint": "Запиши первый приём воды",
    "target": 1,
    "progress": 0,
    "unlocked_at": null
  },
  {
    "code": "first_meal",
    "icon": "🥄",
    "title": "Первый шаг",
    "hint": "Запиши первый приём пищи",
    "target": 1,
    "progress": 0,
    "unlocked_at": null
  },
  {
    "code": "first_workout",
    "icon": "💪",
    "title": "Первая тренировка",
    "hint": "Заверши тренировку",
    "target": 1,
    "progress": 0,
    "unlocked_at": null
  },
  {
    "code": "streak_3",
    "icon": "🔥",
    "title": "Разогрев",
    "hint": "3 дня подряд",
    "target": 3,
    "progress": 0,
    "unlocked_at": null
  },
  {
    "code": "streak_7",
    "icon": "🔥",
    "title": "Неделя",
    "hint": "7 дней подряд",
    "target": 7,
    "progress": 0,
    "unlocked_at": null
  },
  {
    "code": "streak_30",
    "icon": "🏆",
    "title": "Месяц без пропусков",
    "hint": "30 дней подряд",
    "target": 30,
    "progress": 0,
    "unlocked_at": null
  },
  {
    "code": "streak_100",
    "icon": "💎",
    "title": "Сотня",
    "hint": "100 дней подряд",
    "target": 100,
    "progress": 0,
    "unlocked_at": null
  },
  {
    "code": "water_7",
    "icon": "💧",
    "title": "Водный баланс",
    "hint": "7 дней с нормой воды",
    "target": 7,
    "progress": 0,
    "unlocked_at": null
  },
  {
    "code": "glasses_100",
    "icon": "🥛",
    "title": "100 стаканов",
    "hint": "Выпей 25 литров воды",
    "target": 100,
    "progress": 0,
    "unlocked_at": null
  },
  {
    "code": "norm_7",
    "icon": "🎯",
    "title": "Точно в цель",
    "hint": "7 дней в норме калорий (±10%)",
    "target": 7,
    "progress": 0,
    "unlocked_at": null
  },
  {
    "code": "workouts_10",
    "icon": "🏋️",
    "title": "Десятка",
    "hint": "10 тренировок",
    "target": 10,
    "progress": 0,
    "unlocked_at": null
  },
  {
    "code": "workouts_50",
    "icon": "🦾",
    "title": "Железный",
    "hint": "50 тренировок",
    "target": 50,
    "progress": 0,
    "unlocked_at": null
  },
  {
    "code": "measure_4",
    "icon": "📏",
    "title": "Под контролем",
    "hint": "4 замера веса",
    "target": 4,
    "progress": 0,
    "unlocked_at": null
  },
  {
    "code": "level_5",
    "icon": "⭐",
    "title": "Пятый уровень",
    "hint": "Достигни 5 уровня",
    "target": 5,
    "progress": 0,
    "unlocked_at": null
  },
  {
    "code": "iron_will",
    "title": "Железная воля",
    "icon": "🏋️",
    "hint": "Завершённые тренировки",
    "target": 5,
    "progress": 0,
    "unlocked_at": null,
    "stage": 0,
    "stage_xp": 25
  },
  {
    "code": "personal_best",
    "title": "Личный рекорд",
    "icon": "🏆",
    "hint": "Личные рекорды",
    "target": 1,
    "progress": 0,
    "unlocked_at": null,
    "stage": 0,
    "stage_xp": 25
  },
  {
    "code": "food_habits",
    "title": "Осознанное питание",
    "icon": "🎯",
    "hint": "Дни выполнения цели по питанию",
    "target": 7,
    "progress": 0,
    "unlocked_at": null,
    "stage": 0,
    "stage_xp": 25
  },
  {
    "code": "like_water",
    "title": "Будь как вода",
    "icon": "💧",
    "hint": "Дни выполнения личной нормы воды",
    "target": 7,
    "progress": 0,
    "unlocked_at": null,
    "stage": 0,
    "stage_xp": 25
  }
]
