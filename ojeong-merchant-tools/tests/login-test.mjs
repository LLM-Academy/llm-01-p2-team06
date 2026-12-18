// 카카오 로그인 시험 (12/17, docs/intent/ojeong-login.md) — 진짜 카카오·진짜 AI 없이
//   node tests/login-test.mjs
const SITE = new URL('../site', import.meta.url).pathname;
process.env.KAKAO_REST_KEY = 'rest-test';
process.env.KAKAO_CLIENT_SECRET = 'secret-test';
delete process.env.LOGIN_SECRET;
const A = await import(SITE + '/api/_lib/auth.js');
const login = (await import(SITE + '/api/login.js')).default;
const { _resetTries } = await import(SITE + '/api/login.js');
const { makeHandler: makeCallback } = await import(SITE + '/api/auth-callback.js');
const settleAi = await import(SITE + '/api/settle-ai.js');

let fail = 0; const ok = (c, m) => { console.log((c ? '통과 ' : '실패 ') + m); if (!c) fail++; };
const quiet = console.error; console.error = () => {};
const realLog = console.log; console.log = (...a) => { if (!String(a[0]).startsWith('{"kind"')) realLog(...a); };

// 가짜 요청·응답
const call = (handler, { url = '/', method = 'GET', headers = {}, body } = {}) => new Promise((done) => {
  const res = { h: {}, code: 200,
    setHeader(k, v) { this.h[k.toLowerCase()] = v; }, status(c) { this.code = c; return this; },
    json(b) { done({ code: this.code, body: b, h: this.h }); }, send(b) { done({ code: this.code, body: b, h: this.h }); },
    writeHead(c, hs) { this.code = c; Object.entries(hs || {}).forEach(([k, v]) => this.setHeader(k, v)); return this; },
    end() { done({ code: this.code, h: this.h }); } };
  handler({ url, method, body, headers: { host: 'ojeong-merchant-tools.vercel.app', ...headers }, socket: { remoteAddress: '10.0.0.9' } }, res);
});
const cookieOf = (setCookie, name) => { const list = [].concat(setCookie || []); const m = list.map((s) => new RegExp('^' + name + '=([^;]*)').exec(s)).find(Boolean); return m ? m[1] : null; };

// 1. 로그인 표
const tok = A.makeToken({ id: 1234567, nick: '오정청과' });
ok(JSON.stringify(A.readToken(tok)) === '{"id":"1234567","nick":"오정청과","c":false}', '로그인 표: 만들고 읽기');
const [p, s] = tok.split('.');
const forged = Buffer.from(JSON.stringify({ id: '999', nick: 'x', exp: Date.now() + 1e9 })).toString('base64url') + '.' + s;
ok(A.readToken(forged) === null, '로그인 표: 안을 바꾸면 거절 (서명 안 맞음)');
ok(A.readToken(p + '.' + s.slice(0, -2) + 'AA') === null, '로그인 표: 서명을 바꾸면 거절');
ok(A.readToken(tok, Date.now() + 31 * 864e5) === null, '로그인 표: 30일 지나면 거절');
process.env.LOGIN_SECRET = 'other';
ok(A.readToken(tok) === null, '로그인 표: 서명 열쇠가 바뀌면 거절');
delete process.env.LOGIN_SECRET;
ok(A.safeBack('/settle.html') === '/settle.html' && A.safeBack('/reel') === '/reel', '돌아갈 곳: 사이트 안 화면은 그대로');
ok(['//evil.com', 'https://evil.com', '/\\evil.com', '/a/../b', '/x?y=1', ''].every((v) => A.safeBack(v) === '/'), '돌아갈 곳: 밖으로 나가는 주소는 첫 화면으로 바꿈');

// 2. 로그인 시작
let r = await call(login, { url: '/api/login?back=/reel.html' });
const loc = new URL(r.h.location);
ok(r.code === 302 && loc.host === 'kauth.kakao.com' && loc.searchParams.get('scope') === 'profile_nickname'
  && loc.searchParams.get('redirect_uri') === 'https://ojeong-merchant-tools.vercel.app/api/auth-callback', '시작: 카카오로 보냄, 닉네임 동의만, 돌아올 곳 /api/auth-callback');
const st = cookieOf(r.h['set-cookie'], A.STATE_COOKIE);
ok(st && st.split('.')[0] === loc.searchParams.get('state') && /HttpOnly; Secure/.test(r.h['set-cookie']), '시작: 확인용 표(state) 쿠키, HttpOnly·Secure');

// 3. 돌아오기
let seen = null, logged = [];
const cb = makeCallback({ tokenFromCode: async (code, uri) => { seen = { code, uri }; return { access_token: 'at' }; },
  kakaoMe: async () => ({ id: '4242', nick: '청과 사장' }), logLogin: async (req, user, how) => { logged.push({ nick: user.nick, how }); } });
