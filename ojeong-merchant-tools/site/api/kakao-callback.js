// 카카오 로그인에서 돌아오는 곳: 토큰을 받아 '연결됐어요' 시험 메시지를 보내고,
// 갱신 토큰을 화면에 한 번만 보여 준다 (어디에도 저장하지 않는다). 조원이 이 값을 Vercel 환경 변수에 넣는다.
import { tokenFromCode, sendToMe } from './_lib/kakao.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const page = (body) => `<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>카카오 연결</title>
<style>body{font:17px/1.7 -apple-system,"Apple SD Gothic Neo",sans-serif;margin:0;padding:24px;background:#ede4d3;color:#1f2420;word-break:keep-all}
h1{font-size:22px}textarea{width:100%;height:110px;font:14px monospace;padding:10px}button{font:inherit;font-weight:700;padding:12px 18px;border:0;border-radius:10px;background:#173f2e;color:#fff;margin-top:8px}
ol{padding-left:1.2em}.warn{background:#fff3cf;padding:12px;border-radius:8px}</style><body>${body}</body></html>`;

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  const q = new URL(req.url, 'http://x').searchParams;
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  const cookie = /(?:^|; )kstate=([a-f0-9]+)/.exec(req.headers.cookie || '');
  if (q.get('error')) return res.status(400).send(page(`<h1>연결하지 않았어요</h1><p>${esc(q.get('error_description') || q.get('error'))}</p>`));
  if (!q.get('code') || !cookie || cookie[1] !== q.get('state')) {
    return res.status(400).send(page('<h1>처음부터 다시 해 주세요</h1><p><a href="/api/kakao-login">카카오 로그인 다시 하기</a></p>'));
  }
  try {
    const t = await tokenFromCode(q.get('code'), `https://${host}/api/kakao-callback`);
    // 12/11 실제 연결에서 동의 화면에 '카카오톡 메시지 전송'이 체크돼 있었는데도 토큰의 scope 값에 talk_message가 없어 막혔다.
    // 그래서 scope 값으로 미리 막지 않고 시험 메시지를 실제로 보내 본다. 동의가 없으면 카카오가 보내기를 거절한다.
    const noConsent = page('<h1>메시지 보내기에 동의하지 않았어요</h1><p>카카오톡 메시지 전송에 동의해야 아침 시세를 받을 수 있어요. <a href="/api/kakao-login">다시 하기</a></p>');
    try {
      await sendToMe(t.access_token, '[경매 시세] 카카오 연결됐어요. 내일 새벽부터 전날 시세가 이 채팅으로 와요.', `https://${host}/#sise`);
    } catch (e) {
      if (/-402|insufficient|scope/i.test(String(e.message))) return res.status(400).send(noConsent);
      throw e;
    }
    const days = t.refresh_token_expires_in ? Math.floor(t.refresh_token_expires_in / 86400) : '?';
    return res.status(200).send(page(`<h1>연결됐어요</h1><p>카톡 '나와의 채팅'에 시험 메시지를 보냈어요.</p>
<p class="warn">아래 글자는 비밀번호처럼 다뤄 주세요. 이 화면을 닫으면 다시 볼 수 없어요. (기한 약 ${days}일)</p>
<textarea id="t" readonly>${esc(t.refresh_token)}</textarea><button onclick="navigator.clipboard.writeText(document.getElementById('t').value);this.textContent='복사했어요'">복사</button>
<ol><li>Vercel → ojeong-merchant-tools → Settings → Environment Variables</li><li>이름 <b>KAKAO_REFRESH_TOKEN</b>, 값에 방금 복사한 글자, 환경은 Production</li><li>저장한 뒤 다시 배포해야 적용돼요</li></ol>`));
  } catch (e) {
    return res.status(502).send(page(`<h1>연결하지 못했어요</h1><p>${esc(e.message || e)}</p><p><a href="/api/kakao-login">다시 하기</a></p>`));
  }
}
