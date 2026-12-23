export function nutritionPercent(kcal: number, goal: number) {
  return goal > 0 ? Math.round(100 * kcal / goal) : null
}
