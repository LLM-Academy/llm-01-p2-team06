// 12/15 '오늘 오정 정산 양식' 계산 부분 시험 (시트자동/양식자동.gs). 구글 시트를 부르지 않음. 숫자 · 이름은 예시
//   node tests/sheet-template-test.mjs
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const ctx = { module: { exports: {} } };
vm.runInNewContext(fs.readFileSync(ROOT + '시트자동/양식자동.gs', 'utf8'), ctx);
const S = ctx.module.exports;
const J = (x) => JSON.parse(JSON.stringify(x));
let n = 0;
const ok = (name) => { n++; console.log('통과', name); };
const D = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };

{ // 거래처 목록: 빈칸 · 겹침 · 탭 이름으로 못 쓰는 글자 · 예약된 탭 이름 빼기
  const v = [['거래처 이름'], ['가게 A'], [''], ['가게 A'], ['식당/B'], ['오늘 적기'], ['마트 C ']];
  assert.deepEqual(J(S.customerList(v)), ['가게 A', '마트 C']);
  ok('거래처 목록 정리');
}

const head = ['출하자', '품종', '규격', '수량', '매입단가', '남은 수량', '가게 A', '식당 B', '마트 C'];
{ // 오늘 적기 → 거래처별
  const rows = [
    ['갑', '설향', '0.5kg 2등', 40, 7800, 10, 20, 10, ''],
    ['을', '조생귤', '5kg L', 30, 5000, 0, 15, '', 15],
    ['', '', '', '', '', '', '', '', ''],
  ];
  const g = S.groupToday(head, rows);
  assert.deepEqual(J(g.order), ['가게 A', '식당 B', '마트 C']);
  assert.deepEqual(J(g.by['가게 A'].map((x) => [x.variety, x.qty, x.cost])), [['설향', 20, 7800], ['조생귤', 15, 5000]]);
  assert.equal(g.bad.length, 0);
  const g2 = S.groupToday(head, [['갑', '', '', 5, 100, '', 3, '', ''], ['을', '배', '15kg', 5, 100, '', 4, 4, '']]);
  assert.equal(g2.bad.length, 2);
  assert.match(g2.bad[0], /5줄: 품종/);
  assert.match(g2.bad[1], /6줄: 거래처 칸 합\(8\)이 수량\(5\)/);
  ok('오늘 적기 → 거래처별, 품종 빈 줄 · 수량보다 많이 나간 줄은 막음');
}

{ // 첫 덩어리 (거래처 탭이 머리줄 2줄뿐)
  const v = [['거래처: 가게 A'], ['출하자', '품종', '규격', '수량', '판매단가', '금액', '매입단가', '차익']];
  const items = [{ shipper: '갑', variety: '설향', spec: '0.5kg 2등', qty: 20, cost: 7800 }];
  const b = S.makeBlock(v, '가게 A', '2026-12-16', items, 3);
  assert.deepEqual(J(b.rows[0][0]), { date: [2026, 12, 16] });
  assert.equal(b.rows[0][2], '가게 A');
  assert.deepEqual(J(b.rows[1]), ['갑', '설향', '0.5kg 2등', 20, '', '=E4*D4', 7800, '=IF(E4="","",(E4-G4)*D4)']);
  assert.deepEqual(J(b.rows.slice(2, 5).map((r) => [r[4], r[5]])), [['합계', '=SUM(F4:F4)'], ['미수', 0], ['총합계', '=F5+F6']]);
  assert.equal(b.sumRow, 5); assert.equal(b.totalRow, 7); assert.equal(b.empty, 1);
  assert.equal(b.marks[0].color, S.T.RED);
  ok('첫 덩어리: 금액 · 차익 수식, 미수 0, 단가 빈칸 빨강');

  // 두 번째 날: 지난 단가 제안, 미수 = 앞 총합계, 같은 날짜는 안 만듦
  const rows = b.rows.map((r) => r.map((x) => (x && x.date ? D('2026-12-16') : x)));
  rows[1][4] = 8500;                                                            // 사람이 넣은 판매단가
  const v2 = v.concat(rows);
  const b2 = S.makeBlock(v2, '가게 A', '2026-12-17', [{ shipper: '병', variety: '설향', spec: '0.5kg 2등', qty: 10, cost: 7600 }, { shipper: '정', variety: '배', spec: '15kg', qty: 2, cost: 30000 }], v2.length + 1);
  const r1 = b2.header + 1;
  assert.equal(b2.rows[1][4], 8500);
  assert.equal(b2.marks[0].color, S.T.YELLOW);
  assert.equal(b2.rows[2][4], '');
  assert.equal(b2.rows[4][5], '=F7');                                            // 미수 = 12/16 총합계(7줄)
  assert.equal(b2.rows[3][5], `=SUM(F${r1}:F${r1 + 1})`);
  assert.match(S.makeBlock(v2, '가게 A', '2026-12-16', [{ variety: '설향', qty: 1 }], 99).skip, /이미 넘겼어요/);
  assert.match(S.makeBlock(v2, '가게 A', '2026-12-10', [{ variety: '설향', qty: 1 }], 99).skip, /더 뒤 날짜/);
  // 지난 단가가 오늘 원가보다 낮으면 넣지 않음
  const b3 = S.makeBlock(v2, '가게 A', '2026-12-17', [{ shipper: '병', variety: '설향', spec: '0.5kg 2등', qty: 1, cost: 9000 }], 20);
  assert.equal(b3.rows[1][4], '');
  assert.match(b3.marks[0].note, /원가보다 낮아/);
  ok('둘째 날: 지난 단가 노랑 · 미수 = 앞 총합계 · 같은 날짜 · 지난 날짜 · 원가보다 낮은 단가');
}

{ // 정산 탭: 날짜 줄 · 거래처 칸 찾기, 없으면 새로, 값 있으면 그대로
  const v = [['날짜', '가게 A', '식당 B'], [46371, '', 999]];
  const p = S.settlePlan(v, '2026-12-15', { '가게 A': 5, '식당 B': 9, "마트 C'": 12 });
  assert.equal(p.row, 2); assert.equal(p.newRow, false);
  assert.deepEqual(J(p.cells.map((c) => [c.col, c.formula])), [[2, "='가게 A'!F5"], [4, "='마트 C'''!F12"]]);
  assert.deepEqual(J(p.newCols), [{ col: 4, name: "마트 C'" }]);
  assert.match(p.notes[0], /식당 B.*그대로/);
  const p2 = S.settlePlan([['날짜', '가게 A']], '2026-12-16', { '가게 A': 5 });
  assert.equal(p2.row, 2); assert.equal(p2.newRow, true);
  ok('정산 탭: 날짜 줄 · 거래처 칸 · 새 칸 · 이미 있는 값');
}

{
  assert.equal(S.columnLetter(7), 'G'); assert.equal(S.columnLetter(27), 'AA'); assert.equal(S.tKey(46371), '2026-12-15');
  assert.equal(S.tKey(D('2026-12-16')), '2026-12-16');
  ok('칸 글자 · 날짜');
}

console.log(`모두 통과 (${n}개)`);
