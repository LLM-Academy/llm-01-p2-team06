// 12/18 로그인한 것을 운영자 시트 '로그인' 탭에 한 줄 (docs/intent/ojeong-login-visible.md)
//   서버가 로그인에 성공한 순간에만 부른다 (카카오 돌아오는 곳 api/auth-callback.js, 시범 코드 api/login.js).
//   화면이 보낸 값은 쓰지 않는다: 닉네임은 카카오가 준 것, 방법은 서버가 정한 것, 기기는 User-Agent 를 '아이폰·안드로이드·컴퓨터' 셋으로만 줄인 것.
//   카카오 회원번호·IP·User-Agent 원문은 넘기지 않는다.
//   이용 기록과 같은 시트 웹 앱(USAGE_SHEET_URL·USAGE_SHEET_CODE)을 쓴다. 비어 있으면 아무것도 안 함.
//   시트가 늦거나 실패해도 로그인은 막지 않는다 (최대 2.5초 기다리고 넘어감).
import '../../js/usage-clean.js';

const C = globalThis.UsageClean;

export function deviceOf(ua) {
  ua = String(ua || '');
  if (/iPhone|iPad|iPod/.test(ua)) return '아이폰';
  if (/Android/.test(ua)) return '안드로이드';
  return ua ? '컴퓨터' : '';
}

// how: '카카오' | '시범 코드'
export function loginRow(req, user, how) {
  return { how: how === '시범 코드' ? '시범 코드' : '카카오', device: deviceOf(req.headers && req.headers['user-agent']),
    nick: how === '시범 코드' ? '' : C.nick(user && user.nick) };
}

export async function logLogin(req, user, how, send = (url, body) => fetch(url, { method: 'POST', body, redirect: 'follow', signal: AbortSignal.timeout(2500) })) {
  const url = process.env.USAGE_SHEET_URL || '';
  if (!url) return 'off';
  const r = loginRow(req, user, how);
  try {
    const res = await send(url, JSON.stringify({ code: process.env.USAGE_SHEET_CODE || '', v: 1, events: [], nick: r.nick, login: { how: r.how, device: r.device } }));
    console.log(JSON.stringify({ kind: 'login-sheet', how: r.how, sheet: res && res.status }));
    return 'sent';
  } catch (e) {
    console.log(JSON.stringify({ kind: 'login-sheet', how: r.how, sheet: 'fail', why: String((e && e.name) || e) }));
    return 'fail';
  }
}
