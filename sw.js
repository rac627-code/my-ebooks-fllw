// La app abre sin conexión. Al publicar cambios, sube el número de versión.
const V = 'lectura-10', C = 'lectura-portadas';
const SHELL = ['./', 'index.html', 'style.css', 'cristal.css', 'manifest.webmanifest', 'app.js', 'db.js', 'epub.js', 'net.js', 'goodreads.js', 'shelf.js', 'folder.js', 'citas.js', 'resumen.js', 'cristal.js', 'calendario.js', 'cita-playfair.woff2', 'cita-oswald.woff2', 'cita-caveat.woff2', 'cita-elite.woff2', 'cita-abril.woff2', 'cita-cormorant.woff2', 'reader.js', 'jszip.min.js', 'pdf.min.js', 'pdf.worker.min.js', 'literata-latin-wght-normal.woff2', 'literata-latin-wght-italic.woff2', 'geist-latin-wght-normal.woff2', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== V && x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET') return;
  if (u.origin === location.origin) e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request).then(n => { if (n.ok) { const c = n.clone(); caches.open(V).then(x => x.put(e.request, c)); } return n; })));
  else if (e.request.destination === 'image') e.respondWith(caches.match(e.request).then(r => r || fetch(e.request).then(n => { if (n.ok || n.type === 'opaque') { const c = n.clone(); caches.open(C).then(x => x.put(e.request, c)); } return n; })));
});