const state = st.split('.')[0];
r = await call(cb, { url: `/api/auth-callback?code=c1&state=${state}`, headers: { cookie: `${A.STATE_COOKIE}=${st}` } });
const lg = cookieOf(r.h['set-cookie'], A.LOGIN_COOKIE);
ok(r.code === 302 && r.h.location === '/reel.html?login=ok' && seen.uri === 'https://ojeong-merchant-tools.vercel.app/api/auth-callback', '돌아오기: 원래 화면(/reel.html)으로, 같은 돌아올 주소로 토큰 받음');
ok(lg && A.readToken(lg).id === '4242' && /Path=\/api; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax/.test([].concat(r.h['set-cookie']).join('|')), '돌아오기: 30일 로그인 표 쿠키 (/api 에만, HttpOnly)');
ok(logged.length === 1 && logged[0].nick === '청과 사장' && logged[0].how === '카카오', '돌아오기: 로그인 성공 때 운영자 시트 로그인 탭에 한 번 (12/18)');
r = await call(cb, { url: `/api/auth-callback?code=c1&state=bad`, headers: { cookie: `${A.STATE_COOKIE}=${st}` } });
ok(r.code === 400 && !cookieOf(r.h['set-cookie'], A.LOGIN_COOKIE), '돌아오기: 확인용 표가 다르면 로그인 안 함');
r = await call(cb, { url: `/api/auth-callback?code=c1&state=${state}` });
ok(r.code === 400, '돌아오기: 확인용 표 쿠키가 없으면 로그인 안 함');
r = await call(cb, { url: `/api/auth-callback?error=access_denied&state=${state}`, headers: { cookie: `${A.STATE_COOKIE}=${st}` } });
ok(r.code === 302 && r.h.location === '/?login=no&back=%2Freel.html', '돌아오기: 동의 취소면 첫 화면 시작 화면으로 (안내 한 줄, 원래 화면 기억)');
const bad = makeCallback({ tokenFromCode: async () => { throw new Error('카카오 401 KOE010'); }, kakaoMe: async () => ({}) });
r = await call(bad, { url: `/api/auth-callback?code=c1&state=${state}`, headers: { cookie: `${A.STATE_COOKIE}=${st}` } });
ok(r.code === 502 && /코드로 열기/.test(r.body), '돌아오기: 카카오가 실패하면 안내 화면 (코드로 열기 안내)');
ok(logged.length === 1, '돌아오기: 실패·취소·확인용 표가 다르면 로그인 탭에 안 남김');
const slow = makeCallback({ tokenFromCode: async () => ({ access_token: 'at' }), kakaoMe: async () => ({ id: '1', nick: 'a' }), logLogin: async () => 'fail' });
r = await call(slow, { url: `/api/auth-callback?code=c1&state=${state}`, headers: { cookie: `${A.STATE_COOKIE}=${st}` } });
ok(r.code === 302 && cookieOf(r.h['set-cookie'], A.LOGIN_COOKIE), '돌아오기: 시트 기록이 실패해도 로그인은 그대로');

// 4. 로그인했는지 · 로그아웃
r = await call(login, { url: '/api/login?me=1', headers: { cookie: `${A.LOGIN_COOKIE}=${lg}` } });
ok(r.body.login === true && r.body.nick === '청과 사장' && r.body.code === false, '상태: 로그인했으면 닉네임 (카카오면 code false)');
r = await call(login, { url: '/api/login?me=1' });
ok(r.body.login === false, '상태: 쿠키 없으면 로그인 안 함');
r = await call(login, { url: '/api/login?out=1', method: 'POST', headers: { origin: 'https://evil.example' } });
ok(r.code === 403, '로그아웃: 다른 사이트에서는 막음');
r = await call(login, { url: '/api/login?out=1', method: 'POST' });
ok(r.code === 200 && /Max-Age=0/.test(r.h['set-cookie']), '로그아웃: 로그인 표 지움');

