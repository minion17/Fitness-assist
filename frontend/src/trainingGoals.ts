import { GOALS as PROFILE_GOALS, type Goal, type ProfileData } from './profile'

export const GOAL_POSTERS = [
  ['lose_fat', 'Снизить долю жира', 'fat-loss', 'female'],
  ['gain_muscle', 'Набрать мышцы', 'muscle-gain', 'male'],
  ['maintain', 'Поддерживать форму', 'maintain', 'female'],
  ['recompose', 'Снизить долю жира и набрать мышцы', 'recomposition', 'female'],
] as const

export function defaultTrainingGoal(goal: string) {
  if (GOAL_POSTERS.some(([id])=>id===goal)) return goal
  if (goal === 'fat_loss' || goal === 'weight_loss') return 'lose_fat'
  if (goal === 'muscle_gain' || goal === 'mass_gain') return 'gain_muscle'
  return 'maintain'
}

/** The active *training* goal comes from the verified program, not a nutrition recalculation. */
export function trainingGoalTitle(profileGoal: string, requestGoal?: string | null): string {
  return GOAL_POSTERS.find(([id])=>id===requestGoal)?.[1]
    ?? PROFILE_GOALS[profileGoal as Goal]
    ?? GOAL_POSTERS.find(([id])=>id===defaultTrainingGoal(profileGoal))![1]
}

export function trainingGoalPhoto(goal: string, sex?: ProfileData['sex']) {
  const [, , photo, fallbackSex] = GOAL_POSTERS.find(([id])=>id===defaultTrainingGoal(goal))!
  return '/images/training-goals/'+photo+'-'+(sex === 'male' || sex === 'female' ? sex : fallbackSex)+'.jpg'
}
