export const MASCOT_SKINS = [
  { id: 'original', name: 'Классический', src: '/images/mascot/nex-white.png', faceBase: '/images/mascot/nex-face-base.png', bodyBase: '/images/mascot/nex-white-body-base.png', emotions: true },
  { id: 'lime', name: 'Салатовый', src: '/images/mascot/nex-lime.png', faceBase: '/images/mascot/nex-lime-face-base.png', bodyBase: '/images/mascot/nex-lime-body-base.png', emotions: false },
  { id: 'black', name: 'Чёрный', src: '/images/mascot/nex-black.png', faceBase: '/images/mascot/nex-black-face-base.png', bodyBase: '/images/mascot/nex-black-body-base.png', emotions: false },
]
const SKIN_KEY = 'setly-mascot-skin'
export function readMascotSkin() {
  let id: string | null = null
  try { id = localStorage.getItem(SKIN_KEY) } catch { /* private mode */ }
  return MASCOT_SKINS.find(skin => skin.id === id) ?? MASCOT_SKINS[0]
}
export function saveMascotSkin(id: string) {
  try { localStorage.setItem(SKIN_KEY, id) } catch { /* keep the preview usable */ }
}


export const MASCOT_EMOTIONS = [
  { id: 'calm', name: 'Спокойствие' },
  { id: 'encouraging', name: 'Поддержка' },
  { id: 'happy', name: 'Радость' },
  { id: 'celebrate', name: 'Праздник' },
  { id: 'workout-done', name: 'После тренировки' },
  { id: 'sad', name: 'Грусть' },
  { id: 'rest', name: 'Отдых' },
] as const
export type MascotEmotion = typeof MASCOT_EMOTIONS[number]['id']
export function mascotImage(skin: typeof MASCOT_SKINS[number], emotion?: MascotEmotion) {
  return skin.emotions && emotion ? `/images/mascot/nex-${emotion}.png` : skin.src
}
export function dayMascotEmotion({ progress, hour, trained = false, restDay = false, loading = false }: {
  progress: number; hour: number; trained?: boolean; restDay?: boolean; loading?: boolean
}): MascotEmotion {
  if (loading) return 'calm'
  if (progress >= 100) return 'celebrate'
  if (trained) return 'workout-done'
  if (restDay && hour >= 22) return 'rest'
  if (hour >= 21 && progress < 50) return 'sad'
  return progress < 25 ? 'calm' : progress < 50 ? 'encouraging' : 'happy'
}

// The profile picture: the Telegram photo (default) or Nex in a skin and mood. Kept on this phone, like the mascot's skin.
const AVATAR_PICK_KEY = 'setly-avatar-pick'
export const AVATAR_CHOICES: { id: string; name: string; src: string }[] = [
  ...MASCOT_EMOTIONS.map(e => ({ id: `original:${e.id}`, name: e.name, src: `/images/mascot/nex-${e.id}.png` })),
  ...MASCOT_SKINS.filter(k => !k.emotions).map(k => ({ id: k.id, name: k.name, src: k.src })),
]
export function readAvatarPick(): string | null {
  try { return localStorage.getItem(AVATAR_PICK_KEY) } catch { return null }
}
export function saveAvatarPick(id: string | null) {
  try { id ? localStorage.setItem(AVATAR_PICK_KEY, id) : localStorage.removeItem(AVATAR_PICK_KEY) } catch { /* private mode */ }
}
export const avatarChoice = (id: string | null) => AVATAR_CHOICES.find(c => c.id === id) ?? null
