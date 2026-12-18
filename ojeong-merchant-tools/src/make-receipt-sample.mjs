// 정산 '영수증 예시로 해 보기'에 쓰는 만든 예시 판매 영수증 그림 2장 (12/16, docs/intent/ojeong-settle-handwritten-receipt.md)
// 실제 상인 영수증을 따라 그리지 않았다: 이름은 '라 반찬가게'·'마 청과'(만든 이름), 공급자 칸(등록번호·상호·성명·주소·계좌)은 비워 둔다.
// 숫자는 settle-kakao.js 의 EX_RC_ANSWER 와 같아야 한다.
// 쓰는 법: node src/make-receipt-sample.mjs   → site/assets/sample/receipt-ex-1.webp, receipt-ex-2.webp
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = ROOT + 'site/assets/sample/';
const TMP = '/private/tmp/claude-501/receipt-sample/';
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
mkdirSync(TMP, { recursive: true });

const RECEIPTS = [
  { to: '라 반찬가게', total: 190000, rows: [['12/9', '설향 2kg', 8, 14000, 112000], ['12/9', '대추방울 5kg', 6, 13000, 78000]] },
  { to: '마 청과', total: 315000, rows: [['12/9', '후지 10kg', 5, 33000, 165000], ['12/9', '조생귤 5kg', 15, 10000, 150000, true]] },
];
const f = (n) => n.toLocaleString('ko-KR');
// 손글씨 흉내: 글자마다 조금씩 기울기·높이를 다르게 (같은 결과가 나오게 정해진 수열)
let seed = 7;
const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
const ink = (t, blur) => `<span class="ink${blur ? ' blur' : ''}">${[...String(t)].map((ch) => ch === ' ' ? ' ' : `<i style="transform:translateY(${(rnd() * 4 - 2).toFixed(1)}px) rotate(${(rnd() * 8 - 4).toFixed(1)}deg)">${ch}</i>`).join('')}</span>`;

function page(r) {
  const lines = [];
  for (let i = 0; i < 9; i++) {
    const x = r.rows[i];
    lines.push(x ? `<tr><td>${ink(x[0])}</td><td class="l">${ink(x[1])}</td><td>${ink(x[2], x[5])}</td><td class="n">${ink(f(x[3]))}</td><td class="n">${ink(f(x[4]))}</td></tr>`
      : '<tr><td></td><td></td><td></td><td></td><td></td></tr>');
  }
  return `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><style>
  *{box-sizing:border-box;margin:0}
  body{width:900px;height:1200px;background:#E9E4D6;font-family:"Apple SD Gothic Neo","AppleGothic",sans-serif;display:grid;place-items:center}
  .p{width:820px;height:1130px;padding:34px 38px;background:#FBF8EF;color:#B8432F;border:1px solid #D9CDB6;transform:rotate(-.8deg);box-shadow:0 8px 24px rgba(60,40,10,.18)}
  h1{text-align:center;font-size:44px;letter-spacing:.6em;font-weight:800;margin:4px 0 18px}
  .to{display:flex;align-items:flex-end;gap:12px;font-size:26px;border-bottom:2px solid #B8432F;padding-bottom:6px;margin-bottom:16px}
  .to .ink{font-size:38px;min-width:330px}
  table{width:100%;border-collapse:collapse;font-size:20px}
  td,th{border:1.5px solid #B8432F;padding:0 8px;height:44px}
  th{font-weight:700;background:rgba(184,67,47,.06)}
  .sup td{height:42px}.sup .k{width:96px;text-align:center;font-weight:700}
  .sum td{height:56px}
  .list td{height:50px;text-align:center}.list td.l{text-align:left}.list td.n{text-align:right}
  .ink{color:#1F3E96;font-family:"AppleGothic","Apple SD Gothic Neo",sans-serif;font-size:27px;font-weight:600;letter-spacing:.02em;transform:skewX(-9deg);display:inline-block}
  .ink i{display:inline-block;font-style:normal}
  .blur{filter:blur(1.6px);opacity:.75}
  .foot{display:flex;justify-content:space-between;margin-top:16px;font-size:22px}
  .stamp{position:absolute;right:70px;top:150px;padding:6px 14px;border:3px solid #E0782A;color:#E0782A;font-size:24px;font-weight:800;transform:rotate(-8deg);border-radius:8px;background:rgba(255,255,255,.4)}
  </style></head><body><div class="p" style="position:relative">
  <h1>영수증</h1><span class="stamp">만든 예시</span>
  <div class="to">${ink(r.to)}<span>귀하</span></div>
  <table class="sup"><tr><td class="k" rowspan="4" style="width:40px;writing-mode:vertical-rl;letter-spacing:.5em">공급자</td><td class="k">등록번호</td><td colspan="3"></td></tr>
  <tr><td class="k">상 호</td><td></td><td class="k">성 명</td><td></td></tr>
  <tr><td class="k">주 소</td><td colspan="3"></td></tr>
  <tr><td class="k">업 태</td><td></td><td class="k">종 목</td><td></td></tr></table>
  <table class="sum" style="margin-top:12px"><tr><th style="width:30%">작성년월일</th><th>공급대가총액</th><th style="width:22%">비고</th></tr>
  <tr><td style="text-align:center">${ink('2026. 12. 9')}</td><td style="text-align:right">${ink('₩ ' + f(r.total))}</td><td></td></tr></table>
  <p style="text-align:center;margin:12px 0 8px;font-size:22px">위 금액을 영수(청구)함</p>
  <table class="list"><tr><th style="width:13%">월일</th><th>품 목</th><th style="width:12%">수량</th><th style="width:18%">단가</th><th style="width:22%">공급대가(금액)</th></tr>
  ${lines.join('\n')}
  <tr><th colspan="4">합 계</th><td class="n">${ink(f(r.total))}</td></tr></table>
  </div></body></html>`;
}

RECEIPTS.forEach((r, i) => {
  const html = TMP + `r${i + 1}.html`, png = TMP + `r${i + 1}.png`;
  writeFileSync(html, page(r));
  execFileSync(CHROME, ['--headless=new', '--hide-scrollbars', '--force-device-scale-factor=1', `--user-data-dir=${TMP}prof`, `--screenshot=${png}`, '--window-size=900,1200', 'file://' + html], { stdio: 'ignore' });
  execFileSync('cwebp', ['-quiet', '-q', '78', png, '-o', OUT + `receipt-ex-${i + 1}.webp`]);
  console.log(OUT + `receipt-ex-${i + 1}.webp`);
});
rmSync(TMP, { recursive: true, force: true });
