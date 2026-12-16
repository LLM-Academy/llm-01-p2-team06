// 12/15 시세 알림 설정: site/js/my-items.js (내 품목 저장 · ▲▼ 규칙 · 지난 장날로 거슬러 가기 · 3분 캐시) 시험.
//   진짜 aT·서버를 부르지 않는다 (가짜 fetch). node tests/my-items-test.mjs
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (f) => fs.readFileSync(ROOT + 'site/js/' + f, 'utf8');
let n = 0;
const ok = (name) => { n++; console.log('통과', name); };

function store() { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; }
function world(answers) {
  const calls = [];
  const fetch = async (url) => {
    calls.push(url);
    const body = answers(url);
    return { status: 200, headers: { get: () => 'application/json' }, json: async () => body };
  };
  const w = { localStorage: store(), sessionStorage: store(), fetch, setTimeout, clearTimeout, AbortController, Promise, Date, JSON, Math, Array, String, Number, Object, URL };
  w.window = w;
  vm.createContext(w);
  vm.runInContext(read('live-items.js'), w);
  vm.runInContext(read('my-items.js'), w);
  return { M: w.MyItems, w, calls };
}
const day = (date, madeAt, rows, extra = {}) => ({ ok: true, date, madeAt, busy: false, markets: { ojeong: { missing: [], errors: [], items: [{ kw: 'x', rows }], ...extra } } });
const row = (avg, prevAvg, kind, pct) => ({ name: '딸기 설향', unit: '2kg 상자', avg, prevAvg, kind, pct, qty: 200, change: '' });

// 1) 저장: 이름표에 없는 키는 버리고, 5개까지, 모르는 시간은 '새벽'
{
  const { M } = world(() => ({}));
  assert.equal(M.get(), null);
  assert.ok(M.set({ items: ['0804', 'zzzz', '0614', '0601', '0602', '0803', '0901'], time: 'am7' }));
  const c = M.get();
  assert.deepEqual([...c.items], ['0804', '0614', '0601', '0602', '0803']);
  assert.equal(c.time, 'am7');
  M.set({ items: ['0804'], time: '이상한값' });
  assert.equal(M.get().time, 'dawn');
  ok('저장·읽기 (이름표 밖 키 버림, 5개까지, 시간 기본값)');
}

// 2) ▲▼: 보이는 두 값의 차이, %는 짝수 쪽 반올림, 0원 차이는 '비슷'
{
  const { M } = world(() => ({}));
  const J = (o) => JSON.parse(JSON.stringify(o));   // vm 안 객체와 비교하려고
  assert.deepEqual(J(M.move({ price: 11500, prev: 10800, kind: 'up', pct: 6.5 })), { cls: 'up', big: '▲ 700원', small: '올랐어요 · 6%' });
  assert.deepEqual(J(M.move({ price: 13800, prev: 14600, kind: 'down', pct: -5.5 })), { cls: 'down', big: '▼ 800원', small: '내렸어요 · 6%' });
  assert.equal(M.move({ price: 10000, prev: 10000.2, kind: 'up', pct: 0.1 }).cls, 'same');
  assert.equal(M.move({ price: 10000, prev: 10100, kind: 'flat', pct: -1 }).big, '━ 비슷');
  assert.equal(M.move({ price: 10000, prev: null, kind: 'none' }).big, '전날 없음');
  assert.equal(M.move({ price: null, prev: null, kind: 'none' }).big, '기록 없음');
  ok('오르내림 글 (첫 화면과 같은 규칙)');
}

// 3) 오늘 기록이 있으면 하루만 부름 + 3분 안에는 다시 안 부름
{
  const { M, calls } = world(() => day('2026-12-15', '2026-12-15 08:10:00', [row(11500, 10800, 'up', 6.5)]));
  const a = await M.latest('0804');
  assert.equal(a.date, '2026-12-15'); assert.equal(a.rows[0].price, 11500); assert.equal(a.failed, false);
  await M.latest('0804');
  assert.equal(calls.length, 1);
  assert.equal(calls[0], 'api/live?item=0804&view=ojeong');
  ok('오늘 기록 · 같은 주소 3분 캐시 (aT 한 번만)');
}

// 4) 9시 전·오늘 기록 없음 → 어제. 어제가 일요일이면 그저께(토)까지
{
  const ans = (url) => /date=2026-12-12/.test(url) ? day('2026-12-12', '2026-12-14 07:00:00', [row(9000, 9100, 'flat', -1)]) : day(/date=(\S+)/.test(url) ? url.match(/date=([\d-]+)/)[1] : '2026-12-14', '2026-12-14 07:00:00', []);
  const { M, calls } = world(ans);   // 12/14 = 월요일, 12/13 = 일요일
  const a = await M.latest('0804');
  assert.equal(a.date, '2026-12-12'); assert.equal(a.today, '2026-12-14');
  assert.equal(calls.length, 3);
  ok('9시 전 월요일: 일요일 건너 토요일 기록까지 (최대 이틀)');
}

// 5) 9시 넘어 오늘 기록 없음 → 거슬러 가지 않음 (aT 덜 부르기)
{
  const { M, calls } = world(() => day('2026-12-15', '2026-12-15 10:30:00', []));
  const a = await M.latest('0803');
  assert.equal(a.rows.length, 0); assert.equal(a.failed, false);
  assert.equal(calls.length, 1);
  ok('9시 넘어 기록 없음: 한 번만 부름');
}

// 6) aT를 못 가져온 답은 '못 가져옴'으로, 캐시에 남기지 않음
{
  const { M, calls } = world(() => ({ ok: false, why: 'aT 기록을 가져오지 못했어요: LIMIT' }));
  const a = await M.latest('0804');
  assert.equal(a.failed, true);
  await M.latest('0804');
  assert.equal(calls.length, 2);
  const b = world(() => day('2026-12-15', '2026-12-15 08:10:00', [], { missing: ['딸기 (가져오지 못함)'] }));
  assert.equal((await b.M.latest('0804')).failed, true);
  ok('못 가져온 답은 못 가져옴 표시, 다시 부를 수 있게 캐시 안 함');
}

console.log(n + '개 · 모두 통과');
