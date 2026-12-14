// /api/settle-ai 를 가짜 AI(Claude) 클라이언트로 돌려 보는 시험 (실제 키·실제 요금 없음)
//   node tests/settle-ai-handler-test.mjs
import fs from 'node:fs';
import vm from 'node:vm';
const SITE = new URL('../site', import.meta.url).pathname;
const { makeHandler, _resetCounters } = await import(SITE + '/api/settle-ai.js');
const { cleanFacts, cleanAnswer, allowedNumbers, keepTrueSentences, SCHEMA, KINDS } = await import(SITE + '/api/_lib/settle-ai-core.js');

let fail = 0; const ok = (c, m) => { console.log((c ? '통과 ' : '실패 ') + m); if (!c) fail++; };
const logs = []; const realLog = console.log;
console.log = (...a) => { const s = a.join(' '); if (s.startsWith('{"kind"')) logs.push(s); else realLog(...a); };
console.error = (...a) => logs.push(a.join(' '));

// 화면과 같은 계산으로 '그날 숫자'를 만든다 (예시 숫자. 조생귤은 원가보다 싸게 판 줄, 판 것에 글자 다른 줄 하나)
const ctx = {}; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(new URL('../site/settle-core.js', import.meta.url), 'utf8'), ctx);
const S = ctx.Settle;
const buy = S.readTable(`품종\t규격\t수량\t단가\t금액
대추방울\t5kg 상자\t40\t10,500\t420,000
설향\t0.5kg 상자\t120\t4,800\t576,000
조생귤\t5kg 상자\t60\t8,200\t492,000
후지\t10kg 상자\t30\t29,000\t870,000`, 'buy');
const sale = S.readTable(`거래처\t품종\t규격\t수량\t단가\t금액
거래처 가 (식당)\t대추방울\t5kg 상자\t15\t13,000\t195,000
거래처 나 (과일 가게)\t설향\t0.5kg 상자\t130\t6,000\t780,000
거래처 다 (식당)\t조생귤\t5kg 상자\t40\t7,000\t280,000
거래처 가 (식당)\t부사\t10kg 상자\t10\t34,000\t340,000`, 'sale');
const r = S.settle(buy.rows, sale.rows, 50000);
const facts = JSON.parse(JSON.stringify(S.aiFacts(r, { day: '2026-12-09', buy, sale })));
ok(facts.groups.length === 4 && facts.customers.length === 3 && facts.groups[2].margin < 0, `그날 숫자 만들기: 품종 4 · 거래처 3, 조생귤 판매 − 원가 ${S.fmt(facts.groups[2].margin)}원`);
ok(facts.checks.some((x) => x.what === '글자 다름' && x.text.includes('부사')) && facts.checks.some((x) => x.what === '수량 안 맞음' && x.text.includes('설향')), '확인할 줄: 글자 다른 부사, 산 것보다 많이 판 설향');
const ga = facts.customers.find((c) => c.name.startsWith('거래처 가'));
ok(ga.unmatchedAmt === 340000 && ga.matchedAmt === 195000 && ga.cost === 157500 && ga.margin === 37500, `거래처 원가: 거래처 가 판 ${S.fmt(ga.soldAmt)}원 중 맞춘 ${S.fmt(ga.matchedAmt)}원, 원가 ${S.fmt(ga.cost)}원, 남은 돈 ${S.fmt(ga.margin)}원`);

const answer = (o, extra = {}) => ({ model: 'claude-opus-5-5', stop_reason: 'end_turn', usage: { input_tokens: 2500, output_tokens: 700 },
  content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: typeof o === 'string' ? o : JSON.stringify(o) }], ...extra });
const GOOD = { summary: '오늘은 순이익이 났지만 조생귤에서 손해를 봤어요. 조생귤 단가부터 봐 주세요.',
  points: [
    { ref: 'P3', kind: '손해', say: '평균 낙찰 단가보다 싸게 넘겼어요. 단가를 잘못 적었는지 봐 주세요.' },
    { ref: 'X1', kind: '확인할 줄', say: '부사와 후지가 같은 물건이면 골라 주세요.' },
    { ref: 'C3', kind: '남는 게 적음', say: '이 거래처는 오늘 남은 게 없어요.' },
  ] };
let calls = [], next = () => answer(GOOD);
const fake = { messages: { create: async (p) => { calls.push({ beta: false, p }); return next(p); } },
  beta: { messages: { create: async (p) => { calls.push({ beta: true, p }); return next(p); } } } };
