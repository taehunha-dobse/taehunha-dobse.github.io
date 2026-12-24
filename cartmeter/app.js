// 카트미터 — 가격표를 찍으면 AI 가 상품명·가격·행사를 읽어 등록(v2), 서버가 없으면 숫자 자동 인식(v1)
'use strict';
const $ = (id) => document.getElementById(id);
const won = (n) => n.toLocaleString('ko-KR');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- 저장 ----------
const KEY = 'cartmeter.v1';
const S = Object.assign({ budget: 0, items: [], history: [] }, JSON.parse(localStorage.getItem(KEY) || '{}'));
// 중계 서버 주소·암호는 목록과 따로 둔다(기록 내보내기에 섞이지 않게)
const CFG_KEY = 'cartmeter.cfg';
// 서버 주소는 비밀이 아니라서 미리 채워 둔다 — 폰에서는 «설정»에 암호만 넣으면 된다
const CFG = Object.assign({ server: 'https://cartmeter-relay.taehun-ha.workers.dev', token: '', mode: 'ai' }, JSON.parse(localStorage.getItem(CFG_KEY) || '{}'));
const saveCfg = () => localStorage.setItem(CFG_KEY, JSON.stringify(CFG));
const aiReady = () => !!(CFG.server && CFG.token);
const save = () => localStorage.setItem(KEY, JSON.stringify(S));

// ---------- 화면 ----------
let wasOver = false;
function render(newId) {
  const total = S.items.reduce((s, it) => s + it.price * it.qty, 0);
  const n = S.items.reduce((s, it) => s + it.qty, 0);
  $('total').textContent = won(total);
  $('budget').textContent = S.budget ? won(S.budget) : '설정';
  $('count').textContent = `${n}개`;
  const m = $('meter');
  const r = S.budget ? total / S.budget : 0;
  $('fill').style.width = `${Math.min(r, 1) * 100}%`;
  m.classList.toggle('warn', r >= 0.8 && r < 1);
  m.classList.toggle('over', r >= 1);
  $('left').textContent = !S.budget ? '목표 금액을 정해 주세요'
    : r >= 1 ? `${won(total - S.budget)}원 초과! 하나 내려놓을 시간`
    : `${won(S.budget - total)}원 남음 (${Math.round(r * 100)}%)`;
  if (r >= 1 && !wasOver) buzz([200, 100, 200, 100, 400]);
  wasOver = r >= 1;

  const ul = $('list');
  ul.innerHTML = '';
  S.items.slice().reverse().forEach((it, i) => {
    const li = document.createElement('li');
    if (it.id === newId) li.className = 'new';
    li.innerHTML = `<span class="no">${S.items.length - i}</span>
      <span class="price">${won(it.price * it.qty)}원${it.qty > 1 ? ` <small style="color:var(--dim);font-weight:400">${won(it.price)}×${it.qty}</small>` : ''}${it.promo ? `<span class="tag">${esc(it.promo)}</span>` : ''}<span class="name" data-a="n">${esc(it.name || '이름 넣기')}</span></span>
      <span class="qty"><button data-a="-">−</button><b>${it.qty}</b><button data-a="+">+</button></span>
      <button class="del" data-a="x">✕</button>`;
    li.onclick = (e) => {
      const a = e.target.dataset.a;
      if (a === '+') it.qty++;
      else if (a === '-') { if (it.qty > 1) it.qty--; else return; }
      else if (a === 'x') { if (!confirm(`${it.name ? it.name + ' ' : ''}${won(it.price)}원 항목을 지울까요?`)) return; S.items.splice(S.items.indexOf(it), 1); }
      else if (a === 'n') { const v = prompt('상품 이름', it.name || ''); if (v === null) return; it.name = v.trim(); }
      else if (e.target.classList.contains('price')) return editPrice(it);
      else return;
      save(); render();
    };
    ul.appendChild(li);
  });
}

function esc(t) { return String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]); }
function parseMoney(s) {
  if (s == null) return null;
  s = String(s).replace(/[\s,원]/g, '');
  let v = s.endsWith('만') ? parseFloat(s) * 10000 : parseFloat(s);
  return Number.isFinite(v) && v > 0 ? Math.round(v) : null;
}
function editPrice(it) {
  const v = parseMoney(prompt('가격 고치기', it.price));
  if (v) { it.price = v; save(); render(); }
}

