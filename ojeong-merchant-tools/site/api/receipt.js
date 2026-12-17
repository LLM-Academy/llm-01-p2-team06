// 영수증·거래명세서 사진 → AI(Claude) → 칸·금액·거래처·근거 한 줄만 돌려준다.
// 사진은 저장하지 않는다: 이 함수의 메모리에서 AI로 바로 넘기고 버린다. 기록(Logs)에는 토큰 수·비용 어림만 남긴다.
//
// POST /api/receipt   { image: "<base64 JPEG>", type: "image/jpeg" }
//   머리말 x-receipt-code: 시범 코드 (Vercel 환경변수 RECEIPT_CODE 를 넣었을 때만 필요)
//
// 환경변수 (Vercel → Settings → Environment Variables, 값은 코드·대화에 적지 않는다)
//   ANTHROPIC_API_KEY    Claude API 키 (없으면 503 "AI 키가 아직 없어요")
//   RECEIPT_CODE         시범 코드. 넣으면 코드를 아는 사람만 쓸 수 있다 (사이트가 공개라서 넣기를 권함)
//   RECEIPT_MODEL        기본 claude-opus-5-5. 더 싸게: claude-haiku-5-5 (정확도는 따로 확인)
//   RECEIPT_DAILY_LIMIT  하루 최대 장 수 (기본 200, 서버 한 대 기준 어림 한도)
//   RECEIPT_HOURLY_PER_IP  한 기기(IP)가 한 시간에 보낼 수 있는 장 수 (기본 40)
// 진짜 돈 한도는 Claude Console → Limits 의 월 사용 한도로 건다 (코드 한도는 서버가 새로 뜨면 0부터 다시 센다).
import Anthropic from '@anthropic-ai/sdk';
import { timingSafeEqual } from 'node:crypto';
import { loginUser } from './_lib/auth.js';
import { SCHEMA, SYSTEM, USER_TEXT, cleanResult, costUSD } from './_lib/receipt-core.js';

const MAX_B64 = 3_000_000;          // base64 글자 수 ≈ 2.2MB 사진. 화면은 긴 변 1600px JPEG(보통 0.3~0.8MB)로 줄여 보낸다
const TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_TOKENS = 4000;            // 생각 + 답. 한 장 답은 보통 수백 토큰

// 서버 한 대(인스턴스) 메모리 안의 어림 한도. 새로 뜨면 0부터.
const counters = { day: '', dayCount: 0, ip: new Map() };
function allow(ip, now = Date.now()) {
  const day = new Date(now + 9 * 3600e3).toISOString().slice(0, 10);
  if (counters.day !== day) { counters.day = day; counters.dayCount = 0; counters.ip.clear(); }
  const dayLimit = Number(process.env.RECEIPT_DAILY_LIMIT) || 200;
  const perIp = Number(process.env.RECEIPT_HOURLY_PER_IP) || 40;
  if (counters.dayCount >= dayLimit) return '오늘 쓸 수 있는 장 수를 다 썼어요. 내일 다시 해 주세요';
  const hits = (counters.ip.get(ip) || []).filter((t) => now - t < 3600e3);
  if (hits.length >= perIp) return '한 시간에 보낼 수 있는 장 수를 넘었어요. 조금 뒤에 해 주세요';
  hits.push(now); counters.ip.set(ip, hits); counters.dayCount++;
  return null;
}
export function _resetCounters() { counters.day = ''; counters.dayCount = 0; counters.ip.clear(); }

function sameCode(a, b) {
  const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || ''));
  return x.length === y.length && timingSafeEqual(x, y);
}

function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') { try { return JSON.parse(req.body); } catch { return null; } }
  return null;
}

