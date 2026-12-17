// /api/settle-read (카톡·사진 정산 읽기) 를 가짜 AI(Claude) 클라이언트로 돌려 보는 시험 (실제 키·실제 요금 없음)
//   node tests/settle-read-handler-test.mjs
// 카톡 글·사진은 만든 예시다 (실제 상인 카톡 없음).
const SITE = new URL('../site', import.meta.url).pathname;
const { makeHandler, _resetCounters } = await import(SITE + '/api/settle-read.js');
const { cleanResult, userText, SYSTEM } = await import(SITE + '/api/_lib/settle-read-core.js');

let fail = 0; const ok = (c, m) => { console.log((c ? '통과 ' : '실패 ') + m); if (!c) fail++; };
const logs = []; const realLog = console.log;
console.log = (...a) => { const s = a.join(' '); if (s.startsWith('{"kind"')) logs.push(s); else realLog(...a); };
console.error = (...a) => logs.push(a.join(' '));

const IMG = Buffer.from('가짜 사진 바이트'.repeat(50)).toString('base64');
const KAKAO = '[가 식당] [오전 5:42] 사장님 설향 2키로 10박스 내일 아침에요 (만든 예시)';
const answer = (o) => ({ model: 'claude-opus-5-5', stop_reason: 'end_turn', usage: { input_tokens: 6000, output_tokens: 1500 },
  content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: JSON.stringify(o) }] });
const GOOD = { readable: true, problem: '',
  buys: [
    { photo: 0, date: '2026-12-09', item: '딸기', variety: '설향', spec: '2kg 상자', qty: 20, price: 11000, amount: 220000, sure: '확실' },
    { photo: 0, date: '2026-12-09', item: '합계', variety: '', spec: '', qty: 0, price: 0, amount: 220000, sure: '확실' },
    { photo: 1, date: '2026-12-09', item: '사과', variety: '후지', spec: '10kg 상자', qty: 10, price: 29000, amount: 290000, sure: '애매' }],
  sales: [
    { customer: '가 식당', said: '설향 2키로 10박스', variety: '설향', spec: '2kg 상자', qty: 10, price: 0, buy: 0, sure: '확실' },
    { customer: '나 과일가게', said: '후지 10키로 8개', variety: '후지', spec: '10kg 상자', qty: 8, price: 34000, buy: 2, sure: '확실' },
    { customer: '나 과일가게', said: '인사', variety: '', spec: '', qty: 0, price: 0, buy: -1, sure: '애매' }],
  notes: ['설향 단가가 카톡에 없어요'] };

let calls = [], next = () => answer(GOOD);
const fake = { messages: { create: async (p) => { calls.push({ beta: false, p }); return next(p); } },
  beta: { messages: { create: async (p) => { calls.push({ beta: true, p }); return next(p); } } } };
const handler = makeHandler(() => fake);
const call = (body, headers = {}, method = 'POST') => new Promise((done) => {
  const res = { h: {}, code: 200, setHeader(k, v) { this.h[k] = v; }, status(c) { this.code = c; return this; }, json(b) { done({ code: this.code, body: b, h: this.h }); } };
  handler({ method, body, headers: { host: 'ojeong-merchant-tools.vercel.app', ...headers }, socket: { remoteAddress: '10.0.0.2' } }, res);
});

// 1. 키·코드·출처·몸통 검사 (돈이 나가기 전에 막는지)
delete process.env.ANTHROPIC_API_KEY; delete process.env.RECEIPT_CODE; delete process.env.SETTLE_READ_MODEL;
let r = await call({ text: KAKAO });
ok(r.code === 503 && calls.length === 0, 'AI 키가 없으면 503, AI를 부르지 않음');
process.env.ANTHROPIC_API_KEY = 'test-only';
r = await call({ text: KAKAO });
ok(r.code === 503 && /닫혀/.test(r.body.why) && calls.length === 0, '시범 코드(RECEIPT_CODE)가 서버에 없으면 AI 닫힘');
process.env.RECEIPT_CODE = '오정1215';
r = await call({ text: KAKAO }, {}, 'GET');
ok(r.code === 405, 'POST가 아니면 막음');
r = await call({ text: KAKAO }, { origin: 'https://evil.example' });
ok(r.code === 403 && calls.length === 0, '다른 사이트에서 부르면 막음');
r = await call({ text: KAKAO });
ok(r.code === 401 && r.body.needCode === true, '시범 코드를 안 넣으면 401 + needCode');
const H = { 'x-receipt-code': '오정1215', origin: 'https://ojeong-merchant-tools.vercel.app' };
r = await call({}, H);
ok(r.code === 400 && calls.length === 0, '카톡 글도 사진도 없으면 400');
r = await call({ images: [{ data: IMG }, { data: IMG }, { data: IMG }, { data: IMG }] }, H);
ok(r.code === 413 && calls.length === 0, '사진 4장은 막음 (3장까지)');
r = await call({ images: [{ data: 'A'.repeat(1_500_001) }] }, H);
ok(r.code === 413 && calls.length === 0, '너무 큰 사진은 AI에 보내기 전에 막음');
r = await call({ text: '가'.repeat(6001) }, H);
ok(r.code === 413 && calls.length === 0, '너무 긴 카톡 글은 막음');