// ---------- 소리·진동 ----------
let ac;
function beep(f = 1320, d = 0.09) {
  try {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)();
    const o = ac.createOscillator(), g = ac.createGain();
    o.frequency.value = f; g.gain.value = 0.15;
    o.connect(g); g.connect(ac.destination); o.start(); o.stop(ac.currentTime + d);
  } catch (_) {}
}
function buzz(p) { if (navigator.vibrate) navigator.vibrate(p); }
document.addEventListener('touchstart', () => beep(1, 0.001), { once: true }); // iOS 소리 잠금 해제

// ---------- 등록·토스트 ----------
let toastTimer, lastAdded, lastAlts = [];
function addItem(price, alts = [], meta = {}) {
  const it = Object.assign({ id: Date.now(), price, qty: 1, at: new Date().toISOString() }, meta);
  S.items.push(it); save(); render(it.id);
  lastAdded = it; lastAlts = alts.filter((v) => v !== price);
  beep(); buzz(80);
  $('toastMsg').textContent = `+ ${it.name ? it.name + ' ' : ''}${won(price)}원${it.promo ? ' · ' + it.promo : ''}`;
  $('altBtn').hidden = !lastAlts.length;
  $('alts').hidden = true;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, 3500);
}
function hideToast() { $('toast').hidden = true; $('alts').hidden = true; }
$('undoBtn').onclick = () => {
  const i = S.items.indexOf(lastAdded);
  if (i >= 0) { S.items.splice(i, 1); save(); render(); }
  hideToast();
};
$('altBtn').onclick = () => {
  clearTimeout(toastTimer);
  const box = $('alts');
  box.innerHTML = '';
  lastAlts.forEach((v) => {
    const b = document.createElement('button');
    b.textContent = `${won(v)}원`;
    b.onclick = () => { lastAdded.price = v; save(); render(lastAdded.id); hideToast(); };
    box.appendChild(b);
  });
  box.hidden = false;
};

