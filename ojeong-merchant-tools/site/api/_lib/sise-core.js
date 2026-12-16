// 시세 규칙 — morning-sise/make.py 와 ojeong-sise 스킬 get-sise.ps1 의 규칙을 그대로 옮겨 씀.
// 숫자는 받은 경매 기록에서만 계산한다. 없는 값은 지어내지 않는다.
// 기록을 가져오는 일(fetchDay)은 밖에서 넘겨받는다: 서버는 공공데이터 API, 시험은 aT 화면.

export const FLAT = 3.0;      // ±3% 안쪽은 '비슷'
export const MIN_QTY = 30;    // 전날·당일 물량이 이보다 적으면 오름·내림을 말하지 않음
export const PER_ITEM = 2;    // 품목마다 물량 많은 줄 몇 개까지 (등급·크기 기록이 없는 품목)
export const PER_GRADE = 3;   // 등급·크기 기록이 있는 품목은 물량 많은 등급·크기 몇 개까지
export const WILD = 60.0;     // 하루에 60% 넘게 움직이면 규격이 다른 기록이 섞였을 수 있어 비교하지 않음
export const MAX_BACK = 7;    // 전날(직전 경매일)을 찾으러 며칠까지 거슬러 갈지
export const OJEONG = '250001';
export const GARAK = '110001';
const WEEK = '월화수목금토일';

// .NET Math.Round, 파이썬 round 와 같은 '짝수 쪽으로 반올림'
export function roundEven(x, digits = 0) {
  const m = 10 ** digits;
  const v = x * m;
  const f = Math.floor(v);
  const diff = v - f;
  let r;
  if (Math.abs(diff - 0.5) < 1e-9) r = (f % 2 === 0) ? f : f + 1;
  else r = Math.round(v);
  return r / m;
}

export function won(v) {
  return `${roundEven(v).toLocaleString('en-US')}원`;
}

export function unitTxt(u) {
  return u.startsWith('.') ? '0' + u : u;   // '.5kg 상자' → '0.5kg 상자'
}

// 등급·크기 이름: aT 자료에 적힌 글자 그대로. 빈칸·'-'·'.'만 '기록 없음'으로 본다 (짐작해서 채우지 않는다).
// [확인 2026-12-11] 오정은 정산정보의 등급·크기 칸을 모두 '.'로 채운다.
export function cleanGrade(v) {
  const t = String(v ?? '').replace(/\s+/g, ' ').trim();
  return t === '-' || t === '.' ? '' : t;
}
export function gradeKey(r) {
  return [cleanGrade(r.grd), cleanGrade(r.sz)].filter(Boolean).join(' ');
}

// 사과 '몇 과' → 상인 규칙 '몇 다이 전반·후반' (12/11 상인 조언)
//   일의 자리 1~5개 = 전반, 6~0개 = 후반. 11~15과 1다이 전반, 16~20과 1다이 후반 … 56~60과 5다이 후반.
//   이 범위 밖이거나 '15과'처럼 딱 떨어지지 않는 글자는 바꾸지 않고 그대로 둔다.
export function appleDai(name) {
  const m = /^(\d+)\s*과$/.exec(name);
  if (!m) return null;
  const n = Number(m[1]);
  if (n < 11 || n > 60) return null;
  const tens = Math.floor((n - 1) / 10);      // 11~20 → 1, 21~30 → 2 …
  const half = ((n - 1) % 10) < 5 ? '전반' : '후반';
  return `${tens}다이 ${half}`;
}

// 줄에 붙일 등급·크기 글자. 사과의 '몇 과'는 '1다이 전반(15과)'처럼 원래 글자를 괄호로 남긴다.
// 기록이 없으면 '' (줄에는 값 뒤에 '등급 기록 없음'이 붙는다)
export function gradeLabel(kw, grd, sz) {
  const parts = [cleanGrade(grd), cleanGrade(sz)].filter(Boolean);
  if (!parts.length) return '';
  return parts.map((p) => {
    const d = kw === '사과' ? appleDai(p) : null;
    return d ? `${d}(${p})` : p;
  }).join(' ');
}

