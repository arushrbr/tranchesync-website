// TrancheSync service worker: opens offline, keeps the reading libraries, never stores account data.
const V = 'tranchesync-__VERSION__';
// paths are relative, so the same worker serves the site at the root or under a folder (GitHub Pages)
const HOME = new URL('./', self.registration.scope).href, BASE = new URL(HOME).pathname;
const SHELL = [HOME, 'web-runtime.js', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png'];
const LIBS = 'https://cdnjs.cloudflare.com/';
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('tranchesync-') && k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (u.origin === location.origin && (u.pathname.startsWith(BASE + 'api/') || u.pathname.startsWith(BASE + 'auth/'))) return;
  if (r.mode === 'navigate') {
    e.respondWith(fetch(r).then(res => { if (res.ok) { const c = res.clone(); caches.open(V).then(x => x.put(HOME, c)); } return res; }).catch(() => caches.match(HOME)));
    return;
  }
  if (u.href.startsWith(LIBS)) {
    e.respondWith(caches.match(r).then(hit => hit || fetch(r).then(res => { if (res.ok) { const c = res.clone(); caches.open(V).then(x => x.put(r, c)); } return res; })));
    return;
  }
  if (u.origin === location.origin) {
    e.respondWith(caches.match(r).then(hit => {
      const net = fetch(r).then(res => { if (res.ok) { const c = res.clone(); caches.open(V).then(x => x.put(r, c)); } return res; }).catch(() => hit);
      return hit || net;
    }));
  }
});
