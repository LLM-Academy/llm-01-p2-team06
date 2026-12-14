// 배포 묶음 만들기 (공유 메모 '영수증분류_인계.md' 12/12 규칙)
// 묶음 = 아티팩트/* + site/api·vercel.json·package*.json·.vercelignore + live·reel·card 화면
//       + js(live, live-items, live-text, reel, reel-render, card). index·guide 안의 절대 주소 → 상대 주소.
// 쓰는 법: node src/bundle.mjs <묶음 폴더>   (배포는 그 폴더에서 npx vercel deploy --prod, 사용자 확인 뒤)
import { cpSync, mkdirSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const out = process.argv[2];
if (!out) { console.error('묶음 폴더를 적어 주세요'); process.exit(1); }
const root = fileURLToPath(new URL('../', import.meta.url));
const site = join(root, 'site'), art = join(root, '아티팩트');
if (existsSync(out)) rmSync(out, { recursive: true });
mkdirSync(out, { recursive: true });
cpSync(art, out, { recursive: true, filter: (p) => !p.endsWith('.DS_Store') });
cpSync(join(site, 'api'), join(out, 'api'), { recursive: true });
for (const f of ['vercel.json', 'package.json', 'package-lock.json', '.vercelignore', 'live.html', 'reel.html', 'card.html']) cpSync(join(site, f), join(out, f));
for (const f of ['live', 'live-items', 'live-text', 'reel', 'reel-render', 'card']) cpSync(join(site, 'js', f + '.js'), join(out, 'js', f + '.js'));
for (const f of ['index.html', 'guide.html', 'about.html', 'settle.html']) {
  const p = join(out, f);
  const s = readFileSync(p, 'utf8').replace(/href="https:\/\/ojeong-merchant-tools\.vercel\.app\/([^"]*)"( target="_blank" rel="noopener")?/g, 'href="$1"');
  writeFileSync(p, s);
}
console.log('묶음 완료:', out);
