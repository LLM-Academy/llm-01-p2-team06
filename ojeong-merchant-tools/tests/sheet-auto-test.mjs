// 12/15 정산 시트 자동 채우기: 시트자동/정산자동.gs 의 계산 부분 시험 (구글 시트를 부르지 않음).
//   자료 모양은 '26년 109정산 후반기' 사본의 12/12 날짜 탭 · 거래처 탭 · 과일정산과 같게, 이름 · 숫자는 가린 가짜.
//   node tests/sheet-auto-test.mjs
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const ctx = { module: { exports: {} } };
vm.runInNewContext(fs.readFileSync(ROOT + '시트자동/정산자동.gs', 'utf8'), ctx);
const S = ctx.module.exports;
let n = 0;
// vm 안에서 만든 배열은 바깥 배열과 원형이 달라 JSON으로 바꿔 비교
const deq = (a, b) => assert.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)));
const ok = (name) => { n++; console.log('통과', name); };

const D = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };   // 시트가 주는 날짜

// ── 날짜 탭 12.12 (머리줄 칸 이름은 사본 그대로, 칸 위치도 같게) ──
const HEAD = ['', '출하자', '원산지', '품종', '규격/등급.과수', '수량', '단가(원)', '', '', '', '관저', '관저 추가', '도마', '송촌', '먹도', '기타칸', '293번', '대청188번'];
const lot = (sh, v, sp, q, c, out) => { const r = ['12.11', sh, '가게안', v, sp, q, c, '', '', '']; for (let i = 10; i < 18; i++) r.push(out[i] || ''); return r; };
const daily = [HEAD,
  lot('갑', '허니파인', '7수', 30, 10000, { 10: 10, 13: 20 }),
  lot('을', '조생귤', '5kgL ', 80, 5000, { 11: 30, 12: 10, 13: 30, 14: 7, 15: 3 }),
  lot('병', '골드키위', '3kg 25개', 152, 11000, { 10: 50, 11: 20, 12: 20, 13: 62 }),
  lot('정', '아보카도', '18과 ', 45, 800, { 10: 10, 13: 25, 14: 1 }),
  lot('무', '바나나', '15P', 118, 10000, { 10: 30, 12: 25, 13: 53, 17: 10 }),
  ['', '', '', '', '', '', '', '', 0, ''],
];
// 시험용 짝 (12/16: 공개 스크립트의 DEFAULT_MAP 은 본보기로 바꿨으므로 시험이 따로 가짐)
const MAP = [['관저', '거래처 가'], ['관저추가', '거래처 가'], ['도마', '거래처 나'], ['송촌', '거래처 다(송촌점)'], ['송촌추가', '거래처 다(송촌점)'], ['먹도', '거래처 라(도마)'],
  ['대청188번', '대청188번'], ['대청188', '대청188번'], ['대청137번', '대청137번'], ['구룡', '거래처 마'], ['기타칸', ''], ['293번', ''], ['먹도로스', '']];
const settings = { map: MAP, countItems: S.DEFAULT_COUNT_ITEMS };

{ // 날짜 · 탭 이름
  assert.equal(S.dateFromTabName('12.12', new Date(2026, 11, 15)), '2026-12-12');
  assert.equal(S.dateFromTabName('12.31', new Date(2027, 0, 2)), '2026-12-31');
  assert.equal(S.dateFromTabName('과일정산', new Date()), '');
  assert.equal(S.dateKey(46368), '2026-12-12');
  assert.equal(S.dateKey('2026. 12. 12'), '2026-12-12');
  assert.equal(S.dateKey(D('2026-12-12')), '2026-12-12');
  ok('날짜 탭 이름 · 시트 날짜 읽기');
}

const parsed = S.parseDaily(daily);
const g = S.groupForCustomers(parsed, settings);
{
  assert.equal(parsed.lots.length, 5);
  const jm = g.tabs['거래처 가'];
  deq(jm.map((x) => [x.variety, x.qty]), [['허니파인', 10], ['조생귤', 30], ['골드키위', 70], ['아보카도', 180], ['바나나', 30]]);
  assert.equal(jm[2].cost, 11000);
  assert.equal(jm[3].note, '상자 10 × 18개');
  deq(g.tabs['거래처 나'].map((x) => x.qty), [10, 20, 25]);
  deq(g.tabs['거래처 다(송촌점)'].map((x) => x.qty), [20, 30, 62, 450, 53]);
  deq(g.tabs['거래처 라(도마)'].map((x) => x.qty), [7, 18]);
  deq(g.tabs['대청188번'].map((x) => x.qty), [10]);
  deq(JSON.parse(JSON.stringify(g.skipped)), { '기타칸': 3 });
  ok('거래처 칸 → 탭으로 모으기 (관저+관저추가 합침, 아보카도 상자→개, 모르는 칸은 건너뜀)');
}