// 하루치 기록 → 품종·규격(·등급·크기)별 묶음 (get-sise.ps1 Get-Groups)
// 등급·크기 칸이 없는 기록(실시간 경매 API·aT 화면)은 지금처럼 품종·규격으로만 묶인다.
export function groupRows(rows) {
  const g = new Map();
  for (const r of rows) {
    const grade = gradeKey(r);
    const k = `${r.variety}|${r.unit}|${grade}`;
    if (!g.has(k)) g.set(k, { variety: r.variety, unit: r.unit, grade, grd: cleanGrade(r.grd), sz: cleanGrade(r.sz), qty: 0, sum: 0, trades: 0 });
    const x = g.get(k);
    x.qty += r.qty; x.sum += r.qty * r.price; x.trades += 1;
  }
  for (const x of g.values()) x.avg = x.qty ? roundEven(x.sum / x.qty) : null;
  return g;
}

// 그날 묶음과 직전 경매일 묶음 비교 (get-sise.ps1 아래쪽)
export function compareDays(todayRows, prevRows) {
  const tg = groupRows(todayRows), pg = groupRows(prevRows);
  const out = [];
  for (const [k, t] of tg) {
    const p = pg.get(k);
    const chg = p && p.avg ? roundEven((t.avg / p.avg - 1) * 100, 1) : null;
    out.push({ variety: t.variety, unit: t.unit, grade: t.grade, grd: t.grd, sz: t.sz, avg: t.avg, qty: t.qty, trades: t.trades,
      prevAvg: p ? p.avg : null, prevQty: p ? p.qty : null, changePct: chg });
  }
  return out.sort((a, b) => b.qty - a.qty);
}

// 품목 하나: 그날 기록과 직전 경매일 기록을 가져와 비교
// fetchDay(date, market, codes, prefer?) → [{variety, unit, qty, price, time, grd?, sz?, src?}]  (실패하면 throw)
// 전날 기록은 그날과 같은 자료(prefer = 그날 src)에서 가져와 같은 범위끼리 비교한다.
export async function fetchItem(fetchDay, item, date, market) {
  const today = await fetchDay(date, market, item.codes);
  if (!today.length) return { ok: false, reason: 'no_trades_today' };
  let prevDate = null, prev = [];
  for (let i = 1; i <= MAX_BACK; i++) {
    const pd = addDays(date, -i);
    prev = await fetchDay(pd, market, item.codes, today[0].src);
    if (prev.length) { prevDate = pd; break; }
  }
  // 그날 등급·크기 기록이 하나도 없으면 전날도 등급을 떼고 품종·규격 평균끼리 비교한다 (지금 방식)
  const graded = today.some((r) => gradeKey(r));
  const strip = (rs) => rs.map((r) => ({ ...r, grd: '', sz: '' }));
  // 등급을 합친 품종·규격 평균 (오정 줄에 등급이 없을 때 괄호에 붙일 가락 값)
  const plainGroups = graded ? compareDays(strip(today), strip(prev)) : null;
  if (!graded) prev = strip(prev);
  const asOf = today.map((r) => r.time).filter(Boolean).sort().pop() || null;
  const src = today[0].src || null;
  return { ok: true, asOf, prevDate, graded, src, groups: compareDays(today, prev), plainGroups, rowsToday: today.length, rowsPrev: prev.length };
}

export function judge(g) {
  if (g.changePct == null || !g.prevAvg) return ['none', '전날 기록 없음'];
  if ((g.qty || 0) < MIN_QTY || (g.prevQty || 0) < MIN_QTY) return ['none', `물량이 적어 비교 안 함 (전날 ${won(g.prevAvg)})`];
  const p = g.changePct;
  if (Math.abs(p) > WILD) return ['none', `전날(${won(g.prevAvg)})과 차이가 너무 커서 비교 안 함 · 규격 확인 필요`];
  if (Math.abs(p) < FLAT) return ['flat', `전날과 비슷 (${won(g.prevAvg)})`];
  return [p < 0 ? 'down' : 'up', `전날 ${won(g.prevAvg)}보다 ${Math.abs(roundEven(p))}% ${p < 0 ? '↓' : '↑'}`];
}

const WHY = { no_trades_today: '그날 경매 없음', item_not_found: '품목 이름을 못 찾음' };

