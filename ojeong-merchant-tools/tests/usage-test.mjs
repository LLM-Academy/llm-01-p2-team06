// 12/17 이용 데이터: 보내기 전에 사람 정보가 빠지는지 시험 (진짜 시트·서버를 부르지 않음)
//   ① 휴대폰·서버 공통 거르기 site/js/usage-clean.js  ② 서버 문 site/api/usage.js  ③ 시트 스크립트 시트자동/이용기록.gs
//   node tests/usage-test.mjs
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
let n = 0;
const ok = (name) => { n++; console.log('통과', name); };
const deq = (a, b) => assert.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)));

// 휴대폰 쪽처럼 브라우저 창 하나에 usage-clean.js 를 올린다
const win = { Date, JSON, Math, Number, String, Array, Object, isFinite };
win.window = win;
vm.createContext(win);
vm.runInContext(fs.readFileSync(ROOT + 'site/js/usage-clean.js', 'utf8'), win);
const C = win.UsageClean;

// 사람 정보가 잔뜩 섞인 묶음 (나쁜 경우를 일부러 만든 가짜 값)
const PII = ['김철수', '010-1234-5678', '01012345678', '042)123-4567', '+82 10 9876 5432', '110-123-456789', '123-45-67890', '3333012345678',
  'boss@example.com', 'https://evil.example/x', 'data:image/jpeg;base64,/9j/AAAA', '가 식당', '설향 2키로 5박스 보내주세요', '귀하', '농협 352-0123-4567-89'];
const dirty = {
  anon: 'abc123def456', device: '아이폰 · 사파리 · 홈 화면 앱', ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) 김철수폰', ip: '1.2.3.4',
  name: '김철수', phone: '010-1234-5678',
  events: [
    { tab: 'use', t: '2026-12-17T01:02:03.000Z', screen: '정산', what: '#ktGo', value: '설향 2키로 5박스 보내주세요', photo: 'data:image/jpeg;base64,/9j/AAAA' },
    { tab: 'use', screen: '홍보 영상', what: '#save 010-1234-5678 boss@example.com https://evil.example/x 3333012345678' },
    { tab: 'use', screen: '해킹', what: '=HYPERLINK("https://evil.example/x")' },
    { tab: 'interest', screen: '시세', kind: '찾기', item: '딸기 설향', customer: '가 식당' },
    { tab: 'interest', screen: '알림', kind: '알림 품목 넣기', item: '사과 3333012345678' },
    { tab: 'interest', screen: '시세', kind: '몰래 넣기', item: '배' },
    { tab: 'trade', date: '2026-12-16', item: '설향', spec: '2kg 상자', buyQty: 12, buyPrice: 11500.4, sellQty: 5, sellPrice: 14000, profit: 12500,
      customer: '가 식당', customers: [{ name: '가 식당', phone: '010-1234-5678' }], said: '설향 2키로 5박스 보내주세요', receipt: '농협 352-0123-4567-89', account: '110-123-456789', biz: '123-45-67890' },
    { tab: 'trade', date: '2026-12-16', item: '조생귤 042)123-4567', spec: '5kg 상자', buyQty: 10, buyPrice: 8000, sellQty: '', sellPrice: null, profit: null },
    { tab: 'trade', date: '어제', item: '배', buyQty: 1 },
    { tab: 'trade', date: '2026-12-16', item: '배' },
    { tab: 'photo', data: 'data:image/jpeg;base64,/9j/AAAA' },
    { tab: 'kakao', text: '설향 2키로 5박스 보내주세요' },
    null, 'x'
  ]
};

