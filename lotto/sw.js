// 앱을 폰에 저장해 둔다 — 인터넷이 약해도 열린다. 기록은 여기 넣지 않는다
const C = 'lotto-v5', QR = 'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.min.js';
const SHELL = ['./', 'style.css', 'app.js', 'drum.js', 'spots.js', 'manifest.webmanifest', 'icon-192.png', 'icon-180.png'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(C).then(async (c) => { await c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))); await c.add(new Request(QR, { mode: 'cors' })).catch(() => {}); }).then(() => self.skipWaiting())));
// www.dobse.com 은 다른 앱과 함께 쓰는 주소다 — 내 옛 저장본만 지운다
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('lotto-') && k !== C).map((k) => caches.delete(k)))).then(() => self.clients.claim())));

self.addEventListener('push', (e) => {
  let m = {}; try { m = e.data.json(); } catch { /* 내용 없이 온 알림 */ }
  e.waitUntil(self.registration.showNotification('토요일 밤', { body: m.body || '로또 결과를 확인해 보세요.', tag: m.tag || 'lotto', icon: 'icon-192.png' }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => { const c = cs.find((k) => k.url.startsWith(self.registration.scope)); return c ? c.focus() : self.clients.openWindow('./'); }));
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (u.href === QR) return e.respondWith(caches.match(QR).then((h) => h || fetch(e.request)));
  if (u.origin !== location.origin) return;
  e.respondWith((async () => { // 최신 우선. 3초 안에 답이 없으면 저장본
    const c = await caches.open(C), hit = await c.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r; });
    if (!hit) return net;
    return Promise.race([net.catch(() => hit), new Promise((ok) => setTimeout(() => ok(hit), 3000))]);
  })());
});
