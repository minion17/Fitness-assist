// Rendered from the 3D model: design/nex-3d-v3. Every skin has every mood, as a loop (.webp) and as a picture (-still.webp);
// asleep ('rest') there is no loop: Mascot.tsx moves the nap-*.webp layers instead.
export const nexFile = (name: string) => `/images/nex/${name}.webp?v=${__NEX_VERSION__}`
const art = (dir: string, pose: string) => nexFile(`${dir}/${pose}-still`)
export const MASCOT_SKINS = [
  { id: 'original', name: 'Классический', dir: 'white', src: art('white', 'idle') },
  { id: 'lime', name: 'Салатовый', dir: 'lime', src: art('lime', 'idle') },
  { id: 'black', name: 'Чёрный', dir: 'black', src: art('black', 'idle') },
  { id: 'athlete', name: 'Спортсмен', dir: 'athlete', src: nexFile('athlete/calm') },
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
  { id: 'eating', name: 'За едой' },
  { id: 'thinking', name: 'Раздумья' },
  { id: 'sad', name: 'Грусть' },
  { id: 'rest', name: 'Отдых' },
] as const
export type MascotEmotion = typeof MASCOT_EMOTIONS[number]['id']
type Skin = typeof MASCOT_SKINS[number]
export const mascotLoop = (skin: Skin, emotion?: MascotEmotion) => skin.id === 'athlete'
  ? nexFile('athlete/' + (emotion === 'celebrate' ? 'party' : emotion === 'workout-done' || emotion === 'encouraging' ? 'gym' : emotion === 'happy' ? 'wave' : emotion === 'sad' || emotion === 'rest' ? emotion : 'calm'))
  : nexFile(`${skin.dir}/${emotion ?? 'idle'}`)
/** The still picture; 'water' (Nex with a glass) exists only as a still. */
export const mascotImage = (skin: Skin, pose?: MascotEmotion | 'water') => skin.id === 'athlete'
  ? nexFile('athlete/' + (!pose || pose === 'water' || pose === 'eating' || pose === 'thinking' ? 'calm' : pose))
  : art(skin.dir, pose ?? 'idle')
// Use the phone’s local hour for the night presentation.
export const isNightHour = (hour: number) => hour >= 23 || hour < 6
export function dayMascotEmotion({ progress, hour, trained = false, restDay = false, loading = false }: {
  progress: number; hour: number; trained?: boolean; restDay?: boolean; loading?: boolean
}): MascotEmotion {
  if (isNightHour(hour)) return 'rest'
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
  ...MASCOT_EMOTIONS.map(e => ({ id: `original:${e.id}`, name: e.name, src: art('white', e.id) })),
  ...MASCOT_SKINS.slice(1).map(k => ({ id: k.id, name: k.name, src: k.src })),
]
export function readAvatarPick(): string | null {
  try { return localStorage.getItem(AVATAR_PICK_KEY) } catch { return null }
}
export function saveAvatarPick(id: string | null) {
  try { id ? localStorage.setItem(AVATAR_PICK_KEY, id) : localStorage.removeItem(AVATAR_PICK_KEY) } catch { /* private mode */ }
}
export const avatarChoice = (id: string | null) => AVATAR_CHOICES.find(c => c.id === id) ?? null
