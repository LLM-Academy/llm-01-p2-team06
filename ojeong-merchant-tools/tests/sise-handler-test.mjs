// /api/sise 를 가짜 공공데이터 API·가짜 카카오로 돌려 보는 시험 (실제 키·실제 전송 없음)
const SITE = new URL('../site', import.meta.url).pathname;
process.env.CRON_SECRET = 'test-secret'; process.env.DATA_GO_KR_KEY = 'k%2Bey'; process.env.KAKAO_REST_KEY = 'rest'; process.env.KAKAO_REFRESH_TOKEN = 'rt';
let mode = 'ok', sent = [], apiCalls = [];
const item = (date, mkt, v, unit_qty, unit_nm, pkg, qty, prc, t) => ({ trd_clcln_ymd: date, scsbd_dt: `${date} ${t}`, whsl_mrkt_cd: mkt, gds_sclsf_nm: v, unit_qty, unit_nm, pkg_nm: pkg, qty, scsbd_prc: prc });
globalThis.fetch = async (url, opt = {}) => {
  const u = String(url);
  if (u.startsWith('https://apis.data.go.kr/')) {
    const p = new URL(u).searchParams; apiCalls.push(p);
    // 정산정보(등급·크기)는 아직 안 올라온 날로 둔다 → 실시간 경매정보로 지금처럼. 등급 시험은 sise-grades-test.mjs
    if (u.includes('/katSale/') && mode !== 'apierr') return new Response(JSON.stringify({ response: { header: { resultCode: '00' }, body: { items: '', totalCount: 0 } } }));
    if (mode === 'apierr') return new Response(JSON.stringify({ OpenAPI_ServiceResponse: { cmmMsgHeader: { returnReasonCode: '30', returnAuthMsg: 'SERVICE_KEY_IS_NOT_REGISTERED_ERROR' } } }), { status: 200 });
    const d = p.get('cond[trd_clcln_ymd::EQ]'), m = p.get('cond[whsl_mrkt_cd::EQ]'), mid = p.get('cond[gds_mclsf_cd::EQ]');
    let items = [];
    if (mode !== 'empty' && mid === '06' && p.get('cond[gds_sclsf_cd::EQ]') === '03') {
      if (d === '2026-12-10') items = [item(d, m, '대추방울', '5', 'kg', '상자', 60, 16000, '09:10:00'), item(d, m, '대추방울', '5', 'kg', '상자', 40, 17000, '09:22:00'),
        item('2026-12-09', m, '대추방울', '5', 'kg', '상자', 999, 1, '09:00:00')];   // 다른 날 줄이 섞여 와도 버려야 함
      if (d === '2026-12-09') items = [item(d, m, '대추방울', '5', 'kg', '상자', 100, 10784, '08:00:00')];
    }
    return new Response(JSON.stringify({ response: { header: { resultCode: '00', resultMsg: 'NORMAL' }, body: { items: { item: items }, totalCount: items.length } } }));
  }
  if (u.startsWith('https://kauth.kakao.com/')) return new Response(JSON.stringify({ access_token: 'at' }));
  if (u.startsWith('https://kapi.kakao.com/')) { sent.push(JSON.parse(new URLSearchParams(opt.body).get('template_object')).text); return new Response('{"result_code":0}'); }
  throw new Error('예상 못 한 주소 ' + u);
};
const { default: handler } = await import(SITE + '/api/sise.js');
const call = (q, auth = 'Bearer test-secret') => new Promise((ok) => {
  const res = { h: {}, code: 200, setHeader(k, v) { this.h[k] = v; }, status(c) { this.code = c; return this; }, json(b) { ok({ code: this.code, body: b }); }, send(b) { ok({ code: this.code, body: b }); } };
  handler({ url: '/api/sise' + q, headers: { authorization: auth } }, res);
});
let fail = 0; const ok = (c, m) => { console.log((c ? '통과 ' : '실패 ') + m); if (!c) fail++; };
console.error = () => {}; console.log_ = console.log;
const quiet = console.log; console.log = (...a) => { if (!String(a[0]).startsWith('{"kind"')) quiet(...a); };

let r = await call('?date=2026-12-10', 'Bearer wrong');
ok(r.code === 401, '비밀값이 틀리면 막음');
r = await call('?date=2026-12-10&dry=1');
ok(r.body.ok && /대추방울 5kg 상자 16,400원 · 등급 기록 없음 · 전날 10,784원보다 52% ↑/.test(r.body.text), '하루 두 줄을 물량으로 평균(16,400원)·전날과 비교, 다른 날 줄은 버림, 등급 기록 없음 표시');
ok(r.body.evidence.ojeong.from['대추방울'] === 'realtime (등급 기록 없음)' && r.body.evidence.sources.some((s) => s.includes('/katSale/trades')), '출처에 정산정보·실시간 주소와 품목별 쓴 자료가 남음');
ok(apiCalls[0].get('serviceKey') === 'k+ey', "'Encoding' 키를 넣어도 풀어서 씀");
ok(sent.length === 0, 'dry=1 이면 보내지 않음');
r = await call('?date=2026-12-10');
ok(r.code === 200 && sent.length === r.body.sent && sent.every((t) => t.length <= 200), `보냄 ${sent.length}통, 모두 200자 이하`);
ok(sent[0].includes('경매가는 판매가가 아니에요') && sent[0].includes('12/10(목)'), '첫 통에 날짜와 "경매가는 판매가가 아니에요"');
sent = []; mode = 'empty';
r = await call('?date=2026-12-13');
ok(sent.length === 1 && /^\[경매 시세\] 12\/13\(일\) 못 보냈어요: 오정·가락 모두 그날 경매 기록이 없어요/.test(sent[0]), '기록 없는 날: 이유 한 줄만, 지난 기록은 안 보냄 → ' + sent[0]);
sent = []; mode = 'apierr';
r = await call('?date=2026-12-10');
ok(sent.length === 1 && sent[0].includes('SERVICE_KEY_IS_NOT_REGISTERED'), '인증키 오류: 이유 한 줄 → ' + sent[0]);
process.env.VERCEL_ENV = 'preview'; mode = 'ok'; sent = [];
r = await call('?date=2026-12-10&dry=1', '');
ok(r.code === 200 && sent.length === 0, '미리보기 배포에서는 비밀값 없이 글만 보기 가능');
r = await call('?date=2026-12-10', '');
ok(r.code === 401, '미리보기에서도 보내기는 비밀값 필요');
quiet(fail ? `실패 ${fail}개` : '모두 통과');
