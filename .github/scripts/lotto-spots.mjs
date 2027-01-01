// 동행복권 당첨 판매점 조회에서 아직 없는 회차의 1등 판매점만 받아 더하고 lotto/spots.json 을 새로 쓴다
// 매주 .github/workflows/lotto-spots.yml 이 돌린다. 이미 최신이면 조회하지 않는다
import { readFile, writeFile } from 'node:fs/promises';
const BOOK = new URL('../data/lotto-shops.json', import.meta.url), OUT = new URL('../../lotto/spots.json', import.meta.url);
const last = Math.floor((Date.now() - Date.UTC(2002, 11, 7, 11, 35)) / 604800000) + 1, wait = (ms) => new Promise((r) => setTimeout(r, ms));
const book = JSON.parse(await readFile(BOOK)); // shops: 번호 → [상호, 주소, 위도, 경도, 1등 회차 수, 최근 회차, 영업 중 1]

async function round(n) {
  for (let k = 0; ; k++) {
    try { // 해외에서 부르면 연결이 자주 끊겨 몇 번 다시 해 본다
      const r = await fetch(`https://www.dhlottery.co.kr/wnprchsplcsrch/selectLtWnShp.do?srchWnShpRnk=1&srchLtEpsd=${n}&srchShpLctn=`, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(20000) });
      const l = (await r.json()).data.list;
      if (l.some((s) => s.draw !== n || !s.ltShpId || !s.shpNm)) throw new Error('자료 모양이 바뀌었다');
      return l.filter((s) => s.wnShpRnk === 1);
    } catch (e) { if (k === 5) throw new Error(`${n}회: ${e.message}`); await wait(5000 * (k + 1)); }
  }
}
const rounds = {}; let to = book.to;
for (let n = book.to + 1; n <= last; n++) { rounds[n] = await round(n); if (rounds[n].length) to = n; } // 마지막이 비었으면 아직 공개 전이다. 중간이 비었으면 1등이 없던 회차다
if (to === book.to) { console.log(book.to === last ? `이미 ${last}회까지 있다` : `${last}회는 아직 공개되지 않았다`); process.exit(book.to < last && process.env.MUST ? 1 : 0); }
for (let n = book.to + 1; n <= to; n++) for (const s of rounds[n]) {
  const o = book.shops[s.ltShpId] || [, , , , 0, 0], web = /인터넷|dhlottery|동행복권/.test(`${s.shpNm} ${s.shpAddr}`);
  const addr = (s.shpAddr || '').replace(/\s*,\s*/g, ', ').replace(/\s+/g, ' ').trim().replace(/,$/, ''), lat = +(+s.shpLat).toFixed(5), lng = +(+s.shpLot).toFixed(5);
  const ok = !web && s.slrOperSttsCd === '1' && s.l645LtNtslYn === 'Y' && lat > 32.5 && lat < 39 && lng > 124 && lng < 132;
  book.shops[s.ltShpId] = [s.shpNm.trim(), addr, lat, lng, o[4] + (o[5] !== n), n, +ok]; // 한 회에 여러 장이 나와도 한 번
}
book.to = to;
const ids = Object.keys(book.shops).sort(), list = ids.map((k) => book.shops[k]).filter((s) => s[6]).map((s) => s.slice(0, 6)).sort((a, b) => b[4] - a[4] || b[5] - a[5] || (a[0] + a[1] < b[0] + b[1] ? -1 : 1));
if (list.length < 3000) throw new Error(`판매점이 ${list.length}곳뿐이라 저장하지 않는다`);
const rows = (a) => a.map((x) => JSON.stringify(x)).join(',\n');
await writeFile(OUT, `{"from":${book.from},"to":${to},"list":[\n${rows(list)}\n]}\n`);
await writeFile(BOOK, `{"from":${book.from},"to":${to},"shops":{\n${ids.map((k) => `${JSON.stringify(k)}:${JSON.stringify(book.shops[k])}`).join(',\n')}\n}}\n`);
console.log(`${to}회까지 더했다. 영업 중 ${list.length}곳`);
