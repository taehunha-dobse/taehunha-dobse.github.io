import { Drum, hue } from './drum.js';

const SERVER = 'https://lotto-dobse.taehun-ha.workers.dev', KEY = 'lotto.v1', HOME = 'https://www.dobse.com/lotto/';
const JSQR = 'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.min.js', JSQR_SRI = 'sha384-hStSInNIZ8ljtOVrmrgf7zdHMapaLBWoSnPTtF0nzsybp4+LuhDz6sHuEVpWIX8o';
const $ = (s) => document.querySelector(s), won = (n) => n.toLocaleString('ko-KR') + '원', wait = (ms) => new Promise((r) => setTimeout(r, ms));
const UA = navigator.userAgent, IOS = /iPhone|iPad|iPod/.test(UA) || (/Mac/.test(UA) && navigator.maxTouchPoints > 1), KAKAO = /KAKAOTALK/i.test(UA);
const APP = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

/* ---------- 회차와 시각 (한국 시각) ---------- */
const WEEK = 604800000, FIRST = Date.UTC(2002, 11, 7, 11, 35);
const drawAt = (n) => FIRST + (n - 1) * WEEK, drawn = () => Math.floor((Date.now() - FIRST) / WEEK) + 1;
const kst = (t) => new Date(t + 9 * 3600000);
const day = (n) => { const d = kst(drawAt(n)), y = d.getUTCFullYear(); return (Math.abs(drawAt(n) - Date.now()) < 200 * 86400000 ? '' : `${y}년 `) + `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`; };
function left(n) {
  const ms = drawAt(n) - Date.now(), today = Math.floor((Date.now() + 9 * 3600000) / 86400000), d = Math.floor((drawAt(n) + 9 * 3600000) / 86400000) - today;
  if (ms < 3600000) return `추첨까지 ${Math.max(1, Math.ceil(ms / 60000))}분`;
  return d === 0 ? '오늘 밤 추첨' : d === 1 ? '내일 밤 추첨' : `추첨까지 ${d}일`;
}

/* ---------- 저장 ---------- */
let D = { token: null, S: null, q: [] };
try { D = { ...D, ...JSON.parse(localStorage.getItem(KEY)) }; } catch { /* 처음 */ }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(D)); } catch { /* 저장 공간이 막힌 브라우저 */ } };
const S = () => D.S || { draws: {}, seen: [], tickets: [], phones: 1 };

async function api(path, body, token = D.token) {
  let r;
  try { r = await fetch(SERVER + path, { method: body ? 'POST' : 'GET', headers: { ...(token && { Authorization: `Bearer ${token}` }), ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body), signal: AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined }); }
  catch { throw Object.assign(new Error('인터넷이 연결되지 않았어요.'), { off: true }); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || '서버가 잠시 멈췄어요.'), { status: r.status, off: r.status >= 500 || r.status === 429 });
  return j;
}
let busy = false;
async function sync() { // 밀린 것을 차례로 보내고, 최신 기록을 받는다
  if (busy || !D.token) return; busy = true;
  const mine = D.token;
  try {
    let st = null;
    while (D.q.length) {
      const o = D.q[0];
      try { st = await api(o.path, o.body); } catch (e) { if (e.off || e.status === 401) throw e; toast(e.message); st = null; }
      if (D.token !== mine) return;
      D.q.shift(); save();
    }
    const got = st || await api('/state');
    if (D.token === mine && !D.q.length) { D.S = got; save(); draw(); }
  } catch (e) {
    if (e.status === 401 && D.token === mine) { D.token = null; save(); draw(); toast('연결이 끊어졌어요. 초대 코드를 넣으면 기록이 돌아옵니다.'); }
  } finally { busy = false; }
  if (D.q.length && navigator.onLine && D.token) setTimeout(sync, 15000);
}
function act(path, body, local) { D.S = S(); local(D.S); D.q.push({ path, body }); save(); draw(); sync(); }

