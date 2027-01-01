// 가까운 명당 — 1등이 나온 판매점을 내 위치에서 가까운 차례로 보여 준다. 위치는 이 화면의 셈에만 쓰고 저장하지 않는다. 지도 그림을 받느라 보고 있는 지역은 OpenStreetMap 에 전해진다
const TILE = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const $ = (s) => document.querySelector(s), esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const LEVELS = [[1, '한 번이라도'], [2, '2번 이상'], [5, '5번 이상']];
let L, map, all, info, me = null, from = null, min = 2, sel = null, pins, dot, run = 0;

const load = (src) => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => { s.remove(); no(new Error('지도를 불러오지 못했어요.')); }; document.head.append(s); });
async function ready() {
  if (!all) {
    const r = await fetch('spots.json'); if (!r.ok) throw new Error('판매점 자료를 불러오지 못했어요.');
    const j = await r.json(); info = j;
    all = j.list.map(([name, addr, lat, lng, n, last], id) => ({ id, name, addr, lat, lng, n, last }));
  }
  if (!map) {
    if (!window.L) { const c = document.createElement('link'); c.rel = 'stylesheet'; c.href = 'leaflet/leaflet.css'; document.head.prepend(c); await load('leaflet/leaflet.js'); }
    L = window.L;
    map = L.map('spotMap', { zoomControl: false, attributionControl: false, minZoom: 6, maxZoom: 18, maxBounds: [[32, 122], [40, 133]] }).setView([36.3, 127.8], 7);
    L.control.attribution({ prefix: false }).addTo(map);
    L.tileLayer(TILE, { maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>' }).addTo(map);
    pins = L.layerGroup().addTo(map);
    map.on('moveend', drawPins); map.on('dragend', () => { $('#spotHere').hidden = false; });
  }
}

/* ---------- 거리 ---------- */
export function meters(a, b) {
  const r = Math.PI / 180, s = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lng - a.lng) * r / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(s));
}
export const far = (m) => m < 995 ? `${Math.max(10, Math.round(m / 10) * 10)}m` : m < 9950 ? `${(m / 1000).toFixed(1)}km` : `${Math.round(m / 1000).toLocaleString('ko-KR')}km`;
const near = () => {
  const c = all.filter((s) => s.n >= min), p = from || me;
  return (p ? c.map((s) => [meters(p, s), s]).sort((a, b) => a[0] - b[0]) : c.map((s) => [0, s]).sort((a, b) => b[1].n - a[1].n || b[1].last - a[1].last)).slice(0, 30).map((x) => x[1]);
};

