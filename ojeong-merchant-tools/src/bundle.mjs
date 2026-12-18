// 배포 묶음 만들기 (공유 메모 '영수증분류_인계.md' 12/12 규칙)
// 묶음 = 아티팩트/* + site/api·vercel.json·package*.json·.vercelignore + live·reel·card 화면
//       + js(live, live-items, live-text, reel, reel-render, card). index·guide 안의 절대 주소 → 상대 주소.
// 쓰는 법: node src/bundle.mjs <묶음 폴더>   (배포는 그 폴더에서 npx vercel deploy --prod, 사용자 확인 뒤)
import { cpSync, mkdirSync, readFileSync, writeFileSync, rmSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fillSw } from './sw-files.mjs';
import { fileURLToPath } from 'node:url';

const out = process.argv[2];
if (!out) { console.error('묶음 폴더를 적어 주세요'); process.exit(1); }
const root = fileURLToPath(new URL('../', import.meta.url));
const site = join(root, 'site'), art = join(root, '아티팩트');
if (existsSync(out)) rmSync(out, { recursive: true });
mkdirSync(out, { recursive: true });
cpSync(art, out, { recursive: true, filter: (p) => !p.endsWith('.DS_Store') });
cpSync(join(site, 'api'), join(out, 'api'), { recursive: true });
for (const f of ['vercel.json', 'package.json', 'package-lock.json', '.vercelignore', 'live.html', 'reel.html', 'card.html', 'alert.html']) cpSync(join(site, f), join(out, f));
// 12/17 무단 복제·수집 막기: AI 수집 로봇 막는 robots.txt (site/robots.txt 가 원본)
cpSync(join(site, 'robots.txt'), join(out, 'robots.txt'));
// 12/15: 알림 화면 alert·my-items, 표 그림 sise-pic
// 12/17 이용 데이터: usage-clean(거르기)·usage(모아 보내기). 받는 문은 api/usage.js (api 폴더째 복사)
for (const f of ['live', 'live-items', 'live-text', 'reel', 'reel-render', 'card', 'alert', 'my-items', 'sise-pic', 'sheet-link', 'item-pic', 'menubar', 'hn-steps', 'guide-cards', 'guide-swipe', 'intro', 'vt', 'usage-clean', 'usage', 'login', 'gate']) cpSync(join(site, 'js', f + '.js'), join(out, 'js', f + '.js'));
// 12/15 한눈 홈 · 아래 메뉴판 · 화면별 새 스타일과 그림 (12/15 배포 때 빠져 있던 것들)
// 12/17: theme-c·theme-kraft(12/15 시안)는 어느 화면도 부르지 않고 커밋에도 없어 뺐다 (커밋 상태로 묶을 때 여기서 멈췄음)
for (const f of ['home2', 'menubar', 'live-design', 'reel-design', 'settle-design', 'guide-design', 'card-design', 'hannun', 'intro', 'desk']) cpSync(join(site, 'styles', f + '.css'), join(out, 'styles', f + '.css'));
// 12/16 한눈 7화면: 정산 맨 위 순이익 칸은 site/settle-kakao.js 에 있다 (아티팩트 쪽은 옛것이라 덮어씀)
cpSync(join(site, 'settle-kakao.js'), join(out, 'settle-kakao.js'));
// 12/16 점검 5개: 정산 계산·화면도 site 쪽이 원본 (아티팩트 쪽 사본이 옛것이면 고친 게 배포에 빠짐)
// 12/16 최종 QA(F-03): 정산 화면 js는 모두 site 원본에서 (아티팩트 사본이 손으로만 옮겨져 고친 것이 빠질 수 있었음)
for (const f of ['settle-core.js', 'settle.js', 'receipt.js', 'settle-ai.js', 'settle-file.js', 'settle-file-ui.js']) cpSync(join(site, f), join(out, f));
// 12/16 최종 QA(F-01): 정식 주소는 사이트 원본 글꼴(46KB)을 쓰게. 아티팩트용 site.css는 바깥 CDN에서 약 1.5MB를 받음
cpSync(join(site, 'styles', 'site.css'), join(out, 'styles', 'site.css'));
for (const f of ['pretendard-500', 'pretendard-700']) cpSync(join(site, 'fonts', f + '.woff2'), join(out, 'fonts', f + '.woff2'));
// 12/16 따라 하기 그림
for (const f of readdirSync(join(site, 'assets', 'guide'))) if (f.endsWith('.webp')) cpSync(join(site, 'assets', 'guide', f), join(out, 'assets', 'guide', f));
for (const f of readdirSync(join(site, 'assets', 'art'))) if (/^(fruit-|c-bg-market|home-dawn-market|sheet-|settle-.*-warm|home-.*-warm)/.test(f) && f.endsWith('.webp')) cpSync(join(site, 'assets', 'art', f), join(out, 'assets', 'art', f));
// 12/16 정산 '영수증 예시로 해 보기': 만든 예시 판매 영수증 그림 (src/make-receipt-sample.mjs)
for (const f of readdirSync(join(site, 'assets', 'sample'))) if (/^receipt-ex-\d+\.webp$/.test(f)) cpSync(join(site, 'assets', 'sample', f), join(out, 'assets', 'sample', f));
// 12/15 정산 화면 「구글 시트로 장부를 쓰면」: 복사할 시트 스크립트는 시트자동/정산자동.gs 를 원본으로
mkdirSync(join(out, 'sheet'), { recursive: true });
cpSync(join(root, '시트자동', '정산자동.gs'), join(out, 'sheet', 'settle-auto.txt'));
// 12/16 홈 화면 설치(PWA): 앱 정보·아이콘·설치 버튼 스크립트·service worker 는 site 원본에서
for (const f of ['sw.js', 'manifest.webmanifest', join('js', 'pwa.js')]) cpSync(join(site, f), join(out, f));
mkdirSync(join(out, 'assets', 'icon'), { recursive: true });
for (const f of readdirSync(join(site, 'assets', 'icon'))) if (f.endsWith('.png')) cpSync(join(site, 'assets', 'icon', f), join(out, 'assets', 'icon', f));
// 12/17 아이폰 시작 그림 (홈 화면 아이콘으로 열 때)
mkdirSync(join(out, 'assets', 'splash'), { recursive: true });
for (const f of readdirSync(join(site, 'assets', 'splash'))) if (f.endsWith('.png')) cpSync(join(site, 'assets', 'splash', f), join(out, 'assets', 'splash', f));
for (const f of ['index.html', 'guide.html', 'about.html', 'settle.html']) {
  const p = join(out, f);
  const s = readFileSync(p, 'utf8').replace(/href="https:\/\/ojeong-merchant-tools\.vercel\.app\/([^"]*)"( target="_blank" rel="noopener")?/g, 'href="$1"');
  writeFileSync(p, s);
}
// 12/16 PWA: 묶음이 다 모인 뒤 sw.js 에 미리 저장할 목록·버전을 채운다 (src/sw-files.mjs). 맨 마지막에 해야 바뀐 내용이 버전에 들어감
const sw = fillSw(out);
console.log(`sw.js 목록 ${sw.count}개 · 약 ${sw.mb}MB · 버전 ${sw.ver}`);
console.log('묶음 완료:', out);
