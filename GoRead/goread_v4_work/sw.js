/* Service worker minimale: rende l'app disponibile offline dopo la prima visita. */
const CACHE = 'goread-v28';
const FILES = ['./', 'index.html', 'css/style.css', 'js/app.js', 'js/epub.js', 'js/curl.js', 'js/vendor/jszip.min.js', 'manifest.webmanifest', 'fonts/Mark-Regular.ttf', 'fonts/Mark-Italic.ttf', 'fonts/Garamond-Regular.ttf', 'fonts/Garamond-Italic.ttf', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url);
  if (u.origin !== location.origin) return; // i font di Google passano dalla rete / cache del browser
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { const c = r.clone(); caches.open(CACHE).then(k => k.put(e.request, c)); return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
