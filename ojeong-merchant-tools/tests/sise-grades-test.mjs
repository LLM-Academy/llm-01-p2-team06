// 등급·크기별 시세 시험 (가짜 정산정보 API·가짜 카카오. 실제 키·실제 전송 없음)
// node tests/sise-grades-test.mjs  → 통과/실패와 카톡 몇 통인지, tests/grades-parts-sample.txt 에 나눈 글
// 가짜 자료의 등급·크기 이름(특·상·2L·15과 …)은 상인 조언에서 가져온 예시일 뿐, aT가 실제로 이렇게 적는지는 [미확인].
import fs from 'node:fs';
const SITE = new URL('../site', import.meta.url).pathname;
const core = await import(SITE + '/api/_lib/sise-core.js');
const { toSettleRow } = await import(SITE + '/api/_lib/datagokr.js');
process.env.CRON_SECRET = 'test-secret'; process.env.DATA_GO_KR_KEY = 'key'; process.env.KAKAO_REST_KEY = 'rest'; process.env.KAKAO_REFRESH_TOKEN = 'rt';

let fail = 0; const ok = (c, m) => { console.log((c ? '통과 ' : '실패 ') + m); if (!c) fail++; };

// ── 1. 사과 '몇 과' → 다이 전반·후반 ──
const L = (sz, kw = '사과', grd = '') => core.gradeLabel(kw, grd, sz);
ok(L('15과') === '1다이 전반(15과)', '15과 → 1다이 전반');
ok(L('26과') === '2다이 후반(26과)', '26과 → 2다이 후반');
ok(L('11과') === '1다이 전반(11과)' && L('16과') === '1다이 후반(16과)' && L('20과') === '1다이 후반(20과)', '11과 전반 · 16과·20과 후반 (일의 자리 1~5 전반, 6~0 후반)');
ok(L('21과') === '2다이 전반(21과)' && L('56과') === '5다이 후반(56과)' && L('60과') === '5다이 후반(60과)', '21과 2다이 전반 · 56·60과 5다이 후반');
ok(L('10과') === '10과' && L('61과') === '61과' && L('15과내외') === '15과내외', '1~5다이 밖이거나 딱 떨어지지 않으면 aT 글자 그대로');
ok(L('15과', '배') === '15과', '사과가 아니면 바꾸지 않음');
ok(L('2L', '감귤') === '2L' && L('', '딸기', '특') === '특' && L('L', '감귤', '특') === '특 L', '등급·크기 이름은 aT 글자 그대로 (등급 먼저)');
ok(L('', '배', '') === '' && L('-', '배', ' ') === '' && L('.', '배', '.') === '', "빈칸·'-'·'.'(오정이 쓰는 표시)는 기록 없음으로 봄 (짐작해서 채우지 않음)");
ok(L('35내', '사과', '특') === '특 35내' && L('30내(5단위)', '사과') === '30내(5단위)' && L('20개이하', '배') === '20개이하', "가락 사과·배 크기('35내'·'30내(5단위)'·'20개이하')는 '몇 과'가 아니라 그대로 둠");

// ── 2. 정산정보 한 줄 → 상자 수·값 ──
const raw = (date, mkt, v, unit_qty, grd, sz, boxes, avg) => ({ trd_clcln_ymd: date, whsl_mrkt_cd: mkt, gds_sclsf_nm: v, unit_qty: String(unit_qty), unit_nm: 'kg', pkg_nm: '상자',
  grd_nm: grd, sz_nm: sz, unit_tot_qty: String(boxes * unit_qty), avgprc: String(avg), totprc: String(boxes * avg), lwprc: String(avg - 1000), hgprc: String(avg + 1000) });
