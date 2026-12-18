// 정산 계산 시험: 예시 4품종(시트와 같은 값) + 품종 20개 + 열 순서 바꾸기 + 한 줄에 한 칸 붙여 넣기
const fs = require('fs'), vm = require('vm');
const ctx = {}; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(require('path').join(__dirname, '../site/settle-core.js'), 'utf8'), ctx);
const S = ctx.Settle;
let fail = 0;
const ok = (cond, msg) => { console.log((cond ? '통과 ' : '실패 ') + msg); if (!cond) fail++; };

// 1) 시트 예시와 같은 값 (예시 숫자): 순이익 169,500원, 이익률 9.5%
const buy = `경매일 [2]\t품목\t품종\t규격\t출하자\t수량(상자)\t낙찰 단가(원)\t낙찰 금액(원)
2026-12-09\t방울토마토\t대추방울\t5kg 상자\t출하자 A\t40\t10,500\t420,000
2026-12-09\t딸기\t설향\t0.5kg 상자\t출하자 B\t120\t4,800\t576,000
2026-12-09\t감귤\t조생귤\t5kg 상자\t출하자 C\t60\t8,200\t492,000
2026-12-09\t사과\t후지\t10kg 상자\t출하자 D\t30\t29,000\t870,000`;
const sale = `출고일 [3]\t거래처\t품종\t규격\t수량(상자)\t판매 단가(원)\t판매 금액(원)
2026-12-09\t거래처 가 (식당)\t대추방울\t5kg 상자\t15\t13,000\t195,000
2026-12-09\t거래처 나 (과일 가게)\t대추방울\t5kg 상자\t20\t12,500\t250,000
2026-12-09\t거래처 나 (과일 가게)\t설향\t0.5kg 상자\t100\t6,000\t600,000
2026-12-09\t거래처 다 (식당)\t조생귤\t5kg 상자\t40\t10,000\t400,000
2026-12-09\t거래처 가 (식당)\t후지\t10kg 상자\t10\t34,000\t340,000`;
const b = S.readTable(buy, 'buy'), s = S.readTable(sale, 'sale');
ok(b.missing.length === 0 && s.missing.length === 0, `열 알아보기: 낙찰 ${b.mapping.join(',')} / 판매 ${s.mapping.join(',')}`);
let r = S.settle(b.rows, s.rows, 150000);
ok(Math.round(r.profit) === 169500 && (r.rate * 100).toFixed(1) === '9.5', `예시 순이익 ${S.fmt(r.profit)}원 이익률 ${(r.rate * 100).toFixed(1)}% (시트 169,500원 9.5%)`);
ok(r.soldAmt === 1785000 && Math.round(r.soldCost) === 1465500, `판매 ${S.fmt(r.soldAmt)} 원가 ${S.fmt(r.soldCost)} (시트 1,785,000 / 1,465,500)`);
const ga = r.customers.find((c) => c.name.startsWith('거래처 가'));
const rc = S.receipt(ga, '12/09');
ok(ga.total === 535000 && rc.includes('합계 535,000원'), `거래처 가 영수증 합계 535,000원\n${rc}`);