// ── 거래처 탭 가짜 (사본과 같은 칸 모양) ──
// 거래처 가 모양: A~F + G 수량 · H 빈칸 · I 수량 · J 원가 · K =E-J · L =K*I
function tabJamyeong() {
  const v = [], f = [];
  const push = (vals, fms = []) => { v.push(vals); f.push(fms); return v.length; };
  // 12.10 꼬리(앞앞 덩어리)
  push(['', '', '', '', '합계', 500000]); push(['', '', '', '', '미수', 1000000]); push(['', '계좌(가림)', '', '', '총합계', 1500000]);
  const h = push([D('2026-12-11'), '', '거래처 가']);
  const r1 = h + 1, r2 = h + 2;
  push(['갑', '허니파인', '7수', 10, 11000, 110000, 10, '', 10, 10000, 1000, 10000], ['', '', '', '', '', `=E${r1}*D${r1}`, '', '', '', '', `=E${r1}-J${r1}`, `=K${r1}*I${r1}`]);
  push(['을', '조생귤', '5kgL ', 30, 6000, 180000, 30, '', 30, 5000, 1000, 30000], ['', '', '', '', '', `=E${r2}*D${r2}`, '', '', '', '', `=E${r2}-J${r2}`, `=K${r2}*I${r2}`]);
  push(['로스', '바나나(12.8)', '8p', 3, -14000, -42000], ['', '', '', '', '', `=E${r2 + 1}*D${r2 + 1}`]);
  const s = push(['', '', '', '', '합계', 248000], ['', '', '', '', '', `=SUM(F${r1}:F${r2 + 1})`]);
  const m = push(['', '', '', '', '미수', 1500000], ['', '', '', '', '', `=F${h - 1}`]);
  push(['', '계좌(가림)', '', '', '총합계', 1748000], ['', '', '', '', '', `=SUM(F${s}:F${m})`]);
  return { v, f };
}
{
  const t = tabJamyeong();
  const start = t.v.length + 1;
  const p = S.planBlock(t.v, t.f, g.tabs['거래처 가'], '2026-12-12', start);
  assert.ok(!p.skip, p.skip);
  assert.equal(p.rows.length, 1 + 5 + 3);
  deq(JSON.parse(JSON.stringify(p.rows[0][0])), { date: [2026, 12, 12] });
  assert.equal(p.rows[0][2], '거래처 가');
  const r = p.firstItem;
  const honey = p.rows[1];
  deq(honey.slice(0, 5), ['갑', '허니파인', '7수', 10, 11000]);          // 지난 단가 11,000
  assert.equal(honey[5], `=E${r}*D${r}`);
  assert.equal(honey[6], 10); assert.equal(honey[8], 10); assert.equal(honey[9], 10000);
  assert.equal(honey[10], `=E${r}-J${r}`); assert.equal(honey[11], `=K${r}*I${r}`);
  const kiwi = p.rows[3];
  assert.equal(kiwi[4], ''); assert.equal(kiwi[9], 11000);                              // 지난 단가 없음 → 비움, 원가는 넣음
  assert.ok(p.marks.some((m) => m.row === r + 2 && m.col === 5 && m.color === '#F8C9C4'));
  assert.ok(p.marks.some((m) => m.row === r && m.col === 5 && m.color === '#FFF2B3' && /12\/11/.test(m.note)));
  const sum = p.lastItem + 1, misu = p.lastItem + 2, tot = p.lastItem + 3;
  assert.equal(p.sumRow, sum);
  assert.equal(p.rows[6][5], `=SUM(F${p.firstItem}:F${p.lastItem})`);
  assert.equal(p.rows[7][5], `=F${start - 1}`);                                          // 미수 = 앞 덩어리 총합계
  assert.equal(p.rows[8][5], `=SUM(F${sum}:F${misu})`);
  assert.equal(p.rows[8][1], '계좌(가림)');
  assert.equal(tot, start + 8);
  ok('거래처 가 모양: 앞 덩어리를 본떠 수식 · 수량 · 원가 · 지난 단가 · 합계 · 미수 · 총합계');

  // 같은 날짜 두 번 → 건너뜀
  const t2 = { v: t.v.concat(p.rows.map((row) => row.map((x) => (x && x.date ? D('2026-12-12') : (typeof x === 'string' && x[0] === '=' ? 0 : x))))) };
  assert.match(S.planBlock(t2.v, [], g.tabs['거래처 가'], '2026-12-12', t2.v.length + 1).skip, /이미 있어요/);
  assert.match(S.planBlock(t.v, t.f, g.tabs['거래처 가'], '2026-12-10', start).skip, /더 뒤 날짜/);
  ok('같은 날짜는 두 번 안 만듦 · 지난 날짜는 끝에 안 붙임');
}

