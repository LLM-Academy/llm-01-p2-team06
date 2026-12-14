// 발표 자료 v3용 화면 캡처: 정식 주소(ojeong-merchant-tools.vercel.app)를 그대로 찍는다.
//   node src/capture3.mjs  → captures/발표v3/*.png
// AI를 부르는 버튼은 누르지 않는다 (요금 없음). 영상 글은 'AI 없이 직접 쓰기'로 채운다.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = path.join(ROOT, 'captures/발표v3');
fs.mkdirSync(OUT, { recursive: true });
const BASE = process.env.BASE || 'https://ojeong-merchant-tools.vercel.app';
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const DBG = 9334;
const PROFILE = fs.mkdtempSync(path.join(os.tmpdir(), 'cap3-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const only = process.argv.slice(2);
const want = (k) => !only.length || only.includes(k);

const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${DBG}`, '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
  `--user-data-dir=${PROFILE}`, 'about:blank'], { stdio: 'ignore' });
async function pageWs() {
  for (let i = 0; i < 50; i++) {
    try { const l = await (await fetch(`http://127.0.0.1:${DBG}/json/list`)).json(); const p = l.find((x) => x.type === 'page'); if (p) return p.webSocketDebuggerUrl; } catch {}
    await sleep(200);
  }
  throw new Error('Chrome이 뜨지 않음');
}
const ws = new WebSocket(await pageWs());
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let id = 0; const wait = new Map();
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && wait.has(m.id)) { wait.get(m.id)(m); wait.delete(m.id); } });
const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; wait.set(i, (m) => (m.error ? rej(new Error(method + ': ' + m.error.message)) : res(m.result))); ws.send(JSON.stringify({ id: i, method, params })); });
const js = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || 'js 오류'); return r.result.value; };
await send('Page.enable'); await send('DOM.enable'); await send('Runtime.enable');

async function open(url, w, h, before) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: w < 600 });
  if (before) { await send('Page.navigate', { url: BASE + '/favicon.ico' }); await sleep(600); await js(before); }
  await send('Page.navigate', { url });
  for (let i = 0; i < 80; i++) { await sleep(250); if (await js('document.readyState') === 'complete') break; }
  await js('document.fonts.ready.then(() => true)'); await sleep(900);
  await js(`document.querySelectorAll('.reveal').forEach(e => e.classList.add('in')); const d=document.getElementById('dock'); if(d) d.style.display='none'; document.querySelectorAll('.tabbar,.botnav,nav.bottom,.mnav').forEach(e=>e.style.display='none'); true`);
}
const rectOf = (sel, pad = 0, hmax = 0) => js(`(() => { const e = typeof ${JSON.stringify(sel)} === 'string' ? document.querySelector(${JSON.stringify(sel)}) : null; if (!e) return null; const r = e.getBoundingClientRect();
  return { x: Math.max(0, r.left + scrollX - ${pad}), y: Math.max(0, r.top + scrollY - ${pad}), width: r.width + ${pad * 2}, height: ${hmax ? `Math.min(${hmax}, r.height + ${pad * 2})` : `r.height + ${pad * 2}`} }; })()`);
async function shot(name, clip) {
  if (!clip) { console.log('못 찍음', name); return; }
  const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { ...clip, scale: 1 } });
  fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(r.data, 'base64'));
  console.log('찍음', name, Math.round(clip.width) + '×' + Math.round(clip.height));
}
const click = (text, scope = 'document') => js(`(() => { const b = [...${scope}.querySelectorAll('button,a,[role=tab],summary')].find(x => x.innerText.trim().startsWith(${JSON.stringify(text)})); if (!b) return false; b.click(); return true; })()`);
async function setFiles(sel, files) {
  const { root } = await send('DOM.getDocument', { depth: -1 });
  const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector: sel });
  await send('DOM.setFileInputFiles', { nodeId, files });
}

