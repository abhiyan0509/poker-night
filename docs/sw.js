/* Keeps a full copy of the game on the device so it opens without internet. */
const VERSION = 'poker-night-37fbaa64856f';
const FILES = ["./","app.js","art.js","brain.js","config.js","engine.js","fonts/caslon.woff2","fonts/figtree.woff2","fonts/marcellus.woff2","hands.js","icon-180.png","icon-192.png","icon-512.png","icon-mask.png","img/JC.webp","img/JD.webp","img/JH.webp","img/JS.webp","img/KC.webp","img/KD.webp","img/KH.webp","img/KS.webp","img/QC.webp","img/QD.webp","img/QH.webp","img/QS.webp","img/felt.webp","img/leather.webp","lessons.js","manifest.webmanifest","review.js","sounds.js","spots.js","style.css"];
self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('poker-night-') && k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then(c => c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