/* ---------- 그리기 ---------- */
function drawPins() {
  const b = map.getBounds().pad(.1), c = all.filter((s) => s.n >= min && b.contains([s.lat, s.lng])).sort((x, y) => y.n - x.n).slice(0, 90);
  if (sel && !c.includes(sel)) c.push(sel);
  pins.clearLayers();
  for (const s of c) {
    const d = s === sel ? 40 : s.n >= 5 ? 32 : 26;
    L.marker([s.lat, s.lng], { icon: L.divIcon({ className: `pin${s === sel ? ' on' : ''}`, html: s.n, iconSize: [d, d] }), zIndexOffset: s === sel ? 9999 : s.n * 10, title: s.name, alt: `${s.name}, 1등 ${s.n}번`, keyboard: false }).on('click', () => choose(s, true)).addTo(pins);
  }
}
const UA = navigator.userAgent, IOS = /iPhone|iPad|iPod/.test(UA) || (/Mac/.test(UA) && navigator.maxTouchPoints > 1), DROID = /Android/.test(UA);
function ways(s) { // 폰은 네이버 지도 앱의 도보 길찾기(출발은 지금 있는 곳), 앱이 없을 때와 PC는 카카오맵
  const q = `route/walk?dlat=${s.lat}&dlng=${s.lng}&dname=${encodeURIComponent(s.name)}&appname=${encodeURIComponent('https://www.dobse.com/lotto/')}`;
  const naver = IOS ? `nmap://${q}` : DROID ? `intent://${q}#Intent;scheme=nmap;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;package=com.nhn.android.nmap;end` : '';
  const kakao = `https://map.kakao.com/link/to/${encodeURIComponent(s.name.replace(/,/g, ' '))},${s.lat},${s.lng}`, out = 'target="_blank" rel="noopener"';
  return naver ? `<a class="alt" href="${kakao}" ${out}>카카오맵</a><a class="way" href="${esc(naver)}">네이버 도보 길찾기</a>` : `<a class="way" href="${kakao}" ${out}>길찾기</a>`;
}
function row(s) {
  const on = s === sel;
  return `<li class="${on ? 'on' : ''}"><button data-spot="${s.id}" aria-expanded="${on}"><i>${s.n}</i><span><b>${esc(s.name)}</b><small>${esc(s.addr)}</small>${on ? `<small>최근 1등 ${s.last}회</small>` : ''}</span><em>${me ? far(meters(me, s)) : ''}</em></button>${on ? `<p>${ways(s)}</p>` : ''}</li>`;
}
function drawList() {
  const l = near(); if (sel && !l.includes(sel)) l.unshift(sel);
  $('#spotHead').textContent = from ? '이 근처 명당' : me ? '가까운 명당' : '1등이 많이 나온 곳';
  $('#spotLevel').innerHTML = LEVELS.map(([n, t]) => `<button data-min="${n}" aria-pressed="${n === min}">${t}</button>`).join('');
  $('#spotList').innerHTML = l.map(row).join('');
  $('#spotNote').textContent = `${info.from}회부터 ${info.to}회까지 1등이 나온 횟수예요. 한 회에 여러 장이 나와도 한 번으로 세고, 문 닫은 곳은 뺐어요. 거리는 직선거리예요. 많이 파는 집에서 많이 나오는 것이라, 명당이라고 당첨 확률이 오르지는 않아요. 내 위치는 저장하지 않고, 지도를 그리느라 보고 있는 지역만 OpenStreetMap에 전해져요. 자료: 동행복권`;
}
function choose(s, fromMap) {
  sel = sel === s && !fromMap ? null : s; drawPins(); drawList();
  if (!sel) return;
  if (!fromMap) map.setView([s.lat, s.lng], Math.max(map.getZoom(), 15));
  else $('#spotList .on')?.scrollIntoView({ block: 'nearest' });
}
function fit() { // 내 위치와 가까운 세 곳이 한눈에 들어오게
  const p = from || me, l = near().slice(0, 3); if (!l.length) return;
  if (p) map.fitBounds([p, ...l].map((s) => [s.lat, s.lng]), { padding: [34, 34], maxZoom: 16 }); else map.setView([36.3, 127.8], 7);
}
const say = (t) => { $('#spotMsg').textContent = t; $('#spotMsg').hidden = !t; };
function locate(mine) {
  say('내 위치를 찾는 중…');
  if (!navigator.geolocation) return say('이 브라우저는 위치를 알 수 없어요. 지도를 움직여 찾아보세요.');
  navigator.geolocation.getCurrentPosition(({ coords: c }) => {
    if (mine !== run || !$('#spots').open) return;
    me = { lat: c.latitude, lng: c.longitude }; from = null; sel = null; $('#spotHere').hidden = true;
    dot?.remove(); dot = L.marker([me.lat, me.lng], { icon: L.divIcon({ className: 'me', iconSize: [18, 18] }), interactive: false, keyboard: false }).addTo(map);
    const l = near(); say(l.length && meters(me, l[0]) > 100000 ? '가까운 곳에는 명당이 없어요.' : ''); fit(); sel = l[0] || null; drawPins(); drawList(); $('#spotBody').scrollTop = 0;
  }, (e) => { if (mine === run) say(e.code === 1 ? '위치가 꺼져 있어요. 켜거나 지도를 움직여 찾아보세요.' : '위치를 찾지 못했어요. 지도를 움직여 찾아보세요.'); }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 });
}

export async function openSpots() {
  const mine = ++run; $('#spots').showModal(); say('판매점을 불러오는 중…');
  try { await ready(); } catch (e) { if (mine === run) say(`${e.message} 인터넷을 확인하고 다시 열어 주세요.`); return; }
  if (mine !== run) return;
  from = null; sel = null; $('#spotHere').hidden = true; map.invalidateSize(); fit(); drawPins(); drawList(); locate(mine);
}
function closed() { run++; me = null; from = null; sel = null; dot?.remove(); dot = null; } // 닫으면 위치를 잊는다
$('#spots').addEventListener('close', closed);
$('#spots').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'spotEnd') return $('#spots').close();
  if (!map) return;
  if (b.id === 'spotMe') return locate(run);
  if (b.id === 'spotHere') { const c = map.getCenter(); from = { lat: c.lat, lng: c.lng }; sel = null; b.hidden = true; say(''); drawPins(); drawList(); $('#spotBody').scrollTop = 0; return; }
  if (b.dataset.min) { min = +b.dataset.min; if (sel && sel.n < min) sel = null; fit(); drawPins(); drawList(); return; }
  if (b.dataset.spot) choose(all[+b.dataset.spot]);
});
addEventListener('resize', () => { if (map && $('#spots').open) map.invalidateSize(); });
