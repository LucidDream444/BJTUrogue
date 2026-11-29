/* global self, caches, fetch, URL */
/*
 * 游戏静态资源的第二层缓存：HTTP Cache 之外，再用 Cache API 存一份。
 *
 * 只缓存同源 `/assets/` 的 GET；页面入口、config、API 都不进这里。
 * 资源 URL 由客户端加 `?v=<build>`（见 assetManifest.ts），所以缓存键天然
 * 按版本隔离；新版本部署后旧缓存会被清理。
 */
const CACHE_PREFIX = 'bjtu-game-assets-'
let cacheVersion = 'dev'

self.addEventListener('install', () => self.skipWaiting())

self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

self.addEventListener('message', (event) => {
  const version = event.data && event.data.type === 'asset-version' ? event.data.version : null
  if (typeof version === 'string' && version.length > 0) {
    cacheVersion = version
    event.waitUntil(cleanupOldCaches())
  }
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET' || request.headers.has('range')) return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin || !url.pathname.includes('/assets/')) return

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_PREFIX + cacheVersion)
      const hit = await cache.match(request)
      if (hit) return hit
      const response = await fetch(request)
      if (response.ok && response.type === 'basic') cache.put(request, response.clone())
      return response
    })(),
  )
})

async function cleanupOldCaches() {
  const keys = await caches.keys()
  await Promise.all(
    keys
      .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_PREFIX + cacheVersion)
      .map((key) => caches.delete(key)),
  )
}