/* ---------- 맞춰 보기 ---------- */
const FIX = [0, 0, 0, 50000, 5000];
function check(g, d, open = null) { // open: 지금까지 나온 공
  const has = (n) => !open || open.includes(n), hit = g.filter((n) => d.nums.includes(n) && has(n)), bo = g.includes(d.bonus) && has(d.bonus), m = hit.length;
  const rank = m === 6 ? 1 : m === 5 ? (bo ? 2 : 3) : m === 4 ? 4 : m === 3 ? 5 : 0;
  return { hit, bo: bo && d.bonus, m, rank, money: rank ? (d.prizes[rank - 1] || FIX[rank - 1]) : 0 };
}
const prize = (t) => { const d = S().draws[t.no]; return d ? t.games.map((g) => check(g, d)) : []; };
const sum = (a) => a.reduce((x, y) => x + y, 0), money = (ts) => sum(ts.flatMap(prize).map((r) => r.money));
const unknown = (ts) => ts.flatMap(prize).some((r) => r.rank && !r.money);
const by = (no) => S().tickets.filter((t) => t.no === no), seen = (no) => S().seen.includes(no);
const best = (ts) => Math.min(9, ...ts.flatMap(prize).filter((r) => r.rank).map((r) => r.rank));

/* ---------- 그리기 ---------- */
const ball = (n, c = '') => `<span class="n ${c}" style="--c:${hue(n)}">${n}</span>`;
function game(g, i, d, open, fresh) {
  const r = d && check(g, d, open);
  const label = !r ? '' : r.rank && (!open || open.length === 7) ? `<span class="res win">${r.rank}등</span>` : `<span class="res">${r.m ? r.m + '개' : ''}</span>`;
  return `<div class="game"><i>${'ABCDE'[i]}</i>${g.map((n) => ball(n, r ? (r.hit.includes(n) ? 'hit' : r.bo === n && r.m >= 5 ? 'hit bo' : '') + (n === fresh ? ' pop' : '') : '')).join('')}${label}</div>`;
}
const drum = new Drum($('#balls'));
const SPOT = '<button class="bar" data-do="spots"><span>1등이 나온 가게, 어디가 가까울까요?</span><b>명당 지도</b></button>';
let V = { view: 'home', more: 0, big: null };

