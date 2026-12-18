// 12/16 홈 화면 설치 웹앱(PWA): 인터넷 없이도 화면 틀·글꼴·그림·예시가 열리게 하는 service worker
//   의도: docs/intent/ojeong-pwa-install.md
//   - 화면(html)·스타일·스크립트(js·css): 12/17부터 '이 배포의 저장본 먼저' (사용자: 탭 옮길 때 느림 → 빨라지게).
//       저장본은 배포마다 통째로 새로 받고(VER = 파일 내용), 한 배포 안에서는 내용이 안 바뀌므로 먼저 써도 서로 어긋나지 않는다.
//       새 배포가 나오면: 그 순간 열린 화면은 저장본(옛 버전) → 뒤에서 새 저장본을 다 받으면 새 버전으로 바뀜
//       (방금 연 화면이면 js/pwa.js 가 바로 새로 고치고, 아니면 다음 탭 이동 때부터 새 화면).
//       저장본에 없으면 예전처럼 인터넷 먼저 → 4초(스크립트 3초) 넘게 답이 없거나 끊겼으면 저장본.
//       site/ 원본(VER 'dev', 목록 없음)에서는 예전처럼 늘 인터넷 먼저.
//   - 글꼴·그림·영상·예시 파일: 저장해 둔 것 먼저 (배포마다 새로 받아 둠).
//   - /api/* (시세·AI 읽기·영상 만들기)는 저장하지 않는다. 그날 숫자만 보여 주고, 사진·카톡 글·장부 숫자도 남기지 않는다.
//   - 새 배포 = 아래 VER가 바뀜(src/sw-files.mjs 가 파일 내용으로 만듦) → 새 목록을 받아 두고 옛 저장본은 지운다.
// @@build-start  (배포 묶음에서는 node src/bundle.mjs 가 이 두 줄을 채운다. site/ 원본에서는 빈 목록: 열어 본 것만 저장)
const VER = 'dev';
const FILES = [];
// @@build-end

const CACHE = 'ojeong-' + VER;
const PAGE_WAIT = 4000;
const CODE_WAIT = 3000;
const CODE = /\.(js|mjs|css|webmanifest|txt|csv)$/;
let slowUntil = 0;
const BUILT = VER !== 'dev' && FILES.length > 0;   // 배포 묶음(목록을 미리 받아 둠)이면 화면·코드도 저장본 먼저   // 화면을 저장본으로 열었으면 잠깐 동안은 스크립트도 기다리지 않고 저장본으로

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(FILES.map((f) =>
    fetch(f, { cache: 'reload', credentials: 'same-origin' }).then((r) => { if (r.ok) return c.put(f, r); }).catch(() => {})
  ))));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k.startsWith('ojeong-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// 화면 주소를 저장 이름으로: '/' → index.html, 물음표·# 뒤는 뺌
function pageKey(url) {
  const u = new URL(url);
  let p = u.pathname;
  if (p.endsWith('/')) p += 'index.html';
  return new URL(p, u.origin).href;
}

function fromCacheLoose(req) {
  return caches.match(req, { ignoreSearch: true });
}

// 동영상은 '어디부터 어디까지' 달라고 오므로(Range), 저장본을 잘라서 준다 (아이폰 사파리는 이게 없으면 영상이 안 나옴)
async function rangeFrom(res, range) {
  const buf = await res.arrayBuffer();
  const m = /bytes=(\d*)-(\d*)/.exec(range || '');
  const size = buf.byteLength;
  let start = m && m[1] ? Number(m[1]) : 0;
  let end = m && m[2] ? Number(m[2]) : size - 1;
  if (m && !m[1] && m[2]) { start = Math.max(0, size - Number(m[2])); end = size - 1; }
  end = Math.min(end, size - 1);
  if (start > end || start >= size) return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + size } });
  return new Response(buf.slice(start, end + 1), {
    status: 206,
    headers: { 'Content-Type': res.headers.get('Content-Type') || 'video/mp4', 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(end - start + 1), 'Accept-Ranges': 'bytes' },
  });
}

async function page(req) {
  const key = pageKey(req.url);
  const c = await caches.open(CACHE);
  if (BUILT) { const hit = await c.match(key); if (hit) return hit; }   // 12/17 이 배포의 저장본이 있으면 바로 (탭 이동이 인터넷을 안 기다림)
  const net = fetch(req).then((r) => {
    if (r.ok && r.type === 'basic') c.put(key, r.clone());
    slowUntil = 0;
    return r;
  });
  net.catch(() => {});   // 저장본으로 이미 열었으면 늦은 실패는 조용히
  const timer = new Promise((ok) => setTimeout(ok, PAGE_WAIT, null));
  try {
    const first = await Promise.race([net, timer]);
    if (first) return first;
    slowUntil = Date.now() + 30000;
    // 4초 넘게 답이 없으면 저장본으로 열고, 인터넷 답은 다음 번을 위해 받아 둔다
    const saved = await c.match(key);
    if (saved) return saved;
    return await net;
  } catch (err) {
    slowUntil = Date.now() + 30000;
    const saved = await c.match(key);
    if (saved) return saved;
    throw err;
  }
}

// 스크립트·스타일: (배포 묶음이면 저장본 먼저) 인터넷 먼저(3초), 안 되면 저장본
async function code(req) {
  const c = await caches.open(CACHE);
  if (BUILT) { const hit = await c.match(req); if (hit) return hit; }   // 12/17 이 배포의 저장본 먼저
  const net = fetch(req).then((r) => {
    if (r.ok && r.status === 200 && r.type === 'basic') c.put(req, r.clone());
    return r;
  });
  net.catch(() => {});
  try {
    const first = await Promise.race([net, new Promise((ok) => setTimeout(ok, CODE_WAIT, null))]);
    if (first && first.ok) return first;
    const saved = (await c.match(req)) || (await fromCacheLoose(req));
    if (saved) return saved;
    return first || (await net);
  } catch (err) {
    const saved = (await c.match(req)) || (await fromCacheLoose(req));
    if (saved) return saved;
    throw err;
  }
}

async function asset(req) {
  const c = await caches.open(CACHE);
  const range = req.headers.get('range');
  const hit = await c.match(req, { ignoreVary: true });
  if (hit) return range ? rangeFrom(hit, range) : hit;
  try {
    const r = await fetch(req);
    // 처음 보는 파일(예: PDF 읽기 도구)은 받아 둔다. 부분 응답(206)·영상 조각은 두지 않는다
    if (r.ok && r.status === 200 && (r.type === 'basic' || r.type === 'cors') && !range) c.put(req, r.clone());
    return r;
  } catch (err) {
    const loose = await fromCacheLoose(req);
    if (loose) return range ? rangeFrom(loose, range) : loose;
    throw err;
  }
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // 안내문·영상 그림에 쓰는 Pretendard 글꼴(jsDelivr, 버전 고정): 한 번 받으면 저장해 두고 인터넷 없이도 씀
  if (url.origin === 'https://cdn.jsdelivr.net' && url.pathname.startsWith('/npm/pretendard@1.3.9/')) { e.respondWith(asset(req)); return; }
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;      // 시세·AI: 저장하지 않고 그냥 인터넷으로
  if (url.pathname === '/sw.js') return;
  if (req.mode === 'navigate') { e.respondWith(page(req)); return; }
  if (CODE.test(url.pathname) && Date.now() > slowUntil) { e.respondWith(code(req)); return; }
  e.respondWith(asset(req));
});
