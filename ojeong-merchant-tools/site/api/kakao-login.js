// 처음 한 번: 조원이 이 주소를 휴대폰으로 열어 카카오 로그인 → '카카오톡 메시지 전송' 동의.
import crypto from 'node:crypto';
import { restKey } from './_lib/kakao.js';

export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  let key;
  try { key = restKey(); } catch (e) { return res.status(500).send(String(e.message)); }
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  const state = crypto.randomBytes(12).toString('hex');
  const u = new URL('https://kauth.kakao.com/oauth/authorize');
  u.search = new URLSearchParams({ client_id: key, redirect_uri: `https://${host}/api/kakao-callback`, response_type: 'code',
    scope: 'talk_message', state }).toString();
  res.setHeader('Set-Cookie', `kstate=${state}; Path=/api; Max-Age=600; HttpOnly; Secure; SameSite=Lax`);
  res.writeHead(302, { Location: u.toString() }).end();
}