function draw() {
  if (!$('#main')) return;
  if (V.view === 'open') return drawOpen();
  document.body.dataset.view = 'home'; $('#tray').hidden = true; $('#more').hidden = !D.token;
  if (!D.token) return drawHi();
  const st = S(), last = drawn(), cur = last + 1, now = by(cur), nos = [...new Set(st.tickets.map((t) => t.no))].filter((n) => n <= last).sort((a, b) => b - a);
  const ready = nos.filter((n) => st.draws[n] && !seen(n)), stuck = nos.filter((n) => !st.draws[n]);
  $('#when').textContent = `${cur}회 · ${day(cur)} 토요일`; $('#head').textContent = left(cur);
  $('#sub').textContent = now.length ? `${sum(now.map((t) => t.games.length))}게임이 기다리고 있어요` : '이번 주 용지가 아직 없어요';
  let h = '';
  if (ready.length) h += `<button class="bar hot" data-do="open" data-no="${ready[0]}"><span>${ready[0]}회 결과가 나왔어요</span><b>열어 보기</b></button>`;
  if (stuck[0] === last && Date.now() - drawAt(last) < 86400000) h += `<p class="none">${last}회 번호가 올라오기를 기다리는 중이에요.</p>`;
  const due = st.tickets.filter((t) => seen(t.no) && !t.paid && Date.now() - drawAt(t.no) < 366 * 86400000 && prize(t).some((r) => r.rank));
  if (due.length) h += `<button class="bar" data-do="fold" data-no="${due[0].no}"><span>아직 안 받은 당첨금</span><b>${unknown(due) ? '집계 중' : won(money(due))}</b></button>`;
  if (!st.push && canPush() && !localStorage.getItem('lotto.nopush')) h += '<button class="bar" data-do="push"><span>결과가 나오면 알려 드릴까요?</span><b>알림 켜기</b></button>';
  else if (st.phones < 2 && st.tickets.length) h += '<button class="bar" data-do="invite"><span>함께 볼 사람이 있나요?</span><b>초대하기</b></button>';
  h += SPOT;
  for (const n of [...new Set(st.tickets.map((t) => t.no))].filter((n) => n >= cur).sort((a, b) => a - b)) h += `<h2>${n === cur ? '이번 주 우리 번호' : `${n}회 우리 번호`}</h2>` + by(n).map((t) => ticket(t)).join('');
  if (!now.length) h += '<h2>이번 주 우리 번호</h2><p class="none">용지에 있는 QR을 찍으면 번호가 여기에 들어와요.</p>';
  if (nos.length) {
    h += '<h2>지난 기록</h2>' + nos.slice(0, 12 + V.more).map(past).join('');
    if (nos.length > 12 + V.more) h += '<button class="link" data-do="older">더 보기</button>';
    const old = st.tickets.filter((t) => seen(t.no));
    if (old.length) h += `<p class="sum">지금까지 열어 본 ${old.length}장, <b>${won(1000 * sum(old.map((t) => t.games.length)))}</b>어치 사서 <b>${won(money(old))}</b> 당첨됐어요.</p>`;
  }
  put($('#main'), h);
  put($('#dock'), '<button class="big" data-do="key">번호 입력</button><button class="big go" data-do="scan">용지 찍기</button>');
}
const put = (el, h) => { if (el.dataset.h !== h) { el.innerHTML = h; el.dataset.h = h; } };
function ticket(t, d) {
  const w = d && prize(t).filter((r) => r.rank), m = w && sum(w.map((r) => r.money));
  const top = w?.length ? Math.min(...w.map((r) => r.rank)) : 0;
  return `<div class="ticket">${t.games.map((g, i) => game(g, i, d)).join('')}${top ? `<p class="none">${m ? won(m) + (top < 4 && m > 2000000 ? ' (세금 떼기 전)' : '') : '당첨금 집계 중'}. ${top >= 4 ? '로또 판매점에서 바꿀 수 있어요.' : top === 1 ? '농협은행 본점에서 받아요.' : '농협은행에서 받아요.'} 1년 안에 받으세요.</p>` : ''}
  <div class="tools">${top ? `<button class="do" data-do="paid" data-id="${t.id}">${t.paid ? '받았어요 ✓' : '당첨금 받았어요'}</button>` : ''}<button data-do="del" data-id="${t.id}">지우기</button></div></div>`;
}
function past(n) {
  const d = S().draws[n], ts = by(n), b = d && best(ts);
  if (!d || !seen(n)) return `<button class="past" data-do="${d ? 'open' : 'late'}" data-no="${n}"><span><b>${n}회</b><small>${day(n)}</small></span><em class="${d ? 'new' : ''}">${d ? '열어 보기' : '기다리는 중'}</em></button>`;
  const on = V.big === n;
  return `<button class="past" data-do="fold" data-no="${n}" aria-expanded="${on}"><span><b>${n}회</b><small>${day(n)}</small></span><em class="${b < 9 ? 'win' : ''}">${b < 9 ? `${b}등 ${unknown(ts) ? '' : won(money(ts))}` : '다음 기회에'}</em></button>`
    + (on ? `<div class="won">${d.nums.map((x) => ball(x)).join('')}<span>+</span>${ball(d.bonus)}</div>` + ts.map((t) => ticket(t, d)).join('') : '');
}

