// sw.js — Service worker: fa funzionare l'app anche offline.
// Strategia "prima la rete": se c'è internet prende sempre la versione nuova
// (e la salva), se non c'è usa la copia salvata.

const CACHE = 'finanza-v13';
const FILE = [
  './', './index.html', './style.css', './app.js', './parser.js', './db.js', './rules.js',
  './pin.js', './manifest.json', './icons/icon-192.png', './icons/icon-512.png',
  './lib/pdf.min.mjs', './lib/pdf.worker.min.mjs',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(chiavi => Promise.all(chiavi.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.location.origin)) return;
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' })
      .then(risposta => {
        if (risposta.ok) {
          const copia = risposta.clone();
          caches.open(CACHE).then(c => c.put(e.request, copia));
        }
        return risposta;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
