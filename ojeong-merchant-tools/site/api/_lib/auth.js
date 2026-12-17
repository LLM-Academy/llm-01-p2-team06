// 카카오 로그인 표 (12/17, docs/intent/ojeong-login.md)
// 로그인하면 휴대폰에 '로그인 표' 쿠키 하나를 준다. 서버에는 아무것도 저장하지 않는다 (사장님 정보 저장소 없음).
//   표 안에는 카카오 회원번호·닉네임·끝나는 때만 있고, 서버만 아는 열쇠로 서명해서 휴대폰에서 고칠 수 없다.
//   서명 열쇠: Vercel 환경변수 LOGIN_SECRET. 없으면 KAKAO_CLIENT_SECRET 에서 만든다 (새 값을 넣지 않아도 되게).
//   카카오 토큰은 회원번호·닉네임을 받은 뒤 버린다.
import crypto from 'node:crypto';

export const LOGIN_COOKIE = 'oj_login';
export const STATE_COOKIE = 'oj_lstate';
const DAYS = 30;

function signKey() {
  const own = String(process.env.LOGIN_SECRET || '').trim();
  const base = own || String(process.env.KAKAO_CLIENT_SECRET || '').trim();
  if (!base) return null;
  return crypto.createHmac('sha256', base).update('ojeong-login-v1').digest();
}
export function loginReady() { return !!signKey(); }

const b64 = (s) => Buffer.from(s).toString('base64url');
const unb64 = (s) => Buffer.from(s, 'base64url').toString('utf8');
const sign = (k, payload) => crypto.createHmac('sha256', k).update(payload).digest('base64url');

export function makeToken(user, now = Date.now()) {
  const k = signKey();
  if (!k) throw new Error('로그인 서명 열쇠가 없어요');
  const o = { id: String(user.id), nick: String(user.nick || '').slice(0, 20), exp: now + DAYS * 864e5 };
  if (user.c) o.c = 1;   // 시범 코드로 들어온 사람 (한 시간 한도는 접속 주소로 셈)
  const payload = b64(JSON.stringify(o));
  return payload + '.' + sign(k, payload);
}

export function readToken(tok, now = Date.now()) {
  const k = signKey();
  if (!k || typeof tok !== 'string' || tok.length > 600) return null;
  const [payload, sig] = tok.split('.');
  if (!payload || !sig) return null;
  const want = Buffer.from(sign(k, payload)), got = Buffer.from(sig);
  if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) return null;
  let o;
  try { o = JSON.parse(unb64(payload)); } catch { return null; }
  if (!o || typeof o.id !== 'string' || !/^\d{1,20}$/.test(o.id) || !(o.exp > now)) return null;
  return { id: o.id, nick: typeof o.nick === 'string' ? o.nick : '', c: o.c === 1 };
}

export function readCookie(req, name) {
  const m = new RegExp('(?:^|;\\s*)' + name + '=([^;]*)').exec(String(req.headers.cookie || ''));
  return m ? decodeURIComponent(m[1]) : '';
}

// AI 함수가 부른다: 로그인했으면 { id, nick }, 아니면 null
export function loginUser(req) { return readToken(readCookie(req, LOGIN_COOKIE)); }

// 쿠키는 /api 로만 간다 (화면 파일을 받을 때는 안 붙음). 자바스크립트로 읽을 수 없게 HttpOnly.
export function loginCookie(tok) { return `${LOGIN_COOKIE}=${tok}; Path=/api; Max-Age=${DAYS * 86400}; HttpOnly; Secure; SameSite=Lax`; }
export function clearLoginCookie() { return `${LOGIN_COOKIE}=; Path=/api; Max-Age=0; HttpOnly; Secure; SameSite=Lax`; }

// 로그인 뒤 돌아갈 화면: 이 사이트 안의 화면 주소만 (밖으로 보내는 주소를 막음)
export function safeBack(v) {
  const s = String(v || '');
  return /^\/(?![\/\\])[A-Za-z0-9._\-\/]{0,80}$/.test(s) && !s.includes('..') ? s : '/';
}

// 로그인이 안 됐을 때 보여 주는 짧은 화면 (사이트와 같은 새벽 색)
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function authPage(res, status, title, text, back) {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  const b = esc(safeBack(back));
  return res.status(status).send(`<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex"><title>${esc(title)} · 오늘 오정</title>
<style>body{margin:0;min-height:100vh;padding:48px 24px;box-sizing:border-box;background:#0C132E;color:#F2EFE6;font:17px/1.7 -apple-system,"Apple SD Gothic Neo","Pretendard",sans-serif;word-break:keep-all}
h1{font-size:23px;margin:0 0 8px}p{color:#A9AEBD;margin:0 0 24px}a{display:inline-flex;align-items:center;min-height:48px;padding:0 20px;border-radius:12px;background:#FFC24A;color:#1A1400;font-weight:700;text-decoration:none}</style>
<body><h1>${esc(title)}</h1><p>${esc(text)}</p><a href="${b}">돌아가기</a></body></html>`);
}

// 이 사이트에서 보낸 요청인지 (다른 사이트가 로그아웃시키지 못하게)
export function sameSite(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try { return new URL(origin).host === req.headers.host; } catch { return false; }
}
