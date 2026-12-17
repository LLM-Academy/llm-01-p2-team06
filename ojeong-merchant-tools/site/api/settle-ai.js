// 정산 AI 설명: 화면이 계산한 그날 정산 숫자 → AI(Claude) → 짚어 볼 곳(줄 이름·종류·한두 문장)만 돌려준다.
// 장부는 저장하지 않는다: 이 함수의 메모리에서 AI로 넘기고 버린다. 기록(Logs)에는 토큰 수·비용 어림·걸러 낸 문장 수만 남긴다.
// 숫자는 화면이 그대로 보여 주고, AI 문장에 자료에 없는 숫자가 있으면 그 문장을 뺀다 (api/_lib/settle-ai-core.js).
//
// POST /api/settle-ai   { facts: Settle.aiFacts(...) 결과 }
//   머리말 x-receipt-code: 시범 코드 (영수증·영상 AI와 같은 RECEIPT_CODE)
//
// 환경변수: ANTHROPIC_API_KEY, RECEIPT_CODE (영수증과 같음)
//   SETTLE_AI_MODEL          기본 claude-opus-5-5
//   SETTLE_AI_DAILY_LIMIT    하루 최대 번 수 (기본 100, 서버 한 대 기준 어림 한도)
//   SETTLE_AI_HOURLY_PER_IP  한 기기(IP)가 한 시간에 받을 수 있는 번 수 (기본 20)
// 진짜 돈 한도는 Claude Console 의 워크스페이스 월 한도 (영수증과 같은 키를 쓰면 함께 씀).
import Anthropic from '@anthropic-ai/sdk';
import { timingSafeEqual } from 'node:crypto';
import { loginUser } from './_lib/auth.js';
import { costUSD } from './_lib/receipt-core.js';
import { SCHEMA, SYSTEM, userText, cleanFacts, cleanAnswer } from './_lib/settle-ai-core.js';

const MAX_BODY = 200_000;        // 글자 수. 품종·거래처 60개씩이면 보통 2만 자 안쪽
const MAX_TOKENS = 6000;

const counters = { day: '', dayCount: 0, ip: new Map() };
function allow(ip, now = Date.now()) {
  const day = new Date(now + 9 * 3600e3).toISOString().slice(0, 10);
  if (counters.day !== day) { counters.day = day; counters.dayCount = 0; counters.ip.clear(); }
  const dayLimit = Number(process.env.SETTLE_AI_DAILY_LIMIT) || 100;
  const perIp = Number(process.env.SETTLE_AI_HOURLY_PER_IP) || 20;
  if (counters.dayCount >= dayLimit) return '오늘 받을 수 있는 AI 설명 수를 다 썼어요. 내일 다시 해 주세요';
  const hits = (counters.ip.get(ip) || []).filter((t) => now - t < 3600e3);
  if (hits.length >= perIp) return '한 시간에 받을 수 있는 AI 설명 수를 넘었어요. 조금 뒤에 해 주세요';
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

    if (typeof req.body === 'string' && req.body.length > MAX_BODY) return fail(413, '정산 내용이 너무 길어요');
    const body = readBody(req);
    if (body && JSON.stringify(body).length > MAX_BODY) return fail(413, '정산 내용이 너무 길어요');
    let facts;
    try { facts = cleanFacts(body && body.facts); } catch (e) { return fail(400, e.message || '정산 결과가 없어요'); }

    const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim();
    const limited = allow(who && !who.c ? 'k:' + who.id : ip);   // 한 시간 한도: 로그인한 사람마다, 코드로 열었으면 접속 주소마다
    if (limited) return fail(429, limited);

    const model = process.env.SETTLE_AI_MODEL || 'claude-opus-5-5';
    const params = {
      model,
      max_tokens: MAX_TOKENS,
      system: SYSTEM,
      output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
      messages: [{ role: 'user', content: userText(facts) }],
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
      console.error(JSON.stringify({ kind: 'settle-ai-error', model, status, type: e && e.type, name: e && e.constructor && e.constructor.name }));
      if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return fail(503, 'AI 키가 맞지 않아요. 관리자에게 알려 주세요');
      if (e instanceof Anthropic.RateLimitError) return fail(429, 'AI가 바빠요. 조금 뒤에 다시 해 주세요');
      if (status === 402 || (e && e.type === 'billing_error')) return fail(503, '이번 달 AI 사용 한도에 닿았어요. 관리자에게 알려 주세요');
      if (e instanceof Anthropic.APIConnectionError) return fail(502, 'AI에 닿지 못했어요. 다시 해 주세요');
      return fail(502, 'AI가 설명을 만들지 못했어요. 다시 해 주세요');
    }

    const usd = costUSD(msg.model || model, msg.usage);
    if (msg.stop_reason === 'refusal') { logUsage(msg, model, usd, null); return fail(422, 'AI가 이 정산은 설명하지 않았어요. 숫자는 위 정산 결과를 봐 주세요'); }
    if (msg.stop_reason === 'max_tokens') { logUsage(msg, model, usd, null); return fail(502, 'AI 답이 중간에 끊겼어요. 다시 해 주세요'); }
    const text = (msg.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
    let note;
    try { note = cleanAnswer(JSON.parse(text), facts); } catch { logUsage(msg, model, usd, null); return fail(502, 'AI 답을 읽지 못했어요. 다시 해 주세요'); }
    logUsage(msg, model, usd, note.dropped);
    return res.status(200).json({ ok: true, note: { summary: note.summary, points: note.points }, dropped: note.dropped, model: msg.model || model, usd });
  };
}

// 기록에는 이름·숫자 같은 장부 내용을 남기지 않는다
function logUsage(msg, model, usd, dropped) {
  console.log(JSON.stringify({ kind: 'settle-ai-usage', model: msg.model || model, stop: msg.stop_reason,
    input: msg.usage && msg.usage.input_tokens, output: msg.usage && msg.usage.output_tokens, usd: usd == null ? null : Number(usd.toFixed(5)), dropped }));
}

export default makeHandler();
