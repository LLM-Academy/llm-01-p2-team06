// 정산 '파일 넣기' 예시 파일 만들기 (예시 숫자, 실제 장사 숫자 아님). 실제 농협 파일 모양은 [미확인]이라
// 지금 붙여넣기 해석이 받는 열 이름에 맞춰 만든다. 위에 제목 줄, 아래 합계 줄을 일부러 넣었다.
//   node tests/make-settle-samples.cjs          → site/assets/sample/, 아티팩트/assets/sample/, tests/settle-files/
// PDF는 이 맥의 Chrome으로 인쇄해 만든다 (Chrome이 없으면 PDF만 건너뜀).
const fs = require('fs'), path = require('path'), vm = require('vm'), { execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '..');
const ctx = {}; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'site/vendor/xlsx.full.min.js'), 'utf8'), ctx);
const XLSX = ctx.XLSX, cptable = ctx.cptable;
const VDate = vm.runInContext('Date', ctx);   // 엑셀 도구와 같은 쪽의 Date 라야 날짜 칸으로 들어간다

const BUY_HEAD = ['경매일', '품목', '품종', '규격', '출하자', '수량(상자)', '낙찰 단가(원)', '낙찰 금액(원)'];
const BUY = [
  ['2026-12-09', '방울토마토', '대추방울', '5kg 상자', '출하자 A', 40, 10500, 420000],
  ['2026-12-09', '딸기', '설향', '0.5kg 상자', '출하자 B', 120, 4800, 576000],
  ['2026-12-09', '감귤', '조생귤', '5kg 상자', '출하자 C', 60, 8200, 492000],
  ['2026-12-09', '사과', '후지', '10kg 상자', '출하자 D', 30, 29000, 870000]];
const SALE_HEAD = ['출고일', '거래처', '품종', '규격', '수량', '판매 단가', '판매 금액'];
const SALE = [
  ['2026-12-09', '거래처 가 (식당)', '대추방울', '5kg 상자', 15, 13000, 195000],
  ['2026-12-09', '거래처 나 (과일 가게)', '대추방울', '5kg 상자', 20, 12500, 250000],
  ['2026-12-09', '거래처 나 (과일 가게)', '설향', '0.5kg 상자', 100, 6000, 600000],
  ['2026-12-09', '거래처 다 (식당)', '조생귤', '5kg 상자', 40, 10000, 400000],
  ['2026-12-09', '거래처 가 (식당)', '후지', '10kg 상자', 10, 34000, 340000]];
const sum = (rows, i) => rows.reduce((a, r) => a + r[i], 0);
const buyAoa = [['낙찰 내역 조회 (예시)'], ['조회 기간: 2026-12-09 ~ 2026-12-09'], [], BUY_HEAD, ...BUY, ['합계', '', '', '', '', sum(BUY, 5), '', sum(BUY, 7)]];
const saleAoa = [SALE_HEAD, ...SALE, ['합계', '', '', '', sum(SALE, 4), '', sum(SALE, 6)]];

function book(sheets) {
  const wb = XLSX.utils.book_new();
  sheets.forEach(([name, aoa]) => {
    const ws = XLSX.utils.aoa_to_sheet(aoa.map((r) => r.map((c) => (/^\d{4}-\d{2}-\d{2}$/.test(c) ? new VDate(c + 'T00:00:00') : c))), { cellDates: true, dateNF: 'yyyy-mm-dd' });
    XLSX.utils.book_append_sheet(wb, ws, name);
  });
  return wb;
}
const write = (file, data) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, data); console.log('만듦', path.relative(ROOT, file), data.length + '바이트'); };
const xlsx = (wb, type) => Buffer.from(XLSX.write(wb, { type: 'array', bookType: type }));

// 화면 '예시 파일로 해 보기'와 따라 하기에서 받는 두 파일
const buyBook = book([['낙찰내역', buyAoa]]);
const saleBook = book([['메모', [['이 장부는 예시입니다'], ['실제 거래처가 아닙니다']]], ['판매', saleAoa]]);   // 둘째 시트가 표: 시트 고르기 시험
for (const dir of ['site/assets/sample', '아티팩트/assets/sample']) {
  write(path.join(ROOT, dir, 'sample-buy.xlsx'), xlsx(buyBook, 'xlsx'));
  write(path.join(ROOT, dir, 'sample-sales.xlsx'), xlsx(saleBook, 'xlsx'));
}

