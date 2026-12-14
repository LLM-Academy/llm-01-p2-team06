// 정산 화면 + /api/receipt 를 이 맥에서 띄워 보는 서버 (시험·발표 연습용)
//   node tests/receipt-dev-server.mjs            가짜 AI: 시연사진/영수증/정답.json 순서대로 답함 (요금 없음)
//   node tests/receipt-dev-server.mjs --real     진짜 AI: 이 맥의 ANTHROPIC_API_KEY 로 /api/receipt 그대로 (요금 나감)
//   --dir site   화면을 site/ 에서 (기본은 실제 공개 화면인 아티팩트/)
//   --port 8787
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const DIR = path.join(ROOT, arg('--dir', '아티팩트'));
const PORT = Number(arg('--port', 8787));
const REAL = process.argv.includes('--real');
const { makeHandler, default: realHandler } = await import(pathToFileURL(path.join(ROOT, 'site/api/receipt.js')).href);

const answers = JSON.parse(fs.readFileSync(path.join(ROOT, '시연사진/영수증/정답.json'), 'utf8'));
const WHY = { 포장재: "명세서에 '과일박스 5kg 100'이 적혀 있어요", 운송비: "영수증에 '운임'이 적혀 있어요", 물건값: "계산서에 '딸기 설향' 낙찰이 적혀 있어요",
  인건비: "영수증에 '인부 일당 2명'이 적혀 있어요", 수수료: "영수증에 '위탁 수수료 7%'가 적혀 있어요", 기타: "영수증에 '김치찌개'가 적혀 있어요" };
const queue = Object.entries(answers);
let n = 0;
const fake = { beta: { messages: { create: async () => {
  await new Promise((r) => setTimeout(r, 600));
  const [name, lines] = queue[n++ % queue.length];
  const sure = name.startsWith('07') ? '애매' : '확실';
  const out = { readable: true, problem: '', doc: name.includes('명세서') || name.includes('계산서') || name.includes('섞임') ? '거래명세서' : '영수증',
    vendor: '예시 ' + name.split('_')[1], date: '2026-12-11', total: lines.reduce((a, l) => a + l.amount, 0),
    lines: lines.map((l) => ({ category: l.category, amount: l.amount, reason: WHY[l.category], sure })) };
  return { model: 'fake', stop_reason: 'end_turn', usage: { input_tokens: 0, output_tokens: 0 }, content: [{ type: 'text', text: JSON.stringify(out) }] };
} } } };
if (!REAL) process.env.ANTHROPIC_API_KEY ||= 'fake-local';
const handler = REAL ? realHandler : makeHandler(() => fake);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2' };

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/api/receipt') {
    let raw = ''; for await (const c of req) raw += c;
    req.body = raw; res.status = (c) => { res.statusCode = c; return res; };
    res.json = (b) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(b)); };
    return handler(req, res);
  }
  let p = path.join(DIR, decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
  if (!p.startsWith(DIR) || !fs.existsSync(p)) p = path.join(ROOT, 'site', decodeURIComponent(url.pathname));   // 글꼴 등은 site/ 에서
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.statusCode = 404; return res.end('없음'); }
  res.setHeader('Content-Type', TYPES[path.extname(p)] || 'application/octet-stream');
  fs.createReadStream(p).pipe(res);
}).listen(PORT, () => console.log(`http://localhost:${PORT}/settle.html  (${REAL ? '진짜 AI' : '가짜 AI'}, 화면: ${path.relative(ROOT, DIR)})`));
