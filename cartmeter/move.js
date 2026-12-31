// 기록 옮기기: 장보기 기록과 영수증 사진을 파일 하나로 내보내고, 다른 곳(홈 화면 앱·새 휴대폰)에서 가져온다
// 아이폰은 사파리와 홈 화면 앱의 저장소가 따로라 파일로 건너가야 한다. 서버 암호는 파일에 넣지 않는다
'use strict';

// ---------- 내보내기 ----------
const toB64 = (blob) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1)); r.onerror = () => no(r.error); r.readAsDataURL(blob); });
async function packMove() {
  const { budget, items, history, plan } = S, parts = [], ids = [...new Set(history.flatMap(photosOf))];
  let n = 0, lost = 0;
  parts.push(`{"app":"cartmeter","v":1,"made":${JSON.stringify(new Date().toISOString())},"data":${JSON.stringify({ budget, items, history, plan })},"photos":{`);
  for (const id of ids) {
    let b = null; try { b = await shelf.get(id); } catch (e) { console.warn(e); }
    if (b) parts.push(`${n++ ? ',' : ''}${JSON.stringify(id)}:"${await toB64(b)}"`); else lost++;
  }
  parts.push('}}');
  return { file: new File(parts, `카트미터_옮기기_${ymd(new Date().toISOString())}.json`, { type: 'application/json' }), trips: history.length, n, lost };
}
const size = (b) => (b < 1e6 ? `${Math.max(1, Math.round(b / 1000))}KB` : `${(b / 1e6).toFixed(1)}MB`);
let box = null, boxing = 0;
// 공유 창은 누른 직후에만 열린다. 사진을 모으느라 늦지 않게 판을 열 때 파일을 미리 만들어 둔다
async function openMove() {
  const mine = ++boxing, any = S.history.length || S.items.length || S.plan.length;
  box = null; $('mvOut').disabled = true; $('mvErr').textContent = '';
  $('mvInfo').textContent = any ? '파일 만드는 중…' : '여기에는 내보낼 기록이 아직 없어요.';
  open('move');
  if (!any) return;
  try {
    const b = await packMove(); if (mine !== boxing) return;
    box = b; $('mvOut').disabled = false;
    $('mvInfo').textContent = `장보기 ${b.trips}번${b.n ? `, 영수증 사진 ${b.n}장` : ''} (${size(b.file.size)})${b.lost ? `. 사진 ${b.lost}장은 찾지 못해 빠져요` : ''}`;
  } catch (e) { console.warn(e); if (mine === boxing) $('mvInfo').textContent = '파일을 만들지 못했어요. 닫았다가 다시 열어 주세요.'; }
}
$('mvOut').onclick = async () => {
  if (!box) return;
  const { file } = box;
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; } catch (e) { if (e && e.name === 'AbortError') return; console.warn(e); }
  }
  const a = document.createElement('a'), url = URL.createObjectURL(file);
  a.href = url; a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 60000);
};

