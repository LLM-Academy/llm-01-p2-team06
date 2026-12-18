// 시세 알림 에이전트: 매일 밤 11시대(vercel.json crons) 그날 가락·오정 경매 기록으로 카톡 글을 만들어
// 조원 카톡 '나에게 보내기'로 보낸다. 규칙은 morning-sise 와 같다 (api/_lib/sise-core.js).
// 자료는 aT 정산정보(등급·크기별)를 먼저 쓰고, 없으면 실시간 경매정보로 '등급 기록 없음' 줄을 만든다.
//
// 부르는 법 (모두 Authorization: Bearer <CRON_SECRET> 필요. Vercel 예약 실행은 이 머리말을 저절로 붙인다)
//   GET /api/sise                 오늘(한국 날짜) 기록으로 만들어 보낸다 (가락 경매 새벽 1~4시, 오정 4시 반~9시대가 다 끝난 뒤)
//   GET /api/sise?date=2026-12-10 그 날짜로
//   GET /api/sise?dry=1           보내지 않고 글만 돌려준다 (시험용)
import { collect, linkGarak, kakaoText, kakaoLines, splitForKakao, dayLabel, addDays, OJEONG, GARAK } from './_lib/sise-core.js';
import { ITEMS } from './_lib/sise-items.js';
import { makeSiseDay, sourceUrl, settleSourceUrl } from './_lib/datagokr.js';
import { accessToken, sendToMe } from './_lib/kakao.js';

const SITE = 'https://ojeong-merchant-tools.vercel.app';

// 2026-12-11 사용자 결정: 다음 날 새벽 1시에 전날 것 → 그날 밤 11시에 그날 것
function kstToday() {
  return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

async function build(date) {
  const settleNotes = [];
  const apiDay = makeSiseDay(settleNotes);
  const [oj, ga] = await Promise.all([collect(apiDay, ITEMS, date, OJEONG), collect(apiDay, ITEMS, date, GARAK)]);
  const errors = [...oj.errors.map((e) => `오정 ${e}`), ...ga.errors.map((e) => `가락 ${e}`)];
  const anyRows = oj.rows.length + ga.rows.length > 0;
  const allFailed = errors.length === ITEMS.length * 2;
  let fail = null;
  if (allFailed) fail = `기록을 가져오지 못했어요 (${errors[0].replace(/^(오정|가락) [^:]+: /, '').replace(/^Error: /, '')})`;
  else if (!anyRows) fail = '오정·가락 모두 그날 경매 기록이 없어요 (쉬는 날이거나 아직 안 올라왔어요)';
  linkGarak(oj.rows, ga.every, ga.plain);
  const text = anyRows ? kakaoText(oj, date, ga) : null;
  const parts = anyRows ? splitForKakao(kakaoLines(oj, date, ga), date, 200) : [];
  const evidence = {
    date, madeAt: new Date().toISOString(),
    ojeong: { asOf: oj.meta.asOf, prevDate: oj.meta.prevDate, missing: oj.missing, from: oj.meta.src },
    garak: { asOf: ga.meta.asOf, prevDate: ga.meta.prevDate, missing: ga.missing, from: ga.meta.src },
    // from: 품목마다 쓴 자료 (settle = 정산정보 15141809, realtime = 실시간 경매정보 15141808)
    sources: ITEMS.flatMap((it) => [settleSourceUrl(date, OJEONG, it.codes), settleSourceUrl(date, GARAK, it.codes),
      sourceUrl(date, OJEONG, it.codes), sourceUrl(date, GARAK, it.codes)]),
    settleNotes: [...new Set(settleNotes)].slice(0, 20),
    errors,
  };
  return { fail, text, parts, evidence };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const q = new URL(req.url, 'http://x').searchParams;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(q.get('date') || '') ? q.get('date') : kstToday();
  const dry = q.get('dry') === '1';
  const secret = process.env.CRON_SECRET;
  const authed = Boolean(secret) && req.headers.authorization === `Bearer ${secret}`;
  // 미리보기 배포는 Vercel 로그인으로 막혀 있어서, 거기서는 '보내지 않고 글만 보기'를 비밀값 없이 허락한다
  const previewDry = dry && process.env.VERCEL_ENV === 'preview';
  if (!authed && !previewDry) return res.status(401).json({ ok: false, why: '허락되지 않은 요청이에요' });

  let out;
  try { out = await build(date); } catch (e) { out = { fail: `글을 만들지 못했어요 (${String(e.message || e)})`, parts: [], evidence: { date } }; }
  console.log(JSON.stringify({ kind: 'sise-evidence', ...out.evidence, fail: out.fail, parts: out.parts.length }));

  // 실패한 날은 이유 한 줄만 보낸다. 지난 기록으로 대신 채우지 않는다.
  const messages = out.fail ? [`[경매 시세] ${dayLabel(date)} 못 보냈어요: ${out.fail}`] : out.parts;
  if (dry) return res.status(200).json({ ok: !out.fail, date, dry: true, messages, text: out.text, evidence: out.evidence });

  try {
    const { token, renewed, refreshExpiresIn } = await accessToken();
    if (renewed) {
      const days = refreshExpiresIn ? Math.floor(refreshExpiresIn / 86400) : null;
      messages.push(`[알림] 카카오 연결 기한이 한 달 안으로 남았어요${days ? ` (약 ${days}일)` : ''}. 홈페이지 /api/kakao-login 에서 다시 로그인해 새 토큰을 Vercel에 넣어 주세요.`);
    }
    for (const m of messages) await sendToMe(token, m, `${SITE}/#sise`);
    return res.status(200).json({ ok: !out.fail, date, sent: messages.length, fail: out.fail });
  } catch (e) {
    console.error('카카오 보내기 실패', String(e.message || e));
    return res.status(502).json({ ok: false, date, why: `카카오로 보내지 못했어요: ${String(e.message || e)}` });
  }
}
