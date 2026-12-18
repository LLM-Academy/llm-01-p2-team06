// 정산 '파일로 한 번에 넣기' 칸의 시트 작성 예시 그림이 실제로 읽히는 모양인지 보는 시험.
// settle.html 안의 예시 표(.sheetpic)를 그대로 뽑아 CSV·엑셀 파일로 만들고, 화면이 쓰는 settle-file.js·settle-core.js로 읽는다.
//   node tests/settle-sheet-example-test.mjs
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = path.join(ROOT, 'site');
const ctx = { TextDecoder, URL, Promise, console }; vm.createContext(ctx);
for (const f of ['settle-core.js', 'settle-file.js', 'vendor/xlsx.full.min.js']) vm.runInContext(fs.readFileSync(path.join(SITE, f), 'utf8'), ctx, { filename: f });
const S = ctx.Settle, F = ctx.SettleFile, XLSX = ctx.XLSX;
F.setLoaders({ xlsx: () => Promise.resolve(XLSX), pdf: () => Promise.reject(new Error('PDF 안 씀')), cmapUrl: () => '' });

let fail = 0; const ok = (c, m) => { console.log((c ? '통과 ' : '실패 ') + m); if (!c) fail++; };

// 예시 표 뽑기: 줄 번호 칸(th)은 빼고 td 글자만
const tableOf = (file) => {
  const html = fs.readFileSync(path.join(ROOT, file), 'utf8');
  const m = html.match(/<figure class="sheetpic"[^>]*>[\s\S]*?<tbody>([\s\S]*?)<\/tbody>/);
  if (!m) return null;
  return [...m[1].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((r) => [...r[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => c[1].trim()));
};
const aoa = tableOf('site/settle.html');
ok(aoa && aoa.length >= 3, `site/settle.html 예시 표를 찾음 (${aoa ? aoa.length : 0}줄)`);
ok(JSON.stringify(tableOf('아티팩트/settle.html')) === JSON.stringify(aoa), '아티팩트/settle.html 예시 표가 site 와 같음');

const csv = (rows) => rows.map((r) => r.map((c) => (/[",\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c)).join(',')).join('\r\n');
const num = (c) => (/^[\d,]+$/.test(c) ? Number(c.replace(/,/g, '')) : c);
const read = (name, bytes) => F.readFile({ name, bytes: new Uint8Array(bytes) });
const total = aoa.find((r) => r[0] === '합계');
const head = aoa[0], data = aoa.filter((r) => r !== head && r !== total);
const col = (name) => head.indexOf(name);

// 1) 그림 그대로 CSV (구글 시트 CSV 내려받기 모양, 쉼표 든 숫자는 따옴표)
const f1 = await read('판매장부.csv', Buffer.from(csv(aoa), 'utf8'));
const t1 = S.readTable(f1.sheets[f1.pick].text, 'sale');
ok(f1.kind === 'sale', '거래처 열이 있어서 판매 · 거래처 장부로 알아봄');
ok(t1.missing.length === 0 && t1.rows.length === data.length, `열 이름을 다 알아보고 ${t1.rows.length}줄을 읽음 (합계 줄은 따로)`);
ok(total && Math.round(t1.sum) === num(total[col('판매 금액')]), `읽은 판매 합계 ${S.fmt(t1.sum)}원 = 그림의 합계 줄`);
ok(t1.rows[1].customer === data[1][col('거래처')] && t1.rows[1].spec === data[1][col('규격')], `거래처 '${t1.rows[1].customer}' · 규격 '${t1.rows[1].spec}'`);

// 2) 같은 표를 엑셀(xlsx)로 (구글 시트 → Microsoft Excel 내려받기 모양: 숫자는 숫자 칸)
const wb = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa.map((r) => r.map(num))), '시트1');
const f2 = await read('판매장부.xlsx', XLSX.write(wb, { type: 'array', bookType: 'xlsx' }));
const t2 = S.readTable(f2.sheets[f2.pick].text, 'sale');
ok(f2.kind === 'sale' && t2.missing.length === 0 && Math.round(t2.sum) === Math.round(t1.sum), `엑셀로 받아도 같은 합계 ${S.fmt(t2.sum)}원`);

// 3) 안내 1번: 출고일 · 판매 금액 열은 없어도 됨 (거래처 · 품종 · 규격 · 수량 · 판매 단가만)
const keep = ['거래처', '품종', '규격', '수량', '판매 단가'].map(col);
const slim = [head, ...data].map((r) => keep.map((i) => r[i]));
const f3 = await read('판매장부_최소.csv', Buffer.from(csv(slim), 'utf8'));
const t3 = S.readTable(f3.sheets[f3.pick].text, 'sale');
ok(f3.kind === 'sale' && t3.missing.length === 0 && Math.round(t3.sum) === Math.round(t1.sum), `출고일 · 판매 금액 없이도 읽힘 (수량 × 단가 = ${S.fmt(t3.sum)}원)`);

// 4) 화면 예시 낙찰 내역과 함께 정산하면 원가가 다 맞음 (품종 · 규격 글자가 낙찰 내역과 같음)
const buy = await read('sample-buy.xlsx', fs.readFileSync(path.join(SITE, 'assets/sample/sample-buy.xlsx')));
const b = S.readTable(buy.sheets[buy.pick].text, 'buy');
const r = S.settle(b.rows, t1.rows, 150000);
ok(!(r.unmatched && r.unmatched.length), '판 것 모든 줄이 낙찰 품종 · 규격과 맞음');
ok(Math.round(r.profit) === 169500, `예시 낙찰 내역 + 그림 장부 → 순이익 ${S.fmt(r.profit)}원 ('예시 파일로 해 보기'와 같음)`);

// 5) '이 예시 장부 파일 받기'가 가리키는 파일이 두 폴더에 다 있음
for (const d of ['site', '아티팩트']) ok(fs.existsSync(path.join(ROOT, d, 'assets/sample/sample-sales.xlsx')), `${d}/assets/sample/sample-sales.xlsx 있음`);

console.log(fail ? `\n실패 ${fail}개` : '\n모두 통과');
process.exit(fail ? 1 : 0);
