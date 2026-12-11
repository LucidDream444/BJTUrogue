/* global self, caches */
// Replace the retired game's worker without touching browser progress.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', event => event.waitUntil((async () => {
  const names = await caches.keys()
  await Promise.all(names.filter(name => name.startsWith('bjtu-game-assets-')).map(name => caches.delete(name)))
  await self.registration.unregister()
})()))
