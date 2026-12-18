// 카카오 로그인 (12/17, docs/intent/ojeong-login.md) — 함수 수를 아끼려고 세 가지를 한 파일에 둔다.
//   GET  /api/login?back=/settle.html  카카오 로그인 화면으로 보낸다. 닉네임 동의만 묻는다 (카카오톡 메시지 전송은 묻지 않음).
//   GET  /api/login?me=1               { login, nick, code } 로그인했는지 (js/login.js 가 화면을 열 때 묻는다)
//   POST /api/login?out=1              로그아웃 (로그인 표 쿠키를 지움)
//   POST /api/login?code=1 {code}      시범 코드로 들어가기 (발표장 비상용, RECEIPT_CODE 와 같은 코드). 맞으면 같은 로그인 표를 준다
// 돌아오는 곳은 api/auth-callback.js. 카카오 개발자 사이트에 이 주소가 등록돼 있다 (로그인_설정.md).
// 새벽 시세 알림용 연결(api/kakao-login.js)과는 따로다.
import crypto, { timingSafeEqual } from 'node:crypto';
import { restKey } from './_lib/kakao.js';
import { loginUser, loginReady, safeBack, clearLoginCookie, sameSite, authPage, STATE_COOKIE, makeToken, loginCookie } from './_lib/auth.js';
import { logLogin } from './_lib/login-log.js';

// 시범 코드 맞히기 막기: 한 접속 주소가 10분에 8번까지
const tries = new Map();
function tooMany(ip, now = Date.now()) {
  const list = (tries.get(ip) || []).filter((t) => now - t < 600e3);
  list.push(now); tries.set(ip, list);
  if (tries.size > 5000) tries.clear();
  return list.length > 8;
}
export function _resetTries() { tries.clear(); }
function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') { try { return JSON.parse(req.body); } catch { return null; } }
  return null;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const q = new URL(req.url, 'http://x').searchParams;

  if (q.has('me')) {
    const u = loginUser(req);
    return res.status(200).json(u ? { login: true, nick: u.nick, code: !!u.c } : { login: false });   // code: 시범 코드로 들어옴 (12/18 맨 위 표)
  }
  if (q.has('out')) {
    if (req.method !== 'POST') return res.status(405).json({ ok: false, why: 'POST로만 보내 주세요' });
    if (!sameSite(req)) return res.status(403).json({ ok: false, why: '이 사이트에서만 쓸 수 있어요' });
    res.setHeader('Set-Cookie', clearLoginCookie());
    return res.status(200).json({ ok: true });
  }

  if (q.has('code')) {
    if (req.method !== 'POST') return res.status(405).json({ ok: false, why: 'POST로만 보내 주세요' });
    if (!sameSite(req)) return res.status(403).json({ ok: false, why: '이 사이트에서만 쓸 수 있어요' });
    const want = String(process.env.RECEIPT_CODE || '').trim();
    if (!want || !loginReady()) return res.status(503).json({ ok: false, why: '지금은 시범 코드로 들어갈 수 없어요. 카카오로 로그인해 주세요' });
    const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim();
    if (tooMany(ip)) return res.status(429).json({ ok: false, why: '너무 여러 번 넣었어요. 10분 뒤에 다시 해 주세요' });
    const body = readBody(req);
    const got = Buffer.from(String((body && body.code) || '').trim()), exp = Buffer.from(want);
    if (got.length !== exp.length || !timingSafeEqual(got, exp)) return res.status(401).json({ ok: false, why: '시범 코드가 맞지 않아요. 받은 코드를 그대로 넣어 주세요' });
    res.setHeader('Set-Cookie', loginCookie(makeToken({ id: '0', nick: '시범 코드', c: true })));
    await logLogin(req, null, '시범 코드');   // 12/18 운영자 시트 '로그인' 탭 (실패해도 들어가는 것은 막지 않음)
    return res.status(200).json({ ok: true, nick: '시범 코드' });
  }

  const back = safeBack(q.get('back'));
  let key;
  try { key = restKey(); } catch { key = ''; }
  if (!key || !loginReady()) {
    console.error('카카오 로그인 준비 안 됨: KAKAO_REST_KEY 또는 서명 열쇠 없음');
    return authPage(res, 503, '지금은 로그인할 수 없어요', '카카오 로그인이 아직 준비되지 않았어요. 시범 코드가 있으면 "코드로 열기"로 써 주세요.', back);
  }
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  const state = crypto.randomBytes(12).toString('hex');
  const u = new URL('https://kauth.kakao.com/oauth/authorize');
  u.search = new URLSearchParams({ client_id: key, redirect_uri: `https://${host}/api/auth-callback`, response_type: 'code',
    scope: 'profile_nickname', state }).toString();
  res.setHeader('Set-Cookie', `${STATE_COOKIE}=${state}.${Buffer.from(back).toString('base64url')}; Path=/api; Max-Age=600; HttpOnly; Secure; SameSite=Lax`);
  res.writeHead(302, { Location: u.toString() }).end();
}
