// 실시간 경매 시세: 상인이 화면을 열면 그 자리에서 aT 실시간 경매정보(15141808)를 가져와
// 오늘(한국 날짜) 가락·오정 품목별 평균 낙찰가·전날 대비·최근 낙찰을 돌려준다.
// 규칙은 카톡 글과 같다 (api/_lib/sise-core.js: ±3% 비슷, 30상자 미만·60% 넘게 움직임은 비교 안 함).
//
//   GET /api/live                 오늘 기록
//   GET /api/live?date=2026-12-11 그 날짜 기록 (확인용)
//   GET /api/live?item=0902       검색한 품목 하나 (키는 api/_lib/sise-codes.js 표에 있는 것만): 가락·오정 실시간 +
//                                 가락 크기별 값(가장 최근 정산 기록). 표에 없는 키는 400.
//   GET /api/live?item=0601&view=ojeong  그 품목의 오정 실시간만 (정산 화면 '오정 경매 평균과 비교'용. 가락·크기별은 안 불러 aT를 덜 부름).
//   GET /api/live?item=0601&view=garak   그 품목의 가락 실시간만 (12/16: 내 품목·시세 알림이 가락 먼저. 오정·크기별은 안 부름).
//                                 정산 화면은 날짜와 품목 키만 보내고, 상인의 장부 숫자는 보내지 않는다.
//   GET /api/live?view=text       오늘 기록으로 만든 카톡 글 (밤 11시 카톡과 같은 규칙·같은 모양, 실시간 경매정보만 씀).
//                                 상인이 화면에서 눌러 복사·카톡 공유한다. 서버는 보내지 않는다.
//                                 12/15: table = 같은 줄을 칸으로 (화면의 '오늘 시세 표 그림', js/sise-pic.js)
//   GET /api/live?view=size       가락 크기·등급별 값: 가장 최근 aT 정산정보(15141809)에서
//     실시간 경매정보에는 크기·등급 칸이 없다 [확인 2026-12-11]. 정산정보는 경매가 끝나고 한참 뒤에 올라온다
//     (12/11 기록은 12시 50분 무렵에도 없었음). 그래서 오늘부터 하루씩 거슬러 크기 기록이 있는 날을 찾는다.
//     오정은 정산정보의 크기·등급 칸이 모두 '.'라서 [확인 12/10] 크기별 값을 줄 수 없다.
//
// 공공 자료라 비밀값 없이 열어 둔다. 인증키는 서버에만 있다.
// 공공데이터 하루 10,000번 한도를 넘지 않게 같은 답을 Vercel CDN에 잠깐 둔다:
//   경매 시간(한국 0:30~11:00)에는 3분(12/11 사용자 결정, 하루 한도 여유), 그 밖에는 10분. 한 번 가져올 때 aT를 20~30번 부른다.
import { collect, linkGarak, kakaoText, kakaoTable, OJEONG, GARAK, addDays } from './_lib/sise-core.js';
import { ITEMS } from './_lib/sise-items.js';
import { CODES } from './_lib/sise-codes.js';
import { makeApiDay, makeSettleDay } from './_lib/datagokr.js';

const SHOW_PER_ITEM = 20;  // 품목마다 물량 많은 줄 몇 개까지 (화면은 4줄만 펴고 '더 보기')
const RECENT = 8;          // 시장마다 최근 낙찰 몇 건

function kstNow() { return new Date(Date.now() + 9 * 3600 * 1000); }

// 12/17: 못 가져온 답. 502는 Vercel CDN에 남지 않아서, 429(aT에 요청이 몰림)로 막힌 동안 새로 고침마다 aT를 다시 30번 가까이 불렀다
//   [확인 12/17 09:25~09:26 로그: 45초 동안 8번 연속 실패, 모두 CDN MISS]. 그래서 429면 200 + ok:false 로 답해 CDN이 20초 동안 같은 답을 주게 한다.
//   화면(home.js·live.js·my-items.js·settle.js)은 200이어도 ok:false 면 지금과 똑같이 '못 가져옴'으로 처리한다. 시세 숫자는 들어 있지 않다.
function fail(res, e, extra = {}, what = 'aT 기록') {
  const msg = String((e && e.message) || e);
  const limited = /\b429\b/.test(msg);
  res.setHeader('Cache-Control', `public, max-age=0, s-maxage=${limited ? 20 : 30}`);
  return res.status(limited ? 200 : 502).json({ ok: false, ...extra, ...(limited ? { limited: true } : {}), why: `${what}을 가져오지 못했어요: ${msg}` });
}

