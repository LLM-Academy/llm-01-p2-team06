// 공공데이터포털 aT API 두 개 (인증키는 Vercel 환경 변수 DATA_GO_KR_KEY 에만 둔다)
//   실시간 경매정보 (15141808) https://www.data.go.kr/data/15141808/openapi.do  — 거래 한 건씩, 등급·크기 칸 없음
//   정산정보       (15141809) https://www.data.go.kr/data/15141809/openapi.do  — 법인·품종·규격·등급·크기별로 묶인 값
// aT 화면(at.agromarket.kr)은 클라우드 서버 접속을 막아서(2026-12-11 시험, 406) 서버에서는 API를 쓴다.
// 새벽 알림은 정산정보를 먼저 보고, 그날 정산 기록에 등급·크기가 있으면 그것을 쓴다.
// 정산 기록이 없거나, 등급·크기가 모두 비었거나, 가져오지 못하면 실시간 경매정보로 지금처럼 만든다.
// [확인 2026-12-11, 12/10 자료] 정산정보에는 농협 공판장(농협대전(공)·농협가락(공)) 거래가 빠져 있고,
//   오정은 등급·크기를 모두 '.'로 적는다 → 오정은 실시간(두 법인 모두), 가락은 정산(농협가락(공) 빼고)으로 나온다.
//   같은 날 정산 기록은 오전 11시 무렵에도 아직 없었다. 새벽 1시에 어제 기록이 있는지는 [미확인].

import { gradeKey } from './sise-core.js';

const URL_BASE = 'https://apis.data.go.kr/B552845/katRealTime2/trades2';
const SETTLE_BASE = 'https://apis.data.go.kr/B552845/katSale/trades';
const PAGE = 1000;

function serviceKey() {
  const k = (process.env.DATA_GO_KR_KEY || '').trim();
  if (!k) throw new Error('공공데이터 인증키(DATA_GO_KR_KEY)가 없어요');
  return k.includes('%') ? decodeURIComponent(k) : k;   // 'Encoding' 키를 넣어도 되게
}

// 원본 주소 (인증키는 빼고 남긴다: 출처 기록용)
export function sourceUrl(date, market, c, base = URL_BASE) {
  const q = new URLSearchParams({ returnType: 'json', 'cond[trd_clcln_ymd::EQ]': date, 'cond[whsl_mrkt_cd::EQ]': market,
    'cond[gds_lclsf_cd::EQ]': c.large, 'cond[gds_mclsf_cd::EQ]': c.mid });
  if (c.small) q.set('cond[gds_sclsf_cd::EQ]', c.small);
  return `${base}?${q}`;
}
export function settleSourceUrl(date, market, c) {
  return sourceUrl(date, market, c, SETTLE_BASE);
}

// 단위물량 5 / 0.5 / '.5' → '5', '0.5'; 원본 화면 글('5kg 상자')과 같은 모양으로
function num(v) {
  const n = Number(String(v ?? '').replace(/,/g, ''));
  return Number.isFinite(n) ? n : NaN;
}
function qtyTxt(v) {
  const n = num(v);
  return Number.isFinite(n) ? String(n) : String(v ?? '');
}

// API 한 줄 → 규칙이 쓰는 모양 {variety, unit, qty, price, time}
// 품종 = 소분류명, 규격 = 단위물량+단위명+' '+포장명. aT 화면 글과 같은지는 인증키를 받은 뒤 12/10으로 맞춰 본다.
export function toRow(it) {
  const unit = `${qtyTxt(it.unit_qty)}${it.unit_nm || ''}` + (it.pkg_nm ? ` ${it.pkg_nm}` : '');
  return { variety: it.gds_sclsf_nm || it.corp_gds_vrty_nm || '', unit, qty: num(it.qty), price: num(it.scsbd_prc),
    time: it.scsbd_dt || null, date: it.trd_clcln_ymd, grd: '', sz: '', src: 'realtime' };
}

// 정산정보 한 줄 → 같은 모양 + 등급(grd)·크기(sz).
//   상자 수 칸이 없어서 단위총물량 ÷ 단위물량으로 센다 (예: 5kg 상자 단위총물량 500 → 100상자)
//     [확인 2026-12-11: 12/10 오정 대전청과 5품목 상자 수가 실시간 경매정보 합과 똑같음]
//   값은 총가격 ÷ 상자 수 (물량으로 가중한 평균). 원본 avgprc 는 거래마다 단순 평균이라 쓰지 않는다
//     [확인: 12/10 설향 0.5kg 251상자 avgprc 4,608원, 총가격 ÷ 상자 = 5,400원].
//   묶을 때는 상자 수 × 값 = 총가격이 그대로 더해져 '총가격 합 ÷ 상자 수 합'이 된다.
//   매매구분이 '경매'인 줄만 쓴다 (정가·수의 거래는 경매가가 아님).
export function toSettleRow(it) {
  const unit = `${qtyTxt(it.unit_qty)}${it.unit_nm || ''}` + (it.pkg_nm ? ` ${it.pkg_nm}` : '');
  const uq = num(it.unit_qty), tot = num(it.unit_tot_qty), money = num(it.totprc);
  const boxes = uq > 0 && Number.isFinite(tot) ? tot / uq : NaN;
  const auction = String(it.trd_se ?? '경매').trim() === '경매';
  return { variety: auction ? it.gds_sclsf_nm || '' : '', unit, qty: boxes, price: boxes > 0 ? money / boxes : NaN, time: null,
    date: it.trd_clcln_ymd, grd: it.grd_nm ?? '', sz: it.sz_nm ?? '', totprc: money, src: 'settle' };
}

