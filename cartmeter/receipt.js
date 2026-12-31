// 영수증으로 지난 장보기 맞춰 보기. 영수증을 읽어 기록과 견주고, 고른 것만 한 번에 고친다
// 사진은 찍자마자 폰에 저장하고, 읽기는 서버가 뒤에서 한다. 다 읽으면 알린다
'use strict';

// ---------- 영수증 정리 ----------
const amt = (v) => { const n = Math.round(Number(v)); return Number.isFinite(n) && Math.abs(n) < 1e8 ? n : 0; };
// 같은 상품이 두 줄이면 합친다. 모든 줄을 더한 값이 영수증 합계와 같아야 제대로 읽은 것이다
function tidyReceipt(j) {
  const lines = [];
  for (const l of (j && Array.isArray(j.items) ? j.items : [])) {
    const name = String(l.name || '').trim().slice(0, 80), qty = Math.min(999, Math.max(1, amt(l.qty))), amount = amt(l.amount);
    if (amount <= 0) continue;
    const same = name && lines.find((k) => norm(k.name) === norm(name));
    if (same) { same.qty += qty; same.amount += amount; } else lines.push({ name, qty, amount });
  }
  const sumLines = lines.reduce((s, l) => s + l.amount, 0), total = amt(j && j.total), discount = Math.abs(amt(j && j.discount));
  return { lines, sumLines, total, discount, off: sumLines - discount - total, date: /^\d{4}-\d{2}-\d{2}$/.test(j && j.date) ? j.date : '' };
}
// 영수증에 적힌 매장·주소·시각. 아무것도 없으면 null
function shopOf(j) {
  const s = (v, n) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : ''), o = {};
  const name = s(j && j.store, 60), addr = s(j && j.address, 120), at = `${s(j && j.date, 10)}T${s(j && j.time, 5).padStart(5, '0')}`;
  if (name) o.name = name;
  if (addr) o.addr = addr;
  if (/^\d{4}-\d\d-\d\dT([01]\d|2[0-3]):[0-5]\d$/.test(at) && !Number.isNaN(Date.parse(at))) o.at = at;
  return Object.keys(o).length ? o : null;
}
const clock = (iso) => new Date(iso).toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' });
// 지도는 눌렀을 때만 열린다. 주소가 있으면 주소로, 없으면 매장 이름으로 찾는다
function shopHtml(k) {
  if (!k) return '';
  const find = k.addr || k.name;
  return `<div class="shop"><p>${k.name ? `<b>${esc(k.name)}</b>` : ''}${k.at ? `<span>${day(k.at)} ${clock(k.at)}</span>` : ''}${k.addr ? `<span>${esc(k.addr)}</span>` : ''}</p>${find ? `<a href="https://map.kakao.com/link/search/${encodeURIComponent(find.replace(/[/?#]/g, ' '))}" target="_blank" rel="noopener noreferrer">지도</a>` : ''}</div>`;
}