export function makeHandler(getClient = () => new Anthropic({ timeout: 50_000, maxRetries: 1 })) {
  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    const fail = (code, why, extra) => res.status(code).json({ ok: false, why, ...extra });
    if (req.method !== 'POST') return fail(405, 'POST로만 보내 주세요');

    // 다른 사이트에서 이 함수를 불러 돈을 쓰지 못하게 (브라우저가 붙이는 Origin 확인)
    const origin = req.headers.origin;
    if (origin) {
      let host = '';
      try { host = new URL(origin).host; } catch { /* 이상한 값 */ }
      if (host !== req.headers.host) return fail(403, '이 사이트에서만 쓸 수 있어요');
    }
    const code = String(process.env.RECEIPT_CODE || '').trim();   // 2차 E4(B4-11): 앞뒤 공백·줄바꿈만 든 값은 없는 것으로
    if (!process.env.ANTHROPIC_API_KEY) return fail(503, 'AI 키가 아직 없어요. 관리자가 Vercel에 넣어야 해요');
    // 12/13 통합(D3 A3-13): 시범 코드가 없으면 공개 주소로 누구나 AI를 쓰게 되므로 닫는다
    if (!code) { console.error('RECEIPT_CODE 없음: AI 닫힘'); return fail(503, 'AI 기능은 지금 닫혀 있어요. AI 없이 하는 계산·직접 쓰기는 그대로 돼요.'); }   // 2차 E4(B4-11): 상인에게 '관리자'를 찾게 하지 않는다
    // 12/17 로그인(docs/intent/ojeong-login.md): 카카오로 로그인했거나, 비상용 시범 코드가 맞으면 연다
    const who = loginUser(req);
    if (!who && !sameCode(req.headers['x-receipt-code'], code)) return fail(401, req.headers['x-receipt-code'] ? '시범 코드가 맞지 않아요. 다시 넣거나 카카오로 로그인해 주세요' : '카카오로 로그인해 주세요', { needCode: true, needLogin: true });

    const body = readBody(req);
    const image = body && typeof body.image === 'string' ? body.image.replace(/^data:[^,]*,/, '') : '';
    const type = body && TYPES.includes(body.type) ? body.type : 'image/jpeg';
    if (!image || !/^[A-Za-z0-9+/=]+$/.test(image.slice(0, 200))) return fail(400, '사진이 없어요');
    if (image.length > MAX_B64) return fail(413, '사진이 너무 커요. 다시 골라 주세요');

    const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim();
    const limited = allow(who && !who.c ? 'k:' + who.id : ip);   // 한 시간 한도: 로그인한 사람마다, 코드로 열었으면 접속 주소마다
    if (limited) return fail(429, limited);

    const model = process.env.RECEIPT_MODEL || 'claude-opus-5-5';
    const params = {
      model,
      max_tokens: MAX_TOKENS,
      system: SYSTEM,
      output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
      messages: [{ role: 'user', content: [
        { type: 'image', source: { type: 'base64', media_type: type, data: image } },
        { type: 'text', text: USER_TEXT },
      ] }],
    };
    // 안전 분류기가 거절하면 Anthropic이 권하는 모델로 한 번 더 (Opus·Sonnet 5.5만, Haiku 5.5는 지원 안 함)
    const withFallback = /^claude-(opus|sonnet)-5-5$/.test(model);
    let msg;
    try {
      const client = getClient();
      msg = withFallback
        ? await client.beta.messages.create({ ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' })
        : await client.messages.create(params);
    } catch (e) {
      const status = e && e.status;
      console.error(JSON.stringify({ kind: 'receipt-error', model, status, type: e && e.type, name: e && e.constructor && e.constructor.name }));
      if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return fail(503, 'AI 키가 맞지 않아요. 관리자에게 알려 주세요');
      if (e instanceof Anthropic.RateLimitError) return fail(429, 'AI가 바빠요. 조금 뒤에 다시 해 주세요');
      if (status === 402 || (e && e.type === 'billing_error')) return fail(503, '이번 달 AI 사용 한도에 닿았어요. 관리자에게 알려 주세요');
      if (e instanceof Anthropic.APIConnectionError) return fail(502, 'AI에 닿지 못했어요. 다시 해 주세요');
      return fail(502, 'AI가 사진을 읽지 못했어요. 다시 해 주세요');
    }

    const usd = costUSD(msg.model || model, msg.usage);
    console.log(JSON.stringify({ kind: 'receipt-usage', model: msg.model || model, stop: msg.stop_reason,
      input: msg.usage && msg.usage.input_tokens, output: msg.usage && msg.usage.output_tokens, usd: usd == null ? null : Number(usd.toFixed(5)) }));

    if (msg.stop_reason === 'refusal') return fail(422, 'AI가 이 사진은 읽지 않았어요. 영수증만 찍어 주세요');
    if (msg.stop_reason === 'max_tokens') return fail(502, 'AI 답이 중간에 끊겼어요. 다시 해 주세요');
    const text = (msg.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
    let result;
    try { result = cleanResult(JSON.parse(text)); } catch { return fail(502, 'AI 답을 읽지 못했어요. 다시 해 주세요'); }
    return res.status(200).json({ ok: true, result, model: msg.model || model, usd });
  };
}

export default makeHandler();