// 거래처 다(송촌점) 모양: 날짜 줄에 J~L 이름표, 꼬리에 수익합계 · 누적수익
{
  const v = [], f = [];
  const push = (vals, fms = []) => { v.push(vals); f.push(fms); return v.length; };
  push(['', '', '', '', '합계', 1, '', '', '', '', '수익합계', 10]);
  const pm = push(['', '', '', '', '미수', 2, '', '', '', '', '누적수익', 20]);
  push(['', '계좌(가림)', '', '', '총합계', 3]);
  const h = push([D('2026-12-11'), '', '거래처 다(송촌점)', '', '', '', '', '', '', '원가', '개당수익', '수익합계']);
  const r1 = h + 1;
  push(['갑', '허니파인', '7수', 20, 11000, 220000, 20, '', 20, 10000, 1000, 20000], ['', '', '', '', '', `=E${r1}*D${r1}`, '', '', '', '', `=E${r1}-J${r1}`, `=K${r1}*I${r1}`]);
  const s = push(['', '', '', '', '합계', 220000, '', '', '', '', '수익합계', 20000], ['', '', '', '', '', `=SUM(F${r1}:F${r1})`, '', '', '', '', '', `=SUM(L${r1}:L${r1})`]);
  const m = push(['', '', '', '', '미수', 3, '', '', '', '', '누적수익', 20020], ['', '', '', '', '', `=F${h - 1}`, '', '', '', '', '', `=L${s}+L${pm}`]);
  push(['', '계좌(가림)', '', '', '총합계', 220003], ['', '', '', '', '', `=SUM(F${s}:F${m})`]);
  const start = v.length + 1;
  const p = S.planBlock(v, f, g.tabs['거래처 다(송촌점)'], '2026-12-12', start);
  assert.ok(!p.skip, p.skip);
  deq(p.rows[0].slice(9, 12), ['원가', '개당수익', '수익합계']);
  const sum = p.lastItem + 1, misu = p.lastItem + 2;
  assert.equal(p.rows[1 + 5][11], `=SUM(L${p.firstItem}:L${p.lastItem})`);
  assert.equal(p.rows[1 + 6][11], `=L${sum}+L${m}`);                                    // 누적수익 = 이번 수익합계 + 앞 덩어리 누적수익
  assert.equal(p.rows[1 + 6][10], '누적수익');
  assert.equal(p.rows[1 + 5][10], '수익합계');
  assert.equal(p.rows[1 + 3][3], 450);
  ok('거래처 다 모양: 이름표 · 수익합계 · 누적수익 수식도 옮김');
}

// 대청188번 모양: 한 칸 밀림 (G 빈칸 · H 수량 · I 원가 · J =E-I · K =J*H)
{
  const v = [], f = [];
  const push = (vals, fms = []) => { v.push(vals); f.push(fms); return v.length; };
  push(['', '', '', '', '총합계', 100]);
  const h = push([D('2026-12-11'), '', '대청 188번']);
  const r1 = h + 1;
  push(['무', '바나나', '15P', 7, 18000, 126000, '', 7, 10000, 8000, 56000], ['', '', '', '', '', `=D${r1}*E${r1}`, '', '', '', `=E${r1}-I${r1}`, `=J${r1}*H${r1}`]);
  const s = push(['', '', '', '', '합계', 126000], ['', '', '', '', '', `=SUM(F${r1}:F${r1})`]);
  const m = push(['', '', '', '', '미수', 100], ['', '', '', '', '', `=F${h - 1}`]);
  push(['', '계좌(가림)', '', '', '총합계', 226000], ['', '', '', '', '', `=SUM(F${s}:F${m})`]);
  const start = v.length + 1;
  const p = S.planBlock(v, f, g.tabs['대청188번'], '2026-12-12', start);
  const row = p.rows[1], r = p.firstItem;
  deq(row.slice(0, 5), ['무', '바나나', '15P', 10, 18000]);
  assert.equal(row[5], `=D${r}*E${r}`); assert.equal(row[6], ''); assert.equal(row[7], 10); assert.equal(row[8], 10000);
  assert.equal(row[9], `=E${r}-I${r}`); assert.equal(row[10], `=J${r}*H${r}`);
  assert.equal(p.rows[0][2], '대청 188번');
  ok('대청188번 모양: 밀린 칸도 앞 덩어리대로');
}

