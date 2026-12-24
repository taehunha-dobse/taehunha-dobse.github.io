// 한 번 펼친 신문은 기기에 넣어 둔다. 판은 날짜로 짜기 때문에 인터넷이 없어도 날마다 새 판이 나온다.
const C = 'dumal-v1', FONT = 'dumal-fonts';
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
// www.dobse.com 은 다른 앱과 함께 쓰는 주소다. 내 옛 저장본만 지운다.
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('dumal-') && k !== C && k !== FONT).map(k => caches.delete(k)))).then(() => self.clients.claim())));

const keep = (name, req, res) => { if (res.ok) { const copy = res.clone(); caches.open(name).then(c => c.put(req, copy)); } return res; };
self.addEventListener('fetch', e => {
  const q = e.request, u = new URL(q.url);
  if (q.method !== 'GET') return;
  if (u.host === 'fonts.gstatic.com') return e.respondWith(caches.match(q).then(hit => hit || fetch(q).then(r => keep(FONT, q, r)))); // 글꼴 조각은 바뀌지 않는다
  if (u.host === 'fonts.googleapis.com') return e.respondWith(caches.match(q).then(hit => { const net = fetch(q).then(r => keep(FONT, q, r)); if (hit) { net.catch(() => {}); return hit; } return net; }));
  if (u.origin !== location.origin) return;
  // 신문은 새것이 먼저다. 3초 안에 답이 없거나 끊겨 있으면 넣어 둔 것으로 편다.
  e.respondWith(caches.match(q, { ignoreSearch: q.mode === 'navigate' }).then(hit => {
    const net = fetch(q).then(r => keep(C, q, r));
    if (!hit) return net;
    return new Promise(done => { const t = setTimeout(() => done(hit), 3000); net.then(r => { clearTimeout(t); done(r.ok ? r : hit); }, () => { clearTimeout(t); done(hit); }); });
  }));
});