// make.py collect: 품목마다 물량 많은 PER_ITEM 줄 + 모든 줄(다른 시장과 맞춰 보기용)
export async function collect(fetchDay, items, date, market) {
  const results = await Promise.all(items.map((it) =>
    fetchItem(fetchDay, it, date, market).catch((e) => ({ ok: false, reason: 'fetch_failed', error: String(e) }))));
  const rows = [], every = new Map(), plain = new Map(), missing = [], errors = [];
  const meta = { asOf: null, prevDate: null, src: {} };
  const prevCount = {};   // 2차 E3(B3-5): 품목마다 '전날'이 다를 수 있어 날짜별로 센다
  items.forEach((it, idx) => {
    const kw = it.name, d = results[idx];
    if (!d.ok) {
      missing.push(`${kw} (${WHY[d.reason] || '가져오지 못함'})`);
      if (d.reason === 'fetch_failed') errors.push(`${kw}: ${d.error}`);
      return;
    }
    if (d.asOf && (!meta.asOf || d.asOf > meta.asOf)) meta.asOf = d.asOf;
    if (d.prevDate) prevCount[d.prevDate] = (prevCount[d.prevDate] || 0) + 1;
    meta.src[kw] = d.src ? `${d.src}${d.graded ? '' : ' (등급 기록 없음)'}` : (d.graded ? 'graded' : 'no-grade');
    const limit = d.graded ? PER_GRADE : PER_ITEM;
    d.groups.forEach((g, i) => {
      const [kind, change] = judge(g);
      let qtyNote = '';
      if (['down', 'up', 'flat'].includes(kind) && g.prevQty && g.qty / g.prevQty >= 1.5) {
        qtyNote = `물량 ${roundEven(g.qty / g.prevQty, 1).toFixed(1)}배`;
      }
      const name = g.variety.includes(kw) ? g.variety : `${kw} ${g.variety}`;   // 후지 → 사과 후지
      const r = { kw, name, variety: g.variety, rawUnit: g.unit, unit: unitTxt(g.unit), grade: g.grade,
        gradeTxt: gradeLabel(kw, g.grd, g.sz), avg: g.avg,
        kind, change, pct: g.changePct, qtyNote, qty: g.qty, prevAvg: g.prevAvg, prevQty: g.prevQty, prevDate: g.prevAvg ? d.prevDate : null };
      every.set(`${g.variety}|${g.unit}|${g.grade}`, r);
      if (!d.graded) plain.set(`${g.variety}|${g.unit}`, r);
      if (i < limit) rows.push(r);
    });
    for (const g of d.plainGroups || []) {
      const [kind] = judge(g);
      plain.set(`${g.variety}|${g.unit}`, { avg: g.avg, kind, pct: g.changePct, qty: g.qty });
    }
  });
  // 머리에 적는 '전날' = 가장 많은 품목이 비교한 날 (같으면 더 최근 날). 다른 날과 비교한 줄은 줄마다 날짜를 적는다.
  meta.prevDate = Object.keys(prevCount).sort((a, b) => (prevCount[b] - prevCount[a]) || (a < b ? 1 : -1))[0] || null;
  // 정산정보는 하루치를 묶은 값이라 '몇 시까지'가 없다. 한 품목이라도 정산정보를 쓰면 시각을 달지 않는다.
  if (Object.values(meta.src).some((x) => x.startsWith('settle'))) meta.asOf = null;
  return { rows, every, plain, missing, meta, errors };
}

// 오정 줄마다 가락 값을 괄호로 붙인다.
//   오정 줄에 등급·크기가 있으면: 품종·규격·등급·크기가 모두 같은 가락 줄만 (하나라도 다르면 안 붙임)
//   오정 줄에 등급 기록이 없으면: 같은 품종·규격 가락의 등급을 합친 평균 (12/11 사용자 결정: 예전처럼 붙이기)
export function linkGarak(rows, garakEvery, garakPlain = new Map()) {
  for (const r of rows) {
    const g = r.grade ? garakEvery.get(`${r.variety}|${r.rawUnit}|${r.grade}`) : garakPlain.get(`${r.variety}|${r.rawUnit}`);
    if (!g || (g.qty || 0) < MIN_QTY) { r.garak = null; continue; }
    // 2차 E3(B3-3): 가락 값이 전날보다 60% 넘게 움직여 '규격 확인 필요'인 줄이면 같은 규격이라 믿기 어려워 붙이지 않는다
    if (g.kind === 'none' && g.pct != null && Math.abs(g.pct) > WILD) { r.garak = null; continue; }
    let mv;
    if (g.kind === 'down' || g.kind === 'up') mv = ` ${Math.abs(roundEven(g.pct))}%${g.kind === 'down' ? '↓' : '↑'}`;
    else mv = g.kind === 'flat' ? ' 비슷' : '';
    r.garak = `가락 ${won(g.avg)}${mv}`;
  }
}

