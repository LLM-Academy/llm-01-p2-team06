// 정산 '파일 넣기' 시험: 화면이 쓰는 settle-file.js·settle-core.js·엑셀/PDF 도구를 그대로 Node에서 돌린다.
//   node tests/make-settle-samples.cjs   (예시 파일을 다시 만들 때만)
//   node tests/settle-file-test.mjs
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { pathToFileURL, fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = path.join(ROOT, 'site');
const ctx = { TextDecoder, URL, Promise, console, SETTLE_FILE_DEBUG: process.env.DEBUG }; vm.createContext(ctx);
for (const f of ['settle-core.js', 'settle-file.js', 'vendor/xlsx.full.min.js']) vm.runInContext(fs.readFileSync(path.join(SITE, f), 'utf8'), ctx, { filename: f });
const S = ctx.Settle, F = ctx.SettleFile;
const pdfjs = await import(pathToFileURL(path.join(SITE, 'vendor/pdfjs/pdf.min.mjs')).href);
pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(path.join(SITE, 'vendor/pdfjs/pdf.worker.min.mjs')).href;
F.setLoaders({ xlsx: () => Promise.resolve(ctx.XLSX), pdf: () => Promise.resolve(pdfjs), cmapUrl: () => path.join(SITE, 'vendor/pdfjs/cmaps') + '/' });

let fail = 0; const ok = (c, m) => { console.log((c ? '통과 ' : '실패 ') + m); if (!c) fail++; };
const load = (dir, name) => F.readFile({ name, bytes: new Uint8Array(fs.readFileSync(path.join(ROOT, dir, name))) });
const settleOf = (buyText, saleText, other = 0) => {
  const b = S.readTable(buyText, 'buy'), s = saleText ? S.readTable(saleText, 'sale') : null;
  return { b, s, r: S.settle(b.rows, s ? s.rows : [], other) };
};

// 1) 화면 예시 두 파일(xlsx) → 붙여넣기 예시와 같은 정산 (기타 비용 150,000원이면 169,500원 · 9.5%)
const buy = await load('site/assets/sample', 'sample-buy.xlsx');
const sale = await load('site/assets/sample', 'sample-sales.xlsx');
ok(buy.how === '엑셀' && buy.kind === 'buy' && sale.kind === 'sale', `파일 종류 알아보기: 낙찰 내역(${buy.kind}) · 판매 장부(${sale.kind}, 거래처 열이 있음)`);
ok(sale.sheets.length === 2 && sale.sheets[sale.pick].name === '판매', `시트가 둘이면 표가 있는 시트를 고름: ${sale.sheets[sale.pick].name}`);
const bt = buy.sheets[buy.pick].text, st = sale.sheets[sale.pick].text;
ok(bt.split('\n')[0] === '낙찰 내역 조회 (예시)' && /\t/.test(bt), '엑셀 → 탭으로 나눈 글 (제목 줄도 그대로, 머리줄은 정산 코드가 찾음)');
ok(/^2026-12-09\t/m.test(bt), '엑셀 날짜 칸 → 2026-12-09');
let { b, s, r } = settleOf(bt, st, 150000);
ok(b.missing.length === 0 && s.missing.length === 0 && b.rows.length === 4 && s.rows.length === 5, `열을 다 알아봄, 낙찰 4줄 · 판매 5줄 (합계 줄은 따로: 낙찰 ${b.totals.length}, 판매 ${s.totals.length})`);
ok(Math.round(r.profit) === 169500 && (r.rate * 100).toFixed(1) === '9.5', `예시 파일 순이익 ${S.fmt(r.profit)}원 · ${(r.rate * 100).toFixed(1)}% = 붙여넣기 예시와 같음`);
ok(Math.round(b.totals[0].amount) === Math.round(b.sum), `파일의 합계 줄 ${S.fmt(b.totals[0].amount)}원 = 읽은 줄의 합`);

// 2) 다른 형식도 같은 숫자
const want = S.fmt(b.sum);
for (const [name, how] of [['buy.xls', '엑셀'], ['buy-euckr.csv', 'CSV'], ['buy-web-euckr.xls', '웹 표']]) {
  const f = await load('tests/settle-files', name);
  const t = S.readTable(f.sheets[f.pick].text, 'buy');
  ok(f.how === how && t.missing.length === 0 && t.rows.length === 4 && S.fmt(t.sum) === want && t.rows[0].variety === '대추방울',
    `${name} (${how}) → 4줄, 합계 ${S.fmt(t.sum)}원, 한글 '${t.rows[0].variety}'`);
}
const csvS = await load('tests/settle-files', 'sales-utf8bom.csv');
ok(csvS.kind === 'sale' && S.readTable(csvS.sheets[0].text, 'sale').rows.length === 5, 'UTF-8(BOM) CSV 판매 장부 → 5줄');

// 3) PDF (글자 있는 것): 한 쪽 판매 장부, 여러 쪽 낙찰 내역
const pS = await load('tests/settle-files', 'sales.pdf');
const tS = S.readTable(pS.sheets[0].text, 'sale');
ok(pS.how === 'PDF' && pS.kind === 'sale' && tS.missing.length === 0 && tS.rows.length === 5 && tS.sum === 1785000,
  `판매 장부 PDF → 5줄, 판매 합계 ${S.fmt(tS.sum)}원 (1,785,000원)`);
ok(tS.rows[1].customer === '거래처 나 (과일 가게)' && tS.rows[1].spec === '5kg 상자', `PDF 칸 맞추기: 거래처 '${tS.rows[1].customer}', 규격 '${tS.rows[1].spec}'`);
r = S.settle(b.rows, tS.rows, 150000);
ok(Math.round(r.profit) === 169500, `엑셀 낙찰 내역 + PDF 판매 장부 → 순이익 ${S.fmt(r.profit)}원`);
const pB = await load('tests/settle-files', 'buy-many.pdf');
const exp = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/settle-files/buy-many.expect.json'), 'utf8'));
const tB = S.readTable(pB.sheets[0].text, 'buy');
ok(tB.missing.length === 0 && tB.rows.length === exp.lines && tB.sum === exp.sum && tB.qtySum === exp.qty,
  `여러 쪽 PDF(쪽마다 머리줄) → ${tB.rows.length}줄 / ${exp.lines}줄, 합계 ${S.fmt(tB.sum)}원 / ${S.fmt(exp.sum)}원`);
ok(tB.rows.some((x) => x.shipper === '') && tB.rows.every((x) => /kg 상자$/.test(x.spec)), '출하자 빈 칸이 있어도 칸이 밀리지 않음 (규격 칸이 모두 규격)');
ok(tB.totals.length >= 1 && tB.totals.every((t) => Math.round(t.amount) === exp.sum), `PDF 합계 줄(쪽마다 ${tB.totals.length}번 나옴)도 알아보고 읽은 줄의 합과 맞춰 봄`);

// 4) PDF 칸 맞추기만 따로 (오른쪽 맞춤 숫자, 빈 칸, 쪽 제목)
const it = (str, x, y, w = 30, h = 10) => ({ str, x, y, w, h });
const rows = F.pdfRows([[it('제목 낙찰 내역', 10, 800, 80), it('품종', 10, 700), it('규격', 80, 700), it('출하자', 150, 700), it('수량', 220, 700), it('금액', 290, 700),
  it('설향', 10, 680), it('0.5kg 상자', 80, 680, 50), it('12', 240, 680, 10), it('576,000', 285, 680, 35),
  it('후지', 10, 660), it('10kg', 80, 660, 20), it('상자', 103, 660, 20), it('출하자 D', 150, 660, 40), it('30', 238, 660, 12), it('870,000', 286, 660, 34)],
  [it('2쪽', 10, 800), it('품종', 10, 700), it('규격', 80, 700), it('출하자', 150, 700), it('수량', 220, 700), it('금액', 290, 700), it('감홍', 10, 680), it('5kg', 80, 680, 20), it('1', 245, 680, 5), it('9,000', 290, 680, 25)]]);
ok(JSON.stringify(rows) === JSON.stringify([['품종', '규격', '출하자', '수량', '금액'], ['설향', '0.5kg 상자', '', '12', '576,000'], ['후지', '10kg 상자', '출하자 D', '30', '870,000'], ['감홍', '5kg', '', '1', '9,000']]),
  'PDF 글자 조각 → 머리줄 기준 칸 (빈 칸 유지, 띄어 쓴 조각 합치기, 다음 쪽 제목·머리줄 버리기)');

// 4-2) 상인이 쓰는 도매정산시트 (CSV, 출하자 가림). 이름 없는 열·₩ 금액·빈 양식 줄·거래처 수량 열(도마·송촌)
{
  const d = await F.readFile({ name: 'dome.csv', bytes: new Uint8Array(fs.readFileSync(path.join(ROOT, 'tests/settle-files/dome-sheet-masked.csv'))) });
  ok(d.kind === 'buy', `도매정산시트는 낙찰(매입) 표로 알아봄 (${d.kind})`);
  const t = S.readTable(d.sheets[d.pick].text, 'buy');
  ok(!t.missing.length && t.rows.length === 65 && Math.round(t.sum) === 24107100 && t.qtySum === 2120,
    `65줄 · 합계 ${S.fmt(t.sum)}원 · 수량 ${t.qtySum} (시트에서 손으로 센 값 24,107,100원 · 2120)`);
  ok(t.skipped.length === 0 && t.blank > 0, `빈 양식 줄 ${t.blank}개는 못 읽은 줄로 세지 않음`);
  ok(t.rows.every((r) => r.qty * r.price === r.amount), '모든 줄 수량×단가 = 금액 (₩ 붙은 값 읽기)');
  ok(JSON.stringify(t.split.map((x) => x.name)) === '["도마","송촌"]', `거래처 수량 열 찾기: ${t.split.map((x) => x.name).join('·')} (이름 없는 남은·합계 열은 뺌)`);
  const ss = S.splitSales(t);
  const q = (c) => ss.filter((x) => x.customer === c).reduce((a, x) => a + x.qty, 0);
  ok(ss.length === 33 && q('도마') === 295 && q('송촌') === 353, `판 것 ${ss.length}줄 (도마 ${q("도마")} · 송촌 ${q("송촌")}상자, 시트에서 센 값과 같음)`);
  const jo = ss.find((x) => x.customer === '도마' && x.variety === '조생귤' && /5kgL/.test(x.spec));
  ok(jo && jo.qty === 30, '같은 거래처·품종·규격은 한 줄로 (도마 조생귤 5kgL 30)');
  const r = S.settle(t.rows, ss.map((x) => ({ customer: x.customer, variety: x.variety, spec: x.spec, qty: x.qty, price: NaN, amount: NaN })).filter((x) => isFinite(x.price)), 0);
  ok(r.groups.length > 0 && r.soldAmt === 0, '단가를 안 넣은 줄은 판 금액에 안 들어감');
}

// 4-2) 대전공판장 '외상판매내역서' (12/14 사용자 파일, 이름 가림): 공판장이 '판매'라고 적은 사장님의 산 내역
{
  const f = await load('tests/settle-files', 'nh-credit-sale-masked.csv');
  const t = S.readTable(f.sheets[f.pick].text, f.kind);
  ok(f.kind === 'buy' && t.missing.length === 0 && t.rows.length === 26 && t.sum === 7602200 && t.qtySum === 473,
    `외상판매내역서 → 낙찰 내역(산 것) 26줄 · 7,602,200원 · 473 (문서 합계와 같음)`);
  ok(t.totals.length === 1 && t.totals[0].amount === 7602200, "'[합계]' 줄을 합계로 알아봄");
  const sp = (v) => [...new Set(t.rows.filter((r) => r.variety === v).map((r) => r.spec))].join(',');
  ok(sp('극조생감귤') === '5kg M,5kg S,5kg 2L' && sp('대추방울') === '5kg 1등,5kg 2등' && sp('시나노골드') === '10kg 39개',
    `크기·품질 열을 규격에 붙임, 중량 10.0 → 10kg ('없음'은 뺌): 감귤 ${sp('극조생감귤')}`);
  const r = S.settle(t.rows, [], 0);
  const g = (v, s) => r.groups.find((x) => x.variety === v && x.spec === s);
  ok(g('극조생감귤', '5kg 2L').avgCost < 5000 && g('극조생감귤', '5kg S').avgCost === 9500, '등급마다 원가를 따로 (2L 4,871원 · S 9,500원, 섞어 평균 내지 않음)');
  const L = S.ledger(f.sheets[f.pick].rows);
  ok(L && L.prev === 18252000 && L.sold === 16107500 && L.paid === 40000000 && L.now === 18252000,
    `아래쪽 미수금 칸 읽기: 전일 ${S.fmt(L && L.prev)} · 산 것 ${S.fmt(L && L.sold)} · 갚은 돈 ${S.fmt(L && L.paid)} · 남은 외상 ${S.fmt(L && L.now)}`);
  ok(L && !L.ok && L.calc === -5640500 && L.sold !== t.sum, '외상 칸 숫자끼리 안 맞음(계산 −5,640,500 ≠ 18,252,000)과 위 표 합계와 다름을 알아챔');
  const fine = S.ledger([['전일잔액', '판매금액', '회수금액', '금일잔액'], ['1,000,000', '500,000', '300,000', '1,200,000']]);
  ok(fine && fine.ok, '맞는 외상 칸은 그대로 통과 (1,000,000 + 500,000 − 300,000 = 1,200,000)');
}

// 5) 못 읽는 파일
let err = '';
try { await F.readFile({ name: 'x.pdf', bytes: new Uint8Array(Buffer.from('%PDF-1.4\n이건 PDF가 아님')) }); } catch (e) { err = e.message; }
ok(/PDF/.test(err), `깨진 PDF → 쉬운 말: ${err}`);
const noText = await (async () => { try { F.pdfRows([[]]); await Promise.reject(new Error('x')); } catch { return true; } })();
ok(noText, '글자 없는 쪽은 빈 표');
ok(F.sniff(new Uint8Array([0x50, 0x4B, 3, 4])) === 'zip' && F.sniff(new Uint8Array([0xD0, 0xCF, 0x11, 0xE0])) === 'ole' && F.sniff(new TextEncoder().encode('<table><tr>')) === 'html', '파일 앞머리로 종류 알아보기 (xlsx·xls·웹 표)');
ok(JSON.stringify(F.parseDelimited('a,"b,1","c""d"\r\n1,2,3')) === JSON.stringify([['a', 'b,1', 'c"d'], ['1', '2', '3']]), 'CSV 따옴표·쉼표·줄바꿈 처리');
ok(F.decodeText(Uint8Array.from([0xB4, 0xEB, 0xC3, 0xDF])) === '대추', 'UTF-8이 아니면 EUC-KR로 읽음 (대추)');

console.log(fail ? `\n실패 ${fail}개` : '\n모두 통과');
process.exit(fail ? 1 : 0);
