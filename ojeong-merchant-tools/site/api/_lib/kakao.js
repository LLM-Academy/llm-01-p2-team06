// 카카오톡 '나에게 보내기' (조원 한 사람의 카톡 '나와의 채팅'으로 간다. 상인에게 직접 보내지 않는다.)
// 키·토큰은 Vercel 환경 변수에만: KAKAO_REST_KEY, KAKAO_CLIENT_SECRET(켠 경우만), KAKAO_REFRESH_TOKEN

const form = (o) => new URLSearchParams(Object.fromEntries(Object.entries(o).filter(([, v]) => v)));

async function post(url, body, token) {
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body, signal: AbortSignal.timeout(15000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`카카오 ${r.status} ${j.error_code || j.code || ''} ${j.error_description || j.msg || ''}`.trim());
  return j;
}

export function restKey() {
  const k = (process.env.KAKAO_REST_KEY || '').trim();
  if (!k) throw new Error('카카오 REST API 키(KAKAO_REST_KEY)가 없어요');
  return k;
}

// 로그인 뒤 받은 코드 → 토큰
export function tokenFromCode(code, redirectUri) {
  return post('https://kauth.kakao.com/oauth/token', form({ grant_type: 'authorization_code', client_id: restKey(),
    redirect_uri: redirectUri, code, client_secret: process.env.KAKAO_CLIENT_SECRET }));
}

// 갱신 토큰 → 새 접근 토큰. 갱신 토큰 기한이 한 달 안으로 남으면 카카오가 새 갱신 토큰을 같이 준다.
export async function accessToken() {
  const rt = (process.env.KAKAO_REFRESH_TOKEN || '').trim();
  if (!rt) throw new Error('카카오 갱신 토큰(KAKAO_REFRESH_TOKEN)이 없어요');
  const j = await post('https://kauth.kakao.com/oauth/token', form({ grant_type: 'refresh_token', client_id: restKey(),
    refresh_token: rt, client_secret: process.env.KAKAO_CLIENT_SECRET }));
  return { token: j.access_token, renewed: Boolean(j.refresh_token), refreshExpiresIn: j.refresh_token_expires_in || null };
}

// 텍스트 한 통 (200자까지). 버튼은 홈페이지로 간다 (카카오 앱 설정에 등록한 도메인이어야 함).
export function sendToMe(token, text, linkUrl) {
  const template = { object_type: 'text', text: text.slice(0, 200), link: { web_url: linkUrl, mobile_web_url: linkUrl }, button_title: '홈페이지' };
  return post('https://kapi.kakao.com/v2/api/talk/memo/default/send', form({ template_object: JSON.stringify(template) }), token);
}