try {
  if (want('home')) {
    await open(BASE + '/', 1440, 900);
    await shot('home_hero', { x: 0, y: 0, width: 1440, height: 900 });
  }
  if (want('live')) {
    await open(BASE + '/live.html', 400, 900);
    for (let i = 0; i < 30; i++) { await sleep(500); if (!(await js(`document.body.innerText.includes('불러오는 중')`))) break; }
    await sleep(800);
    await shot('live_now', await rectOf('main', 0, 1500));
    if (await click('크기·등급별 값')) { await sleep(2500); await shot('live_grade', await rectOf('main', 0, 1500)); }
    console.log('live 글 앞:', (await js('document.querySelector("main").innerText')).slice(0, 300).replace(/\n/g, ' / '));
  }
  if (want('reel')) {
    const groups = { v: 1, groups: [{ id: 'g1', name: '식당 거래처', members: ['거래처 가 (식당)', '거래처 다 (식당)'], greet: '사장님들 안녕하세요, ○○청과입니다.' }, { id: 'g2', name: '과일가게 거래처', members: ['거래처 나 (과일 가게)'], greet: '안녕하세요, ○○청과예요.' }], last: 'g1' };
    await open(BASE + '/reel.html', 400, 900, `localStorage.setItem('ojeong-reel-groups', ${JSON.stringify(JSON.stringify(groups))}); true`);
    await setFiles('#files', [path.join(ROOT, 'site/assets/photo-pile-360.webp')]);   // 12/14: 상자 사진(photo-box)은 내림, 사진 1장으로
    await sleep(1500);
    await js(`(() => { const v = (id, x) => { const e = document.getElementById(id); if (e) { e.value = x; e.dispatchEvent(new Event('input', { bubbles: true })); } };
      v('sName', '○○청과'); v('sRoom', '00호'); v('sPhone', '010-0000-0000'); v('sNotes', '주문·문의 전화 주세요');
      const a = document.getElementById('auction'); if (a && !a.checked) a.click(); return true; })()`);
    await shot('reel_top', await rectOf('main', 0, 1700));
    await js(`document.getElementById('manual').click(); true`); await sleep(500);
    await js(`(() => { const v = (id, x) => { const e = document.getElementById(id); e.value = x; e.dispatchEvent(new Event('input', { bubbles: true })); };
      v('item', '대추방울토마토'); v('origin', '나주산'); v('looks', '빨갛게 잘 익은 대추방울토마토'); v('info1', '나주시농협 표준규격품'); v('info2', '5kg 상자도 있어요'); return true; })()`);
    await sleep(800);
    await shot('reel_step4', await rectOf('#step4'));
    const s6 = await js(`!document.getElementById('step6').hidden`);
    console.log('6번 보임:', s6);
    if (!s6) await js(`document.getElementById('step6').hidden = false; true`);
    // 카톡 글 본문은 영상을 만든 뒤 채워지므로, 첫 화면 시연과 같은 예시 글을 넣어 찍는다
    await js(`(() => { const t = document.getElementById('sendText'); t.value = ${JSON.stringify('사장님들 안녕하세요, ○○청과입니다.\n오늘 경매에서 골라 온 나주 대추방울토마토예요. (산지는 상자 글씨 기준)\n나주시농협 표준규격품, 5kg 상자도 있어요.\n주문·문의 ☎ 010-0000-0000\n오정농수산물도매시장 ○○청과 00호\n가격은 전화로 문의해 주세요.')}; return true; })()`);
    await sleep(500);
    await shot('reel_step6', await rectOf('#step6', 0, 1500));
  }
  if (want('card')) {
    await open(BASE + '/card.html', 400, 900);
    const fillRow = (n, item, spec) => js(`(() => { const rows = [...document.querySelectorAll('input[placeholder^="예: 대추방울"]')]; const r = rows[${n}]; if (!r) return false;
      const box = r.closest('fieldset,.item,.row,li,div[class]') ; const set = (e, x) => { e.value = x; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); };
      set(r, ${JSON.stringify(item)}); const sp = [...document.querySelectorAll('input[placeholder^="예: 3kg"]')][${n}]; if (sp) set(sp, ${JSON.stringify(spec)}); return true; })()`);
    await fillRow(0, '대추방울토마토', '5kg 상자');
    await click('＋ 물건 한 줄 더'); await sleep(300); await fillRow(1, '딸기 설향', '2kg 상자');
    await click('넉넉'); await sleep(800);
    await shot('card_top', await rectOf('main', 0, 2400));
  }
  if (want('settle')) {
    await open(BASE + '/settle.html', 400, 900);
    await shot('settle_file', await rectOf('#fileCard', 0, 2200));
    await js(`document.getElementById('fileSample').click(); true`);
    for (let i = 0; i < 30; i++) { await sleep(400); if (await js(`!document.getElementById('fileGo').disabled`)) break; }
    await sleep(600);
    await shot('settle_file_loaded', await rectOf('#fileCard', 0, 2400));
    console.log('fileOut:', (await js(`document.getElementById('fileOut').innerText`)).slice(0, 400).replace(/\n/g, ' / '));
    // 정산만 보기: 결과 칸 (AI 설명 버튼은 누르지 않음)
    await js(`(() => { const s = document.querySelector('section[aria-labelledby="s3"]'); s.scrollIntoView(); return true; })()`); await sleep(600);
    console.log('결과:', (await js(`document.querySelector('section[aria-labelledby="s3"]').innerText`)).slice(0, 500).replace(/\n/g, ' / '));
    await shot('settle_result3', await rectOf('section[aria-labelledby="s3"]', 0, 2600));
  }
} finally {
  ws.close(); chrome.kill(); await sleep(800); fs.rmSync(PROFILE, { recursive: true, force: true });
}