const handler = makeHandler(() => fake);
const call = (body, headers = {}, method = 'POST') => new Promise((done) => {
  const res = { h: {}, code: 200, setHeader(k, v) { this.h[k] = v; }, status(c) { this.code = c; return this; }, json(b) { done({ code: this.code, body: b, h: this.h }); } };
  handler({ method, body, headers: { host: 'ojeong-merchant-tools.vercel.app', ...headers }, socket: { remoteAddress: '10.0.0.2' } }, res);
});

// 1. 키·코드·출처·몸통 검사
delete process.env.ANTHROPIC_API_KEY; delete process.env.RECEIPT_CODE; delete process.env.SETTLE_AI_MODEL;
let res = await call({ facts });
ok(res.code === 503 && calls.length === 0, 'AI 키가 없으면 503, AI를 부르지 않음');
process.env.ANTHROPIC_API_KEY = 'test-only';
ok((await call({ facts }, {}, 'GET')).code === 405, 'POST가 아니면 막음');
res = await call({ facts }, { origin: 'https://evil.example' });
ok(res.code === 403 && calls.length === 0, '다른 사이트에서 부르면 막음 (돈이 안 나감)');
process.env.RECEIPT_CODE = '오정1215';
res = await call({ facts });
ok(res.code === 401 && res.body.needCode === true, '시범 코드가 없으면 401 + needCode (영수증과 같은 코드)');
const H = { 'x-receipt-code': '오정1215', origin: 'https://ojeong-merchant-tools.vercel.app' };
ok((await call({}, H)).code === 400 && (await call({ facts: { sum: {}, groups: [] } }, H)).code === 400, '정산 결과가 없으면 400');
res = await call({ facts: { ...facts, junk: 'x'.repeat(200_001) } }, H);
ok(res.code === 413 && calls.length === 0, '너무 긴 몸통은 AI에 보내기 전에 막음 (413)');

// 2. 정상
res = await call({ facts }, H);
const sent = calls[0];
ok(res.code === 200 && res.body.ok && res.body.note.points.length === 3, '정상: 200, 짚을 곳 3개');
ok(sent.beta && sent.p.model === 'claude-opus-5-5' && sent.p.fallbacks === 'default' && sent.p.output_config.effort === 'low' && sent.p.output_config.format.type === 'json_schema',
  '기본 모델 claude-opus-5-5, effort low, 정해진 JSON 모양, 거절 시 대체 모델');
const userMsg = sent.p.messages[0].content;
ok(typeof userMsg === 'string' && userMsg.includes('"P3"') && userMsg.includes('조생귤 5kg 상자'), 'AI에는 그날 숫자(줄 이름 P·C·X 포함)만 보냄');
ok(res.body.note.points[0].ref === 'P3' && res.body.note.points[0].kind === '손해', '손해 본 품종(P3 조생귤)을 짚음');
ok(!logs.some((l) => l.includes('조생귤') || l.includes('거래처 가')), '기록(Logs)에 품종·거래처 이름을 남기지 않음');
const usage = JSON.parse(logs.find((l) => l.includes('settle-ai-usage')));
ok(usage.input === 2500 && usage.output === 700 && Math.abs(usage.usd - 0.024) < 1e-9 && usage.dropped === 0, `기록에는 토큰 수·비용 어림·걸러 낸 문장 수만: $${usage.usd}`);
ok(res.h['Cache-Control'] === 'no-store', '답을 캐시에 남기지 않음');

// 3. 지어낸 숫자 걸러 내기
next = () => answer({ summary: `오늘 순이익은 ${S.fmt(facts.sum.profit)}원이에요. 지난주보다 30% 늘었어요.`,
  points: [
    { ref: 'P3', kind: '손해', say: `판매 − 원가가 ${S.fmt(facts.groups[2].margin)}원이에요. 단가를 봐 주세요.` },
    { ref: 'P1', kind: '남는 게 적음', say: '한 상자에 1,234원쯤 남았어요. 값을 올려 볼 만해요.' },
    { ref: 'C1', kind: '남는 게 적음', say: '약 4만 원 남았어요.' },
    { ref: 'P9', kind: '손해', say: '없는 줄' },
    { ref: 'P3', kind: '손해', say: '같은 줄 두 번' },
    { ref: 'X2', kind: '아무거나', say: '없는 종류' },
  ] });
