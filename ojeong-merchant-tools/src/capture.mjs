// 발표 자료용 화면 캡처 (Chrome을 몰래 띄워 DevTools 프로토콜로 찍는다)
//   node src/capture.mjs            → captures/발표v2/*.png
// 정산·영수증 화면은 tests/receipt-dev-server.mjs (가짜 AI, 요금 없음)를 8790 포트에 띄워서 찍는다.
// 영수증 카드의 칸·금액은 12/11 실제 AI 결과(정답.json과 같음)대로, 거래처·근거 문구는 영수증 종이 글자로 만든 예시로 바꿔 넣는다.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import os from 'node:os';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = path.join(ROOT, 'captures/발표v2');
fs.mkdirSync(OUT, { recursive: true });
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 8790, DBG = 9333;
const PROFILE = fs.mkdtempSync(path.join(os.tmpdir(), 'cap-chrome-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 칸·금액 = 12/11 실제 AI 결과. 근거 문구 = 예시 (실제 AI 문구는 기록하지 않았음)
const REAL = {
  '01': { vendor: '예시 포장 상사', doc: '거래명세서', lines: [{ category: '포장재', amount: 110000, reason: "명세서에 '과일박스 5kg' 100개가 적혀 있어요" }] },
  '02': { vendor: '예시 용달', doc: '영수증', lines: [{ category: '운송비', amount: 50000, reason: "용달 영수증에 '운임'과 '하차비'가 적혀 있어요" }] },
  '07': { vendor: '예시 포장 상사', doc: '거래명세서', lines: [
    { category: '포장재', amount: 40000, reason: "명세서에 '스티로폼 상자' 50개가 적혀 있어요" },
    { category: '운송비', amount: 10000, reason: "명세서에 '배송비'가 적혀 있어요" }] },
};

const server = spawn(process.execPath, [path.join(ROOT, 'tests/receipt-dev-server.mjs'), '--port', String(PORT)], { stdio: 'ignore' });
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${DBG}`, '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
  `--user-data-dir=${PROFILE}`, 'about:blank'], { stdio: 'ignore' });

async function cdpPage() {
  for (let i = 0; i < 50; i++) {
    try { const l = await (await fetch(`http://127.0.0.1:${DBG}/json/list`)).json(); const p = l.find((x) => x.type === 'page'); if (p) return p.webSocketDebuggerUrl; } catch {}
    await sleep(200);
  }
  throw new Error('Chrome이 뜨지 않음');
}
const ws = new WebSocket(await cdpPage());
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let id = 0; const wait = new Map();
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && wait.has(m.id)) { wait.get(m.id)(m); wait.delete(m.id); } });
const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; wait.set(i, (m) => (m.error ? rej(new Error(method + ': ' + m.error.message)) : res(m.result))); ws.send(JSON.stringify({ id: i, method, params })); });
const js = async (expr) => (await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result.value;

await send('Page.enable'); await send('DOM.enable'); await send('Runtime.enable');
async function open(url, w, h) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: w < 600 });
  await send('Page.navigate', { url });
  for (let i = 0; i < 60; i++) { await sleep(250); if (await js('document.readyState') === 'complete') break; }
  await js('document.fonts.ready.then(() => true)'); await sleep(500);
}
async function shot(name, selOrClip, pad = 0) {
  let clip = selOrClip;
  if (typeof selOrClip === 'string') {
    clip = await js(`(() => { const r = document.querySelector(${JSON.stringify(selOrClip)}).getBoundingClientRect(); return { x: r.left + scrollX - ${pad}, y: r.top + scrollY - ${pad}, width: r.width + ${pad * 2}, height: r.height + ${pad * 2} }; })()`);
  }
  const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { ...clip, scale: 1 } });
  fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(r.data, 'base64'));
  console.log('찍음', name, Math.round(clip.width) + '×' + Math.round(clip.height));
}

try {
  for (let i = 0; i < 40; i++) { try { await fetch(`http://127.0.0.1:${PORT}/settle.html`); break; } catch { await sleep(150); } }
  const base = `http://127.0.0.1:${PORT}`;

  // 1. 첫 화면 (노트북)
  await open(base + '/index.html', 1440, 900);
  await js(`document.querySelectorAll('.reveal').forEach(e => e.classList.add('in')); true`);
  await shot('home_hero', { x: 0, y: 0, width: 1440, height: 900 });
  // 2. 시세 시연 (휴대폰)
  await open(base + '/index.html', 400, 900);
  await js(`document.querySelectorAll('.reveal').forEach(e => e.classList.add('in')); document.getElementById('dock').style.display='none'; true`);
  await shot('home_sise_chat', '#p-sise .chat', 0);
  await shot('home_sise_card', '#p-sise .sise', 0);

  // 3. 정산: 예시 숫자 + 영수증 사진 3장 (휴대폰)
  await open(base + '/settle.html', 400, 900);
  const files = ['01_박스_명세서.jpg', '02_용달_영수증.jpg', '07_스티로폼_배송_섞임.jpg'].map((f) => path.join(ROOT, '시연사진/영수증', f));
  const { root } = await send('DOM.getDocument');
  const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector: '#rcptFile' });
  await send('DOM.setFileInputFiles', { nodeId, files });
  for (let i = 0; i < 40; i++) { await sleep(300); if (await js(`document.querySelectorAll('#rcptOut .rcard select').length`) >= 4) break; }
  // 가짜 AI 문구를 12/11 실제 AI 결과로 바꿔 넣음
  await js(`(() => { const R = window.Receipts; const s = R.snapshot(); const real = ${JSON.stringify([REAL['01'], REAL['02'], REAL['07']])};
    s.forEach((it, i) => { const r = real[i]; it.vendor = r.vendor; it.doc = r.doc; it.notes = [];
      it.lines = r.lines.map(l => ({ category: l.category, amount: l.amount, reason: l.reason, sure: '확실', aiCategory: l.category, aiAmount: l.amount })); });
    R.restore(s); return s.length; })()`);
  await sleep(300);
  await shot('settle_receipt_review', await js(`(() => { const s = document.querySelector('section[aria-labelledby="s2b"]').getBoundingClientRect(); const c = document.querySelectorAll('#rcptOut .rcard')[1].getBoundingClientRect();
    return { x: s.left + scrollX, y: s.top + scrollY, width: s.width, height: c.bottom - s.top + 20 }; })()`));
  // 예시 숫자 넣고, 1·2번 확인 → 순이익에 반영된 결과
  await js(`[...document.querySelectorAll('button')].find(b => b.innerText.trim().startsWith('예시 숫자로 해 보기')).click(); true`);
  await sleep(400);
  for (const n of [1]) {
    await js(`(() => { const c = document.querySelectorAll('#rcptOut .rcard')[${n}]; [...c.querySelectorAll('button')].find(b => b.innerText.includes('확인')).click(); return true; })()`);
    await sleep(300);
  }
  await shot('settle_receipt_done', 'section[aria-labelledby="s2b"]', 0);
  await shot('settle_result', '#resOut .big', 0);
  await shot('settle_paste', 'section[aria-labelledby="s1"]', 0).catch(() => console.log('붙여넣기 칸 선택자 없음'));
  console.log('순이익 줄:', await js(`(document.body.innerText.match(/오늘 순이익 · 이익률\\n[^\\n]*/)||[''])[0]`));
} finally {
  ws.close(); chrome.kill(); server.kill();
  await sleep(800); fs.rmSync(PROFILE, { recursive: true, force: true });
}