async function market(code, date, base, list = ITEMS, show = SHOW_PER_ITEM) {
  const SHOW_PER_ITEM = show, ITEMS = list;
  const fetchDay = (d, m, c) => base(d, m, c);
  const r = await collect(fetchDay, ITEMS, date, code);
  const items = ITEMS.map((it) => {
    const groups = [...r.every.values()].filter((g) => g.kw === it.name).sort((a, b) => b.qty - a.qty);
    return {
      kw: it.name,
      rows: groups.slice(0, SHOW_PER_ITEM).map((g) => ({ name: g.name, variety: g.variety, unit: g.unit, avg: g.avg, qty: Math.round(g.qty),
        kind: g.kind, change: g.change, pct: g.pct, qtyNote: g.qtyNote, prevAvg: g.prevAvg, prevDate: g.prevDate })),
      more: Math.max(0, groups.length - SHOW_PER_ITEM),
    };
  });
  // 최근 낙찰: 같은 실행 안에서 이미 받은 오늘 기록을 다시 씀 (aT를 더 부르지 않음)
  const recent = [];
  for (const it of ITEMS) {
    try {
      for (const x of await base(date, code, it.codes)) {
        recent.push({ time: x.time, kw: it.name, variety: x.variety, unit: x.unit, price: x.price, qty: x.qty });
      }
    } catch { /* collect 쪽 errors 에 이미 남음 */ }
  }
  recent.sort((a, b) => String(b.time).localeCompare(String(a.time)));
  return { asOf: r.meta.asOf, prevDate: r.meta.prevDate, missing: r.missing, errors: r.errors, items,
    trades: recent.length, recent: recent.slice(0, RECENT) };
}

const DEFAULT_ITEMS = ITEMS;
const SIZE_PER_ITEM = 8;
const SIZE_BACK = 4;       // 크기 기록을 찾으러 며칠까지 거슬러 갈지

async function sizeView(today, ITEMS = DEFAULT_ITEMS) {
  const settle = makeSettleDay();
  const fetchDay = (d, m, c) => settle(d, m, c);
  const tried = [];
  for (let i = 0; i <= SIZE_BACK; i++) {
    const d = addDays(today, -i);
    tried.push(d);
    const r = await collect(fetchDay, ITEMS, d, GARAK);
    // 12/17: 모두 못 가져왔으면(429 등) '크기 기록 없는 날'로 넘기지 않는다 (그러면 빈 답이 30분 남음)
    if (r.errors.length === ITEMS.length) throw new Error(r.errors[0]);
    const groups = [...r.every.values()].filter((g) => g.gradeTxt);
    if (!groups.length) continue;
    const items = ITEMS.map((it) => {
      const gs = groups.filter((g) => g.kw === it.name).sort((a, b) => b.qty - a.qty);
      return { kw: it.name, rows: gs.slice(0, SIZE_PER_ITEM).map((g) => ({ name: g.name, unit: g.unit, size: g.gradeTxt, avg: g.avg,
        qty: Math.round(g.qty), kind: g.kind, change: g.change, pct: g.pct, prevAvg: g.prevAvg })), more: Math.max(0, gs.length - SIZE_PER_ITEM),
        // 실시간 줄(품종·규격)마다 붙일 크기별 값: 물량 많은 6개
        bySpec: gs.reduce((m, g) => { const k = g.name + '|' + g.unit; (m[k] = m[k] || []).length < 6 && m[k].push({ size: g.gradeTxt, avg: g.avg, qty: Math.round(g.qty) }); return m; }, {}) };
    });
    return { date: d, prevDate: r.meta.prevDate, tried, items, errors: r.errors };
  }
  return { date: null, tried, items: [], errors: [] };
}

