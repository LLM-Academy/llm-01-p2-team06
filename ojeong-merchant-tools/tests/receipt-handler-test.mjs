// /api/receipt 를 가짜 AI(Claude) 클라이언트로 돌려 보는 시험 (실제 키·실제 요금 없음)
//   node tests/receipt-handler-test.mjs
const SITE = new URL('../site', import.meta.url).pathname;
const { makeHandler, _resetCounters } = await import(SITE + '/api/receipt.js');
const { cleanResult, costUSD, SCHEMA, CATEGORIES } = await import(SITE + '/api/_lib/receipt-core.js');

let fail = 0; const ok = (c, m) => { console.log((c ? '통과 ' : '실패 ') + m); if (!c) fail++; };
const logs = []; const realLog = console.log;
console.log = (...a) => { const s = a.join(' '); if (s.startsWith('{"kind"')) logs.push(s); else realLog(...a); };
console.error = (...a) => logs.push(a.join(' '));

const IMG = Buffer.from('가짜 사진 바이트'.repeat(50)).toString('base64');
const answer = (o) => ({ model: 'claude-opus-5-5', stop_reason: 'end_turn', usage: { input_tokens: 4200, output_tokens: 600 },
  content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: JSON.stringify(o) }] });
const GOOD = { readable: true, problem: '', doc: '거래명세서', vendor: '예시 포장 상사', date: '2026-12-11', total: 132000,
  lines: [{ category: '포장재', amount: 110000, reason: "명세서에 '박스 100매'가 적혀 있어요", sure: '확실' },
    { category: '운송비', amount: 22000, reason: "명세서에 '배송비'가 적혀 있어요", sure: '확실' }] };

let calls = [], next = () => answer(GOOD);
const fake = { messages: { create: async (p) => { calls.push({ beta: false, p }); return next(p); } },
  beta: { messages: { create: async (p) => { calls.push({ beta: true, p }); return next(p); } } } };
const handler = makeHandler(() => fake);
const call = (body, headers = {}, method = 'POST') => new Promise((done) => {
  const res = { h: {}, code: 200, setHeader(k, v) { this.h[k] = v; }, status(c) { this.code = c; return this; }, json(b) { done({ code: this.code, body: b, h: this.h }); } };
  handler({ method, body, headers: { host: 'ojeong-merchant-tools.vercel.app', ...headers }, socket: { remoteAddress: '10.0.0.1' } }, res);
});

// 1. 키·코드·출처·몸통 검사
delete process.env.ANTHROPIC_API_KEY; delete process.env.RECEIPT_CODE; delete process.env.RECEIPT_MODEL;
let r = await call({ image: IMG });
ok(r.code === 503 && /AI 키가 아직 없어요/.test(r.body.why) && calls.length === 0, 'AI 키가 없으면 503, AI를 부르지 않음');
process.env.ANTHROPIC_API_KEY = 'test-only';
r = await call({ image: IMG }, {}, 'GET');
ok(r.code === 405, 'POST가 아니면 막음');
r = await call({ image: IMG }, { origin: 'https://evil.example' });
ok(r.code === 403 && calls.length === 0, '다른 사이트에서 부르면 막음 (돈이 안 나감)');
process.env.RECEIPT_CODE = '오정1215';
r = await call({ image: IMG }, { origin: 'https://ojeong-merchant-tools.vercel.app' });
ok(r.code === 401 && r.body.needCode === true, '시범 코드가 없으면 401 + needCode');
r = await call({ image: IMG }, { 'x-receipt-code': '틀림' });
ok(r.code === 401 && calls.length === 0, '시범 코드가 틀리면 막음');
const H = { 'x-receipt-code': '오정1215', origin: 'https://ojeong-merchant-tools.vercel.app' };
r = await call({}, H);
ok(r.code === 400, '사진이 없으면 400');
r = await call({ image: 'A'.repeat(3_000_001) }, H);
ok(r.code === 413 && calls.length === 0, '너무 큰 사진은 AI에 보내기 전에 막음 (413)');

// 2. 정상: 보낸 모양과 돌려준 결과
r = await call({ image: 'data:image/jpeg;base64,' + IMG, type: 'image/jpeg' }, H);
const sent = calls[0];
ok(r.code === 200 && r.body.ok && r.body.result.lines.length === 2, '정상 사진: 200, 두 줄로 나눔');
ok(r.body.result.lines[0].category === '포장재' && r.body.result.lines[0].reason.includes("'박스 100매'"), "근거 한 줄이 그대로 옴: 포장재 — 명세서에 '박스 100매'가 적혀 있어요");
ok(sent.beta && sent.p.model === 'claude-opus-5-5' && sent.p.fallbacks === 'default' && sent.p.betas.includes('server-side-fallback-2026-07-01'), '기본 모델 claude-opus-5-5, 거절 시 대체 모델(fallbacks default)');
ok(sent.p.max_tokens === 4000 && sent.p.output_config.effort === 'low' && sent.p.output_config.format.type === 'json_schema', '한 장 최대 4,000토큰, effort low, 정해진 JSON 모양으로만 답');
const img = sent.p.messages[0].content[0];
ok(img.type === 'image' && img.source.data === IMG && img.source.media_type === 'image/jpeg', "'data:...base64,' 머리를 떼고 사진만 보냄");
ok(!logs.some((l) => l.includes(IMG.slice(0, 40))) && !logs.some((l) => l.includes('예시 포장 상사')), '기록(Logs)에 사진·거래처를 남기지 않음');
const usage = JSON.parse(logs.find((l) => l.includes('receipt-usage')));
ok(usage.input === 4200 && usage.output === 600 && Math.abs(usage.usd - 0.0288) < 1e-9, `기록에는 토큰 수와 비용 어림만: $${usage.usd} (입력 4,200 × $4/M + 출력 600 × $20/M)`);
ok(r.h['Cache-Control'] === 'no-store', '답을 캐시에 남기지 않음');

