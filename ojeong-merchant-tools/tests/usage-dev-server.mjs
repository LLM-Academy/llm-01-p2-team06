// 12/17 이용 데이터: 이 맥에서 화면을 눌러 보며 시트에 쌓일 줄을 보는 시험 서버 (진짜 구글 시트·aT를 부르지 않음)
//   node tests/usage-dev-server.mjs              화면: site/
//   node tests/usage-dev-server.mjs --dir 아티팩트   화면: 공개판 폴더 (없는 파일은 site/ 에서)
//   --port 8790
//   http://localhost:8790/            사이트 (화면을 누르고 다른 화면으로 가거나 탭을 숨기면 보냄. 20초마다도 보냄)
//   http://localhost:8790/_usage      가짜 시트의 탭 3개 (쓴 기록 · 관심 흐름 · 거래 흐름)
//   http://localhost:8790/_login?nick=오정딸기네   카카오로 로그인한 것처럼 시험용 로그인 표 쿠키를 받음 (닉네임 칸 확인용)
//   http://localhost:8790/_login?code=1          시범 코드로 들어온 것처럼 (닉네임 빈칸이어야 함)
//   12/18 /api/login 도 진짜 파일로 돈다 (?me=1 · 로그아웃 · 시범 코드 'localcode'). 로그인하면 가짜 시트 '로그인' 탭에 한 줄
//   http://localhost:8790/_logout                로그인 표 지우기
//   (12/17 닉네임: 로그인 표는 시험용 열쇠 LOCAL_SECRET 으로 서명한다. 진짜 카카오는 부르지 않음)
//   /api/usage 는 진짜 site/api/usage.js 를 그대로 쓰고, 넘기는 곳만 가짜 시트(시트자동/이용기록.gs 를 vm 에서 돌림)로 바꾼다.
//   /api/live 는 가짜 숫자 (시세 화면·첫 화면이 돌게)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const DIR = path.join(ROOT, arg('--dir', 'site'));
const PORT = Number(arg('--port', 8790));

// ── 가짜 운영자 시트: 이용기록.gs 의 doPost 를 그대로 돌린다 ──
const sheets = {};
const fakeSheet = (name) => ({ name, rows: [], getRange(r, c) {
    const sh = this;
    return { setValues(v) { v.forEach((row, i) => { sh.rows[r - 1 + i] = sh.rows[r - 1 + i] || []; row.forEach((x, j) => { sh.rows[r - 1 + i][c - 1 + j] = x; }); }); return this; },
      setFontWeight() { return this; }, setBackground() { return this; }, setNumberFormat() { return this; } };
  },
  setFrozenRows() {}, getLastRow() { return this.rows.length; }, getLastColumn() { return Math.max(0, ...this.rows.map((x) => x.length)); } });
const CODE = 'localtest123456';
const gs = { module: { exports: {} },
  SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: (n) => sheets[n] || null, insertSheet: (n) => (sheets[n] = fakeSheet(n)) }) },
  PropertiesService: { getScriptProperties: () => ({ getProperty: () => CODE }) },
  LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
  ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (t) => ({ t, setMimeType() { return this; } }) } };
vm.runInNewContext(fs.readFileSync(path.join(ROOT, '시트자동/이용기록.gs'), 'utf8'), gs);
const received = [];   // 서버가 시트로 넘긴 그대로 (확인용)

process.env.USAGE_SHEET_URL = 'https://script.google.com/macros/s/LOCAL-FAKE/exec';
process.env.USAGE_SHEET_CODE = CODE;
process.env.LOGIN_SECRET = 'LOCAL_SECRET-usage-dev-server';   // 시험용 로그인 표 열쇠 (진짜 열쇠 아님)
const auth = await import(pathToFileURL(path.join(ROOT, 'site/api/_lib/auth.js')).href);
const usage = await import(pathToFileURL(path.join(ROOT, 'site/api/usage.js')).href);
// 12/18 로그인 문(진짜 site/api/login.js)과 로그인 기록. 시트로 가는 fetch 는 가짜 시트로 돌린다 (밖으로 안 나감)
process.env.RECEIPT_CODE = 'localcode';   // 시험용 시범 코드
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opt) => {
  if (String(url) !== process.env.USAGE_SHEET_URL) return realFetch(url, opt);
  received.push(JSON.parse(opt.body));
  const out = JSON.parse(gs.module.exports.doPost({ postData: { contents: opt.body } }).t);
  console.log('[가짜 시트]', JSON.stringify(out));
  return { status: 200 };
};
const loginApi = (await import(pathToFileURL(path.join(ROOT, 'site/api/login.js')).href)).default;
const loginLog = await import(pathToFileURL(path.join(ROOT, 'site/api/_lib/login-log.js')).href);
const usageHandler = usage.makeHandler(async (url, body) => {
  received.push(JSON.parse(body));
  const out = JSON.parse(gs.module.exports.doPost({ postData: { contents: body } }).t);
  console.log('[가짜 시트]', JSON.stringify(out));
  return { status: 200 };
});