export default async function handler(req, res) {
  const q = new URL(req.url, 'http://x').searchParams;
  const now = kstNow();
  const today = now.toISOString().slice(0, 10);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(q.get('date') || '') && q.get('date') <= today && q.get('date') >= addDays(today, -14)
    ? q.get('date') : today;
  const hm = now.getUTCHours() * 60 + now.getUTCMinutes();
  const busy = date === today && hm >= 30 && hm < 11 * 60;
  // 12/13 통합(D3 A3-4): 쓰지 않는 값·틀린 날짜·모르는 view 가 붙은 주소는 aT를 부르지 않고 바른 주소로 보낸다
  //   (주소마다 캐시 칸이 따로라, 아무 값이나 붙이면 그때마다 aT를 새로 부르게 됨)
  {
    const KEEP = ['date', 'view', 'item'];
    const clean = new URLSearchParams();
    let bad = false;
    for (const [k, v] of q) {
      if (!KEEP.includes(k) || clean.has(k)) { bad = true; continue; }
      if (k === 'date' && v !== date) { bad = true; continue; }
      if (k === 'view' && v !== 'text' && v !== 'size' && !((v === 'ojeong' || v === 'garak') && q.has('item'))) { bad = true; continue; }
      clean.set(k, v);
    }
    if (bad) {
      const qs = clean.toString();
      res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=3600');
      res.setHeader('Location', '/api/live' + (qs ? '?' + qs : ''));
      return res.status(308).json({ ok: false, why: '주소를 바로잡았어요.' });
    }
  }
  if (q.has('item')) {
    const key = String(q.get('item') || '');
    const hit = Object.prototype.hasOwnProperty.call(CODES, key) ? CODES[key] : null;
    if (!hit) return res.status(400).json({ ok: false, why: '찾을 수 없는 품목이에요.' });
    const list = [{ name: hit.name, codes: hit.codes }];
    if (q.get('view') === 'garak') {
      try {
        const garak = await market(GARAK, date, makeApiDay(), list, 40);
        if (garak.errors.length) throw new Error(garak.errors[0]);
        res.setHeader('Cache-Control', `public, max-age=0, s-maxage=${busy ? 180 : 600}, stale-while-revalidate=60`);
        console.log(JSON.stringify({ kind: 'live-item-garak', item: key, date }));
        return res.status(200).json({ ok: true, date, madeAt: now.toISOString().slice(0, 19).replace('T', ' '), busy,
          item: { key, name: hit.name, label: hit.label }, markets: { garak } });
      } catch (e) {
        console.error('live item garak 실패', key, String(e.message || e));
        return fail(res, e);
      }
    }
    if (q.get('view') === 'ojeong') {
      try {
        const ojeong = await market(OJEONG, date, makeApiDay(), list, 40);
        if (ojeong.errors.length) throw new Error(ojeong.errors[0]);
        res.setHeader('Cache-Control', `public, max-age=0, s-maxage=${busy ? 180 : 600}, stale-while-revalidate=60`);
        console.log(JSON.stringify({ kind: 'live-item-ojeong', item: key, date }));
        return res.status(200).json({ ok: true, date, madeAt: now.toISOString().slice(0, 19).replace('T', ' '), busy,
          item: { key, name: hit.name, label: hit.label }, markets: { ojeong } });
      } catch (e) {
        console.error('live item ojeong 실패', key, String(e.message || e));
        return fail(res, e);
      }
    }
    try {
      const base = makeApiDay();
      const [garak, ojeong, size] = await Promise.all([market(GARAK, date, base, list, 40), market(OJEONG, date, base, list, 40),
        sizeView(date, list).catch((e) => ({ date: null, tried: [], items: [], errors: [String(e.message || e)] }))]);
      // 12/17: 가락·오정 둘 다 못 가져왔으면 실패 답으로, 하나만 못 가져왔으면 1분만 (전에는 못 가져온 답도 3~10분 남았음)
      if (garak.errors.length && ojeong.errors.length) throw new Error(garak.errors[0]);
      const part = garak.errors.length + ojeong.errors.length + (size.errors || []).length > 0;
      res.setHeader('Cache-Control', `public, max-age=0, s-maxage=${part ? 60 : busy ? 180 : 600}, stale-while-revalidate=60`);
      console.log(JSON.stringify({ kind: 'live-item', item: key, date }));
      return res.status(200).json({ ok: true, date, madeAt: now.toISOString().slice(0, 19).replace('T', ' '), busy,
        item: { key, name: hit.name, label: hit.label }, markets: { garak, ojeong }, size: { ok: true, ...size } });
    } catch (e) {
      console.error('live item 실패', key, String(e.message || e));
      return fail(res, e);
    }
  }
  if (q.get('view') === 'text') {
    // 같은 글을 여러 사람이 눌러도 aT를 덜 부르게 10분 동안 같은 답을 쓴다 (글 맨 위에 '몇 시까지'가 찍힘)
    try {
      const base = makeApiDay();
      const [oj, ga] = await Promise.all([collect(base, ITEMS, date, OJEONG), collect(base, ITEMS, date, GARAK)]);
      const errors = [...oj.errors, ...ga.errors];
      if (errors.length === ITEMS.length * 2) throw new Error(errors[0]);
      // 12/13 통합(D3 A3-2): 일부 품목을 못 가져온 반쪽 답은 1분만 캐시
      res.setHeader('Cache-Control', `public, max-age=0, s-maxage=${errors.length ? 60 : 600}, stale-while-revalidate=60`);
      if (!oj.rows.length && !ga.rows.length) {
        return res.status(200).json({ ok: false, date, why: '오늘 가락·오정 경매 기록이 아직 없어요. 쉬는 날이거나 아직 aT에 안 올라왔어요.' });
      }
      linkGarak(oj.rows, ga.every, ga.plain);
      // 2차 E3(B3-2) + E2(B2-1): 오늘 글이고 한국 시각 낮 12시 전이면, 아직 안 올라온 품목을 '그날 경매 없음'이 아니라
      //   '아직 기록 없음: …' 한 줄로 (글자만 바꿈. 계산·밤 11시 글은 그대로. 12시가 지나면 '그날 경매 없음'이 맞는 말)
      const pending = { pending: date === today && hm < 12 * 60 };
      const text = kakaoText(oj, date, ga, pending);
      // 12/15: 같은 줄을 칸으로도 (화면이 '오늘 시세 표 그림'을 그림. 글과 같은 자료라 aT를 더 부르지 않음)
      const table = kakaoTable(oj, date, ga, pending);
      console.log(JSON.stringify({ kind: 'live-text', date, garak: ga.rows.length, ojeong: oj.rows.length }));
      return res.status(200).json({ ok: true, date, madeAt: now.toISOString().slice(0, 19).replace('T', ' '),
        garakAsOf: ga.meta.asOf, ojeongAsOf: oj.meta.asOf, text, table });
    } catch (e) {
      console.error('live text 실패', String(e.message || e));
      return fail(res, e, { date });
    }
  }
  if (q.get('view') === 'size') {
    try {
      const out = await sizeView(date);
      res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=1800, stale-while-revalidate=300');
      console.log(JSON.stringify({ kind: 'live-size', from: date, found: out.date, tried: out.tried.length }));
      return res.status(200).json({ ok: true, view: 'size', market: 'garak', ...out });
    } catch (e) {
      console.error('live size 실패', String(e.message || e));
      return fail(res, e, {}, 'aT 정산 기록');
    }
  }
  try {
    const base = makeApiDay();
    const [garak, ojeong] = await Promise.all([market(GARAK, date, base), market(OJEONG, date, base)]);
    const allFailed = garak.errors.length === ITEMS.length && ojeong.errors.length === ITEMS.length;
    if (allFailed) throw new Error(garak.errors[0] || '기록을 가져오지 못했어요');
    const partial = garak.errors.length + ojeong.errors.length > 0;   // 12/13 통합(D3 A3-2): 반쪽 답은 1분만
    res.setHeader('Cache-Control', `public, max-age=0, s-maxage=${partial ? 60 : busy ? 180 : 600}, stale-while-revalidate=60`);
    console.log(JSON.stringify({ kind: 'live', date, garak: garak.trades, ojeong: ojeong.trades, errors: [...garak.errors, ...ojeong.errors].length }));
    return res.status(200).json({ ok: true, date, madeAt: now.toISOString().slice(0, 19).replace('T', ' '), busy,
      markets: { garak, ojeong } });
  } catch (e) {
    console.error('live 실패', String(e.message || e));
    return fail(res, e, { date });
  }
}
