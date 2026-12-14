// 이 맥에서만: aT 화면 기록으로 서버용 규칙(sise-core.js)을 돌려 morning-sise 결과와 비교한다.
// node tests/sise-compare.mjs 2026-12-10  → tests/out-2026-12-10.txt 를 morning-sise/out/2026-12-10/카톡글.txt 와 diff
import { collect, linkGarak, kakaoText, kakaoLines, splitForKakao, OJEONG, GARAK } from '../site/api/_lib/sise-core.js';
import { ITEMS } from '../site/api/_lib/sise-items.js';
import { portalDay } from './sise-portal.mjs';
import fs from 'node:fs';
const date = process.argv[2];
const t0 = Date.now();
const oj = await collect(portalDay, ITEMS, date, OJEONG);
const ga = await collect(portalDay, ITEMS, date, GARAK);
linkGarak(oj.rows, ga.every, ga.plain);
const txt = kakaoText(oj, date, ga);
fs.writeFileSync(new URL(`out-${date}.txt`, import.meta.url), txt);
const parts = splitForKakao(kakaoLines(oj, date, ga), date, 200, ['출처: aT 공공 경매 기록']);
fs.writeFileSync(new URL(`parts-${date}.txt`, import.meta.url), parts.map((p) => `[${p.length}자]\n${p}`).join('\n\n'));
console.log('secs', (Date.now() - t0) / 1000, 'errors', oj.errors, ga.errors);