/* ---------- 하나씩 열어 보기 ---------- */
function open(no) {
  const d = S().draws[no]; if (!d) return toast('아직 번호가 올라오지 않았어요.');
  let s = no * 7919; const o = [...d.nums]; // 두 폰에서 같은 차례로 나온다
  for (let i = 5; i > 0; i--) { s = (s * 1103515245 + 12345) % 2147483648; const j = Math.floor(s / 65536) % (i + 1); [o[i], o[j]] = [o[j], o[i]]; }
  V = { ...V, view: 'open', no, d, order: [...o, d.bonus], i: 0, open: [], fresh: 0, end: false };
  scrollTo(0, 0); $('#tray').innerHTML = '<li></li>'.repeat(6) + '<li class="plus">+</li><li></li>'; $('#main').dataset.h = '';
  drum.reset(); drum.roof = 112; draw(); drum.size(true); drum.stir(true);
}
function next(all) {
  if (V.view !== 'open' || V.end || V.i >= 7) return;
  const v = V, n = v.order[v.i++], at = n === v.d.bonus ? 7 : v.d.nums.indexOf(n), li = $('#tray').children[at];
  const land = () => {
    if (V !== v) return;
    li.textContent = n; li.style.setProperty('--c', hue(n)); li.className = 'in';
    v.open.push(n); v.fresh = n; if (v.open.length === 7) finish(); else draw();
    if (navigator.vibrate) navigator.vibrate(by(v.no).some((t) => t.games.some((g) => g.includes(n))) ? [30, 40, 30] : 15);
  };
  if (all) { drum.balls[n - 1].out = true; land(); return next(true); }
  const a = li.getBoundingClientRect(), b = $('#balls').getBoundingClientRect();
  drum.take(n, a.left + a.width / 2 - b.left, a.top + a.height / 2 - b.top, a.width / 2, land); drawOpen();
}
function finish() {
  V.end = true; drum.stir(false); const no = V.no;
  if (best(by(no)) < 9) drum.jump();
  if (!seen(no)) act('/seen', { no }, (s) => s.seen.push(no)); else draw();
}
function drawOpen() {
  document.body.dataset.view = 'open'; $('#tray').hidden = false; $('#more').hidden = true;
  const { no, d, i, open: o, end } = V, ts = by(no), b = end && best(ts), rs = ts.flatMap(prize);
  $('#when').textContent = `${no}회 · ${day(no)}`;
  $('#head').textContent = !end ? (i === 0 ? '눌러서 첫 공을 꺼내세요' : i < 6 ? `${i}개 나왔어요. 다음 공은?` : i === 6 ? '이제 보너스 공이에요' : '보너스!') : b < 9 ? `${b}등! ${unknown(ts) ? '당첨금 집계 중' : won(money(ts))}` : `이번엔 최고 ${Math.max(0, ...rs.map((r) => r.m))}개 맞았어요`;
  $('#sub').textContent = '';
  put($('#main'), ts.map((t) => `<div class="ticket">${t.games.map((g, k) => game(g, k, d, o, V.fresh)).join('')}</div>`).join(''));
  const more = end && Object.keys(S().draws).map(Number).filter((n) => by(n).length && !seen(n)).sort((x, y) => y - x)[0];
  put($('#dock'), end ? `${more ? `<button class="big" data-do="open" data-no="${more}">${more}회 열기</button>` : ''}<button class="big go" data-do="home">기록으로</button>` : '<button class="big" data-do="all">바로 보기</button><button class="big go" data-do="next">공 꺼내기</button>');
}
function home() { V = { view: 'home', more: V.more, big: V.no || null }; drum.roof = 0; drum.reset(); scrollTo(0, 0); draw(); drum.size(true); }

/* ---------- 처음 화면 ---------- */
const hashCode = () => window.inviteCode; // index.html 이 주소에서 떼어 둔 초대 코드
const dropCode = () => { window.inviteCode = null; try { sessionStorage.removeItem('lotto.code'); } catch { /* 막힌 브라우저 */ } };
const nice = (c) => c.slice(0, 4) + ' ' + c.slice(4);
function drawHi() {
  const code = hashCode(), web = IOS && !APP && !V.here;
  $('#when').textContent = ''; $('#head').textContent = '토요일 밤'; $('#sub').textContent = '로또 용지를 찍어 두고, 함께 열어 봐요';
  let h;
  if (KAKAO) h = `<p>카카오톡 안에서는 홈 화면에 추가할 수 없어요. ${IOS ? 'Safari' : '브라우저'}에서 열어 주세요.</p><button class="big go" data-do="outside">${IOS ? 'Safari' : '브라우저'}로 열기</button>`;
  else if (web) h = `${code ? `<p>초대 코드예요. 추가한 앱을 열고 넣어 주세요.</p><p class="code">${nice(code)}</p>` : '<p>먼저 <b>홈 화면에 추가</b>해 주세요. 그래야 알림이 오고 기록이 안전해요.</p>'}
    <ol class="steps"><li>공유 버튼을 누르세요. 안 보이면 ··· 안에 있어요.</li><li><b>홈 화면에 추가</b>를 고르세요.</li><li>새로 생긴 노란 공 아이콘으로 여세요.</li></ol><button class="link" data-do="here">추가하지 않고 여기서 쓰기</button>`;
  else if (code) h = `<p>초대를 받으셨어요. 코드 <b>${nice(code)}</b></p><button class="big go" data-do="join-hash">함께 보기 시작</button><button class="link" data-do="start">초대 없이 새로 시작</button>`;
  else h = '<p>이름도 가입도 없어요. 번호와 회차만 저장합니다.</p><button class="big go" data-do="start">새로 시작하기</button><button class="big" data-do="join">초대 코드가 있어요</button><button class="link" data-do="spots">가까운 명당 지도만 보기</button>';
  put($('#main'), `<div class="hi">${h}</div>`); put($('#dock'), '');
}
async function begin(path, body) {
  const old = D.token && { token: D.token, tickets: S().tickets };
  const r = await api(path, body, null);
  D = { token: r.token, S: r.state, q: [] };
  if (old) { // 쓰던 기록은 새 묶음으로 옮긴다
    for (const t of old.tickets) if (!D.S.tickets.some((x) => x.id === t.id)) { D.q.push({ path: '/ticket', body: { id: t.id, no: t.no, games: t.games } }); D.S.tickets.push(t); if (t.paid) D.q.push({ path: '/paid', body: { id: t.id, on: true } }); }
    D.old = old.token;
  }
  save(); dropCode();
  $('#box').close(); draw(); await sync(); dropOld();
}
async function dropOld() { if (D.old && !D.q.length) try { await api('/leave', {}, D.old); delete D.old; save(); } catch (e) { if (e.status === 401) { delete D.old; save(); } } }

