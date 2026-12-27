// Offline cache for the iPhone app (and the PC site): every shipped file is cached on install, then served from the
// cache while a fresh copy is fetched in the background, so a new release shows on the next launch.
// FILES and VERSION are rewritten by `node tools/update-sw.mjs` (test/sw.test.js checks the list).
const VERSION = 109;
const FILES = [
  './',
  'announcements-test.json',
  'announcements.json',
  'app.js',
  'domain/announcements.js',
  'domain/backup.js',
  'domain/badges.js',
  'domain/csv.js',
  'domain/dates.js',
  'domain/day.js',
  'domain/earnings.js',
  'domain/events.js',
  'domain/importPlan.js',
  'domain/paid.js',
  'domain/racers.js',
  'domain/racersCsv.js',
  'domain/races.js',
  'domain/rate.js',
  'domain/rates.js',
  'domain/seasons.js',
  'domain/share.js',
  'domain/stats.js',
  'domain/validate.js',
  'favicon.ico',
  'fonts/OFL.txt',
  'fonts/jost.woff2',
  'icons/favicon.svg',
  'icons/icon-180.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'img/kevin-athletes.svg',
  'img/kevin-idle.svg',
  'img/kevin-sleepy.svg',
  'img/kevin-xmas.svg',
  'index.html',
  'link/connection.js',
  'link/crypto.js',
  'link/online.js',
  'link/pack.js',
  'link/pairing.js',
  'link/phoneSide.js',
  'link/protocol.js',
  'link/videoStream.js',
  'manifest.webmanifest',
  'share.html',
  'source/backup.js',
  'source/core.js',
  'source/demo.js',
  'source/idbStore.js',
  'source/linked.js',
  'source/local.js',
  'source/pcBackups.js',
  'styles.css',
  'ui/badge.js',
  'ui/badges.js',
  'ui/banner.js',
  'ui/calendar.js',
  'ui/empty.js',
  'ui/eventDialog.js',
  'ui/files.js',
  'ui/html.js',
  'ui/lessonDialog.js',
  'ui/lessons.js',
  'ui/link.js',
  'ui/m/app.js',
  'ui/m/athletes.js',
  'ui/m/backup.js',
  'ui/m/calendar.js',
  'ui/m/i18n.js',
  'ui/m/lessons.js',
  'ui/m/links.js',
  'ui/m/newLessons.js',
  'ui/m/news.js',
  'ui/m/online.js',
  'ui/m/overview.js',
  'ui/m/pages.js',
  'ui/m/passkey.js',
  'ui/m/pdf.js',
  'ui/m/races.js',
  'ui/m/restore.js',
  'ui/m/scan.js',
  'ui/m/settings.js',
  'ui/m/share.js',
  'ui/m/sheet.js',
  'ui/m/summary.js',
  'ui/m/tour.js',
  'ui/m/usage.js',
  'ui/m/videos.js',
  'ui/money.js',
  'ui/overview.js',
  'ui/phone.js',
  'ui/racers.js',
  'ui/rates.js',
  'ui/report.js',
  'ui/ridges.js',
  'ui/settings.js',
  'ui/splash.js',
  'ui/statement.js',
  'ui/stats.js',
  'ui/student.js',
  'ui/video.js',
  'vendor/jsQR.js',
  'vendor/qrcode.js',
];
const CACHE = `karvo-v${VERSION}`;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // the relay and Play links go to the network
  // News: the network first (it changes during the day), the kept copy offline.
  if (/\/announcements(-test)?\.json$/.test(url.pathname)) {
    e.respondWith(fetch(e.request, { cache: 'no-store' }).then(r => { if (r.ok) caches.open(CACHE).then(c => c.put(e.request, r.clone())); return r; })
      .catch(() => caches.match(e.request, { ignoreSearch: true })));
    return;
  }
  e.respondWith(caches.open(CACHE).then(async cache => {
    const hit = await cache.match(e.request, { ignoreSearch: true });
    const fresh = fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) cache.put(e.request, r.clone()); return r; }).catch(() => hit);
    return hit ?? fresh;
  }));
});
