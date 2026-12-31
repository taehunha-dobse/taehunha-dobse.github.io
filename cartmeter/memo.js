// 다른 앱(삼성 노트, 카톡)에서 복사한 장보기 메모를 살 것으로 옮긴다. 글은 이 휴대폰 밖으로 나가지 않는다
'use strict';
const MARK = /^\s*(?:[-*•‣·▪▫■□◦○●◯⬜☐☑✅☒✓✔√>]\uFE0F?|\[[ xXvV]?\]|\d{1,2}[.)](?!\d))\s*/;
const TICKED = /^\s*(?:[☑✅☒✓✔√]|\[[xXvV]\])/;
const TALK = /^\s*\[[^\]]+\]\s*\[(?:오전|오후|AM|PM)?\s*\d{1,2}:\d{2}[^\]]*\]\s*/i; // 카톡에서 여러 줄을 복사하면 붙는 이름과 시각
const TITLE = /장보기|장볼|장 볼|살\s?것|살\s?거$|사야\s?할|사\s?올|쇼핑|마트$|코스트코$|트레이더스$/;
const NOTITEM = /^(?:합계|총액?|예산|약)?\s*[\d,.]+\s*만?\s*원$|^\d{1,4}\s*[./\-월년]\s*\d{1,2}(?:\s*[./\-월]\s*\d{1,2})?\s*일?\s*(?:\(?[월화수목금토일](?:요일)?\)?)?$|^https?:/;
function readMemo(text) {
  const out = [], seen = new Set();
  const add = (name, why) => {
    name = name.replace(MARK, '').replace(/\s+/g, ' ').trim().slice(0, 60);
    const k = norm(name); if (!k || seen.has(k)) return;
    seen.add(k); out.push({ name, why: S.plan.some((p) => norm(p.name) === k) ? 'have' : why });
  };
  for (const raw of String(text).slice(0, 5000).split(/\r?\n/)) {
    let line = raw.replace(/[\u200B-\u200D\u2060\uFEFF\uFFFC]/g, '').replace(TALK, '');
    const why = TICKED.test(line) ? '메모에 체크됨' : '';
    line = line.replace(MARK, '').trim(); if (!line) continue;
    const h = /^([^:：\d]{1,12})[:：]\s*(.*)$/.exec(line); // «채소: 대파, 양파»
    if (h && !h[2]) { add(h[1], '제목 같아요'); continue; }
    if (h) line = core(h[2]) ? h[2] : `${h[1]} ${h[2]}`; // «우유: 2개»는 상품 하나
    if (NOTITEM.test(line)) { add(line, '상품이 아닌 듯'); continue; }
    if (!why && TITLE.test(line) && !/[,，、]/.test(line)) { add(line, '제목 같아요'); continue; }
    // 1,000원·1/2 처럼 숫자 사이에 낀 것은 나누지 않는다
    line.replace(/(\d)\/(?=\d)/g, '$1\u0001').split(/[，、;/·]|,(?!\d{3}(?!\d))/).forEach((x) => add(x.replace(/\u0001/g, '/'), why));
  }
  return out.slice(0, 100);
}
let memo = [], memoPick = {}; // 사람이 직접 켜고 끈 것은 글을 고쳐도 지킨다
const memoOn = (m) => m.why !== 'have' && (memoPick[norm(m.name)] ?? !m.why);
function drawMemo() {
  memo = readMemo($('memoText').value);
  $('memoList').innerHTML = memo.map((m, i) => `<li${memoOn(m) ? '' : ' class="off"'}><label><input type="checkbox" data-i="${i}"${memoOn(m) ? ' checked' : ''}${m.why === 'have' ? ' disabled' : ''}><span>${esc(m.name)}</span>${m.why ? `<small>${m.why === 'have' ? '이미 있어요' : m.why}</small>` : ''}</label></li>`).join('');
  drawMemoOk();
}
function drawMemoOk() {
  const n = memo.filter(memoOn).length;
  $('memoOk').disabled = !n; $('memoOk').textContent = n ? `${n}개 살 것에 넣기` : '살 것에 넣기';
}
$('memoText').oninput = drawMemo;
$('memoList').onchange = (e) => {
  const m = memo[e.target.dataset.i]; if (!m) return;
  memoPick[norm(m.name)] = e.target.checked;
  e.target.closest('li').classList.toggle('off', !e.target.checked); drawMemoOk();
};
$('memoBtn').onclick = async () => {
  let t = '';
  try { t = await navigator.clipboard.readText(); } catch (_) {} // 아이폰은 여기서 «붙여넣기» 말풍선을 띄운다. 안 되면 손으로 붙인다
  memoPick = {}; $('memoText').value = t; drawMemo(); open('memo');
  if (!t) $('memoText').focus();
};
$('memoOk').onclick = () => {
  const ids = new Set(addPlan(memo.filter(memoOn).map((m) => m.name)));
  $('memo').close();
  toast(`살 것에 ${ids.size}개 넣었어요`, { label: '되돌리기', undo() { S.plan = S.plan.filter((p) => !ids.has(p.id)); save(); renderPlan(); } });
};
