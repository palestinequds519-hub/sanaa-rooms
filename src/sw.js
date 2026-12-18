/* القاعات الذكية — Service Worker */
const VERSION = 'sanaa-rooms-v2.0.0';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './manifest.webmanifest',
  './data/schedule.js',
  './js/core.js',
  './js/ui.js',
  './js/modal.js',
  './js/views-main.js',
  './js/views-more.js',
  './js/admin.js',
  './js/delegates.js',
  './js/server.js',
  './js/notifications.js',
  './js/import.js',
  './js/app.js',
  './assets/icon.svg',
  './assets/icon-32.png',
  './assets/icon-180.png',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/icon-maskable-192.png',
  './assets/icon-maskable-512.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  // استدعاءات الخادم لا تمر عبر الذاكرة المؤقتة أبداً (بيانات حيّة)
  if (new URL(req.url).pathname.indexOf('/api/') === 0) return;

  // بيانات الجدول: تحديث بالخلفية مع الاعتماد على النسخة المحفوظة
  if (req.url.includes('/data/schedule.js')) {
    e.respondWith(
      fetch(req).then(res => {
        const copy = res.clone();
        caches.open(VERSION).then(c => c.put(req, copy));
        return res;
      }).catch(() => caches.match(req).then(r => r || caches.match('./data/schedule.js')))
    );
    return;
  }

  // الملفات الأساسية: من الشبكة أولاً حتى تصل التحديثات فوراً، ثم الذاكرة عند انقطاع الإنترنت
  const networkFirst = /\.(css|js)$/.test(req.url) || req.mode === 'navigate';
  if (networkFirst) {
    e.respondWith(
      fetch(req).then(res => {
        if (res && res.status === 200 && res.type === 'basic') {
          const copy = res.clone();
          caches.open(VERSION).then(c => c.put(req, copy));
        }
        return res;
      }).catch(() => caches.match(req).then(r => r || (req.mode === 'navigate' ? caches.match('./index.html') : new Response('', { status: 504 }))))
    );
    return;
  }

  e.respondWith(
    caches.match(req).then(hit => {
      if (hit) return hit;
      return fetch(req).then(res => {
        if (res && res.status === 200 && res.type === 'basic') {
          const copy = res.clone();
          caches.open(VERSION).then(c => c.put(req, copy));
        }
        return res;
      }).catch(() => new Response('', { status: 504 }));
    })
  );
});

