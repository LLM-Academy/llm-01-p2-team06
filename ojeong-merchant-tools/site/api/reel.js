// 오늘 입고 영상 대본: 농산물 사진 1~4장 + 가게 정보 → AI(Claude) → 영상 문구·장면 사진 순서·거래처 카톡 글.
// 영상은 상인 휴대폰 브라우저(js/reel.js)가 그리고 녹화한다. 사진은 저장하지 않는다 (메모리에서 AI로 넘기고 버림).
//
// POST /api/reel   { images: [{ data: "<base64 JPEG>", type: "image/jpeg" }], store: {name, room, phone, notes, auction}, memo }
//   머리말 x-receipt-code: 시범 코드 (영수증 AI와 같은 RECEIPT_CODE 를 쓴다)
//
// 환경변수: ANTHROPIC_API_KEY, RECEIPT_CODE (영수증과 같음)
//   REEL_MODEL           기본 claude-opus-5-5
//   REEL_DAILY_LIMIT     하루 최대 편 수 (기본 60, 서버 한 대 기준 어림 한도)
//   REEL_HOURLY_PER_IP   한 기기(IP)가 한 시간에 만들 수 있는 편 수 (기본 15)
// 진짜 돈 한도는 Claude Console → Limits 의 월 사용 한도 (영수증과 같은 작업 공간이면 함께 씀).
import Anthropic from '@anthropic-ai/sdk';
import { timingSafeEqual } from 'node:crypto';
import { loginUser } from './_lib/auth.js';
import { costUSD } from './_lib/receipt-core.js';
import { SCHEMA, SYSTEM, userText, cleanScript } from './_lib/reel-core.js';

const MAX_PHOTOS = 4;
const MAX_B64 = 1_200_000;          // 한 장. 화면은 긴 변 1024px JPEG(보통 0.1~0.3MB)로 줄여 보낸다
const MAX_TOTAL = 3_600_000;        // 모두 합쳐 (Vercel 요청 몸통 4.5MB 안)
const TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_TOKENS = 6000;

const counters = { day: '', dayCount: 0, ip: new Map() };
function allow(ip, now = Date.now()) {
  const day = new Date(now + 9 * 3600e3).toISOString().slice(0, 10);
  if (counters.day !== day) { counters.day = day; counters.dayCount = 0; counters.ip.clear(); }
  const dayLimit = Number(process.env.REEL_DAILY_LIMIT) || 60;
  const perIp = Number(process.env.REEL_HOURLY_PER_IP) || 15;
  if (counters.dayCount >= dayLimit) return '오늘 만들 수 있는 편 수를 다 썼어요. 내일 다시 해 주세요';
  const hits = (counters.ip.get(ip) || []).filter((t) => now - t < 3600e3);
  if (hits.length >= perIp) return '한 시간에 만들 수 있는 편 수를 넘었어요. 조금 뒤에 해 주세요';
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

export function makeHandler(getClient = () => new Anthropic({ timeout: 55_000, maxRetries: 1 })) {
  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    const fail = (code, why, extra) => res.status(code).json({ ok: false, why, ...extra });
    if (req.method !== 'POST') return fail(405, 'POST로만 보내 주세요');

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
    const list = body && Array.isArray(body.images) ? body.images.slice(0, MAX_PHOTOS + 1) : [];
    if (!list.length) return fail(400, '사진이 없어요');
    if (list.length > MAX_PHOTOS) return fail(400, `사진은 ${MAX_PHOTOS}장까지예요`);
    const images = [];
    let total = 0;
    for (const im of list) {
      const data = im && typeof im.data === 'string' ? im.data.replace(/^data:[^,]*,/, '') : '';
      if (!data || !/^[A-Za-z0-9+/=]+$/.test(data.slice(0, 200))) return fail(400, '사진을 읽지 못했어요. 다시 골라 주세요');
      if (data.length > MAX_B64) return fail(413, '사진이 너무 커요. 다시 골라 주세요');
      total += data.length;
      images.push({ data, type: TYPES.includes(im.type) ? im.type : 'image/jpeg' });
    }
    if (total > MAX_TOTAL) return fail(413, '사진이 너무 커요. 장 수를 줄여 주세요');

    const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim();
    const limited = allow(who && !who.c ? 'k:' + who.id : ip);   // 한 시간 한도: 로그인한 사람마다, 코드로 열었으면 접속 주소마다
    if (limited) return fail(429, limited);

    const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
    const model = process.env.REEL_MODEL || 'claude-opus-5-5';
    const params = {
      model,
      max_tokens: MAX_TOKENS,
      system: SYSTEM,
      output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
      messages: [{ role: 'user', content: [
        ...images.flatMap((im, i) => [
          { type: 'text', text: `사진 ${i}번` },
          { type: 'image', source: { type: 'base64', media_type: im.type, data: im.data } },
        ]),
        { type: 'text', text: userText(images.length, body.store, body.memo, today) },
      ] }],
    };
    const withFallback = /^claude-(opus|sonnet)-5-5$/.test(model);
    let msg;
    try {
      const client = getClient();
      msg = withFallback
        ? await client.beta.messages.create({ ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' })
        : await client.messages.create(params);
    } catch (e) {
      const status = e && e.status;
      console.error(JSON.stringify({ kind: 'reel-error', model, status, type: e && e.type, name: e && e.constructor && e.constructor.name }));
      if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return fail(503, 'AI 키가 맞지 않아요. 관리자에게 알려 주세요');
      if (e instanceof Anthropic.RateLimitError) return fail(429, 'AI가 바빠요. 조금 뒤에 다시 해 주세요');
      if (status === 402 || (e && e.type === 'billing_error')) return fail(503, '이번 달 AI 사용 한도에 닿았어요. 관리자에게 알려 주세요');
      if (e instanceof Anthropic.APIConnectionError) return fail(502, 'AI에 닿지 못했어요. 다시 해 주세요');
      return fail(502, 'AI가 사진을 읽지 못했어요. 다시 해 주세요');
    }

    const usd = costUSD(msg.model || model, msg.usage);
    console.log(JSON.stringify({ kind: 'reel-usage', model: msg.model || model, stop: msg.stop_reason, photos: images.length,
      input: msg.usage && msg.usage.input_tokens, output: msg.usage && msg.usage.output_tokens, usd: usd == null ? null : Number(usd.toFixed(5)) }));

    if (msg.stop_reason === 'refusal') return fail(422, 'AI가 이 사진은 읽지 않았어요. 농산물 사진으로 다시 해 주세요');
    if (msg.stop_reason === 'max_tokens') return fail(502, 'AI 답이 중간에 끊겼어요. 다시 해 주세요');
    const text = (msg.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
    let script;
    try { script = cleanScript(JSON.parse(text), images.length); } catch { return fail(502, 'AI 답을 읽지 못했어요. 다시 해 주세요'); }
    return res.status(200).json({ ok: true, script, model: msg.model || model, usd });
  };
}

export default makeHandler();
