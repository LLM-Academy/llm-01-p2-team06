// 카카오 로그인에서 돌아오는 곳 (12/17, docs/intent/ojeong-login.md)
//   코드 → 카카오 토큰 → 회원번호·닉네임 → 서명한 '로그인 표' 쿠키(30일) → 원래 화면으로.
//   카카오 토큰은 여기서 쓰고 버린다. 서버에 저장하는 것은 없다.
import { tokenFromCode } from './_lib/kakao.js';
import { makeToken, loginCookie, safeBack, readCookie, authPage, STATE_COOKIE } from './_lib/auth.js';
import { logLogin } from './_lib/login-log.js';

async function kakaoMe(accessToken) {
  const r = await fetch('https://kapi.kakao.com/v2/user/me', {
    headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(10000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.id == null) throw new Error(`카카오 회원 정보 ${r.status} ${j.code || ''} ${j.msg || ''}`.trim());
  const nick = (j.kakao_account && j.kakao_account.profile && j.kakao_account.profile.nickname) || (j.properties && j.properties.nickname) || '';
  return { id: String(j.id), nick };
}

export function makeHandler(deps = { tokenFromCode, kakaoMe, logLogin }) {
  const log = deps.logLogin || logLogin;
  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    const q = new URL(req.url, 'http://x').searchParams;
    const host = req.headers['x-forwarded-host'] || req.headers.host;
    const saved = /^([a-f0-9]{24})\.([A-Za-z0-9_-]*)$/.exec(readCookie(req, STATE_COOKIE));
    let back = '/';
    if (saved) { try { back = safeBack(Buffer.from(saved[2], 'base64url').toString('utf8')); } catch { /* 기본 화면 */ } }
    const clearState = `${STATE_COOKIE}=; Path=/api; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;
    const go = (to, cookies) => { res.setHeader('Set-Cookie', cookies); res.writeHead(302, { Location: to }).end(); };

    if (q.get('error')) {
      // 동의 화면에서 '취소'를 누르면 첫 화면 시작 화면으로 (안내 한 줄)
      if (q.get('error') === 'access_denied') return go('/?login=no&back=' + encodeURIComponent(back), [clearState]);   // 로그인해야 들어가므로 첫 화면 시작 화면으로
      console.error(JSON.stringify({ kind: 'login-error', error: q.get('error') }));
      return authPage(res, 400, '로그인하지 못했어요', '카카오가 로그인을 마치지 못했어요. 한 번 더 해 주세요.', back);
    }
    if (!q.get('code') || !saved || saved[1] !== q.get('state')) {
      return authPage(res, 400, '처음부터 다시 해 주세요', '로그인 시간이 지났거나 다른 창에서 열렸어요. 돌아가서 "카카오로 로그인"을 한 번 더 눌러 주세요.', back);
    }
    try {
      const t = await deps.tokenFromCode(q.get('code'), `https://${host}/api/auth-callback`);
      const me = await deps.kakaoMe(t.access_token);
      console.log(JSON.stringify({ kind: 'login-ok' }));   // 회원번호·닉네임은 기록에 남기지 않는다
      await log(req, me, '카카오');   // 12/18 운영자 시트 '로그인' 탭에 닉네임·방법·기기 (회원번호는 안 넘김. 실패해도 로그인은 그대로)
      return go(back + '?login=ok', [loginCookie(makeToken(me)), clearState]);
    } catch (e) {
      console.error(JSON.stringify({ kind: 'login-fail', why: String((e && e.message) || e).slice(0, 160) }));
      return authPage(res, 502, '로그인하지 못했어요', '카카오와 연결하지 못했어요. 잠시 뒤 한 번 더 해 주세요. 급하면 "코드로 열기"를 써 주세요.', back);
    }
  };
}

export default makeHandler();
