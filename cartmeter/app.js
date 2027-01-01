// 카트미터 — 가격표를 비추면 카트가 차오르는 장보기 계량기
// 중계 서버가 있으면 사진에서 상품명·가격·행사를 읽고, 없으면 화면에서 숫자만 읽는다
'use strict';
const $ = (id) => document.getElementById(id);
const won = (n) => n.toLocaleString('ko-KR');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const calm = matchMedia('(prefers-reduced-motion: reduce)');

// ---------- 저장 ----------
const KEY = 'cartmeter.v1';
const CFG_KEY = 'cartmeter.cfg'; // 서버 주소·암호는 목록과 따로 둔다(내보내는 파일에 섞이지 않게)
const load = (k, d) => { try { return Object.assign(d, JSON.parse(localStorage.getItem(k) || '{}')); } catch (_) { return d; } };
const S = load(KEY, { budget: 0, items: [], history: [], plan: [], planOpen: true, shots: [] });
// 서버 주소는 비밀이 아니라서 미리 채워 둔다 — 휴대폰에서는 «설정»에 암호만 넣으면 된다
const CFG = load(CFG_KEY, { server: 'https://cartmeter-relay.taehun-ha.workers.dev', token: '', mode: 'ai', sound: true });
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (_) { toast('저장할 자리가 없어요. 기록을 내보내고 오래된 것을 지워 주세요'); } };
const saveCfg = () => { try { localStorage.setItem(CFG_KEY, JSON.stringify(CFG)); } catch (_) {} };
const aiReady = () => !!(CFG.server && CFG.token);

