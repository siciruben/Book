/* Service worker minimale: rende l'app disponibile offline dopo la prima visita. */
const CACHE = 'goread-v54';
const FONT_CACHE = 'goread-fonts'; // resta anche quando cambia la versione dell'app
const FILES = ['./', 'index.html', 'css/style.css', 'js/app.js', 'js/epub.js', 'js/curl.js', 'js/comic.js', 'js/vendor/unrar.min.js', 'js/vendor/unrar.wasm', 'js/vendor/jszip.min.js', 'manifest.webmanifest', 'fonts/Mark-Regular.ttf', 'fonts/Mark-Italic.ttf', 'fonts/Garamond-Regular.ttf', 'fonts/Garamond-Italic.ttf', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== FONT_CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url);
  /* caratteri: prima la copia salvata, così sono pronti subito e anche offline */
  const google = u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com';
  if (google || (u.origin === location.origin && u.pathname.endsWith('.ttf'))) {
    e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(r => {
      if (r.ok) { const c = r.clone(); caches.open(FONT_CACHE).then(k => k.put(e.request, c)); }
      return r;
    })));
    return;
  }
  if (u.origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { const c = r.clone(); caches.open(CACHE).then(k => k.put(e.request, c)); return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
