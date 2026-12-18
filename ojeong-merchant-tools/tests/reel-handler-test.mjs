// /api/reel 을 가짜 AI(Claude) 클라이언트로 돌려 보는 시험 (실제 키·실제 요금 없음)
//   node tests/reel-handler-test.mjs
const SITE = new URL('../site', import.meta.url).pathname;
const { makeHandler, _resetCounters } = await import(SITE + '/api/reel.js');
const { cleanScript, SCHEMA, userText } = await import(SITE + '/api/_lib/reel-core.js');

let fail = 0; const ok = (c, m) => { console.log((c ? '통과 ' : '실패 ') + m); if (!c) fail++; };
const logs = []; const realLog = console.log;
console.log = (...a) => { const s = a.join(' '); if (s.startsWith('{"kind"')) logs.push(s); else realLog(...a); };
console.error = (...a) => logs.push(a.join(' '));

const IMG = Buffer.from('가짜 사진 바이트'.repeat(50)).toString('base64');
const answer = (o) => ({ model: 'claude-opus-5-5', stop_reason: 'end_turn', usage: { input_tokens: 6000, output_tokens: 900 },
  content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: JSON.stringify(o) }] });
const GOOD = { readable: true, problem: '', item: '대추방울토마토', item_from: '박스 글씨 "대추방울"', origin: '부여산', origin_from: '박스 옆면 글씨',
  spec: '5kg', looks: '빛깔이 고르게 붉어요', info_lines: ['상자째 가져가세요', '정말 달콤해요'],
  scenes: { hook: 1, store: 0, info: 7, end: 1 }, focus: [{ x: 0.4, y: 0.6 }, { x: 2, y: -1 }],
  caption: '오늘 들어온 대추방울토마토예요.\n예시청과 00호 010-0000-0000', hashtags: ['#대추방울토마토', '#오정시장', '최고', '#최저가'],
  checks: ['색이 사진과 같은지 봐 주세요'] };

let calls = [], next = () => answer(GOOD);
const fake = { messages: { create: async (p) => { calls.push({ beta: false, p }); return next(p); } },
  beta: { messages: { create: async (p) => { calls.push({ beta: true, p }); return next(p); } } } };
const handler = makeHandler(() => fake);
const call = (body, headers = {}, method = 'POST') => new Promise((done) => {
  const res = { h: {}, code: 200, setHeader(k, v) { this.h[k] = v; }, status(c) { this.code = c; return this; }, json(b) { done({ code: this.code, body: b, h: this.h }); } };
  handler({ method, body, headers: { host: 'ojeong-merchant-tools.vercel.app', ...headers }, socket: { remoteAddress: '10.0.0.2' } }, res);
});
const two = [{ data: IMG, type: 'image/jpeg' }, { data: 'data:image/jpeg;base64,' + IMG }];
const STORE = { name: '예시청과', room: '00호', phone: '010-0000-0000', notes: '소량 구매 가능' };

delete process.env.ANTHROPIC_API_KEY; delete process.env.RECEIPT_CODE; delete process.env.REEL_MODEL;
let r = await call({ images: two });
ok(r.code === 503 && calls.length === 0, 'AI 키가 없으면 503, AI를 부르지 않음');
process.env.ANTHROPIC_API_KEY = 'test-only';
r = await call({ images: two }, { origin: 'https://evil.example' });
ok(r.code === 403 && calls.length === 0, '다른 사이트에서 부르면 막음');
process.env.RECEIPT_CODE = '오정1215';
r = await call({ images: two });
ok(r.code === 401 && r.body.needCode === true, '영수증과 같은 시범 코드가 없으면 401 + needCode');
const H = { 'x-receipt-code': '오정1215', origin: 'https://ojeong-merchant-tools.vercel.app' };
r = await call({ images: [] }, H);
ok(r.code === 400, '사진이 없으면 400');
r = await call({ images: Array(5).fill({ data: IMG }) }, H);
ok(r.code === 400 && /4장/.test(r.body.why) && calls.length === 0, '사진 5장이면 막음 (4장까지)');
r = await call({ images: [{ data: 'A'.repeat(1_200_001) }] }, H);
ok(r.code === 413 && calls.length === 0, '너무 큰 사진은 AI에 보내기 전에 막음');

