// Public app shell only. Personal API data and queues belong to the app/account,
// never to a service-worker cache. Hashed resources are immutable across releases.
const SHELL = 'nextly-shell-v2'
const ASSETS = 'nextly-assets-v2'
const MEDIA = 'nextly-media-v2'
const LEGACY = 'setly-shell-v1'
const PAGE = '/'
const MANIFEST = '/.vite/manifest.json'
const MEDIA_LIMIT = 100
// Tiny critical default stills only: no animated loops or all skins on a weak link.
const CRITICAL_STILLS = ['idle','calm','rest','sad'].map(mood => `/images/nex/white/${mood}-still.webp`)
const stages = new Map()
let latestSeen = ''
let trimQueue = Promise.resolve()
const assetPath = p => typeof p === 'string' && /^assets\/[\w.-]+$/.test(p)
const entryPath = p => assetPath(p) && p.endsWith('.js')
const htmlResponse = r => r.ok && /text\/html/i.test(r.headers.get('content-type') || '')
const publicResponse = r => r.ok && !r.redirected && !/text\/html/i.test(r.headers.get('content-type') || '')
// Cache the static HTML body, not the navigation Response (which can retain a deep-link query URL).
function anonymousHtml(html, response) {
  const headers = { 'content-type': 'text/html; charset=utf-8' }
  for (const name of ['content-security-policy', 'referrer-policy', 'x-content-type-options']) {
    const value = response.headers.get(name); if (value) headers[name] = value
  }
  return new Response(html, { headers })
}
function htmlBuild(html) {
  const match = html.match(/<script\b[^>]*\btype=["']module["'][^>]*\bsrc=["']\/(assets\/[\w.-]+\.js)["'][^>]*>/i)
    || html.match(/<script\b[^>]*\bsrc=["']\/(assets\/[\w.-]+\.js)["'][^>]*\btype=["']module["'][^>]*>/i)
  return match && entryPath(match[1]) ? match[1] : null
}
async function timedFetch(input, init = {}, ms = 10000) {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), ms)
  try { return await fetch(input, { ...init, signal: controller.signal }) }
  finally { clearTimeout(timeout) }
}
async function getManifest() {
  const r = await timedFetch(MANIFEST, { cache: 'no-store', credentials: 'omit' })
  if (!r.ok) throw new Error('manifest unavailable')
  const m = await r.json()
  const entry = m['index.html'] || m['src/main.tsx']
  if (!entry || !entry.isEntry || !entryPath(entry.file)) throw new Error('invalid manifest')
  const files = new Set([entry.file])
  for (const chunk of Object.values(m)) for (const f of [chunk.file, ...(chunk.css || []), ...(chunk.assets || [])]) {
    if (!assetPath(f)) throw new Error('invalid asset')
    files.add(f)
  }
  return { entry: entry.file, files: [...files].map(f => '/' + f) }
}
async function cacheAsset(path) {
  const cache = await caches.open(ASSETS)
  if (await cache.match(path)) return
  const kept = await caches.open(LEGACY).then(c => c.match(path))
  if (kept && publicResponse(kept)) { await cache.put(path, kept); return }
  const r = await timedFetch(path, { credentials: 'omit' })
  if (!publicResponse(r)) throw new Error('asset unavailable')
  await cache.put(path, r)
}
async function cachePublicScript(path) {
  const r = await timedFetch(path, { cache: 'no-store', credentials: 'omit' })
  if (!publicResponse(r)) throw new Error('public script unavailable')
  await caches.open(MEDIA).then(c => c.put(path, r))
}
/** Never overwrite the offline HTML with a partially available new build. */
async function stageShell(response) {
  if (!htmlResponse(response)) return
  const html = await response.text()
  const entry = htmlBuild(html)
  if (!entry) return
  latestSeen = entry
  const shell = await caches.open(SHELL)
  const old = await shell.match(PAGE)
  if (old && htmlBuild(await old.clone().text()) === entry) return
  if (stages.has(entry)) return stages.get(entry)
  const stage = (async () => {
    const manifest = await getManifest()
    if (manifest.entry !== entry) return
    // Avoid a burst of 30+ requests on weak cellular networks.
    for (let i = 0; i < manifest.files.length; i += 4) {
      await Promise.all(manifest.files.slice(i, i + 4).map(cacheAsset))
    }
    await Promise.all(['/telegram-web-app.js', '/favicon.svg'].map(cachePublicScript))
    if (latestSeen !== entry || (await getManifest()).entry !== entry) return
    if (latestSeen === entry) await shell.put(PAGE, anonymousHtml(html, response))
  })().catch(() => { /* quota/network failure: retain previous complete shell */ })
  stages.set(entry, stage)
  try { await stage } finally { stages.delete(entry) }
}
async function warmDefaultStills() {
  // The complete shell is published first. Decorative assets are best-effort;
  // a missing mascot must never prevent offline app boot or visible navigation.
  const cache = await caches.open(MEDIA)
  await Promise.all(CRITICAL_STILLS.map(async path => {
    try {
      if (await cache.match(path, { ignoreSearch: true })) return
      const r = await timedFetch(path, { credentials: 'omit' }, 3000)
      if (publicResponse(r)) await cache.put(path, r)
    } catch { /* use the available image or native fallback */ }
  }))
}
self.addEventListener('install', e => {
  e.waitUntil(timedFetch(PAGE, { cache: 'no-store', credentials: 'omit' }).then(stageShell).then(warmDefaultStills).catch(() => {}))
  self.skipWaiting()
})
self.addEventListener('activate', e => {
  // Old open pages can still request lazy chunks from the previous worker.
  // Keep old hashed resources and never delete unrelated origin caches.
  e.waitUntil(self.clients.claim())
})
async function fetchPage(req) {
  try {
    const r = await timedFetch(req, { cache: 'no-store' }, 6000)
    if (!htmlResponse(r)) throw new Error('app shell unavailable')
    return { response: r, preload: stageShell(r.clone()).then(warmDefaultStills).catch(() => {}) }
  } catch {
    const response = await caches.open(SHELL).then(c => c.match(PAGE)) || await caches.open(LEGACY).then(c => c.match(PAGE))
    // Legacy worker could accidentally have kept a non-app page under '/'.
    const html = response && htmlResponse(response) ? await response.text() : ''
    return { response: htmlBuild(html) ? anonymousHtml(html, response) : Response.error(), preload: Promise.resolve() }
  }
}
async function hashed(req) {
  const cache = await caches.open(ASSETS)
  const hit = await cache.match(req) || await caches.open(LEGACY).then(c => c.match(req))
  if (hit && publicResponse(hit)) return hit
  const r = await fetch(req)
  if (publicResponse(r)) await cache.put(req, r.clone()).catch(() => {})
  return r
}
function trimMedia(cache) {
  trimQueue = trimQueue.catch(() => {}).then(async () => {
    const paths = (await cache.keys()).filter(k => { const path = new URL(k.url).pathname; return /\/(images|emoji)\//.test(path) && !CRITICAL_STILLS.includes(path) })
    for (const key of paths.slice(0, Math.max(0, paths.length - MEDIA_LIMIT))) await cache.delete(key)
  })
  return trimQueue
}
// Nex's address carries the version of his pictures: a saved one is never outdated, a new one replaces it, an old one is better than none offline.
const versionedNex = url => url.pathname.startsWith('/images/nex/') && /^\?v=\w+$/.test(url.search)
async function nexMedia(req) {
  const cache = await caches.open(MEDIA)
  const hit = await cache.match(req)
  if (hit && publicResponse(hit)) return hit
  try {
    const r = await fetch(req)
    if (publicResponse(r)) {
      const kept = r.clone()
      await cache.delete(req, { ignoreSearch: true }).then(() => cache.put(req, kept)).then(() => trimMedia(cache)).catch(() => {})
      return r
    }
    return await cache.match(req, { ignoreSearch: true }) || r
  } catch (error) {
    const old = await cache.match(req, { ignoreSearch: true })
    if (old) return old
    throw error
  }
}
async function publicMedia(req) {
  const cache = await caches.open(MEDIA)
  const hit = await cache.match(req) || await caches.open(LEGACY).then(c => c.match(req))
  const fresh = fetch(req).then(async r => {
    if (publicResponse(r)) await cache.put(req, r.clone()).then(() => trimMedia(cache)).catch(() => {})
    return r
  })
  if (hit && publicResponse(hit)) return { response: hit, refresh: fresh.catch(() => {}) }
  return { response: await fresh, refresh: Promise.resolve() }
}
self.addEventListener('fetch', e => {
  const req = e.request
  const url = new URL(req.url)
  // Explicit allowlist; never cache an authenticated or cross-origin response.
  if (req.method !== 'GET' || url.origin !== self.location.origin || req.headers.has('authorization')) return
  if (req.mode === 'navigate' && (url.pathname === '/' || url.pathname === '/index.html')) {
    const task = fetchPage(req)
    e.respondWith(task.then(r => r.response))
    e.waitUntil(task.then(r => r.preload).catch(() => {}))
    return
  }
  if (versionedNex(url)) { e.respondWith(nexMedia(req).catch(() => Response.error())); return }
  // Public immutable resources have no query string; never keep signed or arbitrary URL variants.
  if (url.search) return
  if (assetPath(url.pathname.slice(1))) { e.respondWith(hashed(req).catch(() => Response.error())); return }
  if (!url.pathname.startsWith('/emoji/') && !url.pathname.startsWith('/images/') && !['/telegram-web-app.js', '/favicon.svg'].includes(url.pathname)) return
  const media = publicMedia(req)
  e.respondWith(media.then(r => r.response).catch(() => Response.error()))
  e.waitUntil(media.then(r => r.refresh).catch(() => {}))
})