// 2) 품종 20개, 품종마다 1~4줄, 규격 2가지 섞기, 소수 단가. 합계가 낙찰 내역 합계와 같은지
const names = ['대추방울','설향','조생귤','후지','신고','샤인머스캣','캠벨','감홍','부사','한라봉','천혜향','레드향','방울토마토','완숙토마토','참외','수박','블루베리','키위','단감','홍시'];
let lines = ['품종\t규격\t수량\t단가\t금액'], sumAll = 0, seed = 7;
const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
const saleLines = ['거래처\t품종\t규격\t수량\t단가\t금액'];
names.forEach((n, i) => {
  const k = 1 + (i % 4);
  for (let j = 0; j < k; j++) {
    const spec = j % 2 ? '10kg 상자' : '5kg 상자';
    const q = 1 + Math.floor(rnd() * 80), p = 1000 + Math.floor(rnd() * 50000);
    lines.push(`${n}\t${spec}\t${q}\t${p.toLocaleString()}\t${(q * p).toLocaleString()}`); sumAll += q * p;
    if (j === 0) saleLines.push(`거래처 ${'가나다라'[i % 4]}\t${n}\t${spec}\t${Math.ceil(q / 2)}\t${p + 900}\t${(Math.ceil(q / 2) * (p + 900)).toLocaleString()}`);
  }
});
lines.push(`합계\t\t\t\t${sumAll.toLocaleString()}`);
const b20 = S.readTable(lines.join('\n'), 'buy'), s20 = S.readTable(saleLines.join('\n'), 'sale');
r = S.settle(b20.rows, s20.rows, 0);
const groupSum = r.groups.reduce((a, g) => a + g.boughtAmt, 0);
const nVar = new Set(r.groups.map((g) => g.variety)).size;
ok(nVar === 20 && b20.rows.length === lines.length - 2, `품종 ${nVar}개, 묶음 ${r.groups.length}개, 줄 ${b20.rows.length}개 모두 읽음 (합계 줄 ${b20.totals.length}개는 뺌)`);
ok(groupSum === sumAll && r.buyLineSum === sumAll && b20.totals[0].amount === sumAll, `품종별 산 금액 합 ${S.fmt(groupSum)} = 낙찰 내역 합계 ${S.fmt(sumAll)} = 붙여 넣은 합계 줄 ${S.fmt(b20.totals[0].amount)}`);
const custSum = r.customers.reduce((a, c) => a + c.total, 0);
ok(custSum === r.allSaleAmt && r.unmatched.length === 0, `거래처별 합계의 합 ${S.fmt(custSum)} = 판매 합계 ${S.fmt(r.allSaleAmt)}, 못 맞춘 줄 ${r.unmatched.length}`);

// 3) 열 순서를 뒤섞고 다른 이름을 써도 (농협 열 순서 [미확인] 대비)
const shuffled = `낙찰금액\t수량\t품명\t출하주\t단위\t낙찰가\t낙찰일자
420,000\t40\t대추방울\tA\t5kg 상자\t10,500\t2026-12-09
576,000\t120\t설향\tB\t.5kg 상자\t4,800\t2026-12-09`;
const bs = S.readTable(shuffled, 'buy');
ok(bs.missing.length === 0 && bs.sum === 996000, `뒤섞인 열: ${bs.header.map((h, i) => h + '→' + bs.mapping[i]).join(', ')} 합 ${S.fmt(bs.sum)}`);
const s2 = S.readTable(`거래처\t품종\t규격\t수량\t단가\n가게\t대추방울토마토\t5kg 상자\t10\t13,000\n가게\t설향\t0.5kg 상자\t10\t6,000`, 'sale');
r = S.settle(bs.rows, s2.rows, 0);
ok(r.unmatched.length === 1 && r.unmatched[0].candidates[0].label === '대추방울 5kg 상자', `글자가 다른 줄 짚기: '${r.unmatched[0].sale.variety}' → 후보 '${r.unmatched[0].candidates[0].label}', '.5kg'와 '0.5kg'는 같게 봄`);
const al = {}; al[r.unmatched[0].key] = r.unmatched[0].candidates[0].key;
r = S.settle(bs.rows, s2.rows, 0, al);
ok(r.unmatched.length === 0 && r.soldAmt === 190000, `사람이 묶으면 계산에 들어감: 판매 ${S.fmt(r.soldAmt)}`);

// 4) 휴대폰에서 한 칸이 한 줄씩 붙는 경우
const oneCol = ['품종', '규격', '수량', '금액', '대추방울', '5kg 상자', '40', '420,000', '설향', '0.5kg 상자', '120', '576,000'].join('\n');
const bo = S.readTable(oneCol, 'buy');
ok(bo.how === '한 줄에 한 칸' && bo.rows.length === 2 && bo.sum === 996000, `한 줄에 한 칸: ${bo.rows.length}줄, 합 ${S.fmt(bo.sum)}`);

