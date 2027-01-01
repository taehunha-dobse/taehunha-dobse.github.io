// 동행복권 당첨 판매점 조회에서 1등 판매점을 모아 lotto/spots.json 을 만든다
// 쓰는 법: node .github/scripts/lotto-spots.mjs [회차별 원본을 둘 폴더]
import { readFile, writeFile, mkdir } from 'node:fs/promises';
const DIR = process.argv[2] || '/tmp/lotto-rounds', OUT = new URL('../../lotto/spots.json', import.meta.url), FROM = 262; // 그 앞 회차는 판매점이 공개되어 있지 않다
const last = Math.floor((Date.now() - Date.UTC(2002, 11, 7, 11, 35)) / 604800000) + 1, wait = (ms) => new Promise((r) => setTimeout(r, ms));
await mkdir(DIR, { recursive: true });
async function round(n) {
  const f = `${DIR}/${n}.json`; try { return JSON.parse(await readFile(f)); } catch { /* 처음 받는 회차 */ }
  for (let k = 0; k < 6; k++) {
    try {
      const r = await fetch(`https://www.dhlottery.co.kr/wnprchsplcsrch/selectLtWnShp.do?srchWnShpRnk=1&srchLtEpsd=${n}&srchShpLctn=`, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(15000) });
      const l = (await r.json()).data.list.filter((s) => s.wnShpRnk === 1);
      if (l.length) await writeFile(f, JSON.stringify(l));
      await wait(250); return l;
    } catch (e) { if (k === 5) throw new Error(`${n}회: ${e.message}`); await wait(1500 * (k + 1)); }
  }
}
const shops = new Map(), gone = { 폐점: 0, 인터넷: 0, 좌표없음: 0 }, empty = []; let to = 0, games = 0;
for (let n = FROM; n <= last; n++) {
  const l = await round(n); if (!l.length) { empty.push(n); continue; }
  to = n; games += l.length;
  for (const s of l) { const o = shops.get(s.ltShpId) || { n: 0 }; shops.set(s.ltShpId, { ...s, n: o.n + (o.last !== n), last: n }); } // 한 사람이 같은 번호를 여러 장 산 회차도 한 번으로 센다
}
const list = [];
for (const s of shops.values()) {
  if (/인터넷|dhlottery|동행복권/.test(`${s.shpNm} ${s.shpAddr}`)) { gone.인터넷++; continue; }
  if (s.slrOperSttsCd !== '1' || s.l645LtNtslYn !== 'Y') { gone.폐점++; continue; }
  const lat = +s.shpLat, lng = +s.shpLot; if (!(lat > 32.5 && lat < 39 && lng > 124 && lng < 132)) { gone.좌표없음++; continue; }
  list.push([s.shpNm.trim(), s.shpAddr.replace(/\s*,\s*/g, ', ').replace(/\s+/g, ' ').trim().replace(/,$/, ''), +lat.toFixed(5), +lng.toFixed(5), s.n, s.last]);
}
list.sort((a, b) => b[4] - a[4] || b[5] - a[5]);
if (list.length < 1000) throw new Error(`판매점이 ${list.length}곳뿐이라 저장하지 않는다`);
await writeFile(OUT, `{"from":${FROM},"to":${to},"list":[\n${list.map((x) => JSON.stringify(x)).join(',\n')}\n]}\n`);
console.log({ to, games, shops: shops.size, kept: list.length, gone, empty, twoPlus: list.filter((x) => x[4] > 1).length, fivePlus: list.filter((x) => x[4] > 4).length, top: list.slice(0, 6) });
