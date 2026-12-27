/* Keeps a full copy of the game on the device so it opens without internet. */
const VERSION = 'poker-night-74740665c01f';
const FILES = ["./","app.js","art.js","brain.js","engine.js","fonts/abril.woff2","fonts/figtree.woff2","hands.js","icon-180.png","icon-192.png","icon-512.png","icon-mask.png","manifest.webmanifest","review.js","style.css"];
self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('poker-night-') && k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then(c => c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
