// 12/16 PWA: 배포 묶음 폴더의 sw.js 에 '미리 저장할 파일 목록(FILES)'과 '버전(VER)'을 채운다.
//   목록 = 묶음 안 화면·스타일·스크립트·글꼴·그림·예시 파일 + 화면(html)이 ?v= 를 붙여 부르는 주소 그대로.
//   빼는 것 = api/(시세·AI, 저장 안 함), 아이폰 시작 그림(아이폰이 홈 화면에 추가할 때 따로 받음), 안 쓰는 옛 영상, 배포 설정 파일.
//   12/17: PDF 읽기 도구(vendor/pdfjs, 약 2.8MB)도 미리 저장 → 인터넷 없이 PDF 장부로 정산
//   VER = 목록 파일들 내용의 해시 → 무엇이든 바뀌면 sw.js 가 달라져 설치한 앱도 새 화면을 받는다.
// 쓰는 법: node src/sw-files.mjs <묶음 폴더>   (src/bundle.mjs 가 마지막에 부른다)
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const SKIP = [/^api\//, /^assets\/splash\//, /^sw\.js$/, /^package(-lock)?\.json$/, /^vercel\.json$/, /^\.vercelignore$/, /^assets\/reel-pile\.mp4$/, /(^|\/)\.DS_Store$/, /^node_modules\//];

function walk(dir, root, out) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p, root, out);
    else out.push(relative(root, p).split(sep).join('/'));
  }
  return out;
}

export function fillSw(dir) {
  const files = walk(dir, dir, []).filter((f) => !SKIP.some((re) => re.test(f))).sort();
  const urls = new Set(['./', ...files]);
  // 화면이 ?v= 를 붙여 부르는 그대로도 넣는다 (저장본을 그 주소로 바로 찾게)
  for (const f of files.filter((x) => x.endsWith('.html'))) {
    const s = readFileSync(join(dir, f), 'utf8');
    for (const m of s.matchAll(/(?:src|href)="([^"#:]+\?[^"#]*)(#[^"]*)?"/g)) {
      const u = m[1].replace(/^\.\//, '');
      if (!u.startsWith('/') && !u.startsWith('api/') && files.includes(u.split('?')[0])) urls.add(u);
    }
  }
  const swPath = join(dir, 'sw.js');
  const sw = readFileSync(swPath, 'utf8');
  const h = createHash('sha256');
  h.update(sw.replace(/\/\/ @@build-start[\s\S]*?\/\/ @@build-end/, ''));   // sw.js 자체를 고쳐도 버전이 바뀌게 (채우는 칸은 빼고)
  for (const f of files) { h.update(f); h.update(readFileSync(join(dir, f))); }
  const ver = h.digest('hex').slice(0, 12);
  const list = [...urls];
  const block = `const VER = '${ver}';\nconst FILES = ${JSON.stringify(list, null, 0).replace(/","/g, '",\n  "').replace(/^\[/, '[\n  ').replace(/\]$/, '\n]')};`;
  const re = /(\/\/ @@build-start[^\n]*\n)[\s\S]*?(\n\/\/ @@build-end)/;
  if (!re.test(sw)) throw new Error('sw.js 에서 @@build-start ~ @@build-end 를 못 찾음');
  writeFileSync(swPath, sw.replace(re, `$1${block}$2`));
  const bytes = files.reduce((n, f) => n + statSync(join(dir, f)).size, 0);
  return { ver, count: list.length, mb: (bytes / 1048576).toFixed(1) };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const dir = process.argv[2];
  if (!dir) { console.error('묶음 폴더를 적어 주세요'); process.exit(1); }
  const r = fillSw(dir);
  console.log(`sw.js 목록 ${r.count}개 · 약 ${r.mb}MB · 버전 ${r.ver}`);
}