r = await call({ images: two, store: STORE, memo: '오늘 경매에서 골라 왔어요' }, H);
const sent = calls[0];
ok(r.code === 200 && r.body.ok, '정상: 200');
const s = r.body.script;
ok(sent.beta && sent.p.model === 'claude-opus-5-5' && sent.p.fallbacks === 'default' && sent.p.output_config.format.type === 'json_schema', '기본 claude-opus-5-5, 거절 시 대체 모델, JSON 모양 답');
const imgs = sent.p.messages[0].content.filter((b) => b.type === 'image');
ok(imgs.length === 2 && imgs.every((b) => b.source.data === IMG), "사진 두 장, 'data:' 머리는 떼고 보냄");
const ut = sent.p.messages[0].content.at(-1).text;
ok(ut.includes('예시청과') && ut.includes('00호') && ut.includes('오늘 경매에서 골라 왔어요'), '가게 정보와 상인 한마디를 함께 보냄');
ok(s.origin === '부여' && s.checks[0].includes('박스 옆면 글씨'), "산지 '부여산' → '부여', 어디서 읽었는지 확인표 맨 앞에");
ok(s.infoLines.length === 1 && s.infoLines[0] === '상자째 가져가세요' && s.checks.some((c) => c.includes('정말 달콤해요')), "'정말 달콤해요'(맛 약속)는 영상에서 빼고 확인표에 남김");
ok(s.scenes.info === 0 && s.scenes.hook === 1, '없는 사진 번호(7)는 0번으로');
ok(s.focus[1].x === 1 && s.focus[1].y === 0, '초점 위치는 0~1 안으로');
ok(JSON.stringify(s.hashtags) === JSON.stringify(['#대추방울토마토', '#오정시장']), "해시태그: # 없는 것·'최저가'는 뺌");
ok(!logs.some((l) => l.includes(IMG.slice(0, 40))) && !logs.some((l) => l.includes('예시청과')), '기록(Logs)에 사진·가게 이름을 남기지 않음');
const usage = JSON.parse(logs.find((l) => l.includes('reel-usage')));
ok(Math.abs(usage.usd - 0.042) < 1e-9 && usage.photos === 2, `기록에는 토큰 수·비용 어림만: $${usage.usd} (입력 6,000 × $4/M + 출력 900 × $20/M)`);

next = () => answer({ ...GOOD, readable: false, problem: '사진이 너무 어두워요' });
r = await call({ images: two }, H);
ok(r.code === 200 && r.body.script.readable === false && /어두워요/.test(r.body.script.problem), '못 알아본 사진: readable false + 쉬운 말');
next = () => ({ ...answer({}), stop_reason: 'refusal', content: [] });
r = await call({ images: two }, H);
ok(r.code === 422, 'AI가 거절하면 422');
next = () => answer('그냥 글');
r = await call({ images: two }, H);
ok(r.code === 502, 'JSON 모양이 아니면 502');

next = () => answer(GOOD); _resetCounters(); process.env.REEL_HOURLY_PER_IP = '2';
await call({ images: two }, H); await call({ images: two }, H);
r = await call({ images: two }, H);
ok(r.code === 429 && /한 시간/.test(r.body.why), '한 기기가 한 시간에 2편(시험 값)을 넘으면 429');
_resetCounters(); delete process.env.REEL_HOURLY_PER_IP;

ok(SCHEMA.required.length === Object.keys(SCHEMA.properties).length, '대본 모양: 칸을 모두 채우게 함');
ok(cleanScript({ readable: true, item: '딸기', caption: '최고의 딸기 3,000원' }, 1).caption === '', '설명 글에 가격·최고가 있으면 통째로 뺌 (화면에서 다시 씀)');
ok(!userText(1, { name: '<b>가게</b>' }, '', '2026-12-11').includes('<'), '가게 이름의 꺾쇠 글자는 지움');

realLog(fail ? `\n실패 ${fail}개` : '\n모두 통과');
process.exit(fail ? 1 : 0);
