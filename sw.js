// Keeps the till app usable with no internet: app files come from the cache, data calls go to the network.
const CACHE = 'pos-v75';
const FILES = ['./', 'index.html', 'till.html', 'till.webmanifest', 'styles.css', 'manifest.json', 'icon.svg', 'icon-till.svg', 'icon-192.png', 'icon-till-192.png', 'vendor/supabase.js',
  'js/core.js', 'js/offers.js', 'js/sell.js', 'js/stock.js', 'js/admin.js', 'js/reports.js', 'js/money.js', 'js/owners.js', 'js/main.js'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))); self.clients.claim(); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.hostname.endsWith('supabase.co')) return;            // data: always live
  if (u.origin === location.origin){
    // app files: try network first (to get updates), fall back to cache when offline
    e.respondWith(fetch(e.request, e.request.mode === 'navigate' ? { cache: 'no-cache' } : {}).then(r => { const c = r.clone(); caches.open(CACHE).then(ca => ca.put(e.request, c)); return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
  } else {
    // fonts and product photos: cache first
    e.respondWith(caches.match(e.request).then(m => m || fetch(e.request).then(r => { const c = r.clone(); caches.open(CACHE).then(ca => ca.put(e.request, c)); return r; })));
  }
});
// v77 publish 2
