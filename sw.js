// Keeps the agenda builder working with no Wi-Fi once it has been opened.
// Bump CACHE on every release so devices pick up the new files.
const CACHE = 'sclp-agenda-v11';
const FILES = [
  './', 'index.html', 'manifest.webmanifest',
  'css/app.css', 'css/agenda.css', 'css/print.css',
  'js/app.js', 'js/dom.js', 'js/store.js', 'js/agenda.js', 'js/templates.js', 'js/data/counties.js', 'js/reorder.js',
  'js/docmodel.js', 'js/pdf.js', 'js/docx.js', 'js/downloads.js', 'js/data/outfit-metrics.js',
  'js/views/plan.js', 'js/views/notice.js', 'js/views/live.js', 'js/views/minutes.js',
  'assets/sclp-logo-darkbg.png', 'assets/icon-192.png', 'assets/icon-512.png',
  'favicon.ico', 'assets/favicon-32.png', 'assets/apple-touch-icon.png',
  'assets/fonts/Outfit-Regular.ttf', 'assets/fonts/Outfit-SemiBold.ttf',
];
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('sclp-agenda-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (FONT_HOSTS.includes(url.hostname)) {
    const refresh = fetch(req).then(res => {
      if (res.ok || res.type === 'opaque') { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    });
    e.respondWith(caches.match(req).then(hit => hit || refresh).catch(() => Response.error()));
    if (e.waitUntil) e.waitUntil(refresh.catch(() => {}));
    return;
  }

  if (url.origin !== self.location.origin) return;
  e.respondWith(caches.match(req, { ignoreSearch: true }).then(hit => hit || fetch(req).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
    return res;
  }).catch(() => req.mode === 'navigate' ? caches.match('index.html') : Response.error())));
});