/* ---------- 창 ---------- */
function box(h) { $('#boxIn').innerHTML = h; if (!$('#box').open) $('#box').showModal(); }
function askCode() {
  box(`<h2>초대 코드</h2><p>상대방 폰의 «초대하기»에 나온 숫자 여덟 자리예요.${S().tickets.length ? ' 지금 기록도 함께 옮겨집니다.' : ''}</p><input class="text" id="code" inputmode="numeric" autocomplete="off" maxlength="9" placeholder="0000 0000" aria-label="초대 코드"><button class="big go" data-do="join-go">함께 보기 시작</button><button class="link" data-do="close">닫기</button>`);
  $('#code').focus();
}
async function invite() {
  const r = await api('/invite', {}); V.code = r.code;
  box(`<h2>초대하기</h2><p>이 코드를 넣은 폰과 기록을 같이 봐요. 하루 동안 쓸 수 있어요.</p><p class="code">${nice(r.code)}</p><button class="big go" data-do="share">링크 보내기</button><button class="link" data-do="close">닫기</button>`);
}
function menu() {
  const st = S();
  box(`<h2>토요일 밤</h2><p>연결된 화면 ${st.phones}개${D.q.length ? ` · 아직 못 보낸 것 ${D.q.length}개` : ''}</p><button class="bar" data-do="invite"><span>함께 볼 사람 초대하기</span></button><button class="bar" data-do="join"><span>초대 코드 넣기</span></button>
  <button class="bar" data-do="${st.push ? 'push-off' : 'push'}"><span>알림</span><b>${st.push ? '켜짐' : '꺼짐'}</b></button>${st.push ? '<p>토요일 낮에 용지가 없을 때, 토요일 밤에 결과가 나왔을 때, 일요일 아침에 아직 안 열어 보셨을 때 알려요.</p>' : ''}
  <p>당첨번호는 동행복권 공식 사이트에서 가져옵니다. 당첨금을 받기 전에는 용지로 한 번 더 확인하세요.</p><button class="link" data-do="leave">이 폰의 연결 끊기</button><button class="link" data-do="close">닫기</button>`);
}
function ask(msg, yes, fn) { V.yes = fn; box(`<h2>${msg}</h2><button class="big go" data-do="yes">${yes}</button><button class="big" data-do="close">그만두기</button>`); }
let tt; function toast(m) { const t = $('#toast'), top = [...document.querySelectorAll('dialog[open]')].pop() || document.body; top.append(t); t.textContent = m; t.hidden = false; clearTimeout(tt); tt = setTimeout(() => { t.hidden = true; document.body.append(t); }, 3600); }

