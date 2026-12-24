// Body avatars of the questionnaire: levels and their pictures. Whose body the muscle maps draw.
import { createContext } from 'react'

export type Sex = 'male' | 'female'

/** The sex from the profile, for every muscle map below (App.tsx provides it). */
export const BodySex = createContext<Sex>('male')

export const NOW_LEVELS = 8

// The fourth reference has the strongest muscle definition in both series.
const targetAvatars = [2, 3, 5, 6, 4]
export const TARGET_LEVELS = targetAvatars.length
export const targetAvatar = (level: number) => targetAvatars[level - 1] ?? targetAvatars[1]

export const bodyAvatarSource = (sex: Sex, level: number) => `/images/body-avatars/${sex}-${level}.webp`