// 거래처 나 모양: A~F 뿐 → 단가 = 매입단가, 표시 없음
{
  const v = [[D('2026-12-11'), '', '거래처 나'], ['을', '조생귤', '5kgL ', 10, 5000, 50000], ['', '', '', '', '합계', 50000], ['', '', '', '', '미수', 0], ['', '계좌(가림)', '', '', '총합계', 50000]];
  const f = [[], ['', '', '', '', '', '=E2*D2'], ['', '', '', '', '', '=SUM(F2:F2)'], ['', '', '', '', '', '=F0'], ['', '', '', '', '', '=SUM(F3:F4)']];
  const p = S.planBlock(v, f, g.tabs['거래처 나'], '2026-12-12', 6);
  deq(p.rows.slice(1, 4).map((r) => r[4]), [5000, 11000, 10000]);
  assert.equal(p.marks.filter((m) => m.color).length, 0);
  assert.equal(p.rows[1][5], '=E7*D7');
  assert.equal(p.rows[4][5], '=SUM(F7:F9)');
  assert.equal(p.rows[6][5], '=SUM(F10:F11)');
  assert.equal(p.width, 6);
  ok('거래처 나 모양: 단가 = 매입단가 (사본 12/12 기록과 같은 방식)');
}

// 과일정산: 거래처 칸은 지난 수식으로 찾고, 비어 있을 때만 넣음
{
  const head = ['', '거래처 나(마켓)', '거래처 가', '거래처 라(도마)', '거래처 다(송촌점)', '대전188번', '대전137번'];
  const v = [head, [46367, 1, 2, 3, 4, 5, ''], [46368, '', '', 999, '', '', ''], ['총합', 1, 1, 1, 1, 1, 0]];
  const f = [[], ['', "='거래처 나'!F3368", "='거래처 가'!F3509", "='거래처 라(도마)'!F1348", "='거래처 다(송촌점)'!F26", "='대청188번'!F438", ''], [], []];
  const sums = { '거래처 나': 100, '거래처 가': 200, '거래처 라(도마)': 300, '대청188번': 400, '대청137번': 500, '없는곳': 600 };
  const out = S.planSettleLinks(v, f, '2026-12-12', sums, { '대청137번': '대전137번' });
  const byCol = Object.fromEntries(out.links.map((l) => [l.col, l.formula]));
  assert.equal(out.dateRow, 3);
  assert.equal(byCol[2], "='거래처 나'!F100");
  assert.equal(byCol[3], "='거래처 가'!F200");
  assert.equal(byCol[6], "='대청188번'!F400");                                          // 이름이 달라도(대전188번) 지난 수식으로 찾음
  assert.equal(byCol[7], "='대청137번'!F500");                                          // 지난 수식이 없으면 설정 C칸 이름
  assert.equal(byCol[4], undefined);                                                    // 이미 값(999) → 그대로
  assert.ok(out.notes.some((x) => /거래처 라\(도마\).*그대로/.test(x)));
  assert.ok(out.notes.some((x) => /없는곳.*못 찾았어요/.test(x)));
  ok('과일정산: 지난 수식으로 칸 찾기 · 빈 칸에만 · 날짜 줄');
}

{ // 수식 옮기기: 시트 이름 · 따옴표 · $ 고정은 건드리지 않음
  const map = (r) => r + 100;
  assert.equal(S.shiftFormula('=E30*D30', map), '=E130*D130');
  assert.equal(S.shiftFormula("='거래처 나'!F30+F$2+\"A1\"", map), "='거래처 나'!F30+F$2+\"A1\"");
  assert.equal(S.shiftFormula('=SUM(F48:F49)', map), '=SUM(F148:F149)');
  assert.equal(S.shiftFormula('=SUM(F30:F47)', map, (a, b) => (a === 30 ? [5, 9] : null)), '=SUM(F5:F9)');
  ok('수식 줄 번호 옮기기');
}