// ---------- 셈 ----------
const cost = (it) => it.price * it.qty;
const sum = (items) => items.reduce((s, it) => s + cost(it), 0);
const pieces = (items) => items.reduce((s, it) => s + it.qty, 0);
const norm = (t) => String(t || '').toLowerCase().replace(/[\s()[\]{}·.,\-_/*+!~'"]/g, '');
// 1+1·2+1: 가격표 금액은 한 개 값이고, 계산대에서는 «사는 개수»만큼 낸다. 줄 하나가 묶음 하나다
function parsePack(promo) {
  const m = /(\d)\s*\+\s*(\d)/.exec(promo || '');
  return m && +m[1] && +m[2] ? { buy: +m[1], get: +m[1] + +m[2] } : null;
}
// 하나에 얼마인지. 묶음 정보 없이 저장된 옛 기록은 가격이 한 개 값이다
function unitPrice(it) {
  const p = it.pack || parsePack(it.promo);
  if (it.per > 1) return Math.round(it.price / it.per);
  return p ? Math.round((it.pack ? it.price : it.price * p.buy) / p.get) : it.price;
}
// 가격표 금액 v 가 per 개 값이고 n 개를 산다. 나누어떨어지면 묶음째, 아니면 낱개 값으로 셈한다
function setCount(it, v, per, n) {
  delete it.per; it.price = v; it.qty = n;
  if (it.pack) it.tag = Math.round(v / it.pack.buy);
  else if (per > 1 && n % per === 0) { it.per = per; it.qty = n / per; }
  else if (per > 1) it.price = Math.round(v / per);
}
const noVat = (v) => Math.round(v / 11) * 10; // 군마트 값은 10원 단위다(73,910 → 67,190, 1,080 → 980)
const setTag = (it, v) => { if (it.pack) { it.tag = v; it.price = v * it.pack.buy; } else it.price = v; }; // v: 가격표에 적힌 한 개 값
// 같은 상품을 지난번에 하나에 얼마에 샀는지. 저울 상품은 무게마다 값이 달라 견주지 않는다
function lastBuy(it) {
  const k = it.weight ? '' : norm(it.name);
  if (k) for (const t of S.history) for (const o of t.items) if (!o.weight && norm(o.name) === k && (o.per || 1) === (it.per || 1)) return unitPrice(o); // 묶음 값과 낱개 값은 견주지 않는다
  return 0;
}

// ---------- 숫자 ----------
const GLYPH = [
  ['M31 7.5A21.5 21.5 0 0 1 52.5 29V71A21.5 21.5 0 0 1 9.5 71V29A21.5 21.5 0 0 1 31 7.5Z'],
  ['M17 25L35 8V92.5'],
  ['M9.5 28.5A21.5 21.5 0 0 1 52.5 29C52.5 40 45.7 48.2 39.5 56L10.5 92.5H53'],
  ['M10.7 21.3A20.5 21 0 1 1 30 49.5H24', 'M30 49.5A22 21.5 0 1 1 9.8 78.4'],
  ['M33 7.5L9 69.5H54.5', 'M42 46V92.5'],
  ['M49 7.5H14.5L11.5 45.5C16.2 40.6 22.6 38 30 38A22.5 27.25 0 1 1 10.5 78.9'],
  ['M42 7.5L13.4 53.93A21.5 24.5 0 0 0 48.6 82.07A21.5 24.5 0 0 0 13.4 53.93'],
  ['M10 7.5H52L24 92.5'],
  ['M31 7.5A18.5 20 0 0 1 31 47.5A18.5 20 0 0 1 31 7.5Z', 'M31 47.5A21.5 22.5 0 0 1 31 92.5A21.5 22.5 0 0 1 31 47.5Z'],
  ['M20 92.5L48.6 46.07A21.5 24.5 0 0 0 13.4 17.93A21.5 24.5 0 0 0 48.6 46.07'],
];
$('strip').innerHTML = GLYPH.map((g, n) => `<g fill="none" stroke-linecap="round" stroke-linejoin="round" transform="translate(2 ${n * 128 + 14})">${g.map((d) => `<path d="${d}" stroke-width="16" stroke="currentColor"/>`).join('')}${g.map((d) => `<path d="${d}" stroke-width="3.4" style="stroke:var(--in)"/>`).join('')}</g>`).join('');
function cell(comma) {
  const el = document.createElement('span');
  el.className = comma ? 'k' : 'd';
  el.innerHTML = comma ? '<svg viewBox="0 0 25 128"><path d="M13 106L8.5 119"/></svg>' : '<svg viewBox="0 0 66 1280"><use href="#strip"/></svg>';
  return el;
}
// 뒤에서부터 자리를 맞춰 바뀐 자리만 굴린다
function roll(box, n) {
  if (!box.querySelector('.u')) box.insertAdjacentHTML('beforeend', '<span class="u">원</span>');
  const want = [...won(n)].reverse(), have = [...box.children].slice(0, -1).reverse(), set = [];
  want.forEach((ch, i) => {
    let c = have[i];
    if (!c || c.className !== (ch === ',' ? 'k' : 'd')) { const f = cell(ch === ','); if (c) c.replaceWith(f); else box.prepend(f); c = f; }
    c.style.setProperty('--i', i);
    if (ch !== ',') set.push([c, ch]);
  });
  have.slice(want.length).forEach((c) => c.remove());
  void box.offsetWidth; // 새로 생긴 자리도 0 에서 굴러 오게
  set.forEach(([c, ch]) => c.style.setProperty('--n', ch));
}

// ---------- 차오르는 카트 ----------
// 물 표면을 용수철로 이은 점으로 본다. 물건이 떨어진 곳에서 출렁이다가 새 높이에서 잔잔해진다
const face = $('face'), wet = $('wet');
wet.append(face.firstElementChild.cloneNode(true));
wet.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
const both = (sel, fn) => { fn(face.querySelector(sel)); fn(wet.querySelector(sel)); };
const tank = (() => {
  const box = $('tank'), skin = $('skin').firstElementChild, N = 34, h = new Float64Array(N + 1), v = new Float64Array(N + 1);
  let goal = 0, raf = 0, last = 0;
  const full = () => box.clientHeight - $('limit').offsetTop - 3;
  const draw = () => {
    const W = box.clientWidth, H = box.clientHeight, dx = W / N, y = (i) => (H - h[i]).toFixed(1);
    let d = `M0 ${y(0)}`;
    for (let i = 1; i < N; i++) d += `Q${(i * dx).toFixed(1)} ${y(i)} ${((i + 0.5) * dx).toFixed(1)} ${((+y(i) + +y(i + 1)) / 2).toFixed(1)}`;
    d += `L${W} ${y(N)}`;
    wet.style.clipPath = `path("${d}V${H}H0Z")`;
    skin.setAttribute('d', h.some((k) => k > 1) ? d : '');
  };
  const step = (now) => {
    const dt = Math.min(0.03, (now - last) / 1000) / 4; last = now;
    let live = 0;
    for (let s = 0; s < 4; s++) {
      for (let i = 0; i <= N; i++) v[i] += (-52 * (h[i] - goal) - 4.6 * v[i] + 620 * ((i ? h[i - 1] : h[i]) + (i < N ? h[i + 1] : h[i]) - 2 * h[i])) * dt;
      for (let i = 0; i <= N; i++) h[i] += v[i] * dt;
    }
    for (let i = 0; i <= N; i++) live = Math.max(live, Math.abs(h[i] - goal), Math.abs(v[i]) / 12);
    if (live < 0.15) { h.fill(goal); v.fill(0); raf = 0; } else raf = requestAnimationFrame(step);
    draw();
  };
  const wake = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(step); } };
  return {
    // r: 목표에 대한 비율. 1 이면 점선에 닿고, 넘치면 점선 위로 조금 올라간다
    level(r, x) {
      const to = full() * Math.min(r, 1.12);
      if (calm.matches) { goal = to; h.fill(goal); return draw(); }
      if (x !== undefined) for (let i = 0; i <= N; i++) v[i] -= 210 * Math.exp(-(((i / N) * box.clientWidth - x) ** 2) / 700);
      goal = to; wake();
    },
    jump(r) { goal = full() * Math.min(r, 1.12); h.fill(goal); v.fill(0); draw(); },
  };
})();

// ---------- 화면 ----------
let wasOver = false;
function meter(x) {
  const total = sum(S.items), r = S.budget ? total / S.budget : 0, m = $('meter');
  both('.num', (n) => roll(n, total));
  both('.goal', (n) => { n.textContent = S.budget ? `목표 ${won(S.budget)}원` : '목표 금액 정하기'; });
  const w = S.shots.filter((s) => !s.trip).length, tail = w ? ` · ${w}장 빼고` : ''; // 아직 못 읽은 가격표는 합계에 없다
  both('.left', (n) => { n.textContent = !S.budget ? '목표를 정하면 여기에 남은 금액이 나와요'
    : r >= 1 ? `${won(total - S.budget)}원 초과! 하나 내려놓을 시간` : `${won(S.budget - total)}원 남음 (${Math.round(r * 100)}%)${tail}`; });
  m.classList.toggle('goaled', !!S.budget);
  m.classList.toggle('warn', r >= 0.8 && r < 1);
  m.classList.toggle('over', r >= 1);
  if (x === null) tank.jump(r); else tank.level(r, x);
  if (r >= 1 && !wasOver && x !== null) { buzz([200, 100, 200, 100, 400]); tone([[520, 0.16], [390, 0.3]]); }
  wasOver = r >= 1;
}
function subline(it) {
  const o = [], one = unitPrice(it), was = lastBuy(it);
  if (it.conf === 'low') o.push('<span class="up">금액을 한 번 봐 주세요</span>');
  if (it.promo) o.push(`<em>${esc(it.promo)}</em>`);
  if (it.pack) o.push(`${it.pack.get * it.qty}개 받음`);
  if (it.per) o.push(`${it.per}개 묶음`);
  if (it.vat) o.push('부가세 뺀 값');
  if (one !== it.price) o.push(`하나에 ${won(one)}원`);
  else if (it.qty > 1) o.push(`${won(it.price)}원씩`);
  if (was && was !== one) o.push(one > was ? `<span class="up">지난번보다 ${won(one - was)}원 비싸요</span>` : `<span class="dn">지난번보다 ${won(was - one)}원 싸요</span>`);
  if (it.unit) o.push(esc(it.unit));
  return o.map((t) => `<span>${t}</span>`).join('');
}
function render(newId) {
  $('total').textContent = won(sum(S.items));
  $('count').textContent = `${pieces(S.items)}개`;
  $('empty').hidden = S.items.length + S.shots.length > 0;
  $('list').innerHTML = S.items.slice().reverse().map((it) => {
    const sub = subline(it), nm = it.name ? esc(it.name) : '이름 넣기';
    return `<li data-id="${it.id}"${it.id === newId ? ' class="new"' : ''}><button class="what" data-a="edit"><span class="name${it.name ? '' : ' no'}">${nm}</span>${sub ? `<span class="sub">${sub}</span>` : ''}</button>
      <span class="price">${won(cost(it))}원</span>
      <span class="qty"><button data-a="-" aria-label="${it.qty > 1 ? '하나 줄이기' : '목록에서 빼기'}"></button><b>${it.qty}</b><button data-a="+" aria-label="하나 더"><span></span></button></span></li>`;
  }).join('');
  renderPlan(); renderShots();
}
const refresh = (newId) => { render(newId); meter(); };
$('list').onclick = (e) => {
  const b = e.target.closest('[data-a]'); if (!b) return;
  const it = S.items.find((k) => String(k.id) === b.closest('li').dataset.id); if (!it) return;
  if (b.dataset.a === 'edit') return editItem(it);
  if (b.dataset.a === '+') it.qty++; else if (it.qty > 1) it.qty--; else return drop(it);
  save(); refresh();
};
// 빼기는 묻지 않고, 대신 되돌릴 수 있게 한다
function drop(it) {
  const at = S.items.indexOf(it);
  const p = S.plan.find((k) => k.by === it.id);
  S.items.splice(at, 1); unlinkPlan(it); save(); refresh();
  toast(`${it.name || won(it.price) + '원'} 뺐어요`, { label: '되돌리기', undo() { S.items.splice(at, 0, it); if (p && !p.done) { p.done = true; p.by = it.id; } save(); refresh(it.id); } });
}

// ---------- 살 것 ----------
// 핵심 낱말이 상품 이름에 들어 있으면 담길 때 저절로 지워진다
const SIZE = /\d+(\.\d+)?\s*(ml|l|g|kg|개입|개|구|입|봉|팩|매|장|롤|캔|병|단|모|근|통|망|박스|마리|송이|포기|묶음|줄|세트|판|p|x\d+)?/gi;
const SYN = { 달걀: '계란', 파: '대파' }; // 자주 섞어 쓰는 말
const core = (t) => { const k = norm(String(t || '').replace(SIZE, ' ')); return SYN[k] || k; };
function nameHit(want, name) {
  const p = core(String(want || '').replace(/\([^)]*\)/g, ' ')); if (!p || !name) return false;
  const words = String(name).replace(SIZE, ' ').split(/\s+/).map(core).filter(Boolean);
  if (p.length === 1) return words.some((w) => w === p || w.endsWith(p)); // 한 글자는 낱말 끝만 본다
  return core(name).includes(p) || words.some((w) => w.length >= 2 && p.includes(w) && w.length >= p.length - 1);
}
function linkPlan(it) {
  const p = it.name ? S.plan.find((k) => !k.done && nameHit(k.name, it.name)) : null;
  if (p) { p.done = true; p.by = it.id; }
  return p;
}
function unlinkPlan(it) { S.plan.forEach((p) => { if (p.by === it.id) { p.done = false; p.by = null; } }); }
function lastFor(want) {
  for (const t of S.history) for (const it of t.items) if (it.name && !it.weight && nameHit(want, it.name)) return it;
  return null;
}
function renderPlan() {
  const n = S.plan.length, left = S.plan.filter((p) => !p.done).length;
  $('plan').classList.toggle('shut', !S.planOpen);
  $('planCount').textContent = !n ? '' : left ? `${left}개 남음` : '다 담았어요';
  $('planToggle').textContent = S.planOpen ? '접기' : '펼치기';
  $('planToggle').setAttribute('aria-expanded', String(S.planOpen));
  $('planList').innerHTML = S.plan.filter((p) => !p.done).concat(S.plan.filter((p) => p.done)).map((p) => {
    const l = p.done ? null : lastFor(p.name);
    return `<li data-id="${p.id}"${p.done ? ' class="done"' : ''}><button class="chk" data-a="t" aria-pressed="${p.done}"><i></i><span>${esc(p.name)}${l ? `<small>지난번 ${won(unitPrice(l))}원${norm(l.name) !== norm(p.name) ? ` · ${esc(l.name)}` : ''}</small>` : ''}</span></button><button class="rm" data-a="x" aria-label="${esc(p.name)} 빼기"></button></li>`;
  }).join('');
  $('pastNames').innerHTML = [...new Set(S.history.flatMap((t) => t.items.map((it) => it.name).filter(Boolean)))].slice(0, 200).map((x) => `<option value="${esc(x)}">`).join('');
}
$('planList').onclick = (e) => {
  const b = e.target.closest('[data-a]'); if (!b) return;
  const p = S.plan.find((k) => String(k.id) === b.closest('li').dataset.id); if (!p) return;
  if (b.dataset.a === 't') { p.done = !p.done; p.by = null; save(); return renderPlan(); }
  const at = S.plan.indexOf(p);
  S.plan.splice(at, 1); save(); renderPlan();
  toast(`${p.name} 뺐어요`, { label: '되돌리기', undo() { S.plan.splice(at, 0, p); save(); renderPlan(); } });
};
function addPlan(names) {
  const ids = [];
  names.forEach((name, i) => {
    if (S.plan.some((p) => norm(p.name) === norm(name))) return;
    const it = S.items.find((k) => k.name && nameHit(name, k.name) && !S.plan.some((q) => q.by === k.id)); // 이미 담은 것이면 바로 지운다
    const id = `${Date.now()}-${i}`;
    S.plan.push({ id, name, done: !!it, by: it ? it.id : null }); ids.push(id);
  });
  S.planOpen = true; save(); renderPlan();
  return ids;
}
$('planForm').onsubmit = (e) => {
  e.preventDefault();
  addPlan($('planInput').value.split(/[,\n]/).map((x) => x.trim()).filter(Boolean));
  $('planInput').value = '';
};
$('planToggle').onclick = () => { S.planOpen = !S.planOpen; save(); renderPlan(); };

// ---------- 소리·진동 ----------
let ac;
function tone(notes, vol = 0.14) {
  if (CFG.sound === false) return;
  try {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)();
    let t = ac.currentTime;
    for (const [f, d, to] of notes) {
      const o = ac.createOscillator(), g = ac.createGain();
      o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + d);
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + d);
      o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + d); t += d * 0.8;
    }
  } catch (_) {}
}
function buzz(p) { if (navigator.vibrate) navigator.vibrate(p); }
document.addEventListener('touchstart', () => tone([[1, 0.001]], 0.001), { once: true, passive: true }); // 아이폰 소리 잠금 풀기

// ---------- 알림 ----------
let toastTimer;
function toast(msg, { alts = [], undo = null, label = '취소', ms = 4500 } = {}) {
  $('toastMsg').textContent = msg;
  $('alts').innerHTML = '';
  alts.forEach(([text, fn]) => {
    const b = document.createElement('button');
    b.textContent = text; b.onclick = () => { hideToast(); fn(); };
    $('alts').appendChild(b);
  });
  $('undoBtn').textContent = label; $('undoBtn').hidden = !undo;
  $('undoBtn').onclick = () => { hideToast(); undo(); };
  $('toast').hidden = true; void $('toast').offsetWidth; $('toast').hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(hideToast, alts.length ? 6000 : ms);
}
function hideToast() { clearTimeout(toastTimer); $('toast').hidden = true; }

// ---------- 담기 ----------
// 같은 상품을 또 찍으면 새 줄 대신 수량을 올린다(이름을 모르는 숫자만으로는 합치지 않는다)
function putItem(items, price, meta) {
  let it = meta.name && !meta.weight ? items.find((k) => !k.weight && (k.tag || k.price) === price && (k.per || 1) === (meta.per || 1) && norm(k.name) === norm(meta.name)) : null;
  const again = !!it;
  if (again) { it.qty += Math.max(1, Math.floor((meta.n || 1) / (it.per || 1))); items.push(items.splice(items.indexOf(it), 1)[0]); }
  else {
    it = Object.assign({ id: Date.now(), price, qty: 1, at: new Date().toISOString() }, meta);
    const { n, per } = it; delete it.n; delete it.per; // n: 살 낱개 수. 안 정했으면 한 묶음
    const pack = parsePack(it.promo); if (pack) { it.pack = pack; setTag(it, price); it.qty = n || 1; } else setCount(it, price, per || 1, n || per || 1);
    items.push(it);
  }
  return [it, again];
}
function addItem(price, alts = [], meta = {}) {
  const old = new Map(S.items.map((k) => [k, k.qty])), [it, again] = putItem(S.items, price, meta), had = old.get(it);
  const ticked = again ? null : linkPlan(it), was = again ? 0 : lastBuy(it), up = was && unitPrice(it) > was;
  save(); render(it.id);
  fly(it.price, (x) => { meter(x); tone(up ? [[520, 0.22]] : [[620, 0.09, 1500]]); });
  buzz(up ? [80, 80, 200] : 80);
  const others = again ? [] : alts.filter((v) => v !== price).slice(0, 4).map((v) => [`${won(v)}원으로`, () => { setTag(it, v); delete it.vat; save(); refresh(it.id); }]);
  if (!again && it.per) others.unshift([`1개만 ${won(unitPrice(it))}원`, () => { setCount(it, it.price, it.per, 1); save(); refresh(it.id); }]);
  const note = [it.per ? `${it.per}개 묶음 값이에요` : '', it.vat ? '부가세를 뺐어요' : '', up ? `지난번보다 ${won(unitPrice(it) - was)}원 비싸요` : was && unitPrice(it) < was ? `지난번보다 ${won(was - unitPrice(it))}원 싸요` : '', ticked ? `살 것에서 «${ticked.name}» 지움` : ''].filter(Boolean).join(' · ');
  toast(`${it.name ? it.name + ' ' : ''}${won(it.price)}원${again ? ` · ${it.qty}${it.pack || it.per ? '묶음' : '개'}째` : ''}${note ? '\n' + note : ''}`, { alts: others, undo() {
    if (again) it.qty = had; else { S.items.splice(S.items.indexOf(it), 1); unlinkPlan(it); }
    save(); refresh();
  } });
}
// 읽은 금액이 네모에서 날아가 카트에 떨어진다
function fly(price, land) {
  const g = $('guide').getBoundingClientRect(), m = $('meter').getBoundingClientRect();
  if (calm.matches || document.hidden || !document.body.animate || g.bottom < m.bottom + 10) return land();
  const el = document.createElement('div'), W = m.width;
  el.className = 'fly'; el.textContent = `${won(price)}원`; document.body.appendChild(el);
  const x0 = g.left + g.width / 2 - el.offsetWidth / 2, y0 = g.top + g.height / 2 - el.offsetHeight / 2;
  const x1 = m.left + W * 0.72 - el.offsetWidth / 2, y1 = m.bottom - 46;
  const at = (x, y, s) => `translate(${x}px,${y}px) scale(${s})`;
  el.animate([{ transform: at(x0, y0, 1), easing: 'cubic-bezier(.3,0,.4,1)' }, { transform: at(x0 + (x1 - x0) * 0.8, m.top + 52, 0.9), offset: 0.62, easing: 'cubic-bezier(.6,0,.9,.5)' }, { transform: at(x1, y1, 0.6), opacity: 0.2 }], { duration: 640, fill: 'forwards' });
  setTimeout(() => { el.remove(); land(W * 0.72); }, 620);
}

// ---------- 올라오는 판 ----------
document.querySelectorAll('.sheet').forEach((d) => {
  d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('.x')) d.close(); });
});
function open(id) { hideToast(); const d = $(id); if (!d.open) d.showModal(); d.scrollTop = 0; d.querySelector('.in').focus({ preventScroll: true }); if (tilt.open) { tilt.close(); tilt.showModal(); } }

// ---------- 세로 전용 ----------
// 아이폰은 manifest 의 세로 고정을 따르지 않는다. 눕히면 안내로 덮고 세우면 걷는다.
// 열린 판 위까지 덮고, 덮인 동안 저절로 찍지 않도록(loop 가 dialog[open] 을 본다) 이것도 dialog 로 띄운다
const tilt = $('tilt'), touch = matchMedia('(pointer: coarse)');
let tiltY = 0;
function laid() {
  if (!touch.matches || Math.min(screen.width, screen.height) >= 600) return false; // 컴퓨터와 태블릿은 그대로 둔다
  // 자판이 올라와 화면이 납작해진 것과 가려야 하므로 화면 비율만 보지 않고 기기 방향을 함께 본다
  const o = screen.orientation && screen.orientation.type, side = o ? o.startsWith('landscape') : Math.abs(window.orientation || 0) === 90;
  return side && innerWidth > innerHeight;
}
function upright() {
  const on = laid(); if (on === tilt.open) return;
  if (on) { tiltY = scrollY; tilt.showModal(); } else { tilt.close(); scrollTo(0, tiltY); }
}
tilt.addEventListener('cancel', (e) => e.preventDefault()); // 뒤로 가기로는 걷히지 않게
tilt.addEventListener('close', () => setTimeout(upright));
for (const k of ['resize', 'orientationchange', 'pageshow']) addEventListener(k, upright);
if (screen.orientation && screen.orientation.addEventListener) screen.orientation.addEventListener('change', upright);
document.addEventListener('visibilitychange', upright);

// 숫자판
let pad = null;
function openPad(o) {
  pad = Object.assign({ v: 0, max: 9999999 }, o, { fresh: true });
  $('padTitle').textContent = o.title;
  $('padPic').hidden = !o.pic; if (o.pic) $('padPic').src = o.pic; else $('padPic').removeAttribute('src');
  $('padName').hidden = o.name === undefined; $('padName').value = o.name || '';
  pad.at = 'v'; pad.was = pad.v; $('padQty').hidden = !o.qty; $('padPerBox').hidden = !o.per; $('padVat').hidden = !o.vat;
  $('padOk').textContent = o.ok; $('padDel').hidden = !o.del; $('padDel').textContent = o.del ? o.del[0] : '';
  $('padChips').innerHTML = (o.chips || []).map(([t, v]) => `<button data-v="${v}">${esc(t)}</button>`).join('');
  drawPad(); open('pad');
}
function drawPad() {
  $('padNum').innerHTML = `${won(pad.v)}<small>원</small>`;
  $('padNum').classList.toggle('no', !pad.v); $('padNum').classList.toggle('off', pad.at !== 'v');
  $('padPer').textContent = pad.per || 1; $('padQ').textContent = pad.qty || 1;
  $('padPer').classList.toggle('on', pad.at === 'per'); $('padQ').classList.toggle('on', pad.at === 'qty');
  const it = { price: 0 }; if (pad.qty) setCount(it, pad.v, pad.per || 1, pad.qty);
  $('padSum').textContent = pad.qty && pad.v && (pad.per > 1 || pad.qty > 1) ? `모두 ${won(cost(it))}원${pad.per > 1 ? `, 하나에 ${won(Math.round(pad.v / pad.per))}원` : ''}` : '';
  if (pad.vat) { $('padVat').setAttribute('aria-pressed', String(pad.vat === 2)); $('padVat').textContent = pad.vat === 2 ? '부가세 뺌' : `부가세 빼기 ${pad.v ? won(noVat(pad.v)) + '원' : ''}`; }
  $('padOk').disabled = !pad.v;
}
function padKey(k) {
  const at = pad.at, max = at === 'v' ? pad.max : 999;
  let v = k === 'x' ? Math.floor(pad[at] / 10) : +((pad.fresh ? '' : pad[at] || '') + k);
  if (v > max) return;
  if (at !== 'v') v = Math.max(1, v); else if (pad.vat === 2) pad.vat = 1;
  pad[at] = v; pad.fresh = at !== 'v' && k === 'x' && v === 1; pad.typed = true; drawPad();
}
const pick = (at) => { pad.at = at; pad.fresh = true; drawPad(); }; // 누른 숫자를 숫자판으로 고친다
$('pad').addEventListener('click', (e) => {
  if (e.target.closest('#padNum')) return pick('v');
  const b = e.target.closest('button'); if (!b) return;
  const [at, d] = (b.dataset.q || '').split(',');
  if (d) { pad[at] = Math.min(999, Math.max(1, pad[at] + +d)); pad.typed = true; drawPad(); }
  else if (b.dataset.at) pick(b.dataset.at);
  else if (b.dataset.k) padKey(b.dataset.k);
  else if (b.dataset.v) { pad.v = +b.dataset.v; pad.at = 'v'; pad.fresh = true; if (pad.vat) pad.vat = 1; drawPad(); }
  else if (b.id === 'padVat') { if (pad.vat === 2) { pad.v = pad.full || Math.round(pad.v * 1.1); pad.vat = 1; } else { pad.full = pad.v; pad.v = noVat(pad.v); pad.vat = 2; } pad.at = 'v'; pad.fresh = true; drawPad(); }
});
$('pad').addEventListener('keydown', (e) => {
  if (e.target === $('padName')) { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); $('padName').blur(); } return; }
  if (/^\d$/.test(e.key)) padKey(e.key); else if (e.key === 'Backspace') padKey('x');
  else if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') $('padOk').click();
});
$('padOk').onclick = () => { if (!pad.v) return; $('pad').close(); pad.done(pad.v, $('padName').value.trim(), pad.qty || 1, pad.per || 1, pad.vat === 2 ? pad.full || Math.round(pad.v * 1.1) : 0); };
$('padDel').onclick = () => { $('pad').close(); pad.del[1](); };

$('budgetBtn').onclick = () => openPad({
  title: '오늘 목표 금액', v: S.budget, ok: '정하기', chips: [5, 10, 15, 20, 30].map((k) => [`${k}만`, k * 10000]),
  done(v) { S.budget = v; save(); refresh(); }, del: S.budget ? ['목표 없애기', () => { S.budget = 0; save(); refresh(); }] : null,
});
$('addBtn').onclick = () => openPad({ title: '직접 입력', name: '', qty: 1, per: 1, ok: '담기', done: (v, name, n, per) => addItem(v, [], { ...(name ? { name } : {}), per, n }) });
// 상품 하나를 숫자판에 올릴 때의 처음 값
const padOf = (it) => ({ v: it.price, name: it.name || '', qty: it.qty * (it.per || 1), per: it.pack ? 0 : it.per || 1, vat: it.vat ? 2 : it.liquor ? 1 : 0, full: it.vat || 0 });
function mend(it, v, n, per, vat) { setCount(it, v, per, n); if (vat) it.vat = vat; else delete it.vat; delete it.conf; }
function editItem(it) {
  const chips = [['정상가', it.regular], ['조건부', it.cond]].filter(([, v]) => v > 0 && v !== it.price).map(([t, v]) => [`${t} ${won(v)}원`, v * (it.pack ? it.pack.buy : 1)]);
  openPad({ title: it.pack ? `고치기 (${it.promo} 한 묶음 값)` : '고치기', ...padOf(it), ok: '저장', chips, del: ['목록에서 빼기', () => drop(it)],
    done(v, name, n, per, vat) {
      mend(it, v, n, per, vat);
      if (name !== (it.name || '')) { it.name = name; unlinkPlan(it); linkPlan(it); }
      save(); refresh(it.id); } });
}

// 마치기
$('endBtn').onclick = () => {
  if (!S.items.length) return toast(S.shots.some((s) => !s.trip) ? '아직 읽은 것이 없어요. 찍은 가격표를 읽고 있어요' : '아직 담은 것이 없어요');
  drawEnd(); open('end');
};
function drawEnd() {
  const total = sum(S.items), d = S.budget - total;
  $('endMsg').textContent = `${pieces(S.items)}개` + (!S.budget ? '를 담았어요' : d >= 0 ? `를 담고 목표에서 ${won(d)}원을 남겼어요` : `를 담아 목표보다 ${won(-d)}원 더 썼어요`);
  const w = S.shots.filter((s) => !s.trip), bad = w.filter((s) => s.stop).length;
  $('endWait').hidden = !w.length;
  $('endWait').textContent = `가격표 ${w.length}장은 아직 합계에 없어요. ` + (bad ? `못 읽은 ${bad}장은 장바구니에서 금액을 넣어 주세요` : '지금 마쳐도 읽는 대로 이 기록에 넣을게요');
  roll($('endNum'), 0); roll($('endNum'), total);
}
$('endOk').onclick = () => {
  const trip = { date: new Date().toISOString(), budget: S.budget, total: sum(S.items), items: S.items };
  S.history.unshift(trip); S.history = S.history.slice(0, 100); // 휴대폰 저장 공간 보호: 최근 100번
  const plan = S.plan; S.plan = plan.filter((p) => !p.done); // 못 산 것은 다음 장보기로 넘긴다
  const late = S.shots.filter((s) => !s.trip); late.forEach((s) => { s.trip = trip.date; }); // 늦게 읽힌 것은 이 기록으로 간다
  S.items = []; save(); $('end').close(); refresh();
  toast('기록에 남겼어요', { label: '되돌리기', undo() { late.forEach((s) => { delete s.trip; }); S.history.splice(S.history.indexOf(trip), 1); S.items = trip.items; S.plan = plan; save(); refresh(); } });
};

// ---------- 지난 장보기 ----------
const day = (iso) => new Date(iso).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short' });
$('pastBtn').onclick = () => { drawPast(); open('past'); };
function drawPast() {
  const H = S.history, now = new Date(), top = Math.max(1, ...H.map((t) => t.total));
  if (!H.length) { $('pastBody').innerHTML = '<p class="none">장보기를 마칠 때마다 여기에 한 번씩 쌓입니다. 두 번째부터는 같은 상품이 지난번보다 올랐는지도 알려 드려요.</p>' + (S.items.length ? '<div class="acts col"><button class="line" data-p="csv">지금 목록만 엑셀 파일로 내보내기</button></div>' : '') + '<div class="acts col"><button class="line" data-mv="1">쓰던 기록 가져오기</button></div>'; return; }
  const month = H.filter((t) => { const d = new Date(t.date); return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear(); });
  const carts = H.slice(0, 7).reverse().map((t) => {
    const r = t.budget ? t.total / t.budget : 0, d = new Date(t.date);
    const f = r >= 1 ? 'var(--coral)' : r >= 0.8 ? 'var(--amber)' : 'var(--mint)';
    return `<button data-t="${H.indexOf(t)}" class="${t.budget ? '' : 'free'}" aria-label="${day(t.date)} ${won(t.total)}원"><i style="--p:${Math.round(Math.min(r || t.total / top, 1.18) * 78)};--f:${f}"></i>${d.getMonth() + 1}.${d.getDate()}</button>`;
  }).join('');
  const seen = new Map();
  H.slice().reverse().forEach((t) => t.items.forEach((it) => { const k = norm(it.name); if (!k) return; const s = seen.get(k) || { name: it.name, n: 0, ps: [] }; s.name = it.name; s.n += it.qty; const u = unitPrice(it); if (s.ps[s.ps.length - 1] !== u) s.ps.push(u); s.t = (s.t || new Set()).add(t); seen.set(k, s); }));
  const often = [...seen.values()].filter((s) => s.t.size > 1).sort((a, b) => b.t.size - a.t.size || b.n - a.n).slice(0, 8);
  $('pastBody').innerHTML = `<p class="sumup">이번 달 ${month.length}번, <b>${won(month.reduce((s, t) => s + t.total, 0))}원</b></p><div class="carts">${carts}</div>` +
    H.map((t, i) => `<details id="trip${i}"><summary><b>${day(t.date)}</b><span class="price">${won(t.total)}원</span><small>${pieces(t.items)}개${t.checked ? ' · 영수증 확인' : ''}</small><small>${t.budget ? (t.total > t.budget ? `목표보다 ${won(t.total - t.budget)}원 더` : `목표 ${won(t.budget)}원`) : ''}</small>${t.shop && t.shop.name ? `<small class="where">${esc(t.shop.name)}</small>` : ''}</summary>
      <ul class="bill">${t.items.map((it, n) => `<li><button data-edit="${i}" data-n="${n}"><span>${esc(it.name || '이름 넣기')}${it.qty > 1 ? ` ${it.qty}${it.pack || it.per ? '묶음' : '개'}` : ''}</span><span>${won(cost(it))}원</span></button></li>`).join('')}</ul><p class="tip">상품을 누르면 이름, 금액, 수량을 고칠 수 있어요.</p>${tripReceipt(t, i)}<button class="text" data-del="${i}">이 기록 지우기</button></details>`).join('') +
    (often.length ? `<h3>자주 산 것</h3><ul class="often">${often.map((s) => `<li><span>${esc(s.name)}<small>${s.t.size}번 장보기에서 ${s.n}개</small></span><span>${s.ps.slice(-3).map(won).join(' → ')}원</span></li>`).join('')}</ul>` : '') +
    '<div class="acts col"><button class="line" data-p="csv">엑셀 파일로 내보내기</button><button class="line" data-mv="1">기록 옮기기</button></div>';
}
$('pastBody').onclick = (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.edit) return editPast(S.history[+b.dataset.edit], +b.dataset.n);
  if (b.dataset.ph) return viewReceipt(S.history[+b.dataset.ph]);
  if (b.dataset.rc) return askReceipt(S.history[+b.dataset.rc]);
  if (b.dataset.rn) return askReceipt(S.history[+b.dataset.rn], true);
  if (b.dataset.ro) return openReceipt(S.history[+b.dataset.ro]);
  if (b.dataset.rr) return rereadReceipt(S.history[+b.dataset.rr]);
  if (b.dataset.p) return exportCsv();
  if (b.dataset.mv) return openMove();
  if (b.dataset.t) { const d = $('trip' + b.dataset.t); d.open = true; return d.scrollIntoView({ block: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' }); }
  if (b.dataset.del) {
    const i = +b.dataset.del, [t] = S.history.splice(i, 1);
    save(); $('past').close();
    toast(`${day(t.date)} 기록을 지웠어요`, { label: '되돌리기', undo() { S.history.splice(i, 0, t); save(); } });
  }
};
// 지난 장보기의 상품 고치기. 합계도 다시 셈한다
function editPast(t, n) {
  const it = t.items[n];
  const again = () => { t.total = sum(t.items); delete t.checked; save(); render(); if ($('past').open) { drawPast(); const d = $('trip' + S.history.indexOf(t)); if (d) d.open = true; } };
  openPad({ title: it.pack ? `기록 고치기 (${it.promo} 한 묶음 값)` : '기록 고치기', ...padOf(it), ok: '저장',
    done(v, name, n, per, vat) { mend(it, v, n, per, vat); it.name = name; again(); },
    del: ['기록에서 빼기', () => {
      const at = S.history.indexOf(t), last = t.items.length === 1; // 하나뿐이면 그날 기록째 뺀다
      t.items.splice(n, 1); if (last) S.history.splice(at, 1);
      $('past').close(); again();
      toast(`${it.name || won(it.price) + '원'} 기록에서 뺐어요`, { label: '되돌리기', undo() { t.items.splice(n, 0, it); if (last) S.history.splice(at, 0, t); again(); } });
    }] });
}
// 지금 목록과 지난 장보기를 엑셀에서 열리는 파일로
async function exportCsv() {
  const trips = (S.items.length ? [{ date: new Date().toISOString(), items: S.items }] : []).concat(S.history);
  const z = (n) => String(n).padStart(2, '0');
  const local = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}`; };
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = [['날짜', '상품', '단가', '수량', '금액', '행사', '정상가', '단위가격', '받은개수', '개당가격', '매장'].join(',')];
  for (const t of trips) for (const it of t.items) rows.push([q(local(it.at || t.date)), q(it.name || ''), it.price, it.qty, cost(it), q(it.promo || ''), it.regular || '', q(it.unit || ''), (it.pack ? it.pack.get : it.per || 1) * it.qty, unitPrice(it), q((t.shop && t.shop.name) || '')].join(','));
  const file = new File(['\ufeff' + rows.join('\n')], `카트미터_${local(new Date().toISOString()).slice(0, 10)}.csv`, { type: 'text/csv' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: '카트미터 기록' }); } catch (_) {} return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click();
}

// ---------- 설정 ----------
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
$('setBtn').onclick = () => {
  $('setToken').value = CFG.token; $('setServer').value = CFG.server; $('setSound').checked = CFG.sound !== false; $('setAuto').checked = CFG.auto !== false;
  $('howto').hidden = standalone;
  $('howtoMsg').textContent = /iphone|ipad/i.test(navigator.userAgent) ? '사파리 아래쪽 공유 단추를 누르고 «홈 화면에 추가»를 고르세요. 그다음부터는 아이콘으로 열립니다.' : '크롬 메뉴(점 세 개)에서 «홈 화면에 추가»를 고르세요. 그다음부터는 아이콘으로 열립니다.';
  $('setTest').textContent = ''; $('setTest').className = '';
  open('set');
};
// 만든 사람 메일. 주소를 긁어 가는 프로그램이 읽지 못하게 나누어 두었다가 여기서 잇는다
document.querySelectorAll('.maker a').forEach((a) => {
  const to = `${a.dataset.user}@${a.dataset.domain}`;
  a.href = `mailto:${to}?subject=${encodeURIComponent('카트미터 문의')}`;
  if (a.classList.contains('addr')) a.textContent = to;
});
// 서버까지 닿는지, 암호가 맞는지 사진을 쓰지 않고 확인한다. 막힌 곳을 말로 알려 준다
async function checkServer(server, token) {
  const ask = (path, o) => { const c = new AbortController(), t = setTimeout(() => c.abort(), 8000); return fetch(server + path, { cache: 'no-store', signal: c.signal, ...o }).finally(() => clearTimeout(t)); };
  if (!server) return [false, '서버 주소를 넣어 주세요'];
  try { if (!(await ask('/ping')).ok) throw 0; } catch (_) {
    if (navigator.onLine === false) return [false, '인터넷이 끊겨 있어요'];
    try { await ask('/ping', { mode: 'no-cors' }); } catch (_) { return [false, '서버 주소가 열리지 않아요. 주소를 확인해 주세요']; }
    return [false, '주소는 있는데 이름 읽기 서버가 답하지 않아요. 서버가 배포됐는지, ALLOWED_ORIGIN 이 이 앱 주소인지 확인해 주세요'];
  }
  if (!token) return [false, '서버는 살아 있어요. 서버 암호만 넣으면 됩니다'];
  try {
    // 사진 없이 물으면 암호가 맞을 때 413, 틀릴 때 401 이 온다
    const r = await ask('/read', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-App-Token': token }, body: '{}' });
    return r.status === 401 ? [false, '서버 암호가 틀렸어요'] : r.status === 413 ? [true, '서버와 암호 모두 정상이에요. 이제 사진을 찍어 보세요'] : [false, `서버가 이상한 답을 했어요 (${r.status})`];
  } catch (_) { return [false, '서버가 답하다 끊겼어요. 한 번 더 눌러 주세요']; }
}
$('setTry').onclick = async () => {
  const out = $('setTest'); out.className = ''; out.textContent = '확인하는 중…'; $('setTry').disabled = true;
  const [good, msg] = await checkServer($('setServer').value.trim().replace(/\/+$/, ''), $('setToken').value.trim());
  out.className = good ? 'good' : 'bad'; out.textContent = msg; $('setTry').disabled = false;
};
$('hint').onclick = () => $('setBtn').click();
$('setOk').onclick = () => {
  CFG.token = $('setToken').value.trim(); CFG.server = $('setServer').value.trim().replace(/\/+$/, ''); CFG.sound = $('setSound').checked; CFG.auto = $('setAuto').checked;
  CFG.mode = aiReady() ? 'ai' : 'ocr';
  saveCfg(); $('set').close(); setMode(CFG.mode); retryToken();
};

// ---------- 카메라 ----------
const video = $('video');
let stream = null, paused = false, lock = null, starting = null;
const NOCAM = '카메라를 못 열었어요 — 권한을 확인해 주세요 (직접 입력은 됩니다)';
const say = (t) => { $('status').textContent = t; };
// 지금 형편에 맞는 안내 한 줄. 카메라가 꺼져 있으면 그 사실이 먼저다
const tell = () => say(paused ? '카메라를 껐어요' : starting ? '카메라 켜는 중…' : !stream ? NOCAM
  : CFG.mode === 'ai' ? (flying.size ? `${flying.size}장 읽는 중 · 다음 가격표를 찍으세요` : CFG.auto !== false ? '가격표를 네모 안에 비춰 주세요' : '가격표를 네모 안에 넣고 찍어 주세요')
    : noOcr ? '자동 인식을 못 켰어요 — «직접 입력»으로 써 주세요'
      : worker ? '가격표를 네모 안에 비춰 주세요' : '숫자 읽기 준비 중… (처음 한 번은 몇 초 걸려요)');
function startCam() {
  if (stream || starting) return;
  let cut = false;
  starting = (async () => {
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } }, // AI 가 작은 글씨(단위가격)까지 읽게
      });
      if (paused || document.hidden) { cut = true; s.getTracks().forEach((t) => t.stop()); return; }
      stream = s; video.srcObject = s;
      await video.play();
      const track = s.getVideoTracks()[0], cap = track.getCapabilities ? track.getCapabilities() : {};
      $('torchBtn').hidden = !cap.torch; $('torchBtn').setAttribute('aria-pressed', 'false');
      if (navigator.wakeLock) navigator.wakeLock.request('screen').then((l) => { lock = l; }).catch(() => {}); // 장보는 동안 화면이 꺼지지 않게
    } catch (e) { console.warn(e); }
  })().finally(() => { starting = null; tell(); if (cut && !paused && !document.hidden) startCam(); }); // 켜는 사이에 쉬었다가 다시 켠 경우
  tell();
}
function stopCam() {
  if (stream) stream.getTracks().forEach((t) => t.stop());
  stream = null; $('torchBtn').hidden = true;
  if (lock) { lock.release().catch(() => {}); lock = null; }
}
document.addEventListener('visibilitychange', () => { if (document.hidden) stopCam(); else if (!paused) startCam(); });
$('torchBtn').onclick = async () => {
  const on = $('torchBtn').getAttribute('aria-pressed') !== 'true';
  try { await stream.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: on }] }); $('torchBtn').setAttribute('aria-pressed', String(on)); } catch (_) { $('torchBtn').hidden = true; }
};
// 쉬는 동안에는 카메라를 정말로 끈다(배터리)
function rest(on) {
  paused = on;
  $('cam').classList.toggle('paused', on); document.body.classList.toggle('rest', on);
  $('pauseBtn').textContent = on ? '켜기' : '쉬기';
  grow(0); labelShot();
  if (on) { stopCam(); tell(); } else startCam();
}
$('pauseBtn').onclick = () => rest(!paused);
const labelShot = () => $('shotBtn').setAttribute('aria-label', CFG.mode === 'ai' ? '찍기' : paused ? '다시 읽기' : '잠시 쉬기');

// ---------- 글자 인식 ----------
let worker = null, noOcr = false, booting = null;
const initOCR = () => booting || (booting = bootOCR().catch((e) => { console.error(e); noOcr = true; booting = null; }).then(tell));
async function bootOCR() {
  noOcr = false;
  const lib = new URL('lib/', location.href).href; // 엔진·학습데이터를 앱에 내장 — 인터넷 없어도 돈다
  const w = await Tesseract.createWorker('eng', 1, { workerPath: lib + 'worker.min.js', corePath: lib, langPath: lib.slice(0, -1), gzip: true });
  await w.setParameters({
    tessedit_char_whitelist: '0123456789,.',
    tessedit_pageseg_mode: '11', // 흩어진 글자
  });
  worker = w;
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
  t = t.replace(/[^0-9.,]/g, '').replace(/^[.,]+|[.,]+$/g, ''); // 네모 끝에 걸린 «원»은 점으로 읽히곤 한다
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

// 같은 가격이 연속 3번(이름까지 읽을 때는 2번) → 등록. 등록 후엔 화면에서 사라질 때까지 잠금
// 이름까지 읽을 때는 폰이 읽은 숫자를 «가격표가 가만히 있다»는 신호로만 쓴다. 사진을 찍어 보내고 금액은 AI 가 정한다
const NEED = 3, NEED_AI = 2;
const autoAi = () => CFG.mode === 'ai' && CFG.auto !== false;
let streakV = null, streak = 0, locked = null, gone = 0;
const grow = (n) => { if (n) $('guide').dataset.n = n; else delete $('guide').dataset.n; };
function judge(c) {
  const top = c[0];
  // 가장 큰 글씨가 두 번째보다 확실히 커야 믿는다
  const sure = top && (!c[1] || c[1].v === top.v || top.h >= c[1].h * 1.25);
  const ai = CFG.mode === 'ai', v = top && (sure || ai) ? top.v : null;

  if (locked !== null) {
    if (v !== locked) gone++; else gone = 0;
    if (gone >= 2) { locked = null; streak = 0; streakV = null; grow(0); }
    else { grow(NEED); if (!ai) say(`${won(locked)}원 담았어요 — 다음 가격표로`); return; }
  }
  if (!v) { streak = 0; streakV = null; grow(0); tell(); return; }
  streak = v === streakV ? streak + 1 : 1;
  streakV = v;
  if (ai) {
    grow(streak);
    if (streak >= NEED_AI && shoot(v)) { locked = v; gone = 0; streak = 0; grow(NEED); }
    return;
  }
  grow(streak); say(`${won(v)}원 읽는 중`);
  if (streak >= NEED) {
    const alts = [...new Set(c.map((x) => x.v))].slice(0, 5);
    addItem(v, alts);
    locked = v; gone = 0; streak = 0;
  }
}

async function loop() {
  for (;;) {
    if (paused || document.hidden || !worker || !stream || (CFG.mode !== 'ocr' && !autoAi()) || document.querySelector('dialog[open]')) { await sleep(300); continue; }
    if (CFG.mode === 'ai' && $('cam').getBoundingClientRect().bottom < $('meter').getBoundingClientRect().bottom + 120) { await sleep(300); continue; } // 목록을 보는 동안에는 찍지 않는다
    const frame = grab();
    if (!frame) { await sleep(200); continue; }
    try {
      const { data } = await worker.recognize(frame);
      if (!paused && stream && !document.querySelector('dialog[open]') && (CFG.mode === 'ocr' || autoAi())) judge(candidates(data, frame.height));
    } catch (e) { console.warn(e); await sleep(500); }
    await sleep(120);
  }
}

// ---------- 사진 찍어 읽기 ----------
// 찍는 일과 읽는 일을 나눈다. 찍은 가격표는 S.shots 에 줄을 서고, 읽는 동안에도 다음 것을 찍을 수 있다.
// 안내 네모 부분만 컬러로 잘라(긴 변 1280px) 폰에 두고 중계 서버로 보낸다. 담기거나 빼면 사진은 지운다.
// shot = { id, at, n: AI 가 못 읽어 준 횟수, next: 다시 보낼 때, why, stop: 사람 손이 필요하면 true, trip: 마친 장보기면 그 날짜 }
const LANES = 3, WAIT_AI = [3, 10, 30, 60, 120], WAIT_NET = 15;
const flying = new Set(), films = new Map(); // 보내는 중인 번호 · 번호 → { blob, url }
let shotTimer = null, lastShot = 0, lastAuto = 0, lastHide = 0, padShot = '', down = false;
const film = async (id) => {
  if (!films.has(id)) { const blob = await shelf.get(id); if (!blob) return null; if (!films.has(id)) films.set(id, { blob, url: URL.createObjectURL(blob) }); }
  return films.get(id);
};
function forget(id) { const f = films.get(id); if (f) URL.revokeObjectURL(f.url); films.delete(id); shelf.del(id).catch((e) => console.warn(e)); }
// hint: 저절로 찍었을 때 폰이 읽은 금액. 손으로 찍으면 0
function shoot(hint = 0) {
  const now = Date.now();
  if (!stream || now - lastShot < (hint ? 1200 : 500)) return false; // 두 번 눌림 막기
  if (!hint && locked !== null && now - lastAuto < 2500) { say('방금 찍었어요 · 다음 가격표로'); return false; }
  const frame = grab(1280, false);
  if (!frame) return false;
  lastShot = now; if (hint) lastAuto = now; else if (streakV) { locked = streakV; gone = 0; } // 손으로 찍은 것을 저절로 또 찍지 않게
  keepShot(frame, now, hint);
  return true;
}
async function keepShot(frame, now, hint) {
  $('cam').classList.remove('snap'); void $('cam').offsetWidth; $('cam').classList.add('snap');
  tone([[880, 0.05]]);
  const blob = await new Promise((ok) => frame.toBlob(ok, 'image/jpeg', 0.82));
  if (!blob) return toast('사진을 만들지 못했어요. 한 번 더 찍어 주세요');
  const id = `s${now}`;
  films.set(id, { blob, url: URL.createObjectURL(blob) });
  S.shots.push({ id, at: now, n: 0, next: 0, ...(hint ? { hint } : {}) }); save();
  shelf.put(id, blob).catch((e) => console.warn(e)); // 저장이 안 돼도 앱이 열려 있는 동안은 읽을 수 있다
  render(); meter(); pumpShots();
}
function pumpShots() {
  clearTimeout(shotTimer);
  if (aiReady() && !document.hidden) {
    const now = Date.now(), rest = S.shots.filter((s) => !s.stop && !flying.has(s.id));
    for (const s of rest) if (flying.size < LANES && s.next <= now) sendShot(s.id);
    const later = rest.filter((s) => !flying.has(s.id)).map((s) => s.next);
    if (later.length && flying.size < LANES) shotTimer = setTimeout(pumpShots, Math.max(300, Math.min(...later) - now));
  }
  renderShots(); tell();
}
// 신호가 돌아왔거나 앱을 다시 열었으면 기다리지 않고 바로 보낸다
function hurryShots() { S.shots.forEach((s) => { s.next = 0; }); pumpShots(); }
function retryToken() { down = false; S.shots.forEach((s) => { if (s.why === 'token') { s.stop = false; s.why = ''; } }); hurryShots(); }
async function sendShot(id) {
  const t0 = Date.now(); flying.add(id);
  let j = null, why = '';
  try {
    const f = await film(id);
    if (!f) why = 'photo';
    else j = await ask('/read', { method: 'POST', body: JSON.stringify({ image: await toB64(f.blob), media_type: 'image/jpeg' }) }, 45000);
  } catch (e) {
    console.warn(e);
    why = !e || !e.status ? (e && e.name === 'AbortError' ? 'busy' : 'net') : e.status === 401 ? 'token' : e.status === 429 ? 'quota' : e.status === 404 ? 'net' : 'busy';
  } finally { flying.delete(id); }
  const s = S.shots.find((k) => k.id === id); // 기다리는 사이 뺐을 수 있다
  if (s) settle(s, j, why, lastHide >= t0);
  pumpShots();
}
function settle(s, j, why, slept) {
  if (j) down = false;
  if (padShot === s.id && $('pad').open) { // 사진을 보며 손으로 넣는 중이면 사람이 먼저다
    if (pad.typed || $('padName').value.trim()) { s.next = Date.now() + 600000; return; } // 담지 않고 닫으면 바로 다시 보낸다
    if (j && j.found && j.price > 0) $('pad').close();
  }
  if (j && j.found && j.price > 0) {
    const alts = [j.regular_price, j.conditional_price, ...(j.other_prices || [])].filter((v) => v > 0);
    return land(s, j.price, [...new Set(alts)], {
      name: j.name || '', promo: j.promo || '', regular: j.regular_price || 0, cond: j.conditional_price || 0,
      unit: j.unit_note || '', weight: !!j.weight_based, conf: j.confidence || '',
      ...(j.liquor ? { liquor: true, novat: j.price_without_vat || 0 } : {}), ...(j.pieces > 1 && j.pieces < 1000 && !j.weight_based ? { per: j.pieces } : {}),
    });
  }
  if (j && s.hint) { // 저절로 찍은 것이 가격표가 아니었다(상품 포장의 숫자 등). 줄을 남기지 않는다
    S.shots.splice(S.shots.indexOf(s), 1); forget(s.id); save(); refresh();
    return toast('가격표를 못 읽어 담지 않았어요\n담으려면 단추를 눌러 찍어 주세요');
  }
  if (j || why === 'photo') { // 다시 보내도 같은 답이다
    s.stop = true; s.why = j ? 'unread' : why; save(); buzz([40, 60, 40]); tone([[420, 0.12], [330, 0.16]]);
    return toast(j ? '가격표 한 장을 못 읽었어요\n다시 찍거나, 장바구니에서 사진을 보고 넣어 주세요' : '찍은 사진을 찾을 수 없어요. 다시 찍어 주세요');
  }
  if (slept) { s.next = 0; return save(); } // 앱이 뒤로 가서 끊긴 것은 실패로 치지 않는다
  s.why = why;
  if (why === 'token') s.stop = true;
  else if (why === 'net') s.next = Date.now() + WAIT_NET * 1000;
  else if (s.n >= WAIT_AI.length) s.stop = true;
  else s.next = Date.now() + WAIT_AI[s.n++] * 1000;
  save();
  if (down) return;
  down = true; // 끊길 때 한 번만 알린다
  if (why === 'token') return toast('서버 암호가 틀렸어요. 찍은 사진은 그대로 있어요', { label: '설정', ms: 6000, undo: () => $('setBtn').click() });
  toast(`${{ net: '이름 읽기 서버에 닿지 않아요', quota: 'AI 한도에 걸렸어요', busy: 'AI가 붐벼요' }[why]}\n사진은 저장했어요. 되는 대로 읽을 테니 계속 찍으셔도 돼요`, { ms: 6000, label: '숫자만 읽기', undo: () => setMode('ocr', true) });
}
// 읽은 가격표를 담는다. 이미 마친 장보기의 것이면 그 기록에 넣는다
function land(s, price, alts, meta) {
  S.shots.splice(S.shots.indexOf(s), 1); forget(s.id);
  meta = { ...meta, id: s.at, at: new Date(s.at).toISOString() };
  if (s.hint && !meta.byHand) { // 카메라가 흔들려 같은 가격표를 저절로 또 찍은 것은 더하지 않는다
    const list = s.trip ? (S.history.find((k) => k.date === s.trip) || { items: [] }).items : S.items;
    const same = meta.name && list.find((k) => [k.tag, k.price, k.vat].includes(price) && (norm(k.name) === norm(meta.name) || (Math.abs(s.at - Date.parse(k.at)) < 15000 && alike(k.name, meta.name) >= 0.6)));
    if (same) { save(); refresh(); return toast(`${same.name}\n이미 담겨 있어요`, { label: '하나 더', undo() { same.qty++; save(); refresh(same.id); } }); }
  }
  delete meta.byHand;
  if (meta.novat > 0 && meta.novat < price) { alts = [price]; meta.vat = price; price = meta.novat; } // 군마트 술: 부가세 뺀 금액으로 낸다
  delete meta.novat;
  if (!s.trip) { addItem(price, alts, meta); if ($('end').open) drawEnd(); return; }
  const t = S.history.find((k) => k.date === s.trip);
  if (t) {
    const [it] = putItem(t.items, price, meta); linkPlan(it); t.total = sum(t.items); delete t.checked;
    toast(`${it.name ? it.name + ' ' : ''}${won(it.price)}원\n${day(t.date)} 기록에 넣었어요`);
    if ($('past').open) { drawPast(); $('trip' + S.history.indexOf(t)).open = true; }
    if ($('rcpt').open && rc.t === t && t.rc && t.rc.raw) showReceipt(t, t.rc.raw); // 견주던 목록이 바뀌었다
  }
  save(); refresh();
}
const SHOT_WHY = { unread: ['못 읽었어요', '눌러서 사진 보고 넣기'], photo: ['사진이 없어요', '빼고 다시 찍어 주세요'], token: ['서버 암호가 틀렸어요', '설정에서 고치면 이어서 읽어요'],
  net: ['신호를 기다려요', '연결되면 저절로 읽어요'], busy: ['AI가 붐벼요', '조금 뒤 다시 읽어요'], quota: ['AI 한도에 걸렸어요', '조금 뒤 다시 읽어요'] };
function renderShots() {
  const n = S.shots.length, mine = S.shots.filter((s) => !s.trip).length;
  $('wait').textContent = mine ? `+ ${mine}장 대기` : ''; $('shots').hidden = !n;
  $('shots').innerHTML = S.shots.slice().reverse().map((s) => {
    const f = films.get(s.id), go = flying.has(s.id), again = s.stop && (s.why === 'busy' || s.why === 'quota');
    if (!f && s.why !== 'photo') film(s.id).then((k) => { if (k) renderShots(); }).catch((e) => console.warn(e));
    const [a, b] = !go && s.why && SHOT_WHY[s.why] || ['읽는 중…', '급하면 눌러서 직접 넣기'];
    return `<li data-id="${s.id}" class="${go ? 'go' : s.stop ? 'bad' : ''}"><button class="film" data-a="edit">${f ? `<img src="${f.url}" alt="">` : '<i></i>'}<span><b>${a}</b><small>${s.trip ? `${day(s.trip)} 기록에 들어가요` : again ? '눌러서 사진 보고 넣기' : b}</small></span></button>${again ? '<button class="redo" data-a="r">다시</button>' : ''}<button class="rm" data-a="x" aria-label="찍은 가격표 빼기"></button></li>`;
  }).join('');
}
$('shots').onclick = (e) => {
  const b = e.target.closest('[data-a]'); if (!b) return;
  const s = S.shots.find((k) => k.id === b.closest('li').dataset.id); if (!s) return;
  if (b.dataset.a === 'r') { s.stop = false; s.n = 0; s.next = 0; s.why = ''; save(); return pumpShots(); }
  if (b.dataset.a === 'x') return dropShot(s);
  const f = films.get(s.id);
  openPad({ title: '사진 보고 넣기', pic: f && f.url, v: s.hint || 0, name: '', qty: 1, per: 1, ok: '담기', del: ['빼기', () => dropShot(s)], done(v, name, n, per) { if (S.shots.includes(s)) land(s, v, [], { name, n, per, byHand: true }); } });
  padShot = s.id;
};
$('pad').addEventListener('close', () => { const s = S.shots.find((k) => k.id === padShot); padShot = ''; if (s && !s.stop) { s.next = 0; pumpShots(); } });
function dropShot(s) {
  const at = S.shots.indexOf(s); if (at < 0) return;
  S.shots.splice(at, 1); save(); refresh(); // 사진은 되돌리기를 위해 두고, 앱을 다시 열 때 치운다
  toast('찍은 가격표를 뺐어요', { label: '되돌리기', undo() { S.shots.splice(at, 0, s); save(); refresh(); pumpShots(); } });
}
$('shotBtn').onclick = () => {
  if (!stream && !paused) return startCam(); // 막혔던 카메라를 다시 켜 본다
  if (CFG.mode !== 'ai') return rest(!paused);
  if ($('cam').getBoundingClientRect().bottom < $('meter').getBoundingClientRect().bottom + 120) return scrollTo({ top: 0, behavior: calm.matches ? 'auto' : 'smooth' }); // 목록을 내려 보던 중이면 카메라부터 보여 준다
  if (paused) return rest(false);
  shoot();
};
video.onclick = () => { if (CFG.mode === 'ai') shoot(); };
$('cam').addEventListener('click', (e) => { if (paused && !e.target.closest('button')) rest(false); });

function setMode(m, temporary = false) {
  if (m === 'ai' && !aiReady()) m = 'ocr';
  CFG.mode = m; if (!temporary) saveCfg();
  document.body.classList.toggle('auto', m === 'ocr');
  $('modes').hidden = !aiReady();
  document.querySelectorAll('#modes button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.m === m)));
  $('pauseBtn').hidden = m !== 'ai';
  $('emptyMsg').textContent = m === 'ai' ? (autoAi() ? '가격표를 비추면 이름과 금액이 담겨요' : '가격표를 찍으면 이름과 금액이 담겨요') : '가격표를 네모 안에 비추면 저절로 담겨요';
  // 이름을 못 읽는 상태는 조용히 넘기지 않는다
  $('hint').hidden = m === 'ai' || aiReady();
  streak = 0; streakV = null; grow(0); labelShot();
  if (m === 'ocr' || autoAi()) initOCR();
  tell();
}
$('modes').onclick = (e) => { const b = e.target.closest('button'); if (b) setMode(b.dataset.m); };

addEventListener('online', () => hurryShots());
document.addEventListener('visibilitychange', () => { if (document.hidden) lastHide = Date.now(); else hurryShots(); });

// ---------- 시작 ----------
render(); meter(null);
let wide = innerWidth;
addEventListener('resize', () => { if (innerWidth !== wide) { wide = innerWidth; meter(null); } }); // 주소창이 접히는 것만으로는 다시 그리지 않는다
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
startCam(); setMode(CFG.mode, true); loop(); upright();