// ---------- 가져오기 ----------
// 파일은 밖에서 들어온다. 아는 칸만, 맞는 모양일 때만 받는다
const num = (v, lo, hi) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : lo; };
const word = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
const okId = (v) => /^[\w-]{1,40}$/.test(String(v ?? ''));
const okDate = (v) => typeof v === 'string' && v.length < 40 && !Number.isNaN(Date.parse(v));
const listOf = (v) => (Array.isArray(v) ? v.filter((k) => k && typeof k === 'object') : []);
function cleanItem(o, i) {
  const it = { id: okId(o.id) ? o.id : `m${Date.now()}-${i}`, price: num(o.price, 0, 1e8), qty: num(o.qty, 1, 999), name: word(o.name, 80) };
  for (const k of ['promo', 'unit', 'conf']) if (word(o[k], 80)) it[k] = word(o[k], 80);
  for (const k of ['regular', 'cond', 'tag', 'vat']) if (o[k]) it[k] = num(o[k], 0, 1e8);
  if (okDate(o.at)) it.at = o.at;
  if (o.weight) it.weight = true;
  if (o.liquor) it.liquor = true;
  if (o.per > 1) it.per = num(o.per, 2, 999);
  if (o.pack && o.pack.buy > 0 && o.pack.get > 0) it.pack = { buy: num(o.pack.buy, 1, 999), get: num(o.pack.get, 1, 999) };
  return it;
}
function cleanTrip(o) {
  if (!okDate(o.date)) return null;
  const t = { date: o.date, budget: num(o.budget, 0, 1e8), total: 0, items: listOf(o.items).map(cleanItem) };
  if (!t.items.length) return null;
  t.total = sum(t.items);
  if (o.checked) t.checked = true;
  if (typeof o.photo === 'string' && okId(o.photo)) {
    t.photo = o.photo;
    const more = Array.isArray(o.more) ? o.more.filter((k) => typeof k === 'string' && okId(k)).slice(0, MOST - 1) : [];
    if (more.length) t.more = more;
  }
  if (o.shop && typeof o.shop === 'object') { const [date, time] = word(o.shop.at, 16).split('T'), shop = shopOf({ store: o.shop.name, address: o.shop.addr, date, time }); if (shop) t.shop = shop; }
  return t;
}
function fromB64(s) {
  const t = atob(s), a = new Uint8Array(t.length);
  for (let i = 0; i < t.length; i++) a[i] = t.charCodeAt(i);
  if (a[0] !== 0xff || a[1] !== 0xd8) throw new Error('not jpeg');
  return new Blob([a], { type: 'image/jpeg' });
}
// 덮어쓰지 않고 합친다. 같은 장보기(끝낸 시각이 같음)는 여기 있는 것을 지킨다
async function takeMove(j) {
  if (!j || j.app !== 'cartmeter' || !j.data || typeof j.data !== 'object') throw { say: '카트미터에서 내보낸 파일이 아니에요' };
  if (j.v !== 1) throw { say: '더 새로운 카트미터에서 만든 파일이에요. 앱을 닫았다 다시 열고 해 주세요' };
  const d = j.data, photos = j.photos && typeof j.photos === 'object' ? j.photos : {};
  const was = JSON.stringify(S), next = JSON.parse(was), have = new Map(next.history.map((t) => [Date.parse(t.date), t]));
  let trips = 0, same = 0, pics = 0, lost = 0;
  const wantPic = [];
  for (const t of listOf(d.history).map(cleanTrip).filter(Boolean)) {
    const k = Date.parse(t.date), old = have.get(k), pic = photosOf(t);
    delete t.photo; delete t.more;
    if (old) same++; else { next.history.push(t); have.set(k, t); trips++; }
    if (pic.length && !(old && old.photo)) wantPic.push([old || t, pic]);
    if (old && !old.shop && t.shop) { old.shop = t.shop; } // 지난번에 사진만 빠졌으면 다시 가져올 때 채운다
  }
  next.history.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  const over = Math.max(0, next.history.length - 100); next.history.length -= over; // 마치기와 같은 한도
  for (const [t, pic] of wantPic) {
    if (!next.history.includes(t)) continue;
    const have = [];
    for (const id of pic) try { if (!Object.hasOwn(photos, id)) throw new Error('no photo'); await shelf.put(id, fromB64(photos[id])); have.push(id); pics++; } catch (e) { console.warn(e); lost++; }
    if (have.length) [t.photo, ...t.more] = have;
    if (t.more && !t.more.length) delete t.more;
  }
  // 담던 장바구니는 여기가 비었을 때만. 그사이 «마치기»를 한 것이면 두 번 넣지 않는다
  const done = new Set(next.history.flatMap((t) => t.items.map((it) => String(it.id))));
  let cart = 0;
  if (!next.items.length) { next.items = listOf(d.items).map(cleanItem).filter((it) => !done.has(String(it.id))); cart = next.items.length; }
  let plan = 0;
  listOf(d.plan).forEach((p, i) => {
    const name = word(p.name, 200).trim();
    if (!name || next.plan.some((q) => norm(q.name) === norm(name))) return;
    const by = next.items.some((it) => String(it.id) === String(p.by)) ? p.by : null;
    if (p.done && !by && p.by) return; // 이미 사서 끝난 것
    next.plan.push({ id: okId(p.id) && !next.plan.some((q) => String(q.id) === String(p.id)) ? p.id : `m${Date.now()}-${i}`, name, done: !!p.done, by }); plan++;
  });
  if (!next.budget) next.budget = num(d.budget, 0, 1e8);
  if (JSON.stringify(S) !== was) throw { say: '가져오는 사이에 기록이 바뀌었어요. 한 번 더 해 주세요' };
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch (_) { throw { say: '저장할 자리가 없어 가져오지 못했어요. 원래 기록은 그대로예요' }; }
  Object.assign(S, next);
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  return { trips, same, pics, lost, cart, plan, over, was };
}
$('mvIn').onclick = () => $('mvFile').click();
$('mvFile').onchange = async () => {
  const f = $('mvFile').files[0]; $('mvFile').value = ''; if (!f) return;
  $('mvErr').textContent = '가져오는 중…'; $('mvIn').disabled = true;
  try {
    let j = null; try { j = JSON.parse(await f.text()); } catch (_) {}
    const r = await takeMove(j);
    ['move', 'past', 'set'].forEach((id) => { if ($(id).open) $(id).close(); });
    refresh();
    const got = [r.trips && `장보기 ${r.trips}번`, r.pics && `영수증 사진 ${r.pics}장`, r.cart && `장바구니 ${r.cart}줄`, r.plan && `살 것 ${r.plan}개`].filter(Boolean).join(', ');
    toast([got ? `${got} 가져왔어요` : '새로 가져올 것이 없어요. 이미 다 있어요', got && r.same ? `이미 있던 ${r.same}번은 그대로 뒀어요` : '', r.lost ? `사진 ${r.lost}장은 가져오지 못했어요` : '', r.over ? `100번이 넘어 오래된 ${r.over}번은 뺐어요` : ''].filter(Boolean).join('\n'),
      { label: '되돌리기', ms: 9000, undo: got ? () => { Object.assign(S, JSON.parse(r.was)); save(); refresh(); } : null });
  } catch (e) { console.warn(e); $('mvErr').textContent = e && e.say || '파일을 읽지 못했어요. 다시 골라 주세요'; }
  finally { $('mvIn').disabled = false; }
};
$('mvOpen').onclick = openMove;

// 지난번에 못 읽고 닫은 가격표를 이어서 읽는다. 여기까지 와야 필요한 파일이 다 실려 있다
hurryShots();
