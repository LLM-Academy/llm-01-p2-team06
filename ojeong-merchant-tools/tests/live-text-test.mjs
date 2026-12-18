// /api/live?view=text (오늘 시세 카톡 글 복사) 를 가짜 공공데이터 API로 돌려 보는 시험 (실제 키 없음)
const SITE = new URL('../site', import.meta.url).pathname;
process.env.DATA_GO_KR_KEY = 'k%2Bey';
let mode = 'ok';
const item = (date, mkt, v, unit_qty, unit_nm, pkg, qty, prc, t) => ({ trd_clcln_ymd: date, scsbd_dt: `${date} ${t}`, whsl_mrkt_cd: mkt, gds_sclsf_nm: v, unit_qty, unit_nm, pkg_nm: pkg, qty, scsbd_prc: prc });
globalThis.fetch = async (url) => {
  const u = String(url);
  if (!u.startsWith('https://apis.data.go.kr/')) throw new Error('예상 못 한 주소 ' + u);
  if (mode === 'apierr') return new Response(JSON.stringify({ OpenAPI_ServiceResponse: { cmmMsgHeader: { returnReasonCode: '30', returnAuthMsg: 'SERVICE_KEY_IS_NOT_REGISTERED_ERROR' } } }), { status: 200 });
  const p = new URL(u).searchParams;
  const d = p.get('cond[trd_clcln_ymd::EQ]'), m = p.get('cond[whsl_mrkt_cd::EQ]'), mid = p.get('cond[gds_mclsf_cd::EQ]');
  let items = [];
  if (mode === 'ok' && mid === '06' && p.get('cond[gds_sclsf_cd::EQ]') === '03') {
    if (d === '2026-12-10' && m === '110001') items = [item(d, m, '대추방울', '5', 'kg', '상자', 200, 15000, '03:10:00')];
    if (d === '2026-12-09' && m === '110001') items = [item(d, m, '대추방울', '5', 'kg', '상자', 200, 14000, '03:00:00')];
    if (d === '2026-12-10' && m === '250001') items = [item(d, m, '대추방울', '5', 'kg', '상자', 60, 16000, '05:10:00'), item(d, m, '대추방울', '5', 'kg', '상자', 40, 17000, '05:22:00')];
    if (d === '2026-12-09' && m === '250001') items = [item(d, m, '대추방울', '5', 'kg', '상자', 100, 10784, '06:00:00')];
  }
  return new Response(JSON.stringify({ response: { header: { resultCode: '00', resultMsg: 'NORMAL' }, body: { items: { item: items }, totalCount: items.length } } }));
};
const { default: handler } = await import(SITE + '/api/live.js');
const call = (q) => new Promise((ok) => {
  const res = { h: {}, code: 200, setHeader(k, v) { this.h[k] = v; }, status(c) { this.code = c; return this; }, json(b) { ok({ code: this.code, body: b, h: this.h }); } };
  handler({ url: '/api/live' + q, headers: {} }, res);
});
let fail = 0; const ok = (c, m) => { console.log((c ? '통과 ' : '실패 ') + m); if (!c) fail++; };
console.error = () => {}; const quiet = console.log; console.log = (...a) => { if (!String(a[0]).startsWith('{"kind"')) quiet(...a); };

let r = await call('?view=text&date=2026-12-10');
const t = r.body.text || '';
ok(r.code === 200 && r.body.ok, '글을 돌려줌');
ok(t.startsWith('[경매 시세] 12/10(목) 가락·오정') && t.includes('경매가는 판매가가 아니에요'), '맨 위에 날짜와 "경매가는 판매가가 아니에요"');
ok(t.includes('■ 가락시장(서울) 03:10까지') && t.includes('■ 오정시장(대전) 05:22까지'), "시장마다 '몇 시까지' 기록인지 적음");
ok(t.indexOf('가락시장') < t.indexOf('오정시장'), '가락이 위, 오정이 아래');
ok(/대추방울 5kg 상자 16,400원 · 등급 기록 없음 · 전날 10,784원보다 52% ↑/.test(t), '오정: 물량으로 평균, 전날과 같은 규격끼리 비교');
ok(/\(가락 15,000원/.test(t), '오정 줄에 같은 규격 가락 값을 붙임');
ok(/s-maxage=600/.test(r.h['Cache-Control']), 'aT를 덜 부르게 10분 동안 같은 답');
// 12/15 표 그림: 글과 같은 줄을 칸으로 (table). 숫자는 글과 똑같아야 한다
const tb = r.body.table, ojs = tb && tb.sections.find((s) => s.market === 'ojeong'), gas = tb && tb.sections.find((s) => s.market === 'garak');
const tr = ojs && ojs.rows[0];
ok(tb && tb.date === '2026-12-10' && tb.label === '12/10(목)' && tb.sections.length === 2, '표 자료: 날짜와 두 시장');
ok(tr && tr.name === '대추방울' && tr.unit === '5kg 상자' && tr.avg === 16400 && tr.prevAvg === 10784 && tr.kind === 'up' && Math.round(tr.pct) === 52 && /\(가락 15,000원/.test(`(${tr.garak}`),
  `표 오정 줄 = 글 오정 줄 (값 ${tr && tr.avg}, 전날 ${tr && tr.prevAvg}, ${tr && tr.kind}, ${tr && tr.garak})`);
ok(t.includes(`${(tr.avg).toLocaleString('ko-KR')}원`) && ojs.time === '05:22' && gas.time === '03:10', '표의 값 · 시각이 글과 같음');
ok(gas && gas.rows.length === 1 && gas.rows[0].avg === 15000 && gas.rows[0].kind === 'up', '표 가락 줄도 글과 같은 줄');
ok(tr.qty === 100 && gas.rows[0].qty > 0, `표 줄에 물량 (그림의 가락 칸은 물량 많은 줄만 씀) ${tr.qty}`);
mode = 'empty';
r = await call('?view=text&date=2026-12-11');
ok(r.code === 200 && !r.body.ok && /아직 없어요/.test(r.body.why) && !r.body.text, '기록 없는 날: 이유만, 지난 기록으로 채우지 않음');
mode = 'apierr';
r = await call('?view=text&date=2026-12-12');
ok(r.code === 502 && !r.body.ok && /SERVICE_KEY/.test(r.body.why), 'aT 오류: 502와 이유');
// 12/14 정산 화면의 '오정 경매 평균과 비교': ?item=키&view=ojeong 은 오정만, 품종 이름을 같이 준다
mode = 'ok';
let calls = 0; const f0 = globalThis.fetch; globalThis.fetch = async (u) => { calls++; return f0(u); };
r = await call('?item=080603&view=ojeong&date=2026-12-10');
const oj = r.body.markets && r.body.markets.ojeong, row0 = oj && oj.items[0].rows[0];
ok(r.code === 200 && r.body.ok && !r.body.markets.garak && row0 && row0.variety === '대추방울' && row0.unit === '5kg 상자' && row0.avg === 16400 && row0.qty === 100,
  `오정만·품종 이름 포함 (평균 ${row0 && row0.avg}, 물량 ${row0 && row0.qty}, aT ${calls}번)`);
r = await call('?view=ojeong');
ok(r.code === 308, 'item 없이 view=ojeong 은 바른 주소로 돌려보냄');
globalThis.fetch = f0;
quiet(fail ? `실패 ${fail}개` : '모두 통과');
process.exitCode = fail ? 1 : 0;