// 시험용 여러 형식
const T = path.join(ROOT, 'tests/settle-files');
write(path.join(T, 'buy.xls'), xlsx(buyBook, 'biff8'));
const csv = (aoa) => aoa.map((r) => r.map((c) => { const s = String(c ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(',')).join('\r\n');
const buyCsv = csv(buyAoa.map((r) => r.map((c) => (typeof c === 'number' && c >= 1000 ? c.toLocaleString('en-US') : c))));   // 쉼표 든 금액은 따옴표로
write(path.join(T, 'buy-euckr.csv'), Buffer.from(cptable.utils.encode(949, buyCsv)));
write(path.join(T, 'sales-utf8bom.csv'), Buffer.concat([Buffer.from([0xEF, 0xBB, 0xBF]), Buffer.from(csv(saleAoa), 'utf8')]));
const htmlTable = (aoa, enc) => `<html><head><meta http-equiv="Content-Type" content="text/html; charset=${enc}"></head><body><table border="1">` +
  aoa.map((r) => '<tr>' + r.map((c) => `<td>${typeof c === 'number' ? c.toLocaleString('en-US') : c}</td>`).join('') + '</tr>').join('') + '</table></body></html>';
write(path.join(T, 'buy-web-euckr.xls'), Buffer.from(cptable.utils.encode(949, htmlTable(buyAoa, 'euc-kr'))));

// PDF: 한 쪽짜리 판매 장부, 여러 쪽짜리 낙찰 내역(머리줄이 쪽마다 다시 나옴, 빈 칸 섞임)
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
function pdf(name, title, head, rows, foot) {
  if (!fs.existsSync(CHROME)) { console.log('Chrome 없음: PDF 건너뜀'); return; }
  const num = (c) => (typeof c === 'number' ? c.toLocaleString('en-US') : c);
  const html = `<!doctype html><meta charset="utf-8"><style>body{font:11px sans-serif}table{border-collapse:collapse;width:100%}td,th{border:1px solid #999;padding:3px 6px}td.n{text-align:right}</style>
<h3>${title}</h3><p>예시 숫자입니다. 실제 장사 숫자가 아닙니다.</p><table><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>` +
    rows.map((r) => '<tr>' + r.map((c) => `<td class="${typeof c === 'number' ? 'n' : ''}">${num(c)}</td>`).join('') + '</tr>').join('') +
    `</tbody><tfoot><tr>${foot.map((c) => `<td class="n">${num(c)}</td>`).join('')}</tr></tfoot></table>`;
  const tmp = path.join(require('os').tmpdir(), 'settle-sample-' + process.pid + '.html');
  fs.writeFileSync(tmp, html);
  const out = path.join(T, name);
  execFileSync(CHROME, ['--headless=new', '--disable-gpu', '--no-pdf-header-footer', '--print-to-pdf=' + out, 'file://' + tmp], { stdio: 'ignore' });
  fs.unlinkSync(tmp);
  console.log('만듦', path.relative(ROOT, out), fs.statSync(out).size + '바이트');
}
pdf('sales.pdf', '판매 장부 (예시)', SALE_HEAD, SALE, ['합계', '', '', '', sum(SALE, 4), '', sum(SALE, 6)]);
// 품종 20개 × 1~4줄 → 여러 쪽. 출하자 칸이 빈 줄도 섞는다 (칸이 밀리지 않는지)
const names = ['대추방울', '설향', '조생귤', '후지', '신고', '샤인머스캣', '캠벨', '감홍', '부사', '한라봉', '천혜향', '레드향', '방울토마토', '완숙토마토', '참외', '수박', '블루베리', '키위', '단감', '홍시'];
let seed = 11; const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
const many = [];
names.forEach((n, i) => { for (let j = 0; j < 1 + (i % 4); j++) { const q = 1 + Math.floor(rnd() * 80), p = 1000 + Math.floor(rnd() * 500) * 100; many.push(['2026-12-09', '과일', n, j % 2 ? '10kg 상자' : '5kg 상자', j % 3 === 2 ? '' : '출하자 ' + (i + 1), q, p, q * p]); } });
pdf('buy-many.pdf', '낙찰 내역 조회 (예시)', BUY_HEAD, many, ['합계', '', '', '', '', sum(many, 5), '', sum(many, 7)]);
write(path.join(T, 'buy-many.expect.json'), Buffer.from(JSON.stringify({ lines: many.length, sum: sum(many, 7), qty: sum(many, 5) })));
