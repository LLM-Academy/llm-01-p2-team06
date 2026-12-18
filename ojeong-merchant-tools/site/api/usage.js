// 12/17 이용 데이터 받는 문 (docs/intent/ojeong-usage-data-sheet.md)
//   GET  /api/usage → { on }   받는 곳이 켜져 있는지 (휴대폰이 세션마다 한 번 묻고, 꺼져 있으면 아무것도 안 보냄)
//   POST /api/usage ← js/usage.js 가 sendBeacon 으로 보낸 묶음 → js/usage-clean.js 로 한 번 더 걸러 운영자 구글 시트 웹 앱으로 넘긴다.
//   켜고 끄기: Vercel 환경변수 USAGE_SHEET_URL (시트자동/이용기록.gs 웹 앱 주소, 끝이 /exec). 비우면 꺼짐.
//              USAGE_SHEET_CODE = 시트의 '연결 코드' (시트 쪽이 확인). 둘 다 서버에만 있어서 휴대폰·화면에는 안 보인다.
//   이 서버는 받은 것을 저장하지 않는다. IP·휴대폰 원래 정보(User-Agent)는 시트로 넘기지 않는다.
//   기록(Logs)에는 줄 수만 남긴다.
//   12/17 카카오 닉네임 (docs/intent/ojeong-usage-nickname.md): 묶음에 nick 을 붙여 시트로 넘긴다.
//     닉네임은 화면이 보낸 값을 믿지 않고, 로그인 표 쿠키(oj_login, 서버만 아는 열쇠로 서명 · api/_lib/auth.js)에서만 꺼낸다.
//     쿠키는 Path=/api 라 sendBeacon·fetch(같은 주소)에 저절로 따라온다.
//     로그인 안 함 · 표가 틀림·끝남 · 시범 코드로 들어옴 → 빈칸.
import '../js/usage-clean.js';
import { loginUser } from './_lib/auth.js';

const C = globalThis.UsageClean;
const MAX_BYTES = 48 * 1024;
const counters = { min: '', ip: new Map() };
export function _reset() { counters.min = ''; counters.ip.clear(); }
// 한 휴대폰(IP)이 1분에 너무 많이 보내면 버림 (시트를 채우는 장난 막기)
function tooMany(ip, limit = 40) {
  const m = new Date().toISOString().slice(0, 16);
  if (counters.min !== m) { counters.min = m; counters.ip.clear(); }
  const n = (counters.ip.get(ip) || 0) + 1;
  counters.ip.set(ip, n);
  return n > limit;
}
// 로그인 표에서 꺼낸 카카오 닉네임 (시범 코드·로그인 안 함은 '')
export function nickOf(req) {
  const u = loginUser(req);
  return u && !u.c ? C.nick(u.nick) : '';
}
function readRaw(req) {
  if (typeof req.body === 'string') return req.body;
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return JSON.stringify(req.body);
  if (Buffer.isBuffer(req.body)) return req.body.toString('utf8');
  return '';
}

export function makeHandler(send = (url, body) => fetch(url, { method: 'POST', body, redirect: 'follow', signal: AbortSignal.timeout(8000) })) {
  return async function handler(req, res) {
    const url = process.env.USAGE_SHEET_URL || '';
    if (req.method === 'GET') {
      res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300');
      return res.status(200).json({ on: !!url });
    }
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'POST') return res.status(405).json({ ok: false });
    if (!url) return res.status(204).end();
    // 다른 사이트에서 부른 것은 받지 않음 (sendBeacon 은 Origin 을 붙인다)
    const origin = req.headers.origin, host = req.headers.host;
    if (origin && host && origin.replace(/^https?:\/\//, '') !== host) return res.status(403).json({ ok: false });
    const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim();
    if (tooMany(ip)) return res.status(429).json({ ok: false });
    const raw = readRaw(req);
    if (!raw || raw.length > MAX_BYTES) return res.status(413).json({ ok: false });
    let body;
    try { body = JSON.parse(raw); } catch { return res.status(400).json({ ok: false }); }
    const b = C.batch(body);   // 화면이 보낸 nick 은 여기서 버려진다
    if (!b.events.length) return res.status(204).end();
    b.nick = nickOf(req);
    const count = { use: 0, interest: 0, trade: 0 };
    b.events.forEach((e) => { count[e.tab]++; });
    try {
      const r = await send(url, JSON.stringify({ code: process.env.USAGE_SHEET_CODE || '', ...b }));
      console.log(JSON.stringify({ kind: 'usage', ...count, sheet: r && r.status }));
    } catch (e) {
      console.log(JSON.stringify({ kind: 'usage', ...count, sheet: 'fail', why: String(e && e.name || e) }));
    }
    return res.status(204).end();
  };
}

export default makeHandler();
