// The build inserts the exact assets and a fingerprint before this file.
const version = cachePrefix + buildFingerprint
const shell = new URL('index.html', self.registration.scope).href
const assets = new Set(buildAssets.map(path => new URL(path, self.registration.scope).href))
const lazy = new Set(lazyAssets.map(path => new URL(path, self.registration.scope).href))

self.addEventListener('install', event => {
  event.waitUntil(caches.open(version).then(cache =>
    cache.addAll([...assets].map(url => new Request(url, { cache: 'reload' })))))
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys()
    await Promise.all(keys.filter(key => key.startsWith(cachePrefix) && key !== version).map(key => caches.delete(key)))
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', event => {
  const { request } = event
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(async () => (await (await caches.open(version)).match(shell)) ?? Response.error()))
  } else if (assets.has(request.url)) {
    event.respondWith((async () => (await (await caches.open(version)).match(request)) ?? fetch(request))())
  } else if (lazy.has(request.url)) {
    event.respondWith((async () => {
      const cache = await caches.open(version)
      const cached = await cache.match(request)
      if (cached) return cached
      const response = await fetch(request)
      if (response.ok) await cache.put(request, response.clone())
      return response
    })())
  }
})
