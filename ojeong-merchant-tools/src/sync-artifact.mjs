// site/ (원본) → 아티팩트/ 복사. 두 벌이 같은 스타일 파일 하나를 쓰게 한다.
// 다른 점만 바꾼다: 글꼴은 CDN, 서버가 필요한 화면(시세·영상·안내문)은 정식 주소 새 창, 아티팩트 검색 설명(claude:search) 유지.
// 쓰는 법: node src/sync-artifact.mjs
import { readFileSync, writeFileSync, existsSync, mkdirSync, copyFileSync, readdirSync } from 'node:fs';

const ROOT = new URL('../', import.meta.url);
const SITE = new URL('site/', ROOT), ART = new URL('아티팩트/', ROOT);
const LIVE = 'https://ojeong-merchant-tools.vercel.app/';
const rd = (u) => readFileSync(u, 'utf8');

// 1) 스타일: 글꼴 주소만 CDN으로
const css = rd(new URL('styles/site.css', SITE))
  .replace('url(../fonts/pretendard-500.woff2)', 'url(https://cdn.jsdelivr.net/npm/pretendard@1.3.9/dist/web/static/woff2/Pretendard-Medium.woff2)')
  .replace('url(../fonts/pretendard-700.woff2)', 'url(https://cdn.jsdelivr.net/npm/pretendard@1.3.9/dist/web/static/woff2/Pretendard-Bold.woff2)');
if (!css.includes('cdn.jsdelivr.net')) throw new Error('글꼴 주소를 못 바꿈');
writeFileSync(new URL('styles/site.css', ART), css);

// 2) 같은 스크립트
// 12/14 2차 공방: item-alias.js(상인이 부르는 품목 이름 → aT 이름)
// 12/13 공방 수정: try-early.js(정산 예시를 스크립트가 오기 전에 눌러도 기억)
// 12/13 A6: 아래 탭(tabbar.js) 대신 '← 뒤로'(nav.js), 영상·정산 '예시로 해 보기'(try.js), 첫 화면 예비 시세(sise-sample.js)·품목 이름표(live-items.js)
// 12/15 오늘 시세 표 그림: sise-pic.js (첫 화면 노란 버튼). 12/15 알림 설정: my-items.js(첫 화면 '내 품목' 칸). 알림 화면(alert.html)은 시세 서버가 필요해 아래에서 정식 주소 새 창으로
for (const f of ['js/home.js', 'js/about.js', 'js/nav.js', 'js/try.js', 'js/sise-sample.js', 'js/live-items.js', 'js/try-early.js', 'js/item-alias.js', 'js/my-items.js', 'js/sise-pic.js', 'js/guide-swipe.js', 'js/pwa.js', 'js/login.js', 'js/gate.js']) /* 12/17 로그인 (아티팩트에서는 둘 다 아무것도 안 함) */ writeFileSync(new URL(f, ART), rd(new URL(f, SITE)));
// 12/16 따라 하기 그림: 단원마다 실제 화면 그림(assets/guide/g-*.webp)
mkdirSync(new URL('assets/guide/', ART), { recursive: true });
for (const f of readdirSync(new URL('assets/guide/', SITE))) if (f.endsWith('.webp')) copyFileSync(new URL('assets/guide/' + f, SITE), new URL('assets/guide/' + f, ART));
// 12/16 홈 화면 설치(PWA): 앱 정보·아이콘. 화면 네 개가 부르므로 함께 둔다 (아티팩트 안에서는 js/pwa.js 가 아무것도 안 함, sw.js 는 배포 묶음에만)
copyFileSync(new URL('manifest.webmanifest', SITE), new URL('manifest.webmanifest', ART));
mkdirSync(new URL('assets/icon/', ART), { recursive: true });
for (const f of readdirSync(new URL('assets/icon/', SITE))) if (f.endsWith('.png')) copyFileSync(new URL('assets/icon/' + f, SITE), new URL('assets/icon/' + f, ART));
// 12/17 아이폰 시작 그림: 화면 네 개 head 가 부름
mkdirSync(new URL('assets/splash/', ART), { recursive: true });
for (const f of readdirSync(new URL('assets/splash/', SITE))) if (f.endsWith('.png')) copyFileSync(new URL('assets/splash/' + f, SITE), new URL('assets/splash/' + f, ART));
// 전광판 숫자 글꼴(Paperlogy)은 CDN이 없어 파일째 둔다
mkdirSync(new URL('fonts/', ART), { recursive: true });
copyFileSync(new URL('fonts/paperlogy-8.woff2', SITE), new URL('fonts/paperlogy-8.woff2', ART));

// 3) 화면 네 개
const SEARCH = {
  index: '대전 오정 농수산물도매시장 중도매인용 상인 도구 첫 화면 (12/13 새벽 디자인). 짙은 밤에서 아래로 동트는 빛 그라데이션 바탕에, 오늘 새벽 오정 경매 평균 낙찰가를 전광판 같은 호박색 숫자로 크게 보여 주고 같은 규격 가락 값을 옆에 붙인다. 제목 아래 품목 찾기, 아래에 늘 붙은 노란 \'오늘 시세 카톡 글 만들기\' 버튼, 그리고 \'홍보 영상 만들기\'·\'정산하기\' 큰 칸 두 개(예시로 먼저 해 보기). 발표용 내용은 맨 아래 한 줄 링크.',
};
for (const pg of ['index', 'about', 'guide', 'settle']) {
  let s = rd(new URL(pg + '.html', SITE));
  const old = existsSync(new URL(pg + '.html', ART)) ? rd(new URL(pg + '.html', ART)) : '';
  let meta = (old.match(/<meta name="claude:search"[^>]*>/) || [''])[0];
  if (SEARCH[pg]) meta = `<meta name="claude:search" content="${SEARCH[pg]}">`;
  meta = meta.replace('기능 31개', '기능 39개');
  s = s.replace(/<link rel="preload" href="fonts\/[^>]*>\n/, '');
  if (meta) s = s.replace(/(<title>[^<]*<\/title>\n)/, `$1${meta}\n`);
  s = s.replace(/href="\.\/"/g, 'href="index.html"');
  // 서버가 필요한 화면은 정식 주소 새 창으로
  s = s.replace(/href="(live|reel|card|alert)\.html(#[^"]*)?"/g, (_, p, h) => `href="${LIVE}${p}.html${h || ''}" target="_blank" rel="noopener"`);
  if (pg === 'settle') s = s.replace("font-src 'self';", "font-src 'self' https://cdn.jsdelivr.net;");
  writeFileSync(new URL(pg + '.html', ART), s);
  console.log('아티팩트/' + pg + '.html', s.length);
}
console.log('아티팩트/styles/site.css', css.length);