// 3. 다른 모델: Haiku 는 대체 모델 없이 일반 호출
process.env.RECEIPT_MODEL = 'claude-haiku-5-5'; calls = [];
r = await call({ image: IMG }, H);
ok(r.code === 200 && calls[0].beta === false && calls[0].p.model === 'claude-haiku-5-5' && !('fallbacks' in calls[0].p), 'RECEIPT_MODEL=claude-haiku-5-5 면 일반 호출');
delete process.env.RECEIPT_MODEL;

// 4. AI가 못 읽음·거절·끊김·이상한 답·에러
next = () => answer({ readable: false, problem: '글자가 흐려요. 밝은 데서 다시 찍어 주세요', doc: '기타 종이', vendor: '', date: '', total: 0, lines: [] });
r = await call({ image: IMG }, H);
ok(r.code === 200 && r.body.result.readable === false && /흐려요/.test(r.body.result.problem), '흐린 사진: readable false + 다시 찍으라는 말');
next = () => ({ ...answer({}), stop_reason: 'refusal', content: [] });
r = await call({ image: IMG }, H);
ok(r.code === 422, 'AI가 거절하면 422와 쉬운 말');
next = () => ({ ...answer({}), stop_reason: 'max_tokens', content: [{ type: 'text', text: '{"readable":tr' }] });
r = await call({ image: IMG }, H);
ok(r.code === 502 && /끊겼어요/.test(r.body.why), '답이 끊기면 502 "다시 해 주세요"');
next = () => answer('그냥 글');
r = await call({ image: IMG }, H);
ok(r.code === 502, 'JSON 모양이 아니면 502');
next = () => { const e = new Error('billing'); e.status = 402; throw e; };
r = await call({ image: IMG }, H);
ok(r.code === 503 && /사용 한도/.test(r.body.why), '결제·한도 문제(402)면 "이번 달 AI 사용 한도" 안내');
next = () => { throw new Error('boom'); };
r = await call({ image: IMG }, H);
ok(r.code === 502 && r.body.ok === false, '알 수 없는 오류는 502, 화면이 멈추지 않음');

// 5. 어림 한도: 한 IP 한 시간, 하루 전체
next = () => answer(GOOD); _resetCounters(); process.env.RECEIPT_HOURLY_PER_IP = '3';
for (let i = 0; i < 3; i++) await call({ image: IMG }, H);
r = await call({ image: IMG }, H);
ok(r.code === 429 && /한 시간/.test(r.body.why), '한 기기가 한 시간에 3장(시험 값)을 넘으면 429');
_resetCounters(); process.env.RECEIPT_HOURLY_PER_IP = '100'; process.env.RECEIPT_DAILY_LIMIT = '2';
await call({ image: IMG }, H); await call({ image: IMG }, H);
r = await call({ image: IMG }, H);
ok(r.code === 429 && /오늘/.test(r.body.why), '하루 2장(시험 값)을 넘으면 429');
_resetCounters(); delete process.env.RECEIPT_DAILY_LIMIT; delete process.env.RECEIPT_HOURLY_PER_IP;

// 6. 받은 답 다듬기
const c = cleanResult({ readable: true, problem: '', doc: '영수증', vendor: '  예시 식당  ', date: '12/11', total: 20000,
  lines: [{ category: '식대', amount: 15000.4, reason: "영수증에 '김치찌개'가 적혀 있어요", sure: '확실' }, { category: '운송비', amount: -5, reason: '', sure: '확실' }] });
ok(c.lines[0].category === '기타' && c.lines[0].sure === '애매', '없는 칸 이름(식대)은 기타 + 애매로');
ok(c.lines[0].amount === 15000 && c.lines[1].amount === 0 && c.lines[1].sure === '애매' && c.lines[1].reason.length > 0, '금액은 0 이상 정수, 0원 줄은 애매, 빈 근거는 안내 글로');
ok(c.vendor === '예시 식당' && c.date === '', '거래처 공백 정리, 날짜 모양이 다르면 비움');
ok(c.notes.some((n) => n.includes('합계(20,000원)')), '종이 합계와 나눈 합이 다르면 짚어 줌');
ok(cleanResult({ readable: true, problem: '', doc: '영수증', vendor: '', date: '', total: 0, lines: [] }).readable === false, '읽었다면서 줄이 없으면 못 읽은 것으로');
ok(JSON.stringify(SCHEMA.properties.lines.items.properties.category.enum) === JSON.stringify(CATEGORIES) && CATEGORIES.length === 6, '칸은 여섯 개: ' + CATEGORIES.join('·'));
ok(Math.abs(costUSD('claude-haiku-5-5', { input_tokens: 4200, output_tokens: 600 }) - 0.00072) < 1e-12, 'Haiku 5.5 같은 사진 어림 $0.00072');

realLog(fail ? `\n실패 ${fail}개` : '\n모두 통과');
process.exit(fail ? 1 : 0);
