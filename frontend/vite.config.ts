import react from '@vitejs/plugin-react'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'

// The 873 library exercises without their long descriptions (1,4 MB → ~80 KB): name → [source_id, main muscles, muscle
// groups, bodyweight, helper muscles]. The workouts screen needs only these; a description loads with the full catalog when its guide opens.
const exerciseIndex = (): Plugin => ({
  name: 'exercise-index',
  resolveId: (id) => (id === 'virtual:exercise-index' ? '\0exercise-index' : null),
  load(id) {
    if (id !== '\0exercise-index') return null
    const file = new URL('../content/exercises/translated_exercises.json', import.meta.url)
    this.addWatchFile(file.pathname)
    const list = JSON.parse(readFileSync(file, 'utf8')) as { name: string; source_id: string; primary_muscles?: string[]; secondary_muscles?: string[]; muscle_groups?: string[]; is_bodyweight?: boolean }[]
    return `export default ${JSON.stringify(Object.fromEntries(list.map((e) => [e.name, [e.source_id, e.primary_muscles ?? [], e.muscle_groups ?? [], Boolean(e.is_bodyweight), e.secondary_muscles ?? []]])))}`
  },
})

// The pictures of Nex keep their names when redrawn, so their address carries this: a phone that saved the old ones asks for the new.
const nex = new URL('./public/images/nex/', import.meta.url)
const nexVersion = () => (readdirSync(nex, { recursive: true }) as string[]).filter((f) => f.endsWith('.webp')).sort()
  .reduce((h, f) => h.update(f).update(readFileSync(new URL(f.replaceAll('\\', '/'), nex))), createHash('sha256')).digest('hex').slice(0, 8)

export default defineConfig({
  define: { __NEX_VERSION__: JSON.stringify(process.env.VITEST ? 'test' : nexVersion()) },
  plugins: [react(), exerciseIndex()],
  // older phones' Telegram (Android WebView, iOS Safari) choke on the newest syntax: lower it (??=, ?. …)
  // manifest: the list of built files, which public/sw.js keeps on the phone so every screen opens offline
  build: { target: ['es2019', 'chrome79', 'safari13'], manifest: true },
  server: {
    host: true,
    allowedHosts: true, // tunnels (cloudflared / ngrok) use random hostnames
    proxy: { '/api': 'http://localhost:8000', '/health': 'http://localhost:8000' },
  },
})