/* ---------- 알림 ---------- */
const canPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && Notification.permission !== 'denied';
async function pushOn() {
  if (!('PushManager' in window) || !('Notification' in window)) return toast(IOS && !APP ? '홈 화면에 추가한 앱에서 켤 수 있어요.' : '이 브라우저는 알림을 받을 수 없어요.');
  if (await Notification.requestPermission() !== 'granted') { localStorage.setItem('lotto.nopush', 1); draw(); return toast('알림이 막혀 있어요. 폰의 설정 › 알림 › 토요일 밤에서 켤 수 있어요.'); }
  const reg = await navigator.serviceWorker.ready, { key } = await api('/push');
  const k = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: k });
  D.S = await api('/push', { sub: sub.toJSON(), hello: true }); save(); localStorage.removeItem('lotto.nopush'); $('#box').close(); draw(); toast('알림을 켰어요.');
}
async function pushOff() { D.S = await api('/push', {}); save(); const s = await (await navigator.serviceWorker.ready).pushManager.getSubscription(); if (s) await s.unsubscribe(); localStorage.setItem('lotto.nopush', 1); $('#box').close(); draw(); }

/* ---------- 용지 QR ---------- */
export function parse(text) { // …?v=1257m010203040506q…  회차 네 자리, 게임마다 글자 하나 + 번호 열두 자리
  const v = (String(text).match(/[?&]v=(\d{4}(?:[a-z]\d{12})+)\d*/i) || [])[1]; if (!v) return null;
  const games = [...v.matchAll(/[a-z](\d{12})/gi)].map((m) => m[1].match(/../g).map(Number)).filter((g) => new Set(g).size === 6 && g.every((n) => n > 0 && n < 46)).slice(0, 5);
  return games.length ? { no: +v.slice(0, 4), games: games.map((g) => g.sort((a, b) => a - b)), raw: String(text).match(/[?&]v=([^&#]+)/)[1] } : null;
}
async function idOf(raw) { return 'q' + [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw.toLowerCase())))].slice(0, 15).map((x) => x.toString(16).padStart(2, '0')).join(''); }
let cam = null;
const loadJsQR = () => window.jsQR ? Promise.resolve() : new Promise((ok, no) => { const s = document.createElement('script'); s.src = JSQR; s.integrity = JSQR_SRI; s.crossOrigin = 'anonymous'; s.onload = ok; s.onerror = () => { s.remove(); no(Object.assign(new Error('QR 읽기를 불러오지 못했어요. 인터넷을 확인해 주세요.'), { mine: 1 })); }; document.head.append(s); });
async function scan() {
  const me = cam = { n: 0, last: '' }, msg = (m) => { $('#scanMsg').textContent = m; };
  $('#scanGot').innerHTML = ''; $('#scanGot').hidden = true; $('#scanEnd').textContent = '닫기'; $('#scanEnd').classList.remove('go'); msg('카메라 켜는 중…'); $('#scan').showModal();
  try {
    const [st] = await Promise.all([navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } } }).then((s) => { me.st = s; if (cam !== me) s.getTracks().forEach((t) => t.stop()); return s; }), loadJsQR()]);
    if (cam !== me) return;
    const v = $('#video'); v.srcObject = st; await v.play().catch(() => {});
  } catch (e) { if (cam === me) msg(e.mine ? e.message : '카메라를 쓸 수 없어요. 설정에서 카메라를 허용하거나, 번호로 입력해 주세요.'); return; }
  msg('용지 오른쪽 위 QR을 네모에 맞춰 주세요');
  const v = $('#video'), c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true }); let k = 0;
  while (cam === me) {
    await wait(90); if (!v.videoWidth || document.hidden) continue;
    const full = Math.min(v.videoWidth, v.videoHeight), side = Math.round(full * [.62, .85, .42][k++ % 3]), out = Math.min(640, side); // 크기를 바꿔 가며 가운데를 본다
    c.width = c.height = out; x.drawImage(v, (v.videoWidth - side) / 2, Math.max(0, Math.min(v.videoHeight - side, v.videoHeight * .4 - side / 2)), side, side, 0, 0, out, out);
    let r = null; try { r = window.jsQR(x.getImageData(0, 0, out, out).data, out, out, { inversionAttempts: 'dontInvert' }); } catch { /* 다음 장면에서 다시 */ }
    if (!r || !r.data || r.data === me.last || cam !== me) continue;
    me.last = r.data; const t = parse(r.data);
    if (!t) { msg('로또 6/45 용지의 QR이 아니에요'); continue; }
    if (t.no > drawn() + 6 || t.no < 1) { msg('회차를 알 수 없는 용지예요'); continue; }
    const id = await idOf(t.raw), dup = S().tickets.some((q) => q.id === id);
    $('#frame').classList.add('ok'); setTimeout(() => $('#frame').classList.remove('ok'), 900); if (navigator.vibrate) navigator.vibrate(40);
    $('#scanGot').hidden = false; $('#scanGot').innerHTML = `<div class="ticket">${t.games.map((g, i) => game(g, i)).join('')}</div>`;
    if (dup) { msg(`${t.no}회, 이미 저장한 용지예요`); continue; }
    add({ id, no: t.no, games: t.games }); me.n++;
    msg(`${t.no}회 ${t.games.length}게임 저장했어요. 더 있으면 다음 용지를 비추세요`); $('#scanEnd').textContent = '다 찍었어요'; $('#scanEnd').classList.add('go');
  }
}
function scanEnd() { const c = cam; cam = null; c?.st?.getTracks().forEach((t) => t.stop()); $('#video').srcObject = null; if ($('#scan').open) $('#scan').close(); }
function add(t) { act('/ticket', t, (s) => { if (!s.tickets.some((x) => x.id === t.id)) s.tickets.push({ ...t, paid: false, at: Date.now() }); }); }

