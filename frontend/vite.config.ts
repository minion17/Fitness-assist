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

// Browser demo programs only need the numeric preview IDs of their own movements. Preserve
// the existing negative IDs (including duplicate-name precedence) without shipping 1.4 MB of descriptions.
const previewExerciseIds = (): Plugin => ({
  name: 'preview-exercise-ids',
  resolveId: id => id === 'virtual:preview-exercise-ids' ? '\0preview-exercise-ids' : null,
  load(id) {
    if (id !== '\0preview-exercise-ids') return null
    const [curatedFile, translatedFile, programsFile] = ['../content/exercises/exercises.json', '../content/exercises/translated_exercises.json', '../content/programs/programs.json'].map(f => new URL(f, import.meta.url))
    for (const f of [curatedFile, translatedFile, programsFile]) this.addWatchFile(f.pathname)
    const curated = JSON.parse(readFileSync(curatedFile, 'utf8')) as {name:string}[]
    const translated = JSON.parse(readFileSync(translatedFile, 'utf8')) as {name:string}[]
    const programs = JSON.parse(readFileSync(programsFile, 'utf8')) as {days:{exercises:{name:string}[]}[]}[]
    const ids = new Map([...curated, ...translated].map((e, i) => [e.name, -100000 - i]))
    const wanted = new Set(programs.flatMap(p => p.days.flatMap(d => d.exercises.map(e => e.name))))
    return `export default ${JSON.stringify([...wanted].map(name => {
      const id = ids.get(name)
      if (id === undefined) throw new Error('Demo programme exercise missing from catalogue: ' + name)
      return [name, id]
    }))}`
  },
})

// The pictures of Nex keep their names when redrawn, so their address carries this: a phone that saved the old ones asks for the new.
const nex = new URL('./public/images/nex/', import.meta.url)
const nexVersion = () => (readdirSync(nex, { recursive: true }) as string[]).filter((f) => f.endsWith('.webp')).sort()
  .reduce((h, f) => h.update(f).update(readFileSync(new URL(f.replaceAll('\\', '/'), nex))), createHash('sha256')).digest('hex').slice(0, 8)

export default defineConfig({
  define: { __NEX_VERSION__: JSON.stringify(process.env.VITEST ? 'test' : nexVersion()) },
  plugins: [react(), exerciseIndex(), previewExerciseIds()],
  // older phones' Telegram (Android WebView, iOS Safari) choke on the newest syntax: lower it (??=, ?. …)
  // manifest: the list of built files, which public/sw.js keeps on the phone so every screen opens offline
  build: { target: ['es2019', 'chrome79', 'safari13'], manifest: true },
  server: {
    host: true,
    allowedHosts: true, // tunnels (cloudflared / ngrok) use random hostnames
    proxy: { '/api': 'http://localhost:8000', '/health': 'http://localhost:8000' },
  },
})
