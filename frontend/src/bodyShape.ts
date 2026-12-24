// Body avatars of the questionnaire: levels and their pictures.
export type Sex = 'male' | 'female'

export const NOW_LEVELS = 8

// The fourth reference has the strongest muscle definition in both series.
const targetAvatars = [2, 3, 5, 6, 4]
export const TARGET_LEVELS = targetAvatars.length
export const targetAvatar = (level: number) => targetAvatars[level - 1] ?? targetAvatars[1]

export const bodyAvatarSource = (sex: Sex, level: number) => `/images/body-avatars/${sex}-${level}.webp`