/* ---------- 번호 입력 ---------- */
let P;
function pick() { P = { no: drawn() + 1, rows: [[]], at: 0 }; drawPick(); $('#pick').showModal(); $('#pick').scrollTop = 0; }
function drawPick() {
  const cur = P.rows[P.at], good = P.rows.filter((r) => r.length === 6);
  $('#pickNo').textContent = `${P.no}회`; $('#pickSave').disabled = !good.length || P.rows.some((r) => r.length > 0 && r.length < 6);
  $('#pickRows').innerHTML = P.rows.map((r, i) => `<li class="game ${i === P.at ? 'now' : ''}" data-do="row" data-i="${i}"><i>${'ABCDE'[i]}</i>${Array.from({ length: 6 }, (_, k) => r[k] ? ball(r[k], 'hit') : '<span class="n"></span>').join('')}${r.length ? `<button class="del" data-do="row-del" data-i="${i}">지움</button>` : ''}</li>`).join('');
  $('#grid').innerHTML = Array.from({ length: 45 }, (_, i) => i + 1).map((n) => `<button data-do="num" data-n="${n}" style="--c:${hue(n)}" class="${cur.includes(n) ? 'on' : ''}" aria-pressed="${cur.includes(n)}">${n}</button>`).join('');
}
function num(n) {
  const r = P.rows[P.at], k = r.indexOf(n);
  if (k >= 0) r.splice(k, 1); else if (r.length < 6) r.push(n); else return toast('여섯 개를 다 골랐어요.');
  if (k < 0 && r.length === 6) { r.sort((a, b) => a - b); const i = P.rows.findIndex((q) => q.length < 6); if (i >= 0) P.at = i; else if (P.rows.length < 5) { P.rows.push([]); P.at = P.rows.length - 1; } }
  drawPick();
}