// ① 거르기
const b = C.batch(dirty);
const out = JSON.stringify(b);
{
  for (const p of PII) assert.ok(!out.includes(p), '남으면 안 됨: ' + p + '\n' + out);
  assert.ok(!/\d{3,4}[-\s]?\d{4}/.test(out.replace(/"t":"[^"]+"/g, '')), '전화번호 꼴 숫자가 남음: ' + out);
  ok('사람 정보(이름·전화·계좌·사업자번호·메일·주소·사진·카톡 글·영수증 원문)가 하나도 안 남음');
}
{
  deq(Object.keys(b).sort(), ['anon', 'device', 'events', 'v']);
  assert.equal(b.anon, 'abc123def456');
  assert.equal(b.device, '아이폰 · 사파리 · 홈 화면 앱');
  const KEYS = { use: ['screen', 't', 'tab', 'what'], interest: ['item', 'kind', 'screen', 't', 'tab'],
    trade: ['buyPrice', 'buyQty', 'date', 'item', 'profit', 'sellPrice', 'sellQty', 'spec', 't', 'tab'] };
  for (const e of b.events) deq(Object.keys(e).sort(), KEYS[e.tab]);
  deq(b.events.map((e) => e.tab), ['use', 'use', 'use', 'interest', 'interest', 'trade', 'trade']);
  ok('정해 둔 칸만 남음 (모르는 칸·모르는 탭·빈 품목·날짜 없는 거래는 버림)');
}
{
  const [u1, u2, u3, i1, i2, t1, t2] = b.events;
  assert.equal(u1.what, '#ktGo'); assert.equal(u1.t, '2026-12-17T01:02:03.000Z'); assert.equal(u1.screen, '정산');
  assert.equal(u2.what, '#save');
  // 한계: 사람 이름은 글자만 보고 가릴 수 없다 → 누른 것 이름은 휴대폰 쪽(usage.js)이 단추 id·링크 주소로만 만든다 (아래 ④)
  assert.equal(C.event({ tab: 'use', what: '김철수' }).what, '김철수');
  assert.equal(u3.screen, '기타'); assert.ok(!u3.what.startsWith('='));
  assert.equal(i1.item, '딸기 설향'); assert.equal(i2.item, '사과'); assert.equal(i2.kind, '알림 품목 넣기');
  deq(t1, { tab: 'trade', t: t1.t, date: '2026-12-16', item: '설향', spec: '2kg 상자', buyQty: 12, buyPrice: 11500, sellQty: 5, sellPrice: 14000, profit: 12500 });
  assert.equal(t2.item, '조생귤'); assert.equal(t2.sellQty, null); assert.equal(t2.profit, null);
  ok('3탭 형식: 쓴 기록(화면·누른 것) · 관심 흐름(한 일·품목) · 거래 흐름(날짜·품목·규격·산/판 수량·단가·이익)');
}
{
  assert.equal(C.device('Mozilla/5.0 김철수폰'), '기타 기기 · 기타 브라우저');
  assert.equal(C.batch({ anon: '김철수', events: [] }).anon, '');
  assert.equal(C.batch({ events: new Array(200).fill({ tab: 'use', what: '#x' }) }).events.length, C.MAX_EVENTS);
  ok('휴대폰 종류는 정해 둔 말만 · 익명 번호는 무작위 글자 꼴만 · 한 번에 60줄까지');
}

// ② 서버 문 /api/usage
const { makeHandler, _reset } = await import(pathToFileURL(ROOT + 'site/api/usage.js').href);
const sent = [];
const handler = makeHandler(async (url, body) => { sent.push({ url, body: JSON.parse(body) }); return { status: 200 }; });
const call = (method, body, headers = {}) => new Promise((done) => {
  const res = { h: {}, code: 200, setHeader(k, v) { this.h[k] = v; }, status(c) { this.code = c; return this; },
    json(x) { done({ code: this.code, body: x, h: this.h }); }, end() { done({ code: this.code, h: this.h }); } };
  handler({ method, body, headers: { host: 'ojeong-merchant-tools.vercel.app', ...headers }, socket: { remoteAddress: '10.0.0.1' } }, res);
});
console.log = ((log) => (...a) => { if (!String(a[0]).startsWith('{"kind":"usage"')) log(...a); })(console.log);
{
  delete process.env.USAGE_SHEET_URL; delete process.env.USAGE_SHEET_CODE;
  let r = await call('GET');
  deq(r.body, { on: false });
  r = await call('POST', JSON.stringify(dirty));
  assert.equal(r.code, 204); assert.equal(sent.length, 0);
  ok('받는 주소(USAGE_SHEET_URL)가 비면 꺼짐: GET {on:false}, POST 는 아무 데도 안 보냄');
}
{
  process.env.USAGE_SHEET_URL = 'https://script.google.com/macros/s/FAKE/exec'; process.env.USAGE_SHEET_CODE = 'testcode123456';
  let r = await call('GET');
  deq(r.body, { on: true }); assert.match(r.h['Cache-Control'], /s-maxage=300/);
  r = await call('POST', JSON.stringify(dirty), { origin: 'https://ojeong-merchant-tools.vercel.app', 'user-agent': 'Mozilla/5.0 김철수폰', 'x-forwarded-for': '1.2.3.4' });
  assert.equal(r.code, 204); assert.equal(sent.length, 1);
  const s = JSON.stringify(sent[0].body);
  for (const p of [...PII, '1.2.3.4', 'Mozilla']) assert.ok(!s.includes(p), '시트로 넘어가면 안 됨: ' + p);
  assert.equal(sent[0].url, process.env.USAGE_SHEET_URL);
  assert.equal(sent[0].body.code, 'testcode123456');
  assert.equal(sent[0].body.events.length, 7);
  ok('서버가 한 번 더 걸러 시트 웹 앱으로 넘김 (IP·User-Agent 없음, 연결 코드는 서버 환경변수에서)');
}
{
  let r = await call('POST', JSON.stringify(dirty), { origin: 'https://evil.example' });
  assert.equal(r.code, 403);
  r = await call('POST', 'x'.repeat(60 * 1024));
  assert.equal(r.code, 413);
  r = await call('POST', '{망가진');
  assert.equal(r.code, 400);
  _reset();
  for (let i = 0; i < 40; i++) await call('POST', JSON.stringify({ events: [{ tab: 'use', what: '#a' }] }));
  r = await call('POST', JSON.stringify({ events: [{ tab: 'use', what: '#a' }] }));
  assert.equal(r.code, 429);
  _reset();
  ok('다른 사이트·너무 큰 묶음·망가진 글·1분에 40번 넘게는 받지 않음');
}

// ③ 시트 스크립트: 거르지 않은 묶음을 바로 받아도 정해 둔 칸만 씀
const gs = { module: { exports: {} } };
vm.runInNewContext(fs.readFileSync(ROOT + '시트자동/이용기록.gs', 'utf8'), gs);
const G = gs.module.exports;
{
  const now = new Date('2026-12-17T02:00:00Z');
  const rows = G.toRows(dirty, now);
  const s = JSON.stringify(rows);
  for (const p of PII) assert.ok(!s.includes(p), '시트에 남으면 안 됨: ' + p);
  deq(Object.keys(rows), ['use', 'interest', 'trade']);
  deq(G.TABS.use.head, ['시각', '화면', '누른 것', '휴대폰 종류', '익명 번호']);
  deq(G.TABS.interest.head, ['시각', '화면', '한 일', '품목', '익명 번호']);
  assert.equal(G.TABS.trade.head.length, 10);
  for (const k of ['use', 'interest', 'trade']) for (const r of rows[k]) assert.equal(r.length, G.TABS[k].head.length);
  assert.equal(rows.use[0][2], '#ktGo'); assert.equal(rows.use[0][3], '아이폰 · 사파리 · 홈 화면 앱'); assert.equal(rows.use[0][4], 'abc123def456');
  deq(rows.trade[0].slice(0, 8), ['2026-12-16', '설향', '2kg 상자', 12, 11500, 5, 14000, 12500]);
  assert.ok(!String(rows.use[2][2]).startsWith('='));   // 시트 수식으로 안 들어감
  // 휴대폰 시계가 엉뚱하면 받은 때로
  const far = G.toRows({ events: [{ tab: 'use', t: '2020-01-01T00:00:00.000Z', what: '#a' }] }, now);
  assert.equal(far.use[0][0].getTime(), now.getTime());
  ok('시트 스크립트도 한 번 더 거르고, 탭 3개 머리줄과 칸 수가 맞음');
}
{
  // doPost: 연결 코드가 맞을 때만 씀 (가짜 SpreadsheetApp)
  const sheets = {};
  const fakeSheet = (name) => ({ name, rows: [], getRange(r, c, h, w) { const sh = this; return { setValues(v) { sh.rows.push(...v); return this; }, setFontWeight() { return this; }, setBackground() { return this; }, setNumberFormat() { return this; } }; },
    setFrozenRows() {}, getLastRow() { return this.rows.length; } });
  const ctx = { module: { exports: {} },
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: (n) => sheets[n] || null, insertSheet: (n) => (sheets[n] = fakeSheet(n)) }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => 'rightcode12345' }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (t) => ({ t, setMimeType() { return this; } }) } };
  vm.runInNewContext(fs.readFileSync(ROOT + '시트자동/이용기록.gs', 'utf8'), ctx);
  let r = JSON.parse(ctx.module.exports.doPost({ postData: { contents: JSON.stringify({ code: 'wrong', ...b }) } }).t);
  assert.equal(r.ok, false); assert.equal(Object.keys(sheets).length, 0);
  r = JSON.parse(ctx.module.exports.doPost({ postData: { contents: JSON.stringify({ code: 'rightcode12345', ...b }) } }).t);
  deq(r, { ok: true, wrote: { use: 3, interest: 2, trade: 2 } });
  deq(Object.keys(sheets), ['쓴 기록', '관심 흐름', '거래 흐름']);
  assert.equal(sheets['쓴 기록'].rows.length, 1 + 3);   // 머리줄 + 3줄
  deq(sheets['거래 흐름'].rows[0], G.TABS.trade.head);
  ok('시트 웹 앱: 코드가 틀리면 안 쓰고, 맞으면 탭 3개를 만들어 줄을 쌓음');
}

// ④ 휴대폰 쪽 단추 이름: 단추 글자·aria-label(거래처 그룹 이름이 들어갈 수 있음)을 쓰지 않는다
{
  const src = fs.readFileSync(ROOT + 'site/js/usage.js', 'utf8');
  const code = src.replace(/\/\/.*$/gm, '').replace(/day\.value/g, '');   // 정산 날짜 칸(YYYY-MM-DD)만 읽음
  assert.ok(!/textContent|innerText|innerHTML|aria-label|\.value\b/.test(code), 'usage.js 가 화면 글자나 칸 값을 읽음');
  assert.ok(!/getItem\('ojeong-reel|ojeong\.settleLog|ojeong-sheet-link|ojeong-card/.test(src), 'usage.js 가 거래처 그룹·장부·가게 정보 저장소를 읽음');
  ok('usage.js 는 화면 글자·칸 값·aria-label·거래처 그룹 저장소를 읽지 않음 (단추 id·링크 주소·품목 이름표만)');
}

console.log(`\n이용 데이터 시험 ${n}개 모두 통과`);