// 2. 정상: 보낸 모양과 다듬은 결과
r = await call({ images: [{ data: 'data:image/jpeg;base64,' + IMG, type: 'image/jpeg' }, { data: IMG }], text: KAKAO }, H);
const sent = calls[0];
ok(r.code === 200 && r.body.ok, '사진 2장 + 카톡 글: 200');
ok(sent.beta && sent.p.model === 'claude-opus-5-5' && sent.p.fallbacks === 'default' && sent.p.output_config.effort === 'low' && sent.p.output_config.format.type === 'json_schema',
  '기본 모델 claude-opus-5-5, 거절 시 대체 모델, effort low, 정해진 JSON 모양');
const c = sent.p.messages[0].content;
ok(c.length === 3 && c[0].type === 'image' && c[0].source.data === IMG && c[1].type === 'image' && c[2].type === 'text' && c[2].text.includes(KAKAO),
  "사진 두 장('data:' 머리 뗌) 뒤에 카톡 글이 <카톡> 안에 들어감");
const res = r.body.result;
ok(res.buys.length === 2 && res.buys.every((b) => b.variety && b.qty > 0), '합계·빈 줄은 빼고 산 것 2줄');
ok(res.sales.length === 2 && res.sales[0].price === 0 && res.sales[1].price === 34000, '판 것 2줄: 카톡에 단가 없으면 0 그대로 (지어내지 않음)');
ok(res.sales[0].buy === 0 && res.sales[1].buy === 1, '합계 줄을 뺀 뒤에도 판 것 → 산 것 번호가 맞음 (후지: 2 → 1)');
ok(!logs.some((l) => l.includes(IMG.slice(0, 40)) || l.includes('가 식당') || l.includes('설향')), '기록(Logs)에 사진·거래처·품목을 남기지 않음');
const usage = JSON.parse(logs.find((l) => l.includes('settle-read-usage')));
ok(usage.photos === 2 && usage.buys === 2 && usage.sales === 2 && Math.abs(usage.usd - 0.054) < 1e-9, `기록에는 수와 비용 어림만: $${usage.usd} (입력 6,000 × $4/M + 출력 1,500 × $20/M)`);
ok(r.h['Cache-Control'] === 'no-store', '답을 캐시에 남기지 않음');

// 3. 사진만 / 글만
calls = [];
r = await call({ text: KAKAO }, H);
ok(r.code === 200 && calls[0].p.messages[0].content.length === 1 && /산 것 사진은 없어요/.test(calls[0].p.messages[0].content[0].text), '카톡 글만: 사진 없이 글만 보냄');
ok(/사진 2장/.test(userText(2, '')) && /판 것 카톡 글은 없어요/.test(userText(2, '')), '사진만: 사진 수와 카톡 없음을 알림');

// 4. 못 읽음·거절·끊김·이상한 답
next = () => answer({ readable: false, problem: '낙찰 영수증이 아닌 것 같아요. 종이를 다시 찍어 주세요', buys: [], sales: [], notes: [] });
r = await call({ images: [{ data: IMG }] }, H);
ok(r.code === 200 && r.body.result.readable === false && /다시 찍어/.test(r.body.result.problem), '상관없는 사진: readable false + 다시 찍으라는 말');
next = () => answer({ readable: true, problem: '', buys: [], sales: [], notes: [] });
r = await call({ images: [{ data: IMG }] }, H);
ok(r.body.result.readable === false && r.body.result.problem, '읽었다면서 줄이 하나도 없으면 못 읽음으로');
next = () => ({ ...answer({}), stop_reason: 'refusal', content: [] });
r = await call({ text: KAKAO }, H);
ok(r.code === 422, 'AI가 거절하면 422와 쉬운 말');
next = () => ({ ...answer({}), stop_reason: 'max_tokens', content: [{ type: 'text', text: '{"readable":tr' }] });
r = await call({ text: KAKAO }, H);
ok(r.code === 502 && /나눠/.test(r.body.why), '답이 끊기면 502 "나눠 넣어 주세요"');
next = () => answer('그냥 글');
r = await call({ text: KAKAO }, H);
ok(r.code === 502, 'JSON 모양이 아니면 502');

