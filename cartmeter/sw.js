// 앱 껍데기 + 글자인식 엔진을 폰에 저장 — 마트 지하에서 신호가 약해도 돈다
const C = 'cartmeter-v12';
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'receipt.js', 'move.js', 'memo.js', 'manifest.webmanifest', 'icon-192.png', 'icon-180.png',
  'lib/tesseract.min.js', 'lib/worker.min.js', 'lib/tesseract-core-lstm.wasm.js', 'lib/tesseract-core-simd-lstm.wasm.js', 'lib/eng.traineddata.gz'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(C).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())));
// www.dobse.com 은 다른 앱과 함께 쓰는 주소다 — 내 옛 저장본만 지운다
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('cartmeter-') && k !== C).map((k) => caches.delete(k)))).then(() => self.clients.claim())));

// 영수증을 다 읽었다는 알림. 내용은 실려 오지 않는다(무엇을 샀는지는 앱을 열어야 보인다)
self.addEventListener('push', (e) => e.waitUntil(self.registration.showNotification('카트미터', { body: '영수증을 다 읽었어요. 눌러서 확인하세요', tag: 'receipt', icon: 'icon-192.png' })));
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
    const c = cs.find((k) => k.url.startsWith(self.registration.scope));
    return c ? c.focus().then((k) => (k || c).postMessage('receipt')) : self.clients.openWindow('./#receipt');
  }));
});

let weakUntil = 0; // 방금 신호가 약했으면 이어지는 파일은 기다리지 않는다
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const net = () => fetch(e.request).then((r) => {
    if (r.ok) { const cp = r.clone(); caches.open(C).then((c) => c.put(e.request, cp)); }
    return r;
  });
  e.respondWith(
    caches.match(e.request).then((hit) => {
      if (!hit) return net();
      if (u.pathname.includes('/lib/')) return hit; // 엔진(11MB)은 저장본 우선
      // 앱은 최신 우선. 3초 안에 답이 없거나 끊겨 있으면 저장본으로 연다
      const fresh = net().catch(() => hit);
      if (Date.now() < weakUntil) return hit;
      return new Promise((ok) => {
        const t = setTimeout(() => { weakUntil = Date.now() + 10000; ok(hit); }, 3000);
        fresh.then((r) => { clearTimeout(t); ok(r); });
      });
    })
  );
});