// ---------- 짝 찾기 ----------
const pairs2 = (t) => { const o = []; for (let i = 0; i < t.length - 1; i++) o.push(t.slice(i, i + 2)); return o; };
// 두 이름이 얼마나 닮았는지 0~1. 가격표에는 용량이 붙고 영수증에는 없는 일이 흔해 용량은 빼고 본다
function alike(a, b) {
  const x = core(a) || norm(a), y = core(b) || norm(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  if (Math.min(x.length, y.length) > 1 && (x.includes(y) || y.includes(x))) return 0.9;
  const p = pairs2(x), q = pairs2(y), n = p.length + q.length;
  let hit = 0;
  for (const g of p) { const i = q.indexOf(g); if (i >= 0) { hit++; q.splice(i, 1); } }
  return n ? (2 * hit) / n : 0;
}
// 숫자 하나를 잘못 읽었거나 이웃한 두 숫자가 바뀌었거나 0 이 하나 빠진 값
function slip(a, b) {
  if (a === b * 10 || b === a * 10) return true;
  const x = String(a), y = String(b);
  if (x.length !== y.length || x.length < 3) return false;
  const d = [...x].map((c, i) => (c === y[i] ? -1 : i)).filter((i) => i >= 0);
  return d.length === 1 || (d.length === 2 && d[1] === d[0] + 1 && x[d[0]] === y[d[1]] && x[d[1]] === y[d[0]]);
}
const got = (it) => (it.pack ? it.pack.get : 1) * it.qty;
// 돌려주는 것: { it, also, line, sure } — line 이 없으면 기록에만, it 이 없으면 영수증에만 있는 것
function matchReceipt(items, lines) {
  const recs = [];
  for (const it of items) {
    const k = it.weight ? '' : norm(it.name), g = k && recs.find((r) => !r.it.weight && norm(r.it.name) === k);
    if (g) g.also.push(it); else recs.push({ it, also: [] });
  }
  const all = (r) => [r.it, ...r.also], paid = (r) => sum(all(r)), can = [];
  for (const r of recs) for (const l of lines) {
    const s = alike(r.it.name, l.name), eq = paid(r) === l.amount || r.it.price * l.qty === l.amount;
    if (s >= 0.45 || eq) can.push({ r, l, w: s + (eq ? 0.35 : 0) + (r.it.qty === l.qty ? 0.05 : 0), sure: s >= 0.45 || (eq && !r.it.name) });
  }
  const out = [], usedR = new Set(), usedL = new Set();
  const take = (r, l, sure) => { usedR.add(r); usedL.add(l); out.push({ it: r.it, also: r.also, line: l, sure }); };
  can.sort((a, b) => b.w - a.w).forEach((c) => { if (!usedR.has(c.r) && !usedL.has(c.l)) take(c.r, c.l, c.sure); });
  for (const r of recs) if (!usedR.has(r) && !r.it.name) { // 이름도 없고 금액도 조금 다른 줄
    const l = lines.find((k) => !usedL.has(k) && (slip(paid(r), k.amount) || slip(r.it.price * k.qty, k.amount)));
    if (l) take(r, l, false);
  }
  const order = (p) => (p.line ? lines.indexOf(p.line) : lines.length);
  for (const l of lines) if (!usedL.has(l)) out.push({ it: null, also: [], line: l, sure: true });
  for (const r of recs) if (!usedR.has(r)) out.push({ it: r.it, also: r.also, line: null, sure: false });
  return out.sort((a, b) => order(a) - order(b));
}
// 짝마다 무엇이 다른지. names 가 참이면 이름도 영수증대로 바꾼다
function differ(p, names) {
  if (!p.it || !p.line) return null;
  const all = [p.it, ...p.also], was = sum(all), n = all.reduce((s, it) => s + got(it), 0), l = p.line;
  const d = {};
  if (was !== l.amount) d.amount = [was, l.amount];
  if (!p.it.weight && n !== l.qty && n * (p.it.per || 1) !== l.qty && !(p.it.pack && !p.also.length && p.it.qty === l.qty)) d.qty = [n, l.qty];
  if (l.name && norm(p.it.name) !== norm(l.name) && (names || !p.it.name || !p.sure)) d.name = [p.it.name || '', l.name];
  return Object.keys(d).length ? d : null;
}
function setFromLine(it, l) {
  delete it.conf; delete it.pack; delete it.tag; delete it.per; delete it.vat;
  if (parsePack(it.promo)) it.promo = '';
  if (l.amount % l.qty === 0) { it.price = l.amount / l.qty; it.qty = l.qty; }
  else { it.pack = { buy: 1, get: l.qty }; it.price = it.tag = l.amount; it.qty = 1; it.promo = `${l.qty}개 합계`; } // 나누어떨어지지 않으면 낸 돈을 그대로 둔다
}
// 고른 것만 고친 새 목록. 원래 것은 건드리지 않아 되돌리기 쉽다
function mendItems(items, rows, names, stamp) {
  const gone = new Set(), swap = new Map(), add = [];
  rows.forEach((p, i) => {
    if (!p.on) return;
    if (!p.line) [p.it, ...p.also].forEach((it) => gone.add(it));
    else if (!p.it) { const it = { id: `${stamp}-${i}`, name: p.line.name, at: undefined }; setFromLine(it, p.line); add.push(it); }
    else {
      const d = differ(p, names); if (!d) return;
      const it = { ...p.it };
      if (d.amount || d.qty) { setFromLine(it, p.line); p.also.forEach((k) => gone.add(k)); }
      if (d.name) { it.name = d.name[1]; delete it.conf; }
      swap.set(p.it, it);
    }
  });
  return items.filter((it) => !gone.has(it)).map((it) => swap.get(it) || it).concat(add);
}

// ---------- 영수증 사진 보관 ----------
// 사진은 커서 기록(localStorage)과 따로 이 폰의 IndexedDB 에 둔다. 기록에는 사진 번호만 적는다(photo, 나눠 찍었으면 이어지는 것은 more)
const photosOf = (t) => (t.photo ? [t.photo, ...(t.more || [])] : []);
const shelf = (() => {
  let db = null;
  const ready = () => db || (db = new Promise((ok, no) => {
    const q = indexedDB.open('cartmeter', 1);
    q.onupgradeneeded = () => q.result.createObjectStore('receipts');
    q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); q.onblocked = () => no(new Error('blocked'));
  }).catch((e) => { db = null; throw e; }));
  const run = async (mode, fn) => { const d = await ready(); return new Promise((ok, no) => { const t = d.transaction('receipts', mode), q = fn(t.objectStore('receipts')); t.oncomplete = () => ok(q.result); t.onabort = t.onerror = () => no(t.error); }); };
  return {
    async put(id, blob) { const buf = await blob.arrayBuffer(); return run('readwrite', (s) => s.put(buf, id)); }, // 사파리에서 Blob 이 깨진 적이 있어 바이트로 둔다
    async get(id) { const buf = await run('readonly', (s) => s.get(id)); return buf ? new Blob([buf], { type: 'image/jpeg' }) : null; },
    del: (id) => run('readwrite', (s) => s.delete(id)),
    // 기록이 지워진 사진을 치운다. 되돌리기를 살리려고 지울 때가 아니라 앱을 열 때 한다
    async tidy(keep, before) { for (const id of await run('readonly', (s) => s.getAllKeys())) if (!keep.has(id) && !(+id.slice(1) >= before)) await run('readwrite', (s) => s.delete(id)); },
  };
})();
if (S.history.length || S.shots.length) shelf.tidy(new Set(S.history.flatMap(photosOf).concat(S.shots.map((s) => s.id))), Date.now()).catch((e) => console.warn(e));
let seenUrl = '', turn = 0, seen = null;
async function viewReceipt(t, at = 0) {
  const img = $('phPic'), ids = photosOf(t), id = ids[at];
  turn = 0; img.style.transform = ''; img.hidden = true; $('phMsg').textContent = '여는 중…';
  $('phDel').onclick = () => {
    const was = { photo: t.photo, more: t.more }, k = t.rc; if (going(t)) return toast('읽는 중에는 지울 수 없어요'); seen = null; delete t.photo; delete t.more; delete t.rc; save(); drawBar(); $('photo').close(); drawPast(); $('trip' + S.history.indexOf(t)).open = true;
    $('past').close();
    toast('영수증 사진을 지웠어요', { label: '되돌리기', undo() { t.photo = was.photo; if (was.more) t.more = was.more; if (k) t.rc = k; save(); drawBar(); } });
  };
  $('phRead').onclick = () => { $('photo').close(); rereadReceipt(t); };
  $('phRead').hidden = !!going(t);
  $('phNext').hidden = ids.length < 2; $('phNext').textContent = `다음 장 보기 (${at + 1}/${ids.length})`;
  $('phNext').onclick = async () => { await keepTurn(); viewReceipt(t, (at + 1) % ids.length); };
  seen = null; if (!$('photo').open) open('photo');
  let b = null; try { b = await shelf.get(id); } catch (e) { console.warn(e); }
  if (!b) { $('phMsg').textContent = '사진을 찾을 수 없어요. 브라우저 데이터를 지우면 사진도 함께 사라져요.'; return; }
  seen = { id, b, t, at }; URL.revokeObjectURL(seenUrl); img.src = seenUrl = URL.createObjectURL(b);
  await img.decode().catch(() => {}); img.hidden = false; $('phMsg').textContent = ''; spin();
}
// 옆으로 누운 사진을 돌려 본다. 돌린 뒤에도 폭에 맞춘다
function spin() {
  const img = $('phPic'), box = $('phBox'), w = box.clientWidth, side = turn % 2, r = img.naturalHeight / img.naturalWidth;
  const iw = side ? w / r : w, ih = iw * r;
  img.style.width = iw + 'px'; box.style.height = (side ? iw : ih) + 'px';
  img.style.transform = `translate(-50%,-50%) rotate(${turn * 90}deg)`;
}
$('phTurn').onclick = () => { turn = (turn + 1) % 4; spin(); };
// 돌려 놓은 방향은 닫을 때 사진에 새겨 다음에도 바로 보인다
async function keepTurn() {
  const k = seen, n = turn; seen = null; turn = 0;
  if (!k || !n || !photosOf(k.t).includes(k.id)) return;
  if (k.t.rc) { const w = turnsOf(k.t); w[k.at] = -1; k.t.rc.w = w; } // 사람이 돌렸으면 저절로 돌리지 않는다
  try { await shelf.put(k.id, (await shrinkReceipt(k.b, { turns: n })).blob); } catch (e) { console.warn(e); }
}
$('photo').addEventListener('close', keepTurn);