// 12/15 사본 시험에서 찾은 것: 손으로 만든 앞 덩어리가 '총합계'만 있을 때 (거래처 나 12/14) → 세 줄이 다 있는 덩어리를 본뜸
{
  const v = [
    ['', '계좌(가림)', '', '', '총합계', 0],
    [D('2026-12-12'), '', '거래처 나'], ['을', '조생귤', '5kgL ', 10, 5000, 50000],
    ['', '', '', '', '합계', 50000], ['', '', '', '', '미수', 0], ['', '계좌(가림)', '', '', '총합계', 50000],
    [D('2026-12-14'), '', '거래처 나'], ['을', '조생귤', '5kgL ', 3, 5000, 15000],
    ['', '계좌(가림)', '', '', '총합계', 15000],
  ];
  const f = [[], [], ['', '', '', '', '', '=E3*D3'], ['', '', '', '', '', '=SUM(F3:F3)'], ['', '', '', '', '', '=F1'], ['', '', '', '', '', '=SUM(F4:F5)'],
    [], ['', '', '', '', '', '=E8*D8'], ['', '', '', '', '', '=SUM(F8:F8)']];
  const items = [{ shipper: '을', variety: '조생귤', spec: '5kgL', qty: 25, cost: 11500 }, { shipper: '', variety: '대포감귤', spec: '', qty: 1, cost: 0 }];
  const p = S.planBlock(v, f, items, '2026-12-15', 10);
  assert.ok(!p.skip, p.skip);
  deq(p.rows.slice(3).map((r) => r[4]), ['합계', '미수', '총합계']);
  assert.equal(p.rows[1][5], '=E11*D11');
  assert.equal(p.rows[3][5], '=SUM(F11:F12)');
  assert.equal(p.rows[4][5], '=F9');                                                    // 미수 = 바로 앞(12/14) 총합계
  assert.equal(p.rows[5][5], '=SUM(F13:F14)');
  assert.equal(p.sumRow, 13);
  assert.equal(p.rows[2][4], '');                                                       // 매입단가 없는 줄은 0이 아니라 빈칸 + 빨강
  assert.ok(p.marks.some((m) => m.row === 12 && m.col === 5 && m.color === '#F8C9C4'));
  ok('앞 덩어리가 총합계만 있으면 세 줄 다 있는 덩어리를 본뜸 · 매입단가 빈 줄은 빨강');
}

// 지난 단가가 오늘 원가보다 낮으면 넣지 않음 (사본 시험: 대추방울 5kg3등 지난 6,000원 · 원가 16,500원)
{
  const t = tabJamyeong();
  const items = [{ shipper: '새출하자', variety: '조생귤', spec: '5kgL ', qty: 5, cost: 9000 }, { shipper: '새출하자', variety: '허니파인', spec: '7수', qty: 2, cost: 10000 }];
  const p = S.planBlock(t.v, t.f, items, '2026-12-12', t.v.length + 1);
  assert.equal(p.rows[1][4], '');                                                       // 지난 6,000 < 원가 9,000
  assert.ok(p.marks.some((m) => m.row === p.firstItem && /원가.*낮아/.test(m.note)));
  assert.equal(p.rows[2][4], 11000);                                                    // 지난 11,000 ≥ 원가 10,000 → 넣음
  ok('지난 단가가 원가보다 낮으면 비우고 빨강');
}

{ // 합계 줄을 못 찾은 탭은 과일정산에 안 넣음 (사본 시험에서 =\'거래처 나\'!F0 이 들어갔던 것)
  const v = [['', '거래처 나(마켓)'], [46371, '']];
  const f = [[], ['', "='거래처 나'!F10"]];
  const out = S.planSettleLinks(v, f, '2026-12-15', { '거래처 나': 0 }, {});
  assert.equal(out.links.length, 0);
  assert.ok(out.notes.some((x) => /합계 줄을 못 찾아/.test(x)));
  ok('합계 줄 없으면 과일정산 비워 둠');
}

{ // 사이트에서 복사해 가는 스크립트(site/sheet/settle-auto.txt)는 시트자동/정산자동.gs 와 같아야 함
  assert.equal(fs.readFileSync(ROOT + 'site/sheet/settle-auto.txt', 'utf8'), fs.readFileSync(ROOT + '시트자동/정산자동.gs', 'utf8'));
  ok('사이트 복사본 = 시트 스크립트 원본');
}

console.log(`모두 통과 (${n}개)`);
