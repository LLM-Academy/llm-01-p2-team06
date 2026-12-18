// 화면 점검 사진 찍기: 7개 화면 × 3개 크기, 전체 길이 사진 + 첫 화면 사진 + 숫자(길이·글자 크기 가짓수)
// 쓰는 법: node src/shoot.mjs <주소 앞부분> <저장 폴더> [화면들, 쉼표로]
// 예: node src/shoot.mjs https://ojeong-merchant-tools.vercel.app captures/리디자인/전
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const base = (process.argv[2] || 'https://ojeong-merchant-tools.vercel.app').replace(/\/$/, '');
const out = process.argv[3] || 'captures/shoot';
const pages = (process.argv[4] || 'index,live,reel,card,settle,guide,about').split(',');
const sizes = [
  { w: 375, h: 812, dsf: 2, mobile: true },
  { w: 768, h: 1024, dsf: 1, mobile: true },
  { w: 1280, h: 800, dsf: 1, mobile: false },
];
mkdirSync(out, { recursive: true });

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const port = 9300 + Math.floor(Math.random() * 500);
const prof = `/tmp/claude-501/shoot-${port}`;
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${prof}`, '--hide-scrollbars', '--no-first-run', '--mute-audio', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function target() {
  for (let i = 0; i < 50; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      const p = list.find((t) => t.type === 'page');
      if (p) return p.webSocketDebuggerUrl;
    } catch {}
    await sleep(200);
  }
  throw new Error('크롬이 열리지 않음');
}

const ws = new WebSocket(await target());
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let id = 0; const wait = new Map(); const evs = [];
ws.addEventListener('message', (m) => {
  const d = JSON.parse(m.data);
  if (d.id && wait.has(d.id)) { const { res, rej } = wait.get(d.id); wait.delete(d.id); d.error ? rej(new Error(d.error.message)) : res(d.result); }
  else if (d.method) evs.push(d);
});
const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; wait.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = (expr) => send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }).then((r) => r.result.value);

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });

const MEASURE = `(() => {
  const sizes = new Map();
  const all = document.querySelectorAll('body *');
  for (const el of all) {
    if (['SCRIPT','STYLE','NOSCRIPT','svg','path'].includes(el.tagName)) continue;
    const own = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
    if (!own) continue;
    const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
    const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none') continue;
    const k = parseFloat(cs.fontSize).toFixed(1); sizes.set(k, (sizes.get(k) || 0) + 1);
  }
  const secs = [...document.querySelectorAll('body > header, body > main > *, body > section, body > footer, main > section, main > header')]
    .map(e => ({ tag: e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (e.className && typeof e.className === 'string' ? '.' + e.className.split(' ')[0] : ''), y: Math.round(e.getBoundingClientRect().top + scrollY), h: Math.round(e.getBoundingClientRect().height) }))
    .filter(s => s.h > 0);
  return { height: document.documentElement.scrollHeight, fontSizes: [...sizes.entries()].sort((a,b)=>a[0]-b[0]), sections: secs };
})()`;

const report = {};
for (const p of pages) {
  for (const s of sizes) {
    await send('Emulation.setDeviceMetricsOverride', { width: s.w, height: s.h, deviceScaleFactor: s.dsf, mobile: s.mobile });
    await send('Emulation.setTouchEmulationEnabled', { enabled: s.mobile });
    const url = `${base}/${p === 'index' ? '' : p + '.html'}`;
    evs.length = 0;
    await send('Page.navigate', { url });
    for (let i = 0; i < 60 && !evs.some((e) => e.method === 'Page.loadEventFired'); i++) await sleep(150);
    await sleep(1800);
    // 늦게 불러오는 그림을 깨우려고 끝까지 내렸다가 올라옴
    await ev(`(async()=>{for(let y=0;y<document.documentElement.scrollHeight;y+=600){scrollTo(0,y);await new Promise(r=>setTimeout(r,60))}scrollTo(0,0);document.querySelectorAll('.reveal').forEach(e=>e.classList.add('in'));await new Promise(r=>setTimeout(r,500))})()`);
    const tag = `${p}_${s.w}`;
    const first = await send('Page.captureScreenshot', { format: 'jpeg', quality: 82 });
    writeFileSync(join(out, `${tag}_첫화면.jpg`), Buffer.from(first.data, 'base64'));
    const m = await ev(MEASURE);
    const full = await send('Page.captureScreenshot', { format: 'jpeg', quality: 70, captureBeyondViewport: true, clip: { x: 0, y: 0, width: s.w, height: Math.min(m.height, 16000), scale: s.w === 375 ? 1 : 0.6 } });
    writeFileSync(join(out, `${tag}_전체.jpg`), Buffer.from(full.data, 'base64'));
    report[tag] = m;
    console.log(tag, '길이', m.height, '글자 크기', m.fontSizes.length, '가지');
  }
}
writeFileSync(join(out, 'measure.json'), JSON.stringify(report, null, 1));
ws.close(); chrome.kill();
