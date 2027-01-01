// Run after the production build. Read Vite's actual manifest, not guessed source sizes.
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'
const dist = process.argv[2] ?? 'dist'
const manifest = JSON.parse(readFileSync(join(dist, '.vite/manifest.json'), 'utf8'))
function graph(entry) {
  const visited = new Set()
  const visit = key => {
    if (visited.has(key)) return
    assert(manifest[key], `missing manifest key: ${key}`)
    visited.add(key)
    for (const dep of manifest[key].imports ?? []) visit(dep)
  }
  visit(entry)
  return [...visited]
}
const entry = graph('index.html')
const demo = graph('src/demoPrograms.ts')
assert(!entry.some(k => /Workouts|mealCatalog|translated_exercises/.test(k)), 'initial entry imports a lazy catalogue or workout screen')
assert(!demo.some(k => /translated_exercises/.test(k)), 'demo program preview imports the full exercise descriptions')
const demoRaw = demo.filter(k => !entry.includes(k)).reduce((sum,key) => sum + statSync(join(dist, manifest[key].file)).size, 0)
assert(demoRaw <= 120 * 1024, `guest programme JS lazy closure is too large: ${demoRaw} B raw`)
console.log(`guest preview closure: ${demoRaw} raw bytes (${demo.length} chunks); no full descriptions`)
