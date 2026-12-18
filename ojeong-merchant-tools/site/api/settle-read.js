// 카톡·사진 정산 읽기 (12/15 멘토링 개편): 낙찰 종이 사진(산 것) + 거래처 주문 카톡 글(판 것) → AI(Claude) → 정산 입력 줄.
// 사진·카톡 글은 저장하지 않는다: 이 함수의 메모리에서 AI로 바로 넘기고 버린다. 기록(Logs)에는 토큰 수·비용 어림·줄 수만 남긴다.
// 숫자 계산은 화면의 settle-core.js 가 한다. AI는 적힌 것만 옮긴다 (api/_lib/settle-read-core.js).
//
// POST /api/settle-read   { images: [{ data: "<base64 JPEG>", type: "image/jpeg" }, ...최대 3장], saleImages: [...최대 3장], text: "카톡 글" }
//   images = 산 것(낙찰 종이) 사진, saleImages = 판 것(손으로 쓴 판매 영수증) 사진 (12/16, docs/intent/ojeong-settle-handwritten-receipt.md)
//   머리말 x-receipt-code: 시범 코드 (영수증·영상·AI 설명과 같은 RECEIPT_CODE)
//
// 환경변수: ANTHROPIC_API_KEY, RECEIPT_CODE (영수증과 같음)
//   SETTLE_READ_MODEL          기본 claude-opus-5-5
//   SETTLE_READ_DAILY_LIMIT    하루 최대 번 수 (기본 100, 서버 한 대 기준 어림 한도)
//   SETTLE_READ_HOURLY_PER_IP  한 기기(IP)가 한 시간에 보낼 수 있는 번 수 (기본 20)
// 진짜 돈 한도는 Claude Console 의 워크스페이스 월 한도 (영수증과 같은 키를 쓰면 함께 씀).
import Anthropic from '@anthropic-ai/sdk';
import { timingSafeEqual } from 'node:crypto';
import { loginUser } from './_lib/auth.js';
import { costUSD } from './_lib/receipt-core.js';
import { SCHEMA, SYSTEM, userText, saleLabel, cleanResult } from './_lib/settle-read-core.js';

export const MAX_IMAGES = 3;
export const MAX_SALE_IMAGES = 3;
const MAX_B64 = 1_500_000;          // 한 장. 화면은 긴 변 1600px JPEG로 줄여 보낸다
const MAX_B64_ALL = 3_800_000;      // 모두 합쳐서 (Vercel 요청 크기 4.5MB 아래)
const MAX_TEXT = 6000;              // 카톡 글 글자 수
const TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_TOKENS = 12000;           // 생각 + 답. 낙찰 80줄 + 주문 80줄까지

