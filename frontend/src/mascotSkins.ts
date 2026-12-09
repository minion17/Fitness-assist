export const MASCOT_SKINS = [
  { id: 'original', name: 'Классический', src: '/images/mascot/setly-original.png', wink: true },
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