/* ---------- 누르기 ---------- */
const DO = {
  scan, key: pick, 'scan-end': scanEnd, 'scan-key': () => { scanEnd(); pick(); },
  'pick-close': () => $('#pick').close(), 'pick-save': () => { add({ id: 'k' + crypto.randomUUID(), no: P.no, games: P.rows.filter((r) => r.length === 6) }); $('#pick').close(); toast(`${P.no}회 번호를 저장했어요.`); },
  'no-1': () => { P.no = Math.max(1, P.no - 1); drawPick(); }, 'no+1': () => { P.no = Math.min(drawn() + 2, P.no + 1); drawPick(); },
  num: (b) => num(+b.dataset.n), row: (b) => { P.at = +b.dataset.i; drawPick(); }, 'row-del': (b) => { P.rows.splice(+b.dataset.i, 1); if (!P.rows.some((r) => r.length < 6)) P.rows.push([]); P.at = P.rows.findIndex((r) => r.length < 6); drawPick(); },
  open: (b) => open(+b.dataset.no), next: () => next(), all: () => next(true), home, late: () => { toast('번호가 올라오면 열 수 있어요.'); sync(); },
  fold: (b) => { const n = +b.dataset.no; V.big = V.big === n && b.classList.contains('past') ? null : n; if (V.big) V.more = Math.max(V.more, new Set(S().tickets.map((t) => t.no)).size); draw(); if (b.classList.contains('bar')) $(`.past[data-no="${n}"]`)?.scrollIntoView({ block: 'center' }); },
  older: () => { V.more += 30; draw(); },
  paid: (b) => { const t = S().tickets.find((x) => x.id === b.dataset.id), on = !t.paid; act('/paid', { id: t.id, on }, (s) => { s.tickets.find((x) => x.id === t.id).paid = on; }); },
  del: (b) => ask('이 용지를 지울까요?', '지우기', () => { act('/remove', { id: b.dataset.id }, (s) => { s.tickets = s.tickets.filter((t) => t.id !== b.dataset.id); }); $('#box').close(); }),
  yes: () => V.yes(), close: () => $('#box').close(),
  start: () => begin('/start', {}), join: askCode, 'join-go': () => { const c = $('#code').value.replace(/\D/g, ''); return c.length === 8 ? begin('/join', { code: c }) : toast('숫자 여덟 자리를 넣어 주세요.'); }, 'join-hash': () => begin('/join', { code: hashCode() }),
  here: () => { V.here = true; draw(); }, outside: () => { location.href = 'kakaotalk://web/openExternal?url=' + encodeURIComponent(HOME + (hashCode() ? '#' + hashCode() : '')); },
  spots: async () => (await import('./spots.js')).openSpots(),
  invite, push: pushOn, 'push-off': pushOff,
  share: async () => { const url = `${HOME}#${V.code}`, text = `우리 로또 같이 봐요. 초대 코드 ${nice(V.code)}`; if (navigator.share) { try { await navigator.share({ text, url }); } catch { /* 그만둠 */ } } else { await navigator.clipboard.writeText(`${text}\n${url}`); toast('링크를 복사했어요.'); } },
  leave: () => ask(S().phones < 2 ? '연결을 끊으면 기록이 모두 지워집니다. 끊을까요?' : '이 폰에서 기록이 보이지 않게 됩니다. 끊을까요?', '연결 끊기', async () => { await api('/leave', {}); D = { token: null, S: null, q: [] }; save(); $('#box').close(); draw(); }),
};
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-do]'); if (!b || b.disabled) return;
  const slow = b.classList.contains('big') || b.classList.contains('bar');
  try { const p = DO[b.dataset.do](b); if (p?.then && b.dataset.do !== 'scan') { if (slow) b.disabled = true; await p; } } catch (x) { console.error(x); toast(x.status || x.off ? x.message : '잘 되지 않았어요. 다시 눌러 주세요.'); } finally { if (slow) b.disabled = false; }
});
$('#more').onclick = menu;
$('#stage').addEventListener('pointerdown', (e) => { if (e.target.closest('#more')) return; if (V.view === 'open' && !V.end) return next(); const r = $('#balls').getBoundingClientRect(); drum.poke(e.clientX - r.left, e.clientY - r.top + drum.r); });
$('#scan').addEventListener('cancel', scanEnd); $('#box').addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });
addEventListener('hashchange', () => { window.grabCode(); if (hashCode() && D.token) invited(); else draw(); });
function invited() { const c = hashCode(); dropCode(); askCode(); $('#code').value = nice(c); }

const again = () => { if (document.hidden) { if (cam) scanEnd(); return; } draw(); sync().then(dropOld); };
document.addEventListener('visibilitychange', again); addEventListener('online', again);
setInterval(() => { if (document.hidden || !D.token || V.view === 'open') return; const l = drawn(); draw(); if (by(l).length && !S().draws[l] || S().draws[l]?.done === false) sync(); }, 60000);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
navigator.storage?.persist?.().catch(() => {});
draw(); sync().then(dropOld); if (D.token && hashCode()) invited();