const one = toSettleRow(raw('2026-12-10', '250001', '부사', 10, '특', '15과', 40, 52000));
ok(one.qty === 40 && one.price === 52000 && one.unit === '10kg 상자' && one.grd === '특' && one.sz === '15과', '단위총물량 400 ÷ 10kg = 40상자');
// 실제 12/10 오정 설향 0.5kg 줄: avgprc 4,608.333 은 단순 평균, 총가격 ÷ 상자 = 5,400원
const real = toSettleRow({ trd_clcln_ymd: '2026-12-10', gds_sclsf_nm: '설향', unit_qty: '0.500', unit_nm: 'kg', pkg_nm: '상자', grd_nm: '.', sz_nm: '.', trd_se: '경매', unit_tot_qty: '125.500', avgprc: '4608.333', totprc: '1355300.000' });
ok(real.qty === 251 && Math.round(real.price) === 5400 && real.unit === '0.5kg 상자', '값은 총가격 ÷ 상자 수 (12/10 설향 251상자 1,355,300원 → 약 5,400원, avgprc 단순 평균은 안 씀)');
ok(toSettleRow({ ...raw('2026-12-10', '110001', '설향', 2, '특', '', 10, 9000), trd_se: '정가수의' }).variety === '', "매매구분이 '경매'가 아닌 줄(정가수의)은 버림");

// ── 3. 서버 함수 전체: 가짜 정산정보로 12/10 글 만들기 ──
const D = '2026-12-10', P = '2026-12-09', OJ = '250001', GA = '110001';
// [mid, small] → 품목별 가짜 정산 줄 (날짜, 시장) → 줄 목록
const DATA = {
  '04|': (d, m) => [   // 딸기: 특·상·중·하 4개 → 물량 많은 3개만
    raw(d, m, '설향', 2, '특', '', d === D ? 120 : 100, d === D ? 23000 : 21000),
    raw(d, m, '설향', 2, '상', '', 200, d === D ? 18000 : 18300),
    raw(d, m, '설향', 2, '중', '', 90, d === D ? 14000 : 15500),
    raw(d, m, '설향', 2, '하', '', 20, 9000),
    { ...raw(d, m, '설향', 2, '특', '', 500, 99000), trd_se: '정가수의' },   // 경매가 아니라 빠져야 함
  ],
  '06|03': () => [],   // 대추방울: 정산 기록 없음 → 실시간 경매정보로 (등급 기록 없음)
  '14|': (d, m) => m === OJ ? [raw(d, m, '노지감귤', 5, '.', '.', 50, 1)] : [   // 감귤: 가락은 크기만, 오정은 '.'(실제처럼) → 실시간
    raw(d, m, '노지감귤', 5, '', '2L', 80, d === D ? 16000 : 15000),
    raw(d, m, '노지감귤', 5, '', 'L', 150, d === D ? 17500 : 17400),
    raw(d, m, '노지감귤', 5, '', 'M', 60, 16500),
    raw(d, m, '노지감귤', 5, '', '2S', 10, 9000),
  ],
  '01|': (d, m) => [   // 사과: 등급 + 몇 과. 같은 품종·규격·등급·크기 줄이 법인 둘에 나뉘어 옴
    raw(d, m, '부사', 10, '특', '15과', 30, d === D ? 52000 : 50000),
    raw(d, m, '부사', 10, '특', '15과', 10, d === D ? 56000 : 50000),
    raw(d, m, '부사', 10, '상', '26과', m === GA ? 0 : 90, 38000),
    raw(d, m, '부사', 10, '특', '18과', 50, d === D ? 47000 : 45000),
  ].filter((r) => Number(r.unit_tot_qty) > 0),
  '02|': (d, m) => [   // 배: 정산정보 등급·크기가 모두 '.'·'-' (실제 오정처럼) → 실시간 경매정보로 + 등급 기록 없음
    raw(d, m, '신고', 15, '.', '.', 7, 1),
    raw(d, m, '신고', 15, '-', '.', 3, 1),
  ],
};
let sent = [];
globalThis.fetch = async (url, opt = {}) => {
  const u = String(url);
  if (u.startsWith('https://apis.data.go.kr/')) {
    const p = new URL(u).searchParams;
    const d = p.get('cond[trd_clcln_ymd::EQ]'), m = p.get('cond[whsl_mrkt_cd::EQ]');
    const key = `${p.get('cond[gds_mclsf_cd::EQ]')}|${p.get('cond[gds_sclsf_cd::EQ]') || ''}`;
    let items = [];
    if (u.includes('/katSale/')) { if (d === D || d === P) items = (DATA[key] || (() => []))(d, m); }
    else if (key === '06|03' && (d === D || d === P)) {
      items = [{ trd_clcln_ymd: d, scsbd_dt: `${d} 09:10:00`, gds_sclsf_nm: '대추방울', unit_qty: '5', unit_nm: 'kg', pkg_nm: '상자', qty: 60, scsbd_prc: d === D ? 16000 : 15800 }];
    } else if (key === '14|' && m === OJ && (d === D || d === P)) {
      items = [{ trd_clcln_ymd: d, scsbd_dt: `${d} 08:30:00`, gds_sclsf_nm: '노지감귤', unit_qty: '5', unit_nm: 'kg', pkg_nm: '상자', qty: 100, scsbd_prc: d === D ? 15000 : 14000 }];
    } else if (key === '02|' && (d === D || d === P)) {
      const rt = (q, prc) => ({ trd_clcln_ymd: d, scsbd_dt: `${d} 08:00:00`, gds_sclsf_nm: '신고', unit_qty: '15', unit_nm: 'kg', pkg_nm: '상자', qty: q, scsbd_prc: prc });
      items = d === D ? [rt(70, 61000), rt(30, 63000)] : [rt(100, 60000)];
    }
    return new Response(JSON.stringify({ response: { header: { resultCode: '00' }, body: { items: { item: items }, totalCount: items.length } } }));
  }
  if (u.startsWith('https://kauth.kakao.com/')) return new Response(JSON.stringify({ access_token: 'at' }));
  if (u.startsWith('https://kapi.kakao.com/')) { sent.push(JSON.parse(new URLSearchParams(opt.body).get('template_object')).text); return new Response('{"result_code":0}'); }
  throw new Error('예상 못 한 주소 ' + u);
};
const { default: handler } = await import(SITE + '/api/sise.js');
const call = (q) => new Promise((done) => {
  const res = { code: 200, setHeader() {}, status(c) { this.code = c; return this; }, json(b) { done({ code: this.code, body: b }); } };
  handler({ url: '/api/sise' + q, headers: { authorization: 'Bearer test-secret' } }, res);
});
const quiet = console.log; console.log = (...a) => { if (!String(a[0]).startsWith('{"kind"')) quiet(...a); };