// 12/17: aT를 한꺼번에 많이 부르면 공공데이터포털이 429로 잠깐 막는다
//   [확인 12/17 Vercel 로그: 첫 화면 한 번(서버 실행 4개가 동시에 aT 약 40번)에도 429, 20초 뒤 다시 됨 → 하루 한도 아님].
//   그래서 한 실행 안에서 aT에 동시에 나가는 요청을 AT_AT_ONCE 개까지만 둔다 (나머지는 줄 서서 기다림).
const AT_AT_ONCE = 3;
export function limiter(n = AT_AT_ONCE) {
  let active = 0;
  const line = [];
  const next = () => {
    if (active >= n || !line.length) return;
    active++;
    const { fn, ok, no } = line.shift();
    Promise.resolve().then(fn).then(ok, no).finally(() => { active--; next(); });
  };
  return (fn) => new Promise((ok, no) => { line.push({ fn, ok, no }); next(); });
}

// 하루치 기록을 가져오는 함수를 만든다. 같은 실행 안에서만 같은 요청을 한 번으로 줄이고,
// 다음 실행으로 넘기지 않는다 (지난 실행에서 받은 기록을 다시 쓰지 않기).
// lim: 동시에 나가는 aT 요청 줄 (같은 실행 안에서 나눠 씀)
export function makeApiDay(lim = limiter()) {
  const cache = new Map();
  return (date, market, c) => apiDayWith(cache, lim, date, market, c, URL_BASE, toRow);
}
export function makeSettleDay(lim = limiter()) {
  const cache = new Map();
  return (date, market, c) => apiDayWith(cache, lim, date, market, c, SETTLE_BASE, toSettleRow);
}

// 새벽 알림용: 정산정보(등급·크기 있음) → 없으면 실시간 경매정보(등급 기록 없음).
// 정산정보를 가져오지 못한 까닭은 notes 에 남겨 Vercel 기록(Logs)에서 볼 수 있게 한다.
export function makeSiseDay(notes = []) {
  const lim = limiter();
  const settle = makeSettleDay(lim), live = makeApiDay(lim);
  return async (date, market, c, prefer) => {
    if (prefer === 'realtime') return live(date, market, c);
    let rows = [];
    try { rows = await settle(date, market, c); } catch (e) {
      notes.push(`정산정보 ${market} ${c.large}${c.mid}${c.small} ${date}: ${String(e.message || e)}`);
    }
    const graded = rows.some((r) => gradeKey(r));
    if (rows.length && graded) return rows;
    if (prefer === 'settle') return rows;   // 그날이 정산정보면 전날도 정산정보끼리 (없으면 '전날 기록 없음')
    return live(date, market, c);
  };
}

// 다시 부르기: 보통 오류는 0.8초·1.6초 쉬고 3번까지.
//   429(요청이 몰림)는 바로 다시 부르면 더 오래 막히므로 1.5~2.5초 쉬고 한 번만 더 (12/17).
async function apiDayWith(cache, lim, date, market, c, base, mapRow) {
  const key = [date, market, c.large, c.mid, c.small].join('|');
  if (cache.has(key)) return cache.get(key);
  const job = (async () => {
    const rows = [];
    for (let pg = 1; pg <= 50; pg++) {
      const u = `${sourceUrl(date, market, c, base)}&numOfRows=${PAGE}&pageNo=${pg}&serviceKey=${encodeURIComponent(serviceKey())}`;
      let body;
      for (let attempt = 1; ; attempt++) {
        let busy = false;
        try {
          body = await lim(async () => {
            const r = await fetch(u, { signal: AbortSignal.timeout(15000) });
            const text = await r.text();
            if (r.status === 429) { busy = true; throw new Error('API 429'); }
            let b;
            try { b = JSON.parse(text); } catch { throw new Error(`API 응답이 JSON이 아니에요 (${r.status}): ${text.slice(0, 120)}`); }
            if (!r.ok) throw new Error(`API ${r.status}`);
            return b;
          });
          break;
        } catch (e) {
          if (attempt >= (busy ? 2 : 3)) throw e;
          await new Promise((ok) => setTimeout(ok, busy ? 1500 + Math.random() * 1000 : 800 * attempt));
        }
      }
      const head = body?.response?.header;
      if (head && head.resultCode && head.resultCode !== '00' && head.resultCode !== '0') {
        throw new Error(`API 오류 ${head.resultCode} ${head.resultMsg || ''}`.trim());
      }
      const err = body?.OpenAPI_ServiceResponse?.cmmMsgHeader;
      if (err) throw new Error(`API 오류 ${err.returnReasonCode} ${err.returnAuthMsg || err.errMsg}`);
      const b = body?.response?.body || {};
      let items = b.items?.item ?? b.items ?? [];
      if (!Array.isArray(items)) items = items ? [items] : [];
      for (const it of items) {
        const r = mapRow(it);
        // 다른 날 기록이 섞여 오면 버린다: 지난 기록을 오늘 것처럼 쓰지 않기
        if (r.date && r.date !== date) continue;
        if (!r.variety || !Number.isFinite(r.qty) || !(r.qty > 0) || !Number.isFinite(r.price)) continue;
        rows.push(r);
      }
      const total = Number(b.totalCount || 0);
      if (items.length < PAGE || pg * PAGE >= total) break;
    }
    return rows;
  })();
  cache.set(key, job);
  try { return await job; } catch (e) { cache.delete(key); throw e; }
}
