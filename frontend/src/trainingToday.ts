// What the diary says for today's workout (backend /api/training/today): a short night, protein so far.
import { api } from './telegram'

export type TrainingToday = { short_sleep: boolean; protein: number; protein_target: number | null }
export const trainingToday = () => api<TrainingToday>('/api/training/today').catch(() => null)