// 5) 머리줄이 없으면 계산하지 않고 열을 고르게 함
const nh = S.readTable('대추방울\t5kg 상자\t40\t420,000', 'buy');
ok(!nh.headerFound && nh.missing.length > 0 && nh.rows.length === 0, `머리줄 없음 → 고르기 전에는 계산 안 함 (모자란 열: ${nh.missing.join(',')})`);
const nh2 = S.readTable('대추방울\t5kg 상자\t40\t420,000', 'buy', ['variety', 'spec', 'qty', 'amount']);
ok(nh2.rows.length === 1 && nh2.sum === 420000, '열을 고르면 계산함');
// 6) 12/14 오정 경매 평균과 비교: 무게 읽기, 품목 키 찾기, 같은 무게끼리만 물량 가중 평균
ok(S.kgOf('10kg 39개') === 10 && S.kgOf('0.5kg 상자') === 0.5 && S.kgOf('.5kg') === 0.5 && S.kgOf('500g') === 0.5 && isNaN(S.kgOf('특')), '규격에서 무게(kg) 읽기');
const LIST = [['0601', '사과', '', '과실류'], ['060193', '시나노골드', '사과', '과실류'], ['060103', '후지', '사과', '과실류'], ['9901', '기타', '', 'x'], ['9902', '기타', '', 'y']];
const k1 = S.siseKey('시나노골드', '', LIST, {}), k2 = S.siseKey('부사', '사과', LIST, { '부사': '후지' }), k3 = S.siseKey('홍옥', '사과', LIST, {}), k4 = S.siseKey('기타', '', LIST, {});
ok(k1 && k1.key === '060193' && k2 && k2.key === '060103' && k3 && k3.key === '0601' && k4 === null, '품종 → 이름표 키 (별명·품목 전체·같은 이름 여럿이면 안 고름)');
const g = { variety: '시나노골드', spec: '10kg 39개', avgCost: 31000 };
const m = S.siseMatch(g, k1, [{ variety: '시나노골드', unit: '10kg 상자', avg: 30000, qty: 100 }, { variety: '시나노골드', unit: '10kg 상자', avg: 27000, qty: 50 }, { variety: '시나노골드', unit: '5kg 상자', avg: 15000, qty: 80 }]);
ok(m.ok && m.avg === 29000 && m.qty === 150 && m.diff === 2000, `같은 무게끼리 가중 평균 29,000 · 차이 +2,000 (${S.fmt(m.avg)}, ${S.fmt(m.diff)})`);
ok(!S.siseMatch({ variety: '시나노골드', spec: '특', avgCost: 1 }, k1, [{ unit: '10kg 상자', avg: 1, qty: 1 }]).ok, '무게 없는 규격은 비교 안 함');
ok(!S.siseMatch(g, k1, [{ variety: '시나노골드', unit: '5kg 상자', avg: 1, qty: 1 }]).ok, '무게가 다르면 비교 안 함');
const mw = S.siseMatch({ variety: '홍옥', spec: '10kg', avgCost: 20000 }, k3, [{ variety: '홍옥', unit: '10kg 상자', avg: 21000, qty: 10 }, { variety: '후지', unit: '10kg 상자', avg: 40000, qty: 90 }]);
ok(mw.ok && mw.avg === 21000, '품목 전체 키면 같은 품종 줄만 씀');
ok(!S.siseMatch(g, null, []).ok && !S.siseMatch(g, k1, []).ok, '이름표에 없거나 그날 기록이 없으면 비교 안 함');

console.log(fail ? `실패 ${fail}개` : '모두 통과');
process.exit(fail ? 1 : 0);