// 4-1. 시범 코드로 들어가기 (발표장 비상용)
process.env.RECEIPT_CODE = 'code1217';
r = await call(login, { url: '/api/login?code=1', method: 'POST', body: { code: 'nope' } });
ok(r.code === 401 && !r.h['set-cookie'], '코드로 들어가기: 틀리면 401, 로그인 표 없음');
r = await call(login, { url: '/api/login?code=1', method: 'POST', body: { code: ' code1217 ' } });
const codeTok = cookieOf(r.h['set-cookie'], A.LOGIN_COOKIE);
ok(r.code === 200 && codeTok && A.readToken(codeTok).c === true && A.readToken(codeTok).nick === '시범 코드', '코드로 들어가기: 맞으면 로그인 표 (시범 코드 표시)');
r = await call(login, { url: '/api/login?me=1', headers: { cookie: `${A.LOGIN_COOKIE}=${codeTok}` } });
ok(r.body.login === true && r.body.code === true, '상태: 시범 코드로 들어왔으면 code true (맨 위 표에 \'시범 코드\')');
r = await call(login, { url: '/api/login?code=1', method: 'POST', body: { code: 'code1217' }, headers: { origin: 'https://evil.example' } });
ok(r.code === 403, '코드로 들어가기: 다른 사이트에서는 막음');
_resetTries();
for (let i = 0; i < 8; i++) await call(login, { url: '/api/login?code=1', method: 'POST', body: { code: 'x' + i } });
r = await call(login, { url: '/api/login?code=1', method: 'POST', body: { code: 'code1217' } });
ok(r.code === 429, '코드로 들어가기: 10분에 8번 넘게 넣으면 잠시 막음 (맞히기 막기)');
_resetTries();

// 5. AI 문 (정산 AI 설명으로 대표 시험, 나머지 셋도 같은 줄)
process.env.ANTHROPIC_API_KEY = 'test-only'; process.env.RECEIPT_CODE = 'code1217'; process.env.SETTLE_AI_HOURLY_PER_IP = '2';
let calls = 0;
const fake = { beta: { messages: { create: async () => { calls++; return { model: 'claude-opus-5-5', stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 },
  content: [{ type: 'text', text: JSON.stringify({ summary: '오늘은 순이익이 났어요.', points: [] }) }] }; } } } };
const ai = settleAi.makeHandler(() => fake);
// 화면과 같은 계산으로 '그날 숫자'를 만든다 (예시 숫자)
const fs = await import('node:fs'); const vm = await import('node:vm');
const ctx = {}; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(new URL('../site/settle-core.js', import.meta.url), 'utf8'), ctx);
const S = ctx.Settle;
const buy = S.readTable('품종\t규격\t수량\t단가\t금액\n설향\t0.5kg 상자\t10\t4,800\t48,000', 'buy');
const sale = S.readTable('거래처\t품종\t규격\t수량\t단가\t금액\n거래처 가\t설향\t0.5kg 상자\t10\t6,000\t60,000', 'sale');
const facts = JSON.parse(JSON.stringify(S.aiFacts(S.settle(buy.rows, sale.rows, 0), { day: '2026-12-17', buy, sale })));
const post = (headers) => call(ai, { method: 'POST', body: { facts }, headers });
r = await post({});
ok(r.code === 401 && r.body.needLogin && r.body.why === '카카오로 로그인해 주세요' && calls === 0, 'AI: 로그인도 코드도 없으면 401 "카카오로 로그인해 주세요"');
r = await post({ 'x-receipt-code': 'wrong' });
ok(r.code === 401 && /코드가 맞지 않아요/.test(r.body.why), 'AI: 코드가 틀리면 "시범 코드가 맞지 않아요"');
r = await post({ cookie: `${A.LOGIN_COOKIE}=${forged}` });
ok(r.code === 401 && calls === 0, 'AI: 고친 로그인 표로는 안 열림');
settleAi._resetCounters();
r = await post({ cookie: `${A.LOGIN_COOKIE}=${lg}` });
const firstOk = r.code !== 401 && calls === 1;
ok(firstOk, `AI: 로그인 표만으로 열림 (코드 없이, 응답 ${r.code})`);
r = await post({ 'x-receipt-code': 'code1217' });
ok(r.code !== 401 && calls === 2, 'AI: 비상용 시범 코드로도 열림');
await post({ cookie: `${A.LOGIN_COOKIE}=${lg}` });
r = await post({ cookie: `${A.LOGIN_COOKIE}=${lg}` });
ok(r.code === 429, 'AI: 한 시간 한도는 로그인한 사람마다 (같은 사람 3번째에서 막힘)');
const other = A.makeToken({ id: '5555', nick: '다른 사장' });
r = await post({ cookie: `${A.LOGIN_COOKIE}=${other}` });
ok(r.code !== 429 && r.code !== 401, 'AI: 같은 와이파이(같은 IP)여도 다른 사람은 따로 셈');

settleAi._resetCounters();
await post({ cookie: `${A.LOGIN_COOKIE}=${codeTok}` }); await post({ cookie: `${A.LOGIN_COOKIE}=${codeTok}` });
r = await post({ cookie: `${A.LOGIN_COOKIE}=${codeTok}` });
ok(r.code === 429, 'AI: 시범 코드로 들어온 사람은 접속 주소마다 셈 (모두 한 묶음이 되지 않게)');

console.error = quiet;
console.log = realLog;
console.log(fail ? `실패 ${fail}개` : '모두 통과');
process.exit(fail ? 1 : 0);