res = await call({ facts }, H);
const n = res.body.note;
ok(n.summary.includes(S.fmt(facts.sum.profit)) && !n.summary.includes('30%'), `자료에 있는 숫자 문장은 두고, 없는 숫자(30%) 문장은 뺌: "${n.summary}"`);
ok(n.points.length === 3 && n.points[0].say.includes(S.fmt(Math.abs(facts.groups[2].margin))), '자료의 값을 그대로 옮긴 문장은 남김');
ok(n.points[1].say === '값을 올려 볼 만해요.' && n.points[2].say === '', `계산해서 만든 숫자(1,234원)·'4만 원' 문장은 뺌`);
ok(!n.points.some((p) => p.ref === 'P9') && n.points.filter((p) => p.ref === 'P3').length === 1, '없는 줄(P9)·같은 줄 두 번·없는 종류는 버림');
ok(res.body.dropped === 6, `걸러 낸 것 수: ${res.body.dropped}`);
next = () => answer({ summary: '', points: Array.from({ length: 9 }, (_, i) => ({ ref: 'X1', kind: '확인할 줄', say: '' })).map((p, i) => ({ ...p, ref: i < 4 ? 'P' + (i + 1) : 'C' + (i - 3) })) });
res = await call({ facts }, H);
ok(res.body.note.points.length === 6, '짚을 곳은 많아야 6개');

// 4. 거절·끊김·이상한 답·에러
next = () => ({ ...answer({}), stop_reason: 'refusal', content: [] });
ok((await call({ facts }, H)).code === 422, 'AI가 거절하면 422와 쉬운 말');
next = () => ({ ...answer({}), stop_reason: 'max_tokens', content: [{ type: 'text', text: '{"summary":"' }] });
res = await call({ facts }, H);
ok(res.code === 502 && /끊겼어요/.test(res.body.why), '답이 끊기면 502');
next = () => answer('그냥 글');
ok((await call({ facts }, H)).code === 502, 'JSON 모양이 아니면 502');
next = () => { const e = new Error('billing'); e.status = 402; throw e; };
res = await call({ facts }, H);
ok(res.code === 503 && /사용 한도/.test(res.body.why), '결제·한도 문제(402)면 "이번 달 AI 사용 한도" 안내');
process.env.SETTLE_AI_MODEL = 'claude-haiku-5-5'; calls = []; next = () => answer(GOOD);
res = await call({ facts }, H);
ok(res.code === 200 && calls[0].beta === false && !('fallbacks' in calls[0].p), 'SETTLE_AI_MODEL=claude-haiku-5-5 면 일반 호출');
delete process.env.SETTLE_AI_MODEL;

// 5. 어림 한도
_resetCounters(); process.env.SETTLE_AI_HOURLY_PER_IP = '2';
await call({ facts }, H); await call({ facts }, H);
res = await call({ facts }, H);
ok(res.code === 429 && /한 시간/.test(res.body.why), '한 기기가 한 시간에 2번(시험 값)을 넘으면 429');
_resetCounters(); process.env.SETTLE_AI_HOURLY_PER_IP = '100'; process.env.SETTLE_AI_DAILY_LIMIT = '1';
await call({ facts }, H);
res = await call({ facts }, H);
ok(res.code === 429 && /오늘/.test(res.body.why), '하루 1번(시험 값)을 넘으면 429');
_resetCounters(); delete process.env.SETTLE_AI_DAILY_LIMIT; delete process.env.SETTLE_AI_HOURLY_PER_IP;

// 6. 다듬기
const cf = cleanFacts({ sum: { profit: 'x' }, groups: [{ name: '설향\u0000 이름이 아주 긴 품종'.repeat(5), margin: 1e20 }], customers: 'nope', checks: [{ what: '글자 다름', text: 1 }] });
ok(cf.groups[0].id === 'P1' && cf.groups[0].name.length <= 40 && cf.groups[0].margin === 1e12 && cf.sum.profit === 0 && cf.customers.length === 0 && cf.checks[0].text === '1',
  '받은 숫자 다듬기: 줄 이름 다시 붙임, 이름 40자, 숫자 범위, 모양 다른 값은 0·빈 배열');
const allowed = allowedNumbers(facts);
ok(keepTrueSentences('0.5kg 상자는 괜찮아요. 9,999,999원이에요.', allowed).text === '0.5kg 상자는 괜찮아요.', '이름 속 숫자(0.5kg)는 괜찮고 없는 금액은 뺌');
ok(JSON.stringify(SCHEMA.properties.points.items.properties.kind.enum) === JSON.stringify(KINDS), '종류는 넷: ' + KINDS.join('·'));
ok(cleanAnswer({ summary: 'a', points: [{ ref: 'p3', kind: '손해', say: '' }] }, cleanFacts(facts)).points[0].ref === 'P3', '줄 이름 소문자도 받아 줌');

realLog(fail ? `\n실패 ${fail}개` : '\n모두 통과');
process.exit(fail ? 1 : 0);
