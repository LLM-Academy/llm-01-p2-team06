// 진짜 AI로 시연 사진을 돌려 정답과 맞춰 본다. 요금이 나가므로 --yes 를 붙여야 돈다.
//   ANTHROPIC_API_KEY 를 이 맥 환경에 넣은 뒤:  node tests/receipt-real-check.mjs --yes [사진폴더]
//   기본 폴더: 시연사진/영수증 (정답.json 과 같이). 정답이 없는 사진(실제 영수증)은 결과만 보여 준다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = fileURLToPath(new URL('..', import.meta.url));
if (!process.argv.includes('--yes')) { console.log('요금이 나가요 (Opus 5.5 어림 장당 2~5센트). 돌리려면 --yes 를 붙여 주세요.'); process.exit(0); }
if (!process.env.ANTHROPIC_API_KEY) { console.log('ANTHROPIC_API_KEY 가 이 맥 환경에 없어요.'); process.exit(1); }
delete process.env.RECEIPT_CODE;
const dir = path.resolve(process.argv.filter((a) => !a.startsWith('--')).slice(2)[0] || path.join(ROOT, '시연사진/영수증'));
const answers = fs.existsSync(path.join(dir, '정답.json')) ? JSON.parse(fs.readFileSync(path.join(dir, '정답.json'), 'utf8')) : {};
const { default: handler } = await import(pathToFileURL(path.join(ROOT, 'site/api/receipt.js')).href);
const files = fs.readdirSync(dir).filter((f) => /\.(jpe?g|png|webp)$/i.test(f)).sort();
let right = 0, judged = 0, usd = 0;
for (const f of files) {
  const type = /\.png$/i.test(f) ? 'image/png' : /\.webp$/i.test(f) ? 'image/webp' : 'image/jpeg';
  const body = { image: fs.readFileSync(path.join(dir, f)).toString('base64'), type };
  const t0 = Date.now();
  const out = await new Promise((done) => {
    const res = { setHeader() {}, status(c) { this.c = c; return this; }, json(b) { done({ code: this.c, ...b }); } };
    handler({ method: 'POST', body, headers: { host: 'local' }, socket: {} }, res);
  });
  const sec = ((Date.now() - t0) / 1000).toFixed(1);
  if (!out.ok || !out.result.readable) { console.log(`✗ ${f}: ${out.why || out.result.problem} (${sec}초)`); if (answers[f]) judged++; continue; }
  usd += out.usd || 0;
  const got = out.result.lines.map((l) => `${l.category} ${l.amount.toLocaleString('ko-KR')}`).sort().join(' + ');
  const want = answers[f] ? answers[f].map((l) => `${l.category} ${l.amount.toLocaleString('ko-KR')}`).sort().join(' + ') : null;
  if (want) { judged++; if (got === want) right++; }
  console.log(`${want == null ? '·' : got === want ? '✓' : '✗'} ${f}: ${got}${want && got !== want ? `  (정답 ${want})` : ''}  ${sec}초 $${(out.usd || 0).toFixed(4)}`);
  out.result.lines.forEach((l) => console.log(`    ${l.category} — ${l.reason}${l.sure === '애매' ? ' [애매]' : ''}`));
}
console.log(`\n맞음 ${right}/${judged}장 · 합계 어림 $${usd.toFixed(4)} · 모델 ${process.env.RECEIPT_MODEL || 'claude-opus-5-5'}`);