// 5. 다듬기: 범위·글자
const cr = cleanResult({ readable: true, problem: '', notes: [], buys: [{ photo: 9, date: '12/9', item: '딸기', variety: '', spec: '2kg\t상자', qty: 3.333, price: -5, amount: 30000, sure: '?' }],
  sales: [{ customer: 'x'.repeat(50), said: '', variety: '딸기', spec: '', qty: 2, price: 1e12, buy: 7, sure: '확실' }] }, 1);
ok(cr.buys[0].photo === 0 && cr.buys[0].date === '' && cr.buys[0].variety === '딸기' && cr.buys[0].spec === '2kg 상자' && cr.buys[0].qty === 3.33 && cr.buys[0].price === 0 && cr.buys[0].sure === '애매',
  '산 것: 없는 사진 번호·날짜 모양·탭 글자·음수 단가를 다듬고 품종이 비면 품목으로');
ok(cr.sales[0].customer.length <= 30 && cr.sales[0].price === 50_000_000 && cr.sales[0].buy === -1, '판 것: 긴 이름 자르기, 터무니없는 단가는 상한, 없는 산 것 번호는 -1');

// 7. 12/16 손으로 쓴 판매 영수증 사진 (docs/intent/ojeong-settle-handwritten-receipt.md) — 사진 바이트·거래처는 만든 예시
const IMG2 = Buffer.from('가짜 판매 영수증'.repeat(50)).toString('base64');
const RC = { readable: true, problem: '',
  buys: [{ photo: 0, date: '2026-12-09', item: '딸기', variety: '설향', spec: '2kg 상자', qty: 20, price: 11000, amount: 220000, sure: '확실' }],
  sales: [
    { receipt: -1, date: '', customer: '가 식당', said: '설향 2키로 10박스', variety: '설향', spec: '2kg 상자', qty: 10, price: 0, amount: 0, buy: 0, sure: '확실' },
    { receipt: 0, date: '2026-12-09', customer: '라 반찬가게 귀하', said: '설향 2kg 8 14,000 112,000', variety: '설향', spec: '2kg 상자', qty: 8, price: 14000, amount: 112000, buy: 0, sure: '확실' },
    { receipt: 0, date: '12/9', customer: '라반찬', said: '대추방울 5kg 6 13,000 78,000 (010-1234-5678)', variety: '대추방울', spec: '5kg 상자', qty: 6, price: 13000, amount: 78000, buy: -1, sure: '애매' },
    { receipt: 1, date: '2026-12-09', customer: '마 청과 귀하 123-45-67890', said: '후지 10kg 5 33,000 165,000', variety: '후지', spec: '10kg 상자', qty: 5, price: 33000, amount: 165000, buy: -1, sure: '확실' },
    { receipt: 1, date: '2026-12-09', customer: '마 청과', said: '합계', variety: '', spec: '', qty: 0, price: 0, amount: 315000, buy: -1, sure: '확실' },
    { receipt: 5, date: '2026-12-09', customer: '없는 영수증', said: '조생귤', variety: '조생귤', spec: '5kg 상자', qty: 2, price: 0, amount: 20000, buy: -1, sure: '확실' }],
  notes: ['공급자 계좌 301-1234-5678-91 은 안 옮겼어요'] };
_resetCounters(); calls = []; next = () => answer(RC);
r = await call({ images: [{ data: IMG }], saleImages: [{ data: IMG2 }, { data: 'data:image/png;base64,' + IMG2, type: 'image/png' }], text: KAKAO }, H);
ok(r.code === 200 && r.body.ok, '판매 영수증 2장 + 산 것 1장 + 카톡 글: 200');
const rc = calls[0].p.messages[0].content;
ok(rc.length === 5 && rc[0].type === 'image' && rc[0].source.data === IMG && rc[1].type === 'text' && /판매 영수증/.test(rc[1].text)
  && rc[2].type === 'image' && rc[2].source.data === IMG2 && rc[3].source.media_type === 'image/png' && rc[4].type === 'text' && rc[4].text.includes(KAKAO),
  '산 것 사진 → "여기부터 판매 영수증" 글 → 판매 영수증 사진 → 카톡 글 순서로 보냄 (산 것과 구분)');