$('budgetBtn').onclick = () => {
  const v = parseMoney(prompt('오늘 목표 금액 (예: 100000 또는 10만)', S.budget || ''));
  if (v) { S.budget = v; save(); render(); }
};
$('addBtn').onclick = () => { const v = parseMoney(prompt('가격 입력')); if (v) addItem(v); };
$('resetBtn').onclick = () => {
  if (S.items.length && !confirm('지금 목록은 기록에 남기고 새로 시작할까요? (목표 금액은 유지)')) return;
  if (S.items.length) {
    const total = S.items.reduce((s, it) => s + it.price * it.qty, 0);
    S.history.unshift({ date: new Date().toISOString(), budget: S.budget, total, items: S.items });
    S.history = S.history.slice(0, 100); // 폰 저장소 보호 — 최근 100번
  }
  S.items = []; save(); render();
};
$('setBtn').onclick = () => {
  const sv = prompt('AI 중계 서버 주소 (비우면 숫자 자동 인식만 씁니다)', CFG.server);
  if (sv === null) return;
  CFG.server = sv.trim().replace(/\/+$/, '');
  if (CFG.server) { const tk = prompt('서버 암호 (APP_TOKEN)', CFG.token); if (tk !== null) CFG.token = tk.trim(); }
  CFG.mode = aiReady() ? 'ai' : 'ocr';
  saveCfg(); setMode(CFG.mode);
};
// 기록 내보내기 — 지금 목록 + 지난 장보기를 CSV 로(엑셀에서 열림)
$('shareBtn').onclick = async () => {
  const trips = (S.items.length ? [{ date: new Date().toISOString(), items: S.items }] : []).concat(S.history);
  if (!trips.length) return alert('아직 기록이 없어요');
  const local = (iso) => { const d = new Date(iso); const z = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}`; };
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = [['날짜', '상품', '단가', '수량', '금액', '행사', '정상가', '단위가격'].join(',')];
  for (const t of trips) for (const it of t.items)
    rows.push([q(local(it.at || t.date)), q(it.name || ''), it.price, it.qty, it.price * it.qty,
      q(it.promo || ''), it.regular || '', q(it.unit || '')].join(','));
  const file = new File(['\ufeff' + rows.join('\n')], `카트미터_${new Date().toISOString().slice(0, 10)}.csv`, { type: 'text/csv' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: '카트미터 기록' }); return; } catch (_) { return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click();
};

// ---------- 카메라 ----------
const video = $('video');
let stream = null, paused = false;
const NOCAM = '카메라를 못 열었어요 — 권한을 확인해 주세요 (직접 입력은 됩니다)';
const guide = (t) => { $('status').textContent = stream ? t : NOCAM; }; // 카메라가 꺼져 있으면 안내보다 그 사실이 먼저다
async function startCam() {
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } }, // AI 가 작은 글씨(단위가격)까지 읽게
    });
    video.srcObject = stream;
    await video.play();
    if ($('status').textContent === NOCAM) setMode(CFG.mode, true); // 권한을 켜고 돌아왔을 때
  } catch (e) {
    $('status').textContent = NOCAM;
  }
}
function stopCam() { if (stream) stream.getTracks().forEach((t) => t.stop()); stream = null; }
document.addEventListener('visibilitychange', () => (document.hidden ? stopCam() : startCam()));
$('pauseBtn').onclick = () => {
  paused = !paused;
  $('cam').classList.toggle('paused', paused);
  $('pauseBtn').textContent = paused ? '다시 시작' : '일시정지';
  $('status').textContent = paused ? '일시정지 — 지갑 안전' : '가격표를 네모 안에 비춰 주세요';
};

// ---------- 글자 인식 ----------
let worker = null;
async function initOCR() {
  if (worker) return;
  $('status').textContent = '숫자 읽기 준비 중… (처음 한 번은 몇 초 걸려요)';
  const lib = new URL('lib/', location.href).href; // 엔진·학습데이터를 앱에 내장 — 인터넷 없어도 돈다
  worker = await Tesseract.createWorker('eng', 1, { workerPath: lib + 'worker.min.js', corePath: lib, langPath: lib.slice(0, -1),
    gzip: !window.Capacitor }); // 안드로이드 빌드는 .gz 를 풀어서 넣는다
  await worker.setParameters({
    tessedit_char_whitelist: '0123456789,.',
    tessedit_pageseg_mode: '11', // 흩어진 글자
  });
  guide('가격표를 네모 안에 비춰 주세요');
}

// 화면의 안내 네모 → 영상 좌표로 잘라 흑백으로
const cv = document.createElement('canvas');
const cx = cv.getContext('2d', { willReadFrequently: true });
function grab(maxW = 900, gray = true) {
  const vw = video.videoWidth, vh = video.videoHeight;
  if (!vw) return null;
  const el = $('cam').getBoundingClientRect();
  const sc = Math.max(el.width / vw, el.height / vh);
  const offX = (el.width - vw * sc) / 2, offY = (el.height - vh * sc) / 2;
  const gw = el.width * 0.72, gh = el.height * 0.42;
  const gx = (el.width - gw) / 2, gy = (el.height - gh) / 2;
  const sx = (gx - offX) / sc, sy = (gy - offY) / sc, sw = gw / sc, sh = gh / sc;
  const k = Math.min(1, maxW / sw); // 너무 크면 줄여서 속도 확보
  cv.width = Math.round(sw * k); cv.height = Math.round(sh * k);
  cx.drawImage(video, sx, sy, sw, sh, 0, 0, cv.width, cv.height);
  if (!gray) return cv;
  const img = cx.getImageData(0, 0, cv.width, cv.height);
  prep(img.data, cv.width, cv.height);
  cx.putImageData(img, 0, 0);
  return cv;
}

// 흑백 + 대비 늘리기. 빨간 할인 박스(흰 글씨)는 박스 안만 뒤집어 «밝은 바탕 검은 글씨» 로
function prep(d, W, H) {
  const N = W * H, g = new Uint8Array(N), col = new Uint8Array(N);
  for (let i = 0, p = 0; i < N; i++, p += 4) {
    const r = d[p], gg = d[p + 1], b = d[p + 2];
    g[i] = (r * 299 + gg * 587 + b * 114) / 1000;
    col[i] = Math.max(r, gg, b) - Math.min(r, gg, b) > 70 ? 1 : 0; // 채도 높은 칸
  }
  // 1/4 격자에서 색 덩어리 찾기 (union-find)
  const S = 4, w = Math.ceil(W / S), h = Math.ceil(H / S), m = new Uint8Array(w * h);
  for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) if (col[y * W + x]) m[((y / S) | 0) * w + ((x / S) | 0)] = 1;
  const par = new Int32Array(w * h).map((_, i) => i);
  const find = (a) => { while (par[a] !== a) a = par[a] = par[par[a]]; return a; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; if (!m[i]) continue;
    if (x && m[i - 1]) par[find(i)] = find(i - 1);
    if (y && m[i - w]) par[find(i)] = find(i - w);
  }
  const box = new Map();
  for (let i = 0; i < w * h; i++) if (m[i]) {
    const r = find(i), x = i % w, y = (i / w) | 0;
    const b = box.get(r) || { x0: x, y0: y, x1: x, y1: y, n: 0 };
    b.x0 = Math.min(b.x0, x); b.y0 = Math.min(b.y0, y); b.x1 = Math.max(b.x1, x); b.y1 = Math.max(b.y1, y); b.n++;
    box.set(r, b);
  }
  const flip = [];
  for (const b of box.values()) {
    const bw = b.x1 - b.x0 + 1, bh = b.y1 - b.y0 + 1;
    if (bw < w * 0.25 || bh < h * 0.2 || b.n / (bw * bh) < 0.55) continue; // 꽉 찬 큰 박스만 (빨간 글씨는 제외)
    const X0 = b.x0 * S, Y0 = b.y0 * S, X1 = Math.min(W, (b.x1 + 1) * S), Y1 = Math.min(H, (b.y1 + 1) * S);
    let sc = 0, nc = 0, su = 0, nu = 0;
    for (let y = Y0; y < Y1; y += 2) for (let x = X0; x < X1; x += 2) { const i = y * W + x; if (col[i]) { sc += g[i]; nc++; } else { su += g[i]; nu++; } }
    if (nu && sc / nc < su / nu) flip.push([X0, Y0, X1, Y1]); // 바탕이 글씨보다 어두울 때만 (노란 박스는 그대로)
  }
  for (const [X0, Y0, X1, Y1] of flip) for (let y = Y0; y < Y1; y++) for (let x = X0; x < X1; x++) g[y * W + x] = 255 - g[y * W + x];
  let lo = 255, hi = 0;
  for (let i = 0; i < N; i++) { if (g[i] < lo) lo = g[i]; if (g[i] > hi) hi = g[i]; }
  const span = Math.max(hi - lo, 1);
  for (let i = 0, p = 0; i < N; i++, p += 4) d[p] = d[p + 1] = d[p + 2] = ((g[i] - lo) * 255) / span;
}

// 가격 후보: 원화는 10원 단위로 끝난다 · 가장 큰 글씨가 판매가
function toPrice(t) {
  t = t.replace(/[^0-9.,]/g, '');
  let v = null, grouped = false;
  const grp = t.match(/^(\d{1,3}(?:[.,]\d{3})+)\d{0,2}$/); // 끝의 한두 자리는 «원» 을 잘못 읽은 것
  if (grp) { v = +grp[1].replace(/[.,]/g, ''); grouped = true; }
  else if (/^\d{3,7}$/.test(t)) v = +t;
  return v && v >= 100 && v <= 3000000 && v % 10 === 0 ? { v, grouped } : null;
}
function candidates(data, H) {
  const out = [];
  for (const line of data.lines || []) {
    const w = line.words || [];
    for (let i = 0; i < w.length; i++) {
      for (let j = i; j < Math.min(i + 2, w.length); j++) { // "3," + "980" 처럼 쪼개진 것 붙이기
        const part = w.slice(i, j + 1);
        if (j > i && part[1].bbox.x0 - part[0].bbox.x1 > (part[0].bbox.y1 - part[0].bbox.y0) * 0.6) continue;
        const p = toPrice(part.map((x) => x.text).join(''));
        if (!p) continue;
        const conf = part.reduce((s, x) => s + x.confidence, 0) / part.length;
        // 쉼표 묶음(3,980)은 모양 자체가 증거 — «원» 이 붙으면 신뢰도가 0 으로 떨어지므로 보지 않는다
        const h = Math.max(...part.map((x) => x.bbox.y1 - x.bbox.y0));
        if (h < H * 0.12) continue; // 판매가는 크다 — 작은 글씨(정상가·100g당)는 처음부터 뺀다
        if (p.grouped || conf >= 40) out.push({ v: p.v, h, conf });
      }
    }
  }
  out.sort((a, b) => b.h - a.h || b.conf - a.conf);
  return out;
}

// 같은 가격이 연속 3번 → 등록. 등록 후엔 화면에서 사라질 때까지 잠금
const NEED = 3;
let streakV = null, streak = 0, locked = null, gone = 0;
function judge(c) {
  const top = c[0];
  // 가장 큰 글씨가 두 번째보다 확실히 커야 믿는다
  const sure = top && (!c[1] || c[1].v === top.v || top.h >= c[1].h * 1.25);
  const v = sure ? top.v : null;
  $('cam').classList.toggle('hit', !!v);

  if (locked !== null) {
    if (v !== locked) gone++; else gone = 0;
    if (gone >= 2) { locked = null; streak = 0; streakV = null; }
    else { $('status').textContent = `등록됨 ${won(locked)}원 — 다음 가격표로`; return; }
  }
  if (!v) { streak = 0; streakV = null; $('status').textContent = '가격표를 네모 안에 비춰 주세요'; return; }
  streak = v === streakV ? streak + 1 : 1;
  streakV = v;
  $('status').textContent = `${won(v)}원 읽는 중 ${'●'.repeat(streak)}${'○'.repeat(NEED - streak)}`;
  if (streak >= NEED) {
    const alts = [...new Set(c.map((x) => x.v))].slice(0, 5);
    addItem(v, alts);
    locked = v; gone = 0; streak = 0;
  }
}

async function loop() {
  for (;;) {
    if (paused || document.hidden || !worker || !stream || CFG.mode !== 'ocr') { await sleep(300); continue; }
    const frame = grab();
    if (!frame) { await sleep(200); continue; }
    try {
      const { data } = await worker.recognize(frame);
      if (!paused) judge(candidates(data, frame.height));
    } catch (e) { console.warn(e); await sleep(500); }
    await sleep(120);
  }
}

// ---------- AI 찍기 (v2) ----------
// 안내 네모 부분만 컬러로 잘라(긴 변 1280px) 중계 서버로 보낸다. 서버가 AI 에게 읽혀 JSON 을 돌려준다.
let shooting = false;
async function shoot() {
  if (shooting || paused || !stream) return;
  const frame = grab(1280, false);
  if (!frame) return;
  shooting = true; $('shotBtn').classList.add('busy'); $('status').textContent = '읽는 중…';
  beep(880, 0.05);
  try {
    const b64 = frame.toDataURL('image/jpeg', 0.82).split(',')[1];
    const ctl = new AbortController(); const tmr = setTimeout(() => ctl.abort(), 20000);
    const r = await fetch(CFG.server + '/read', {
      method: 'POST', signal: ctl.signal,
      headers: { 'Content-Type': 'application/json', 'X-App-Token': CFG.token },
      body: JSON.stringify({ image: b64, media_type: 'image/jpeg' }),
    });
    clearTimeout(tmr);
    if (r.status === 401) { $('status').textContent = '서버 암호가 틀렸어요 — «설정» 에서 확인'; return; }
    if (!r.ok) throw new Error('http ' + r.status);
    const j = await r.json();
    if (!j.found || !j.price) { $('status').textContent = '가격표를 못 읽었어요 — 가까이 다시 찍거나 «직접 입력»'; buzz([40, 60, 40]); return; }
    const alts = [j.regular_price, j.conditional_price, ...(j.other_prices || [])].filter((v) => v > 0);
    addItem(j.price, [...new Set(alts)], {
      name: j.name || '', promo: j.promo || '', regular: j.regular_price || 0, cond: j.conditional_price || 0,
      unit: j.unit_note || '', weight: !!j.weight_based, conf: j.confidence || '',
    });
    $('status').textContent = j.confidence === 'low' ? '확신이 낮아요 — 금액을 한 번 봐 주세요' : '다음 가격표를 찍어 주세요';
  } catch (e) {
    console.warn(e);
    // 신호가 끊긴 매장 등 — 숫자 자동 인식으로 넘어간다(앱 안 엔진이라 인터넷 없이 돈다)
    $('status').textContent = 'AI 서버에 닿지 않아요 — 숫자 자동 인식으로 바꿉니다';
    setMode('ocr', true);
  } finally { shooting = false; $('shotBtn').classList.remove('busy'); }
}
$('shotBtn').onclick = shoot;
$('video').onclick = () => { if (CFG.mode === 'ai') shoot(); };

function setMode(m, temporary = false) {
  if (m === 'ai' && !aiReady()) m = 'ocr';
  CFG.mode = m; if (!temporary) saveCfg();
  $('cam').classList.toggle('ai', m === 'ai');
  $('modeBtn').textContent = m === 'ai' ? 'AI 찍기' : '숫자 자동';
  $('modeBtn').hidden = !aiReady();
  if (m === 'ocr') initOCR().catch((e) => { $('status').textContent = '자동 인식을 못 켰어요 — «직접 입력» 으로 써 주세요'; console.error(e); });
  else guide('가격표를 네모 안에 넣고 찍어 주세요');
}
$('modeBtn').onclick = () => setMode(CFG.mode === 'ai' ? 'ocr' : 'ai');

// ---------- 시작 ----------
render();
if (!window.Capacitor && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
startCam().then(() => { setMode(CFG.mode); loop(); }).catch((e) => {
  $('status').textContent = '자동 인식을 못 켰어요 — «직접 입력» 으로 써 주세요';
  console.error(e);
});