const r = await call(`?date=${D}&dry=1`);
const t = r.body.text || '';
const oj = t.slice(t.indexOf('■ 오정'));
const ga = t.slice(t.indexOf('■ 가락'), t.indexOf('■ 오정'));
const has = (re) => re.test(oj);
ok(has(/딸기 설향 2kg 상자 상 18,000원/) && has(/딸기 설향 2kg 상자 특 23,000원/) && has(/딸기 설향 2kg 상자 중 14,000원/) && !has(/상자 하 /), '딸기: 물량 많은 등급 3개(상·특·중)만, 하는 빠짐');
ok(/- 노지감귤 5kg 상자 L 17,500원/.test(ga) && /- 노지감귤 5kg 상자 2L 16,000원/.test(ga) && /- 노지감귤 5kg 상자 M 16,500원/.test(ga) && !/2S/.test(ga), '가락 감귤: 크기 이름 그대로, 3개까지');
// 가락 등급 합친 평균 = (80×16,000 + 150×17,500 + 60×16,500 + 10×9,000) / 300 = 16,617원, 전날 16,300원 → +1.9% 비슷
ok(has(/- 노지감귤 5kg 상자 15,000원 · 등급 기록 없음 · 전날 14,000원보다 7% ↑ \(가락 16,617원 비슷\)/), '오정 줄에 등급 기록이 없으면 가락은 등급 합친 평균을 괄호로 (12/11 결정)');
ok(t.includes('오정 줄 괄호는 같은 규격 가락 값(등급 있으면 같은 등급, 없으면 등급 합친 평균)'), '제목 줄에 괄호 뜻 설명 (등급 있는 줄·없는 줄 섞임)');
ok(has(/사과 부사 10kg 상자 상 2다이 후반\(26과\) 38,000원/), '사과 26과 → 2다이 후반으로 적힘');
ok(has(/사과 부사 10kg 상자 특 1다이 전반\(15과\) 53,000원 · 전날 50,000원보다 6% ↑/), '사과 15과: 법인 둘 줄을 상자 수로 가중 평균(30×52,000+10×56,000)/40 = 53,000원, 전날 같은 등급·크기와 비교');
ok(has(/사과 부사 10kg 상자 특 1다이 후반\(18과\) 47,000원 · 전날 45,000원보다 4% ↑/), '사과 18과 → 1다이 후반');
ok(has(/배 신고 15kg 상자 61,600원 · 등급 기록 없음 · 전날과 비슷 \(60,000원\)/), "배: 정산정보 등급 칸이 모두 '.'면 실시간 경매정보 평균 한 줄에 '등급 기록 없음'");
ok(has(/대추방울 5kg 상자 16,000원 · 등급 기록 없음/), "대추방울: 정산 기록이 없으면 실시간 경매정보로 지금처럼 + '등급 기록 없음'");
ok(has(/딸기 설향 2kg 상자 중 14,000원 · 전날 15,500원보다 10% ↓/) && has(/딸기 설향 2kg 상자 상 18,000원 · 전날과 비슷/), '비교 규칙 그대로: ±3% 비슷, 그 밖은 오름·내림');
ok(/딸기 설향 2kg 상자 특 23,000원 · 전날 21,000원보다 10% ↑ \(가락 23,000원 10%↑\)/.test(oj), '가락 값은 품종·규격·등급·크기가 모두 같을 때 괄호로 붙음');
ok(/상 2다이 후반\(26과\) 38,000원 · [^\n]*$/m.test(oj) && !/26과\) 38,000원[^\n]*가락/.test(oj), '가락에 같은 등급·크기가 없으면(사과 26과) 가락 값 안 붙임');
ok(t.includes('경매가는 판매가가 아니에요'), '"경매가는 판매가가 아니에요" 문장 있음');
ok(!/■ (가락|오정)[^\n]*까지/.test(t), '정산정보(하루치 묶음)를 쓴 날은 "몇 시까지"를 달지 않음');
ok(r.body.evidence.ojeong.from['딸기'] === 'settle' && r.body.evidence.ojeong.from['배'] === 'realtime (등급 기록 없음)' && r.body.evidence.ojeong.from['대추방울'] === 'realtime (등급 기록 없음)', '출처: 품목마다 쓴 자료(정산정보/실시간)가 기록에 남음');

// 물량 30상자 미만은 비교 안 함 (딸기 하 20상자는 3위 밖이라 안 보임 → 규칙 함수로 직접)
const few = core.judge({ changePct: 10, prevAvg: 9000, qty: 20, prevQty: 20 });
ok(few[0] === 'none' && few[1].startsWith('물량이 적어'), '30상자 미만 비교 안 함 (상자 수 = 단위총물량 ÷ 단위물량)');

// ── 4. 카톡 나누기 ──
sent = [];
const r2 = await call(`?date=${D}`);
ok(r2.code === 200 && sent.length === r2.body.sent && sent.every((s) => s.length <= 200), `카톡 ${sent.length}통, 모두 200자 이하 (가장 긴 통 ${Math.max(...sent.map((s) => s.length))}자)`);
fs.writeFileSync(new URL('grades-parts-sample.txt', import.meta.url), `가짜 자료로 만든 예시 (${D}). 실제 aT 등급 이름은 [미확인]\n\n` + sent.map((p) => `[${p.length}자]\n${p}`).join('\n\n') + '\n\n── 한 덩어리 글 ──\n' + t);
quiet(fail ? `실패 ${fail}개` : '모두 통과');
