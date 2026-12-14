// 정산 화면(파일 넣기 + AI 설명 + 영수증)을 이 맥에서 띄워 보는 서버 (시험·발표 연습용)
//   node tests/settle-dev-server.mjs            가짜 AI (요금 없음): 받은 숫자에서 손해·남는 게 적음·수량·확인할 줄을 규칙으로 고름
//   node tests/settle-dev-server.mjs --real     진짜 AI: 이 맥의 ANTHROPIC_API_KEY 로 /api/settle-ai·/api/receipt 그대로 (요금 나감)
//   --dir 아티팩트   화면을 공개판 폴더에서 (기본 site/)
//   --port 8788
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const DIR = path.join(ROOT, arg('--dir', 'site'));
const PORT = Number(arg('--port', 8788));
const REAL = process.argv.includes('--real');
const imp = (f) => import(pathToFileURL(path.join(ROOT, 'site/api', f)).href);
const settleAi = await imp('settle-ai.js');
const receipt = await imp('receipt.js');

// 가짜 정산 AI: 숫자는 쓰지 않고 줄 이름만 고른다
const fakeSettle = { beta: { messages: { create: async (p) => {
  await new Promise((r) => setTimeout(r, 900));
  const f = JSON.parse(p.messages[0].content.slice(p.messages[0].content.indexOf('\n') + 1));
  const pts = [];
  f.groups.filter((g) => g.margin < 0).forEach((g) => pts.push({ ref: g.id, kind: '손해', say: '평균 낙찰 단가보다 싸게 넘겼어요. 단가를 잘못 적었는지, 떨이로 판 건지 봐 주세요.' }));
  f.groups.filter((g) => g.remainQty < 0).forEach((g) => pts.push({ ref: g.id, kind: '수량 안 맞음', say: '산 것보다 많이 팔았어요. 전날 남은 물건인지, 수량을 잘못 적었는지 봐 주세요.' }));
  const cs = f.customers.filter((c) => c.matchedAmt > 0).sort((a, b) => a.rate - b.rate);
  if (cs.length > 1 && cs[0].rate < f.sum.rate) pts.push({ ref: cs[0].id, kind: cs[0].margin < 0 ? '손해' : '남는 게 적음', say: '오늘 거래처 가운데 남는 비율이 가장 낮아요. 이 거래처 단가를 한 번 봐 주세요.' });
  f.checks.forEach((x) => pts.push({ ref: x.id, kind: '확인할 줄', say: '이 줄은 정산에서 빠졌거나 숫자가 안 맞아요. 원래 장부와 맞춰 봐 주세요.' }));
  const out = { summary: f.sum.profit >= 0 ? '오늘은 순이익이 났어요. 아래 줄부터 확인해 보세요. (가짜 AI 시험 답)' : '오늘은 손해가 났어요. 손해 본 줄부터 봐 주세요. (가짜 AI 시험 답)', points: pts.slice(0, 6) };
  return { model: 'fake', stop_reason: 'end_turn', usage: { input_tokens: 0, output_tokens: 0 }, content: [{ type: 'text', text: JSON.stringify(out) }] };
} } } };
const fakeReceipt = { beta: { messages: { create: async () => ({ model: 'fake', stop_reason: 'end_turn', usage: {}, content: [{ type: 'text', text: JSON.stringify({ readable: true, problem: '', doc: '영수증', vendor: '예시 상사', date: '2026-12-09', total: 22000, lines: [{ category: '운송비', amount: 22000, reason: "영수증에 '운임'이 적혀 있어요", sure: '확실' }] }) }] }) } } };
if (!REAL) process.env.ANTHROPIC_API_KEY ||= 'fake-local';
const API = {
  '/api/settle-ai': REAL ? settleAi.default : settleAi.makeHandler(() => fakeSettle),
  '/api/receipt': REAL ? receipt.default : receipt.makeHandler(() => fakeReceipt),
};
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg',
  '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '.bcmap': 'application/octet-stream' };

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (API[url.pathname]) {
    let raw = ''; for await (const c of req) raw += c;
    req.body = raw; res.status = (c) => { res.statusCode = c; return res; };
    res.json = (b) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(b)); };
    return API[url.pathname](req, res);
  }
  if (url.pathname.startsWith('/_test/')) {   // 시험 파일 (tests/settle-files) — 이 맥에서만
    const f = path.join(ROOT, 'tests/settle-files', path.basename(decodeURIComponent(url.pathname)));
    if (!fs.existsSync(f)) { res.statusCode = 404; return res.end('없음'); }
    return fs.createReadStream(f).pipe(res);
  }
  let p = path.join(DIR, decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
  if (!p.startsWith(DIR) || !fs.existsSync(p)) p = path.join(ROOT, 'site', decodeURIComponent(url.pathname));   // 글꼴·vendor 등은 site/ 에서
  if (!p.startsWith(path.join(ROOT, 'site')) && !p.startsWith(DIR)) { res.statusCode = 404; return res.end('없음'); }
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.statusCode = 404; return res.end('없음'); }
  res.setHeader('Content-Type', TYPES[path.extname(p)] || 'application/octet-stream');
  fs.createReadStream(p).pipe(res);
}).listen(PORT, () => console.log(`http://localhost:${PORT}/settle.html  (${REAL ? '진짜 AI' : '가짜 AI'}, 화면: ${path.relative(ROOT, DIR)})`));