// ── 가짜 시세 (/api/live) ──
const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const row = (name, unit, avg, prevAvg) => ({ name, unit, avg, prevAvg, kind: avg > prevAvg ? 'up' : 'down', pct: Math.round((avg - prevAvg) / prevAvg * 1000) / 10, qty: 200, change: '' });
const liveBody = (item) => ({ ok: true, date: today, madeAt: new Date().toISOString(), busy: false,
  markets: Object.fromEntries(['ojeong', 'garak'].map((m) => [m, { missing: [], errors: [], items: [{ kw: item || '딸기', rows: [row('딸기 설향', '2kg 상자', 11500, 10800), row('감귤 조생귤', '5kg 상자', 8200, 8150)] }] }])) });

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp',
  '.woff2': 'font/woff2', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8', '.csv': 'text/csv; charset=utf-8', '.xlsx': 'application/octet-stream' };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function sheetPage() {
  const tabs = Object.values(gs.module.exports.TABS).map((T) => {
    const sh = sheets[T.name], rows = sh ? sh.rows : [T.head];
    const cell = (v) => esc(v instanceof Date ? v.toISOString().replace('T', ' ').slice(0, 19) : v);
    return `<h2>${esc(T.name)} <small>${rows.length - 1}줄</small></h2><table><tr>${rows[0].map((h) => `<th>${esc(h)}</th>`).join('')}</tr>` +
      rows.slice(1).map((r) => `<tr>${r.map((v) => `<td>${cell(v)}</td>`).join('')}</tr>`).join('') + '</table>';
  }).join('');
  return `<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="5"><title>가짜 시트</title>
<style>body{font:14px system-ui;margin:20px}table{border-collapse:collapse;margin-bottom:24px}td,th{border:1px solid #ccc;padding:4px 8px}th{background:#F3EFE6}</style>
<h1>가짜 운영자 시트 (5초마다 새로 고침)</h1>${tabs}<h2>서버가 시트로 넘긴 묶음 (마지막 3개)</h2><pre>${esc(JSON.stringify(received.slice(-3), null, 1))}</pre>`;
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/_usage') { res.setHeader('Content-Type', 'text/html; charset=utf-8'); return res.end(sheetPage()); }
  if (url.pathname === '/_login' || url.pathname === '/_logout') {
    // 진짜 쿠키와 같은 이름·경로(/api). 이 맥(http://localhost)에서도 붙게 Secure 는 뺌
    const user = url.searchParams.get('code') ? { id: '0', nick: '시범 코드', c: true } : { id: '4242', nick: url.searchParams.get('nick') || '오정딸기네' };
    const tok = url.pathname === '/_login' ? auth.makeToken(user) : '';
    if (tok) await loginLog.logLogin(req, user, user.c ? '시범 코드' : '카카오');   // 카카오에서 돌아온 것처럼 로그인 탭에 한 줄
    res.setHeader('Set-Cookie', `${auth.LOGIN_COOKIE}=${tok}; Path=/api; Max-Age=${tok ? 3600 : 0}; HttpOnly; SameSite=Lax`);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.end(`<!doctype html><meta charset="utf-8"><p>${tok ? '시험 로그인 표를 받았어요' : '로그인 표를 지웠어요'}. <a href="/">사이트로</a> · <a href="/_usage">가짜 시트</a></p>`);
  }
  if (url.pathname === '/_usage.json') { res.setHeader('Content-Type', 'application/json'); return res.end(JSON.stringify({ sheets: Object.fromEntries(Object.entries(sheets).map(([k, v]) => [k, v.rows])), received })); }
  if (url.pathname === '/api/usage' || url.pathname === '/api/live' || url.pathname === '/api/login') {
    let raw = ''; for await (const c of req) raw += c;
    req.body = raw; res.status = (c) => { res.statusCode = c; return res; };
    res.json = (b) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(b)); };
    if (url.pathname === '/api/live') return res.json(liveBody(url.searchParams.get('item')));
    if (url.pathname === '/api/login') return loginApi(req, res);
    return usageHandler(req, res);
  }
  if (url.pathname.startsWith('/api/')) { res.statusCode = 503; res.setHeader('Content-Type', 'application/json'); return res.end('{"ok":false,"why":"시험 서버에는 없음"}'); }
  if (url.pathname === '/sw.js') { res.statusCode = 404; return res.end(); }   // 시험 중에는 저장본(service worker) 없이
  let p = path.join(DIR, decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
  if (!p.startsWith(DIR) || !fs.existsSync(p)) p = path.join(ROOT, 'site', decodeURIComponent(url.pathname));
  if (!p.startsWith(path.join(ROOT, 'site')) && !p.startsWith(DIR)) { res.statusCode = 404; return res.end('없음'); }
  if (url.pathname === '/sheet/settle-auto.txt') p = path.join(ROOT, '시트자동/정산자동.gs');
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.statusCode = 404; return res.end('없음'); }
  res.setHeader('Content-Type', TYPES[path.extname(p)] || 'application/octet-stream');
  fs.createReadStream(p).pipe(res);
}).listen(PORT, () => console.log(`http://localhost:${PORT}/  · 가짜 시트 http://localhost:${PORT}/_usage  (화면: ${path.relative(ROOT, DIR)})`));