// ---------- 화면 ----------
let rc = null; // { t: 고칠 장보기, r: 영수증, rows, names }
const ymd = (iso) => { const d = new Date(iso), z = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`; };
function askReceipt(t, add = false) { rc = { ...rc, t, add }; $('rcFile').click(); }
$('rcFile').onchange = () => { const f = [...$('rcFile').files]; $('rcFile').value = ''; if (f.length && rc) takeReceipt(rc.t, f, rc.add); };

// ---------- 뒤에서 읽기 ----------
// t.rc = { s: 상태, job: 서버 일감 번호, at, w: 사진마다 저절로 돌렸으면 1, 이미 바로잡았으면 -1, raw, why, next }
//   send 올릴 차례 → wait 서버가 읽는 중 → ready 읽음(확인 기다림) / fail 못 읽음
const newJob = (o = {}) => ({ s: 'send', job: crypto.randomUUID(), at: Date.now(), ...o });
const turnsOf = (t) => photosOf(t).map((_, i) => (t.rc && t.rc.w !== undefined ? [].concat(t.rc.w)[i] || 0 : -1));
const MOST = 6; // 영수증 하나에 사진 여섯 장까지
const going = (t) => t.rc && (t.rc.s === 'send' || t.rc.s === 'wait');
// add 면 앞서 찍은 사진 뒤에 잇는다
async function takeReceipt(t, files, add = false) {
  const old = add ? photosOf(t) : [], turns = add ? turnsOf(t) : [], ids = [], w = [], stamp = Date.now();
  const stop = (msg) => { ids.forEach((id) => shelf.del(id).catch(() => {})); ['past', 'rcpt'].forEach((d) => $(d).open && $(d).close()); toast(msg); };
  if (old.length + files.length > MOST) return stop(`영수증 하나에 사진은 ${MOST}장까지예요`);
  for (const [i, f] of files.entries()) {
    let o; try { o = await shrinkReceipt(f, { turns: 'auto' }); } catch (e) { return stop(e && e.say || '이 사진은 열 수 없어요'); }
    const id = `r${stamp + i}`;
    try { await shelf.put(id, o.blob); } catch (e) { console.warn(e); return stop('사진을 저장할 자리가 없어요. 휴대폰 저장 공간을 확인해 주세요'); }
    ids.push(id); w.push(o.wide ? 1 : 0);
  }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  if (going(t)) ask(`/jobs/${t.rc.job}`, { method: 'DELETE' }).catch(() => {});
  [t.photo, ...t.more] = [...old, ...ids]; if (!t.more.length) delete t.more;
  delete t.checked; t.rc = newJob({ w: [...turns, ...w] }); save();
  ['past', 'rcpt'].forEach((d) => $(d).open && $(d).close()); hideToast(); scrollTo({ top: 0 }); pump();
}
function rereadReceipt(t) { t.rc = newJob({ w: photosOf(t).map(() => -1) }); save(); if ($('past').open) $('past').close(); hideToast(); scrollTo({ top: 0 }); pump(); }
function openReceipt(t) { if (t.rc && t.rc.raw) showReceipt(t, t.rc.raw); }

async function ask(path, o = {}, ms = 30000) {
  const c = new AbortController(), k = setTimeout(() => c.abort(), ms);
  try {
    const r = await fetch(CFG.server + path, { cache: 'no-store', signal: c.signal, ...o, headers: { 'X-App-Token': CFG.token, ...(o.body ? { 'Content-Type': 'application/json' } : {}) } });
    if (!r.ok) throw { status: r.status };
    return await r.json();
  } finally { clearTimeout(k); }
}
let pumping = false, pumpTimer = null, stuck = '', wantOpen = false;
async function pump() {
  clearTimeout(pumpTimer);
  if (pumping) return;
  // 붐벼서 못 읽은 것은 시간이 지나면 알아서 다시 해 본다
  S.history.forEach((t) => { if (t.rc && t.rc.s === 'fail' && t.rc.next && t.rc.next < Date.now()) t.rc = newJob({ w: t.rc.w }); });
  stuck = aiReady() ? '' : 'token'; drawBar();
  if (stuck || !S.history.some(going)) return;
  pumping = true;
  let slow = false;
  try { for (const t of S.history.filter(going)) await step(t.rc.job); } catch (e) { console.warn(e); slow = true; stuck = e && e.status === 401 ? 'token' : navigator.onLine === false || !(e && e.status) ? 'net' : 'server'; } finally { pumping = false; }
  drawBar();
  const old = Math.min(...S.history.filter(going).map((t) => Date.now() - t.rc.at));
  if (S.history.some(going) && stuck !== 'token' && !document.hidden) pumpTimer = setTimeout(pump, slow ? 15000 : old < 30000 ? 2000 : 6000);
}
// 기다리는 사이 되돌리기 등으로 기록이 바뀔 수 있어 늘 일감 번호로 다시 찾는다
async function step(job) {
  const find = () => S.history.find((t) => t.rc && t.rc.job === job && going(t));
  let t = find(); if (!t) return;
  if (t.rc.s === 'send') {
    let images = null;
    try { images = await cutReceipt(photosOf(t)); } catch (e) { console.warn(e); }
    if (!(t = find())) return;
    if (!images) { t.rc = { s: 'fail', why: 'photo' }; return save(); }
    await ask(`/jobs/${job}`, { method: 'POST', body: JSON.stringify({ images, media_type: 'image/jpeg', push: await pushTo() }) }, 120000);
    if ((t = find())) { t.rc.s = 'wait'; save(); }
    return;
  }
  const a = await ask(`/jobs/${job}`);
  if (!(t = find()) || a.state === 'wait') return;
  if (a.state === 'none' || a.state === 'lost') { // 서버가 잃어버렸다. 사진은 여기 있으니 다시 올린다
    t.rc.n = (t.rc.n || 0) + 1; if (t.rc.n > 4) t.rc = { s: 'fail', why: 'busy', w: t.rc.w, next: Date.now() + 600000 }; else t.rc.s = 'send';
    return save();
  }
  if (a.state === 'fail') t.rc = { s: 'fail', why: a.why, w: t.rc.w, next: Date.now() + (a.why === 'quota' ? 3 : 0.25) * 3600000 };
  else if (!a.result || !tidyReceipt(a.result).lines.length) t.rc = { s: 'fail', why: 'unread' };
  else {
    const w = turnsOf(t), ids = photosOf(t), ups = a.result.ups || [a.result.up], shop = shopOf(a.result);
    if (shop) t.shop = shop;
    t.rc = { s: 'ready', job, raw: a.result }; save(); drawBar();
    // 읽으면서 알게 된 방향으로 바로 세우고, 보관할 크기로 줄인다. 세로 사진을 가로로 눕히는 답은 믿지 않는다
    for (const [i, id] of ids.entries()) {
      const n = w[i] < 0 ? 0 : ups[i] === 'bottom' ? 2 : w[i] === 1 ? { right: 3, left: 1 }[ups[i]] || 0 : 0;
      try { const b = await shelf.get(id); if (b && photosOf(t).includes(id)) await shelf.put(id, (await shrinkReceipt(b, { side: ids.length > 1 ? 2200 : 2800, q: 0.6, turns: n })).blob); } catch (e) { console.warn(e); }
    }
    tone([[1046, 0.08], [1568, 0.1]]); buzz(80);
    if (wantOpen) { wantOpen = false; openReceipt(t); }
  }
  save();
  ask(`/jobs/${job}`, { method: 'DELETE' }).catch(() => {}); // 결과를 받았으니 서버 것은 지운다
}
const WHYS = { photo: '사진을 찾을 수 없어요. 다시 찍어 주세요', unread: '글자를 못 읽었어요. 영수증이 길면 위아래로 나눠 찍어 보세요', quota: '오늘 AI 한도를 다 썼어요. 몇 시간 뒤 앱을 열면 다시 읽어요', busy: 'AI가 붐벼서 못 읽었어요. 나중에 앱을 열면 다시 읽어요' };
// 기록 안에 놓는 단추들
function tripReceipt(t, i) {
  const k = t.rc, b = (d, text, c = 'line') => `<button class="${c}" data-${d}="${i}">${text}</button>`;
  const n = photosOf(t).length, info = shopHtml(t.shop), photo = n ? b('ph', n > 1 ? `영수증 사진 ${n}장 보기` : '영수증 사진 보기') : '';
  const shoot = n ? `<div class="acts two">${n < MOST ? b('rn', '이어서 더 찍기') : ''}${b('rc', '새로 찍기')}</div>` : b('rc', '영수증으로 맞춰 보기');
  if (!k) return `${info}<div class="acts col">${photo}${shoot}</div>`;
  if (k.s === 'ready') return `${info}<div class="acts col">${b('ro', '읽은 영수증 확인하기', 'main')}${photo}${shoot}</div>`;
  if (k.s === 'fail') return `${info}<p class="warnbox">${WHYS[k.why] || WHYS.busy}</p><div class="acts col">${k.why === 'photo' ? '' : b('rr', '지금 다시 읽기')}${photo}${shoot}</div>`;
  return `${info}<p class="warnbox">영수증을 뒤에서 읽고 있어요.</p><div class="acts col">${photo}${shoot}</div>`;
}
// 첫 화면 위쪽의 한 줄 알림
let barDo = null;
function drawBar() {
  if ($('past').open) { const on = S.history.map((t, i) => $('trip' + i) && $('trip' + i).open); drawPast(); on.forEach((o, i) => { if (o && $('trip' + i)) $('trip' + i).open = true; }); }
  const by = (f) => S.history.find((t) => t.rc && f(t.rc)), set = (msg, go, fn) => { $('rcBar').hidden = false; $('rcBarMsg').textContent = msg; $('rcBarGo').textContent = go; barDo = fn; };
  const ready = by((k) => k.s === 'ready'), run = by((k) => k.s === 'send' || k.s === 'wait'), bad = by((k) => k.s === 'fail');
  if (ready) return set(`${day(ready.date)} 영수증을 다 읽었어요`, '확인하기', () => openReceipt(ready));
  if (run && stuck === 'token') return set('영수증 사진은 저장했어요. 읽으려면 서버 암호가 필요해요', '설정', () => $('setBtn').click());
  if (run && stuck) return set(stuck === 'net' ? '영수증 사진은 저장했어요. 인터넷이 되면 읽을게요' : '영수증 사진은 저장했어요. 서버가 답하면 읽을게요', '', pump);
  if (run && run.rc.s === 'send') return set('사진을 저장했어요. 올리는 중이니 잠깐만 열어 두세요', '', null);
  if (run) return canPush() ? set('영수증 읽는 중. 앱을 닫아도 이어져요', '알림 받기', askPush) : set('영수증 읽는 중. 다른 일을 하셔도 돼요', '', null);
  if (bad) return set(WHYS[bad.rc.why] || WHYS.busy, '보기', () => { drawPast(); open('past'); $('trip' + S.history.indexOf(bad)).open = true; });
  $('rcBar').hidden = true;
}
$('rcBar').onclick = () => { if (barDo) barDo(); };
document.addEventListener('visibilitychange', () => { if (!document.hidden) pump(); });
addEventListener('online', () => pump());
$('set').addEventListener('close', () => pump());

// ---------- 알림 ----------
// 아이폰은 홈 화면 앱에서만 된다. 허락은 단추를 눌렀을 때만 묻는다
const canPush = () => 'Notification' in window && 'PushManager' in window && 'serviceWorker' in navigator && Notification.permission === 'default';
async function pushTo(make = false) {
  try {
    if (!('Notification' in window) || Notification.permission !== 'granted' || !('PushManager' in window)) return '';
    const reg = await Promise.race([navigator.serviceWorker.ready, sleep(3000)]); if (!reg) return '';
    let s = await reg.pushManager.getSubscription();
    if (!s && make) {
      const { key } = await ask('/push-key'), raw = atob(key.replace(/-/g, '+').replace(/_/g, '/'));
      s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(raw, (c) => c.charCodeAt(0)) });
    }
    return s ? s.endpoint : '';
  } catch (e) { console.warn(e); return ''; }
}
async function askPush() {
  const p = await Notification.requestPermission().catch(() => 'denied');
  const push = p === 'granted' ? await pushTo(true) : '';
  if (push) for (const t of S.history.filter((k) => k.rc && k.rc.s === 'wait')) ask(`/jobs/${t.rc.job}`, { method: 'POST', body: JSON.stringify({ push }) }).catch((e) => console.warn(e));
  toast(push ? '다 읽으면 알려 드릴게요' : '알림을 켜지 못했어요. 앱을 열면 결과가 여기에 나와요'); drawBar();
}
// 알림을 눌러 들어왔으면 결과를 바로 펼친다
const fromPush = () => { const t = S.history.find((k) => k.rc && k.rc.s === 'ready'); if (t) openReceipt(t); else { wantOpen = true; pump(); } };
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', (e) => { if (e.data === 'receipt') fromPush(); });

function showReceipt(t, raw) {
  const r = tidyReceipt(raw), rows = matchReceipt(t.items, r.lines);
  // 줄을 더해 합계와 맞을 때만 미리 골라 둔다. 짝이 불확실하거나 지우는 일은 사람이 고른다
  rows.forEach((p) => { p.on = !!(r.off === 0 && p.line && p.sure); });
  rc = { t, r, rows, names: false };
  drawReceipt(); open('rcpt');
}
const arrow = (a, b, u) => `<span>${won(a)}${u} → <b>${won(b)}${u}</b></span>`;
function drawReceipt() {
  const { t, r, rows, names } = rc, bills = { diff: [], add: [], gone: [], same: [] };
  rows.forEach((p, i) => {
    const d = differ(p, names), kind = !p.it ? 'add' : !p.line ? 'gone' : d ? 'diff' : 'same';
    const name = esc((p.it && p.it.name) || (p.line && p.line.name) || '이름 없는 상품'), l = p.line;
    if (kind === 'same') { bills.same.push(`<li><span>${name}${l.qty > 1 ? ` ${l.qty}개` : ''}</span><span>${won(l.amount)}원</span></li>`); return; }
    const sub = [];
    if (kind === 'diff') {
      if (d.amount) sub.push(arrow(...d.amount, '원'));
      if (d.qty) sub.push(arrow(...d.qty, '개'));
      if (d.name) sub.push(d.name[0] ? `<span>이름 → <b>${esc(d.name[1])}</b></span>` : '<span>빈 이름 채우기</span>');
      if (!p.sure) sub.push('<span class="up">같은 상품인지 봐 주세요</span>');
    } else if (kind === 'add') sub.push(`<span>${l.qty}개 <b>${won(l.amount)}원</b> 넣기</span>`);
    else sub.push(`<span>${won(sum([p.it, ...p.also]))}원 빼기</span>`);
    bills[kind].push(`<li><label><input type="checkbox" data-i="${i}"${p.on ? ' checked' : ''}><span><span class="name">${name}</span><span class="sub">${sub.join('')}</span></span></label></li>`);
  });
  const part = (title, list) => (list.length ? `<h3>${title} ${list.length}개</h3><ul class="picks">${list.join('')}</ul>` : '');
  const away = r.date && r.date !== ymd(t.date) ? `<p class="warnbox">영수증 날짜는 ${day(r.date + 'T12:00')}이에요. ${day(t.date)} 기록과 견주는 중이니 맞는지 봐 주세요.</p>` : '';
  const bad = r.off ? `<p class="warnbox">읽은 품목을 더하면 영수증 합계와 ${won(Math.abs(r.off))}원 달라요. 잘못 읽은 줄이 있을 수 있어 아무것도 골라 두지 않았어요.</p>${photosOf(t).length < MOST ? `<div class="acts two"><button class="line" data-r="add">이어서 더 찍기</button><button class="line" data-r="new">나눠서 새로 찍기</button></div><p class="tip">긴 영수증은 위, 가운데, 아래로 나눠 가까이 찍으면 잘 읽혀요. 앞 사진과 몇 줄은 겹치게 찍어 주세요.</p>` : ''}` : '';
  const todo = bills.diff.length + bills.add.length + bills.gone.length;
  $('rcBody').innerHTML = `${shopHtml(t.shop)}<p class="sumup">기록 ${won(t.total)}원, <b>영수증 ${won(r.total)}원</b></p>${bad}${away}` +
    (todo ? '' : '<p class="none">기록과 영수증이 모두 같아요. 고칠 것이 없습니다.</p>') +
    part('기록과 다른 것', bills.diff) + part('영수증에만 있는 것', bills.add) + part('기록에만 있는 것', bills.gone) +
    (bills.same.length ? `<details class="sames"><summary><b>같은 것 ${bills.same.length}개</b></summary><ul class="bill">${bills.same.join('')}</ul></details>` : '') +
    (r.discount ? `<p class="tip">영수증 전체 할인 ${won(r.discount)}원은 품목에 나누지 않고 그대로 둡니다.</p>` : '') +
    `<label class="sw"><span>상품 이름도 모두 영수증대로</span><input id="rcNames" type="checkbox" role="switch"${names ? ' checked' : ''}></label>
    <div class="rcfoot"><p id="rcAfter" role="status"></p><div class="acts col"><button class="main" data-r="ok"></button></div></div>`;
  footReceipt();
}
const picked = () => rc.rows.filter((p) => p.on && (!p.it || !p.line || differ(p, rc.names))).length;
function footReceipt() {
  const after = sum(mendItems(rc.t.items, rc.rows, rc.names, 0)), d = after - rc.r.sumLines, n = picked(), b = $('rcBody').querySelector('[data-r=ok]');
  $('rcAfter').innerHTML = `${n ? '고치면' : '지금'} <b>${won(after)}원</b>, ` + (d ? `<span class="up">영수증${rc.r.discount ? ' 품목' : ''}보다 ${won(Math.abs(d))}원 ${d > 0 ? '많아요' : '적어요'}</span>` : '<span class="dn">영수증과 딱 맞아요</span>');
  b.textContent = n ? `고른 ${n}개 한 번에 고치기` : d ? '고치지 않고 마치기' : '확인했어요';
}
$('rcBody').addEventListener('change', (e) => {
  if (e.target.id === 'rcNames') { const y = $('rcpt').scrollTop; rc.names = e.target.checked; if (rc.names && !rc.r.off) rc.rows.forEach((p) => { if (p.it && p.line && p.sure) p.on = true; }); drawReceipt(); $('rcpt').scrollTop = y; $('rcNames').focus({ preventScroll: true }); }
  else if (e.target.dataset.i) { rc.rows[+e.target.dataset.i].on = e.target.checked; footReceipt(); }
});
$('rcBody').addEventListener('click', (e) => {
  const b = e.target.closest('[data-r]'); if (!b) return;
  if (b.dataset.r !== 'ok') return askReceipt(rc.t, b.dataset.r === 'add');
  const { t, r, rows, names } = rc, n = picked(), was = { items: t.items, total: t.total, checked: t.checked, rc: t.rc };
  t.items = mendItems(t.items, rows, names, Date.now());
  t.total = sum(t.items); t.checked = !r.off && t.total === r.sumLines; delete t.rc;
  const again = () => { save(); render(); drawBar(); if ($('past').open) { drawPast(); const d = $('trip' + S.history.indexOf(t)); if (d) d.open = true; } };
  // 영수증이 기준이 됐으니 아직 읽던 이 장보기의 가격표는 두 번 넣지 않는다
  const late = n || t.checked ? S.shots.filter((s) => s.trip === t.date) : []; S.shots = S.shots.filter((s) => !late.includes(s));
  $('rcpt').close(); $('past').close(); again();
  toast(n ? `${day(t.date)} 기록 ${n}개를 고쳤어요\n${won(was.total)}원 → ${won(t.total)}원` : t.checked ? '영수증과 맞는 것을 확인했어요' : '기록은 그대로 두고 영수증 사진만 보관했어요', { label: '되돌리기', ms: 9000, undo() {
    t.items = was.items; t.total = was.total; if (was.checked === undefined) delete t.checked; else t.checked = was.checked;
    if (was.rc) t.rc = was.rc;
    S.shots = late.concat(S.shots);
    again();
  } });
});
// 폰 사진은 크다. 넓이를 area, 긴 변을 side 안으로 줄이고 turns(시계 방향 90도 단위)만큼 돌린다. 긴 영수증의 작은 글씨가 뭉개지지 않게 크게 둔다
// 'auto' 면 가로로 찍힌 사진을 세로로 세운다. 어느 쪽이 위인지는 다 읽은 뒤 바로잡는다
async function openPic(file, fn) {
  const url = URL.createObjectURL(file), im = new Image();
  try { im.src = url; await im.decode(); return await fn(im, im.naturalWidth, im.naturalHeight); } finally { URL.revokeObjectURL(url); }
}
const jpeg = (c, q) => new Promise((ok, no) => c.toBlob((b) => { c.width = c.height = 0; if (b) ok(b); else no(new Error('no jpeg')); }, 'image/jpeg', q));
async function shrinkReceipt(file, { side = 9000, area = 1e7, q = 0.8, turns = 0 } = {}) {
  try {
    return await openPic(file, async (im, w, h) => {
      const wide = w > h, n = turns === 'auto' ? (wide ? 3 : 0) : turns;
      const k = Math.min(1, side / Math.max(w, h), Math.sqrt(area / (w * h))), c = document.createElement('canvas'), W = Math.round(w * k), H = Math.round(h * k);
      c.width = n % 2 ? H : W; c.height = n % 2 ? W : H;
      const x = c.getContext('2d'); x.translate(c.width / 2, c.height / 2); x.rotate(n * Math.PI / 2); x.drawImage(im, -W / 2, -H / 2, W, H);
      return { blob: await jpeg(c, q), wide };
    });
  } catch (e) { console.warn(e); throw { say: '이 사진은 열 수 없어요. 다시 찍어 주세요' }; }
}
// AI 는 그림 한 장을 일정한 크기로 줄여 본다. 긴 영수증을 통째로 주면 글씨가 뭉개지므로 «전체» 한 장과 크게 자른 조각들로 보낸다
// 조각은 위아래가 조금씩 겹친다. 서버가 겹친 줄을 한 번만 센다. 종이를 찾았으면 책상은 빼고 종이만 자른다
async function cutReceipt(ids) {
  const out = [], many = ids.length > 1;
  for (const [i, id] of ids.entries()) {
    const blob = await shelf.get(id); if (!blob) throw new Error('no photo');
    await openPic(blob, async (im, w, h) => {
      const paper = findPaper(im, w, h), b = paper || { x: 0, y: 0, w, h }, k = Math.min(1, Math.sqrt((many ? 5.2e6 : 1e7) / (b.w * b.h)));
      const n = Math.min(many ? 5 : 8, Math.max(1, Math.ceil(b.w * b.h * k * k / 2.6e6), paper ? Math.ceil(b.h / b.w / 1.3) : 1)), cut = paper || n > 1, lap = n > 1 ? b.h * 0.06 : 0;
      const add = async (at, x, y, ww, hh, f) => {
        const c = document.createElement('canvas'); c.width = Math.round(ww * f); c.height = Math.round(hh * f);
        c.getContext('2d').drawImage(im, x, y, ww, hh, 0, 0, c.width, c.height);
        out.push({ p: i + 1, i: at, n: cut ? n : 0, data: await toB64(await jpeg(c, 0.75)) });
      };
      await add(0, 0, 0, w, h, cut ? Math.min(1, 1500 / Math.max(w, h)) : k);
      if (cut) for (let j = 0; j < n; j++) { const y = Math.max(0, b.h * j / n - lap / 2), e = Math.min(b.h, b.h * (j + 1) / n + lap / 2); await add(j + 1, b.x, b.y + y, b.w, e - y, k); }
    });
  }
  return out;
}
// 사진에서 영수증(밝고 색이 옅은 긴 종이)만 찾는다. 확실하지 않으면 null 이고 사진을 그대로 쓴다
function findPaper(im, w, h) {
  const W = 160, H = Math.round(h * W / w), c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0, W, H);
  const d = x.getImageData(0, 0, W, H).data, n = W * H, lum = new Uint8Array(n), hist = new Uint32Array(256);
  for (let i = 0; i < n; i++) hist[lum[i] = Math.max(d[i * 4], d[i * 4 + 1], d[i * 4 + 2])]++;
  let hi = 255; for (let s = 0; hi > 0 && (s += hist[hi]) < n * 0.03; hi--);
  const on = new Uint8Array(n);
  for (let i = 0; i < n; i++) on[i] = lum[i] > hi * 0.68 && lum[i] - Math.min(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]) < lum[i] * 0.2 ? 1 : 0;
  let best = null;
  for (let s = 0; s < n; s++) { // 이어진 덩어리 가운데 가장 큰 것
    if (on[s] !== 1) continue;
    const q = [s]; on[s] = 2; let x0 = W, x1 = 0, y0 = H, y1 = 0;
    for (let k = 0; k < q.length; k++) {
      const p = q[k], a = p % W, b = (p - a) / W;
      x0 = Math.min(x0, a); x1 = Math.max(x1, a); y0 = Math.min(y0, b); y1 = Math.max(y1, b);
      for (const [r, ok] of [[p - 1, a > 0], [p + 1, a < W - 1], [p - W, b > 0], [p + W, b < H - 1]]) if (ok && on[r] === 1) { on[r] = 2; q.push(r); }
    }
    if (!best || q.length > best.n) best = { n: q.length, x0, x1, y0, y1 };
  }
  if (!best) return null;
  const bw = best.x1 - best.x0 + 1, bh = best.y1 - best.y0 + 1, f = w / W;
  if (bw < W * 0.1 || bw > W * 0.75 || bh < H * 0.45 || best.n < bw * bh * 0.5) return null;
  const m = Math.max(4, bw * 0.12), l = Math.max(0, best.x0 - m), t = Math.max(0, best.y0 - m);
  return { x: l * f, y: t * f, w: (Math.min(W, best.x1 + 1 + m) - l) * f, h: (Math.min(H, best.y1 + 1 + m) - t) * f };
}
if (location.hash === '#receipt') { history.replaceState(null, '', location.pathname); fromPush(); } else pump();
