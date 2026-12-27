// 영수증으로 지난 장보기 맞춰 보기. 영수증을 읽어 기록과 견주고, 고른 것만 한 번에 고친다
// 읽는 일은 receiptFrom(file) 이 한다(앱마다 다름). 여기서는 견주기와 화면만 맡는다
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
  if (!p.it.weight && n !== l.qty && !(p.it.pack && !p.also.length && p.it.qty === l.qty)) d.qty = [n, l.qty];
  if (l.name && norm(p.it.name) !== norm(l.name) && (names || !p.it.name || !p.sure)) d.name = [p.it.name || '', l.name];
  return Object.keys(d).length ? d : null;
}
function setFromLine(it, l) {
  delete it.conf; delete it.pack; delete it.tag;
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
// 사진은 커서 기록(localStorage)과 따로 이 폰의 IndexedDB 에 둔다. 기록에는 사진 번호(photo)만 적는다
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
    // 기록이 지워진 사진을 치운다. 되돌리기를 살리려고 지울 때가 아니라 앱을 열 때 한다
    async tidy(keep) { for (const id of await run('readonly', (s) => s.getAllKeys())) if (!keep.has(id)) await run('readwrite', (s) => s.delete(id)); },
  };
})();
if (S.history.length) shelf.tidy(new Set(S.history.map((t) => t.photo).filter(Boolean))).catch((e) => console.warn(e));
let seenUrl = '', turn = 0;
async function viewReceipt(t) {
  const img = $('phPic');
  turn = 0; img.style.transform = ''; img.hidden = true; $('phMsg').textContent = '여는 중…';
  $('phDel').onclick = () => {
    const id = t.photo; delete t.photo; save(); $('photo').close(); drawPast(); $('trip' + S.history.indexOf(t)).open = true;
    $('past').close();
    toast('영수증 사진을 지웠어요', { label: '되돌리기', undo() { t.photo = id; save(); } });
  };
  open('photo');
  let b = null; try { b = await shelf.get(t.photo); } catch (e) { console.warn(e); }
  if (!b) { $('phMsg').textContent = '사진을 찾을 수 없어요. 브라우저 데이터를 지우면 사진도 함께 사라져요.'; return; }
  URL.revokeObjectURL(seenUrl); img.src = seenUrl = URL.createObjectURL(b);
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

// ---------- 화면 ----------
let rc = null; // { t: 고칠 장보기, r: 영수증, rows, names }
const ymd = (iso) => { const d = new Date(iso), z = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`; };
function askReceipt(t) { rc = { t }; $('rcFile').click(); }
$('rcFile').onchange = () => { const f = $('rcFile').files[0]; $('rcFile').value = ''; if (f && rc) readReceipt(rc.t, f); };
async function readReceipt(t, file) {
  const mine = rc = { t };
  $('rcBody').innerHTML = '<p class="none" role="status">영수증 읽는 중… 품목이 많으면 조금 더 걸려요.</p>';
  open('rcpt');
  let raw, why = '';
  let blob = null;
  try { blob = await shrinkReceipt(file); raw = await receiptFrom(blob); } catch (e) { console.warn(e); why = e && e.say || '영수증을 읽다가 끊겼어요. 다시 찍어 주세요'; }
  if (rc !== mine || !$('rcpt').open) return; // 기다리다 닫았으면 그만둔다
  if (!why && !(raw && tidyReceipt(raw).lines.length)) why = '영수증을 못 읽었어요. 전체가 보이게 펴서 다시 찍어 주세요';
  if (why) { $('rcBody').innerHTML = `<p class="none" role="alert">${esc(why)}</p><div class="acts col"><button class="main" data-r="again">다시 찍기</button></div>`; return; }
  showReceipt(t, raw, blob);
}
function showReceipt(t, raw, blob = null) {
  const r = tidyReceipt(raw), rows = matchReceipt(t.items, r.lines);
  // 줄을 더해 합계와 맞을 때만 미리 골라 둔다. 짝이 불확실하거나 지우는 일은 사람이 고른다
  rows.forEach((p) => { p.on = !!(r.off === 0 && p.line && p.sure); });
  rc = { t, r, rows, names: false, blob };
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
  const bad = r.off ? `<p class="warnbox">읽은 품목을 더하면 영수증 합계와 ${won(Math.abs(r.off))}원 달라요. 잘못 읽은 줄이 있을 수 있어 아무것도 골라 두지 않았어요.</p>` : '';
  const todo = bills.diff.length + bills.add.length + bills.gone.length;
  $('rcBody').innerHTML = `<p class="sumup">기록 ${won(t.total)}원, <b>영수증 ${won(r.total)}원</b></p>${bad}${away}` +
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
  b.disabled = !n && !rc.blob; b.textContent = n ? `고른 ${n}개 한 번에 고치기` : rc.blob ? '고치지 않고 영수증만 보관' : '고칠 것을 골라 주세요';
}
$('rcBody').addEventListener('change', (e) => {
  if (e.target.id === 'rcNames') { const y = $('rcpt').scrollTop; rc.names = e.target.checked; if (rc.names && !rc.r.off) rc.rows.forEach((p) => { if (p.it && p.line && p.sure) p.on = true; }); drawReceipt(); $('rcpt').scrollTop = y; $('rcNames').focus({ preventScroll: true }); }
  else if (e.target.dataset.i) { rc.rows[+e.target.dataset.i].on = e.target.checked; footReceipt(); }
});
$('rcBody').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-r]'); if (!b) return;
  if (b.dataset.r === 'again') { const t = rc.t; $('rcpt').close(); return askReceipt(t); }
  const { t, r, rows, names, blob } = rc, n = picked(), was = { items: t.items, total: t.total, checked: t.checked, photo: t.photo };
  let kept = false;
  if (blob) {
    b.disabled = true;
    const id = `r${Date.now()}`;
    try { await shelf.put(id, await shrinkReceipt(blob, 1600, [0.7])); // 보관본은 글씨가 읽히는 만큼만 남겨 자리를 아낀다
      t.photo = id; kept = true; if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch (x) { console.warn(x); }
  }
  t.items = mendItems(t.items, rows, names, Date.now());
  t.total = sum(t.items); t.checked = !r.off && t.total === r.sumLines;
  const again = () => { save(); render(); if ($('past').open) { drawPast(); const d = $('trip' + S.history.indexOf(t)); if (d) d.open = true; } };
  $('rcpt').close(); $('past').close(); again();
  const note = blob ? (kept ? '영수증 사진도 보관했어요' : '사진은 저장할 자리가 없어 보관하지 못했어요') : '';
  toast((n ? [`${day(t.date)} 기록 ${n}개를 고쳤어요`, `${won(was.total)}원 → ${won(t.total)}원`, note] : [note]).filter(Boolean).join('\n'), { label: '되돌리기', ms: 9000, undo() {
    t.items = was.items; t.total = was.total; if (was.checked === undefined) delete t.checked; else t.checked = was.checked;
    if (was.photo === undefined) delete t.photo; else t.photo = was.photo;
    again();
  } });
});
// 폰 사진은 크다. 글씨가 뭉개지지 않게 긴 변 2000px 로 줄이고, 서버가 받는 크기를 넘지 않게 한다
async function shrinkReceipt(file, side = 2000, qs = [0.85, 0.7, 0.5, 0.3]) {
  const url = URL.createObjectURL(file), im = new Image();
  try {
    im.src = url; await im.decode();
    const k = Math.min(1, side / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
    c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    for (const q of qs) { const b = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', q)); if (b && b.size < 1.45e6) return b; }
    throw 0;
  } catch (_) { throw { say: '이 사진은 열 수 없어요. 다시 찍어 주세요' }; } finally { URL.revokeObjectURL(url); }
}