export function addDays(iso, n) {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function dayLabel(iso) {
  const d = new Date(iso + 'T00:00:00Z');
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}(${WEEK[(d.getUTCDay() + 6) % 7]})`;
}

function line(r, prevDate) {
  // 2차 E3(B3-5): 이 줄의 '전날'이 머리의 전날과 다른 날이면 '(12/8과 비교)'
  const other = r.prevDate && prevDate && r.prevDate !== prevDate ? ` (${dayLabel(r.prevDate).replace(/\(.\)$/, '')}과 비교)` : '';
  return `- ${r.name} ${r.unit} ${r.gradeTxt ? r.gradeTxt + ' ' : ''}${won(r.avg)}` + (r.gradeTxt ? '' : ' · 등급 기록 없음') + ` · ${r.change}${other}` + (r.qtyNote ? ` · ${r.qtyNote}` : '') +
    (r.garak ? ` (${r.garak})` : '');
}

// 제목 줄의 괄호 설명: 오정 줄에 등급이 있는지에 따라
function garakNote(rows) {
  const g = rows.filter((r) => r.grade).length;
  if (!g) return '같은 규격 가락 평균(등급 합침)';
  if (g === rows.length) return '같은 규격·등급 가락 값';
  return '같은 규격 가락 값(등급 있으면 같은 등급, 없으면 등급 합친 평균)';
}

export const ORDER = [['down', '▼ 내린 것'], ['up', '▲ 오른 것'], ['flat', '━ 비슷한 것 (±3% 안)'], ['none', '· 비교 못 한 것']];

const hhmm = (meta) => (meta.asOf ? meta.asOf.slice(11, 16) : '');

export function sectionsOf(oj, garak) {
  const out = [];
  if (garak) out.push({ title: '가락시장(서울)', time: hhmm(garak.meta), rows: garak.rows, missing: garak.missing, showNone: false, prevDate: garak.meta.prevDate });
  out.push({ title: '오정시장(대전)', time: hhmm(oj.meta), rows: oj.rows, missing: oj.missing, showNone: true, prevDate: oj.meta.prevDate });
  return out;
}

// 카톡 글을 '줄 + 그 줄이 속한 구역·머리' 목록으로 만든다 (나눠 보내기 위해)
// opts.pending: 오늘(경매가 이어지는 중) 글이면, 아직 기록이 없는 품목을 '그날 경매 없음'이라 하지 않고 '아직 기록 없음'으로 (2차 E3 B3-2)
const NO_TRADE = ` (${WHY.no_trades_today})`;
export function kakaoLines(oj, date, garak, opts = {}) {
  const L = [];
  L.push({ t: 'title', s: `[경매 시세] ${dayLabel(date)}` + (garak ? ' 가락·오정' : ' 오정시장') });
  L.push({ t: 'title', s: 'aT 경매 기록 평균 낙찰가 · 경매가는 판매가가 아니에요' + (garak ? ` · 오정 줄 괄호는 ${garakNote(oj.rows)}` : '') });
  L.push({ t: 'blank', s: '' });
  for (const sec of sectionsOf(oj, garak)) {
    const secHead = `■ ${sec.title}` + (sec.time ? ` ${sec.time}까지` : '');
    L.push({ t: 'sec', s: secHead, sec: secHead });
    for (const [kind, head] of ORDER) {
      if (kind === 'none' && !sec.showNone) continue;
      const part = sec.rows.filter((r) => r.kind === kind);
      if (kind === 'down' || kind === 'up') part.sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct));
      if (!part.length) continue;
      L.push({ t: 'head', s: head, sec: secHead, head });
      for (const r of part) L.push({ t: 'item', s: line(r, sec.prevDate), sec: secHead, head });
    }
    const wait = opts.pending ? sec.missing.filter((x) => x.endsWith(NO_TRADE)) : [];
    const miss = sec.missing.filter((x) => !wait.includes(x));
    if (wait.length) L.push({ t: 'missing', s: '아직 기록 없음: ' + wait.map((x) => x.slice(0, -NO_TRADE.length)).join(', '), sec: secHead });
    if (miss.length) L.push({ t: 'missing', s: '기록 없음: ' + miss.join(', '), sec: secHead });
    L.push({ t: 'blank', s: '' });
  }
  if (oj.meta.prevDate) L.push({ t: 'foot', s: `전날 = 직전 경매일 ${oj.meta.prevDate}` });
  return L;
}

// 12/15 표 그림용: kakaoLines 와 같은 줄 · 같은 순서를 글자 대신 칸으로 (화면이 표 그림을 그린다).
//   글(kakaoText)과 밤 11시 카톡(api/sise.js)은 이 함수를 쓰지 않으므로 그대로다.
export function kakaoTable(oj, date, garak, opts = {}) {
  const sections = [];
  for (const sec of sectionsOf(oj, garak)) {
    const rows = [];
    for (const [kind] of ORDER) {
      if (kind === 'none' && !sec.showNone) continue;
      const part = sec.rows.filter((r) => r.kind === kind);
      if (kind === 'down' || kind === 'up') part.sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct));
      for (const r of part) {
        rows.push({ kw: r.kw, name: r.name, variety: r.variety, unit: r.unit, gradeTxt: r.gradeTxt || '', avg: r.avg,
          prevAvg: r.prevAvg ?? null, qty: r.qty ?? null, kind: r.kind, pct: r.pct ?? null, change: r.change, qtyNote: r.qtyNote || '',
          otherPrev: r.prevDate && sec.prevDate && r.prevDate !== sec.prevDate ? r.prevDate : null, garak: r.garak || null });
      }
    }
    const wait = opts.pending ? sec.missing.filter((x) => x.endsWith(NO_TRADE)).map((x) => x.slice(0, -NO_TRADE.length)) : [];
    const miss = sec.missing.filter((x) => !(opts.pending && x.endsWith(NO_TRADE)));
    sections.push({ market: sec.showNone ? 'ojeong' : 'garak', title: sec.title, time: sec.time, prevDate: sec.prevDate, rows, wait, miss });
  }
  return { date, label: dayLabel(date), prevDate: oj.meta.prevDate || null, garakNote: garak ? garakNote(oj.rows) : '', sections };
}

// make.py kakao_text 와 같은 글 (한 덩어리)
export function kakaoText(oj, date, garak, opts) {
  return kakaoLines(oj, date, garak, opts).map((x) => x.s).join('\n').replace(/\s+$/, '') + '\n';
}

// 카카오 '나에게 보내기' 텍스트는 한 통에 200자까지라서 줄 단위로 나눈다 (줄은 자르지 않는다).
// 통마다 맨 위에 (2/6) 12/10 처럼 번호와 날짜를 달고, 구역이 이어지면 '■ 오정시장(대전) 이어서'를 붙인다.
export function splitForKakao(lines, date, limit = 200, extraFoot = []) {
  const md = dayLabel(date).replace(/\(.\)$/, '');
  const tag = (i, n) => `(${i}/${n}) ${md}`;
  const budget = limit - tag(99, 99).length - 1;
  const items = lines.filter((x) => x.t !== 'blank').concat(extraFoot.map((s) => ({ t: 'foot', s })));
  const chunks = [];
  let cur = [], len = 0;
  const size = (arr) => arr.reduce((a, s) => a + s.length + 1, 0);
  const cont = (x) => (x.sec && x.t !== 'sec' ? [`${x.sec.replace(/ \d\d:\d\d까지$/, '')} 이어서`] : []);
  const push = () => { if (cur.length) chunks.push(cur); cur = []; len = 0; };
  for (let k = 0; k < items.length; k++) {
    const x = items[k];
    let need = cur.length ? [x.s] : cont(x).concat([x.s]);
    // 구역 이름·머리줄이 통 맨 아래에 혼자 남지 않게: 바로 다음 줄까지 들어갈 자리가 있어야 넣는다
    const next = items[k + 1];
    const keep = (x.t === 'sec' || x.t === 'head') && next ? next.s.length + 1 : 0;
    // 시장(구역)이 바뀌면 새 통으로: 통 하나에 한 시장만 (제목 두 줄이 든 첫 통은 예외)
    const newMarket = x.t === 'sec' && cur.some((s) => s.startsWith('■'));
    if (cur.length && (newMarket || len + size(need) + keep > budget)) { push(); need = cont(x).concat([x.s]); }
    for (const s of need) { cur.push(s); len += s.length + 1; }
  }
  push();
  const n = chunks.length;
  return chunks.map((c, i) => (n > 1 ? tag(i + 1, n) + '\n' : '') + c.join('\n'));
}