ok(/영수증 번호는 0부터 1까지/.test(rc[4].text) && /공급자 칸은 옮기지/.test(rc[4].text) && /공급자 칸/.test(calls[0].p.system), '영수증 수·한 장=거래처 하나·공급자 칸 안 옮김을 AI에게 알림');
const rs = r.body.result.sales;
ok(rs.length === 5, '판 것: 카톡 1줄 + 영수증 4줄 (합계 줄은 뺌) — 같은 설향이 겹쳐도 자동으로 빼지 않음');
ok(rs[0].receipt === -1 && rs[0].date === '' && rs[0].amount === 0, '카톡 줄은 receipt -1, 날짜·금액 없음');
ok(rs[1].receipt === 0 && rs[1].customer === '라 반찬가게' && rs[2].customer === '라 반찬가게', "영수증 한 장 = 거래처 하나: '귀하'를 떼고, 같은 영수증 줄은 같은 거래처로");
ok(rs[2].date === '' && rs[1].date === '2026-12-09' && rs[1].amount === 112000, '영수증 날짜는 YYYY-MM-DD만, 금액(공급대가)은 그대로');
ok(!/010|1234-5678/.test(rs[2].said) && rs[3].customer === '마 청과' && !/123-45/.test(JSON.stringify(r.body.result)) && !/301-1234/.test(JSON.stringify(r.body.result)),
  '전화·사업자번호·계좌처럼 보이는 숫자는 결과에서 지움 (공급자 칸이 섞여 와도)');
ok(rs[4].receipt === -1 && rs[4].amount === 0, '없는 영수증 번호는 -1 (카톡 줄로 보고 금액도 버림)');
const u2 = JSON.parse(logs.filter((l) => l.includes('settle-read-usage')).at(-1));
ok(u2.photos === 1 && u2.salePhotos === 2 && u2.sales === 5 && !logs.some((l) => l.includes('라 반찬가게') || l.includes(IMG2.slice(0, 40))), '기록에는 판매 영수증 수만 (거래처·사진은 안 남김)');
calls = [];
r = await call({ saleImages: [{ data: IMG2 }] }, H);
ok(r.code === 200 && calls[0].p.messages[0].content.length === 3 && /산 것 사진은 없어요/.test(calls[0].p.messages[0].content[2].text), '판매 영수증만 넣어도 됨 (카톡·산 것 없이)');
calls = [];
r = await call({ saleImages: [{ data: IMG2 }, { data: IMG2 }, { data: IMG2 }, { data: IMG2 }] }, H);
ok(r.code === 413 && /판매 영수증/.test(r.body.why) && calls.length === 0, '판매 영수증 4장은 막음 (3장까지)');
r = await call({ images: [{ data: IMG }], saleImages: [{ data: '!!!' }] }, H);
ok(r.code === 400 && calls.length === 0, '판매 영수증 사진이 이상하면 400');
r = await call({ images: [{ data: 'A'.repeat(1_400_000) }, { data: 'A'.repeat(1_400_000) }], saleImages: [{ data: 'A'.repeat(1_400_000) }] }, H);
ok(r.code === 413 && calls.length === 0, '산 것 + 판매 영수증을 모두 합쳐 너무 크면 막음');
ok(userText(2, KAKAO) === userText(2, KAKAO, 0) && !/판매 영수증/.test(userText(2, KAKAO)), '판매 영수증이 없으면 AI에게 보내는 글은 전과 같음 (산 것 읽기 그대로)');

// 12/17 진짜 AI 시험에서 본 것: 메모 끝말 '요요' 바로잡기, 메모에 0부터 센 번호를 쓰지 말라는 안내
const nr = cleanResult({ readable: true, problem: '', buys: [], sales: [], notes: ['15상자 맞는지 봐 주세요요', '요요 장난감은 그대로', '괜찮아요요. 다시 봐요요'] }, 0, 1);
ok(nr.notes[0] === '15상자 맞는지 봐 주세요' && nr.notes[1] === '요요 장난감은 그대로' && nr.notes[2] === '괜찮아요. 다시 봐요', "메모 끝말 '요요'만 '요'로 (말 앞의 '요요'는 그대로)");
ok(/notes에는 0부터 센 번호/.test(SYSTEM) && /거래처 이름으로/.test(SYSTEM), 'AI 안내: 메모에는 영수증을 거래처 이름으로, 번호는 1부터');

// 6. 한도
_resetCounters(); process.env.SETTLE_READ_HOURLY_PER_IP = '2'; next = () => answer(GOOD);
await call({ text: KAKAO }, H); await call({ text: KAKAO }, H);
r = await call({ text: KAKAO }, H);
ok(r.code === 429, '한 기기 한 시간 한도를 넘으면 429');
delete process.env.SETTLE_READ_HOURLY_PER_IP;

console.log = realLog;
console.log(fail ? `\n실패 ${fail}개` : '\n모두 통과');
process.exit(fail ? 1 : 0);