const counters = { day: '', dayCount: 0, ip: new Map() };
function allow(ip, now = Date.now()) {
  const day = new Date(now + 9 * 3600e3).toISOString().slice(0, 10);
  if (counters.day !== day) { counters.day = day; counters.dayCount = 0; counters.ip.clear(); }
  const dayLimit = Number(process.env.SETTLE_READ_DAILY_LIMIT) || 100;
  const perIp = Number(process.env.SETTLE_READ_HOURLY_PER_IP) || 20;
  if (counters.dayCount >= dayLimit) return '오늘 쓸 수 있는 AI 읽기 수를 다 썼어요. 내일 다시 해 주세요';
  const hits = (counters.ip.get(ip) || []).filter((t) => now - t < 3600e3);
  if (hits.length >= perIp) return '한 시간에 보낼 수 있는 수를 넘었어요. 조금 뒤에 해 주세요';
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

export function makeHandler(getClient = () => new Anthropic({ timeout: 55_000, maxRetries: 0 })) {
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
    const code = String(process.env.RECEIPT_CODE || '').trim();
    if (!process.env.ANTHROPIC_API_KEY) return fail(503, 'AI 키가 아직 없어요. 관리자가 Vercel에 넣어야 해요');
    if (!code) { console.error('RECEIPT_CODE 없음: AI 닫힘'); return fail(503, 'AI 기능은 지금 닫혀 있어요. 아래 "다른 방법: 파일 넣기"는 그대로 돼요.'); }
    // 12/17 로그인(docs/intent/ojeong-login.md): 카카오로 로그인했거나, 비상용 시범 코드가 맞으면 연다
    const who = loginUser(req);
    if (!who && !sameCode(req.headers['x-receipt-code'], code)) return fail(401, req.headers['x-receipt-code'] ? '시범 코드가 맞지 않아요. 다시 넣거나 카카오로 로그인해 주세요' : '카카오로 로그인해 주세요', { needCode: true, needLogin: true });

    const body = readBody(req);
    if (!body) return fail(400, '보낸 것이 없어요');
    const list = Array.isArray(body.images) ? body.images : [];
    const saleList = Array.isArray(body.saleImages) ? body.saleImages : [];
    if (list.length > MAX_IMAGES) return fail(413, `사진은 한 번에 ${MAX_IMAGES}장까지예요`);
    if (saleList.length > MAX_SALE_IMAGES) return fail(413, `판매 영수증은 한 번에 ${MAX_SALE_IMAGES}장까지예요`);
    let all = 0, bad = null;
    const take = (arr) => arr.map((im) => {
      const data = im && typeof im.data === 'string' ? im.data.replace(/^data:[^,]*,/, '') : '';
      if (!data || !/^[A-Za-z0-9+/=]+$/.test(data.slice(0, 200))) { bad = bad || [400, '사진을 읽을 수 없어요. 다시 골라 주세요']; return null; }
      if (data.length > MAX_B64) { bad = bad || [413, '사진이 너무 커요. 다시 골라 주세요']; return null; }
      all += data.length;
      return { data, type: TYPES.includes(im.type) ? im.type : 'image/jpeg' };
    });
    const images = take(list), saleImages = take(saleList);
    if (bad) return fail(bad[0], bad[1]);
    if (all > MAX_B64_ALL) return fail(413, '사진이 모두 합쳐 너무 커요. 2장씩 나눠 넣어 주세요');
    const text = typeof body.text === 'string' ? body.text.replace(/\r\n?/g, '\n').trim() : '';
    if (text.length > MAX_TEXT) return fail(413, `카톡 글이 너무 길어요. ${MAX_TEXT.toLocaleString('ko-KR')}자 안쪽으로 나눠 넣어 주세요`);
    if (!images.length && !saleImages.length && !text) return fail(400, '카톡 글이나 사진을 넣어 주세요');

    const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim();
    const limited = allow(who && !who.c ? 'k:' + who.id : ip);   // 한 시간 한도: 로그인한 사람마다, 코드로 열었으면 접속 주소마다
    if (limited) return fail(429, limited);

    const model = process.env.SETTLE_READ_MODEL || 'claude-opus-5-5';
    const pic = (im) => ({ type: 'image', source: { type: 'base64', media_type: im.type, data: im.data } });
    const content = images.map(pic);
    if (saleImages.length) { content.push({ type: 'text', text: saleLabel(saleImages.length) }); saleImages.forEach((im) => content.push(pic(im))); }
    content.push({ type: 'text', text: userText(images.length, text, saleImages.length) });
    const params = {
      model,
      max_tokens: MAX_TOKENS,
      system: SYSTEM,
      output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
      messages: [{ role: 'user', content }],
    };
    // 안전 분류기가 거절하면 Anthropic이 권하는 모델로 한 번 더 (Opus·Sonnet 5.5만)
    const withFallback = /^claude-(opus|sonnet)-5-5$/.test(model);
    let msg;
    try {
      const client = getClient();
      msg = withFallback
        ? await client.beta.messages.create({ ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' })
        : await client.messages.create(params);
    } catch (e) {
      const status = e && e.status;
      console.error(JSON.stringify({ kind: 'settle-read-error', model, status, type: e && e.type, name: e && e.constructor && e.constructor.name }));
      if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return fail(503, 'AI 키가 맞지 않아요. 관리자에게 알려 주세요');
      if (e instanceof Anthropic.RateLimitError) return fail(429, 'AI가 바빠요. 조금 뒤에 다시 해 주세요');
      if (status === 402 || (e && e.type === 'billing_error')) return fail(503, '이번 달 AI 사용 한도에 닿았어요. 관리자에게 알려 주세요');
      if (e instanceof Anthropic.APIConnectionError) return fail(502, 'AI에 닿지 못했어요. 다시 해 주세요');
      return fail(502, 'AI가 읽지 못했어요. 다시 해 주세요');
    }

    const usd = costUSD(msg.model || model, msg.usage);
    if (msg.stop_reason === 'refusal') return fail(422, 'AI가 이 사진·글은 읽지 않았어요. 낙찰 종이·판매 영수증·주문 카톡만 넣어 주세요');
    if (msg.stop_reason === 'max_tokens') return fail(502, 'AI 답이 중간에 끊겼어요. 사진을 나눠 넣어 주세요');
    const out = (msg.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
    let result;
    try { result = cleanResult(JSON.parse(out), images.length, saleImages.length); } catch { return fail(502, 'AI 답을 읽지 못했어요. 다시 해 주세요'); }
    console.log(JSON.stringify({ kind: 'settle-read-usage', model: msg.model || model, stop: msg.stop_reason, photos: images.length, salePhotos: saleImages.length, chars: text.length,
      buys: result.buys.length, sales: result.sales.length,
      input: msg.usage && msg.usage.input_tokens, output: msg.usage && msg.usage.output_tokens, usd: usd == null ? null : Number(usd.toFixed(5)) }));
    return res.status(200).json({ ok: true, result, model: msg.model || model, usd });
  };
}

export default makeHandler();
