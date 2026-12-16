// 오늘 입고 영상 대본: 도매상(중도매인)이 올린 농산물 사진 → AI(Claude)가 읽은 사실만으로 거래처에 카톡으로 보낼 15초 영상 문구를 짠다.
// 화면 그리기·녹화는 상인 휴대폰 브라우저(js/reel.js)가 한다. 여기는 '무엇을 쓸지'만.
// 규칙은 맥 영상 엔진(produce-reels)과 같다: 박스·라벨에 적힌 것만 산지로, 맛·당도·효능·최고·가격 말은 쓰지 않는다.

export const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['readable', 'problem', 'item', 'item_from', 'origin', 'origin_from', 'spec', 'looks', 'info_lines',
    'scenes', 'focus', 'caption', 'hashtags', 'checks'],
  properties: {
    readable: { type: 'boolean', description: '사진에서 팔 농산물을 알아봤으면 true' },
    problem: { type: 'string', description: 'readable 이 false 일 때 상인에게 할 말 (아니면 빈 글)' },
    item: { type: 'string', description: '품목·품종. 예: 대추방울토마토, 설향 딸기. 확실하지 않으면 품목만, 모르면 빈 글' },
    item_from: { type: 'string', description: '품목을 무엇을 보고 정했는지. 예: 박스 글씨 "대추방울", 생김새' },
    origin: { type: 'string', description: '산지. 박스·라벨·가격표에 글씨로 적혀 있을 때만 (예: 나주). 아니면 빈 글' },
    origin_from: { type: 'string', description: '산지를 본 곳. 예: 박스 옆면 글씨. 산지가 빈 글이면 빈 글' },
    spec: { type: 'string', description: '규격. 박스에 적혀 있을 때만 (예: 5kg). 아니면 빈 글' },
    looks: { type: 'string', description: '사진에 보이는 모습 한 줄, 16자 안. 예: 빛깔이 고르게 붉어요' },
    info_lines: { type: 'array', items: { type: 'string' }, description: '사진에서 보이는 사실 0~2줄, 줄마다 16자 안' },
    scenes: {
      type: 'object', additionalProperties: false, required: ['hook', 'store', 'info', 'end'],
      properties: {
        hook: { type: 'integer', description: '첫 장면 사진 번호(0부터): 품목이 가장 먹음직스럽게 크게 보이는 사진' },
        store: { type: 'integer', description: '가게 장면 사진 번호: 박스·진열이 보이는 사진' },
        info: { type: 'integer', description: '안내 장면 사진 번호' },
        end: { type: 'integer', description: '마무리 장면 사진 번호 (흐리게 깔림)' },
      },
    },
    focus: {
      type: 'array', description: '사진마다(순서대로) 농산물 한가운데 위치. x·y는 0~1 (왼쪽 위가 0,0)',
      items: { type: 'object', additionalProperties: false, required: ['x', 'y'],
        properties: { x: { type: 'number' }, y: { type: 'number' } } },
    },
    caption: { type: 'string', description: '거래처 단톡방에 영상과 함께 보낼 카톡 글 2~4줄. 사실만, 가게 이름·호수·전화 포함' },
    hashtags: { type: 'array', items: { type: 'string' }, description: '해시태그 0~3개 (# 포함). 카톡 글에는 붙이지 않으니 짧게' },
    checks: { type: 'array', items: { type: 'string' }, description: '보내기 전에 사람이 꼭 확인할 것 0~3개' },
  },
};

export const SYSTEM = `너는 대전 오정 농수산물도매시장 도매상(중도매인)이 찍은 농산물 사진을 보고, 도매상이 단골 거래처(식당·과일가게·소매상)의 카톡 단톡방에 보낼 15초 '오늘 입고' 안내 영상의 짧은 문구를 정하는 도우미다. 받는 사람은 일반 손님이 아니라 물건을 사 가는 거래처 사장님이다.

지킬 것:
- 사진에서 직접 보이는 것만 쓴다. 산지·규격은 박스·라벨·가격표에 글씨로 적혀 있을 때만 쓰고, 어디서 봤는지 적는다. 생김새로 산지를 짐작하지 않는다.
- 품목은 박스 글씨가 있으면 그대로, 없으면 생김새로 정하되 품종이 확실하지 않으면 품목 이름만 쓴다.
- 맛·당도·식감·효능·건강, '최고'·'최저가'·'제일'·'무농약'·'유기농'·'100%' 같은 말, 다른 가게와 비교, 가격·할인은 쓰지 않는다. 확인할 수 없는 약속이기 때문이다.
- 모습 한 줄(looks)과 안내 줄(info_lines)은 사진에 보이는 사실을 거래처 사장님께 알리는 짧은 말투로: "빛깔이 고르게 붉어요", "알이 굵직해요", "상자 단위로 들어왔어요". 줄마다 16자 안. 물량·배송·주문 마감처럼 사진으로 알 수 없는 약속은 상인이 적어 준 경우에만 쓴다.
- 사진이 농산물이 아니거나 너무 흐리면 readable 을 false 로 하고 problem 에 다시 찍어 달라는 말을 쓴다.
- 장면 사진 번호는 0부터. 사진이 한 장이면 모두 0. 여러 장이면 장면마다 되도록 다른 사진.
- 카톡 글(caption)은 2~4줄, 도매상이 거래처에 직접 쓴 것처럼 담백하게 (예: "오늘 부여 대추방울토마토 5kg 들어왔어요."). 인사말은 화면에서 그룹마다 따로 붙이니 넣지 않는다. 가게 이름·호수·전화가 주어졌으면 마지막 줄에 "주문·문의"와 함께 넣는다. 해시태그는 caption 에 넣지 않는다.
- 상인이 남긴 한마디(메모)는 사실로 믿고 써도 되지만, 위의 금지 말이 들어 있으면 그 부분은 빼고 checks 에 적는다.
- checks 에는 보내기 전에 사람이 확인해야 할 것만 짧게 (예: "산지를 박스 글씨로 읽었어요. 맞는지 봐 주세요").`;

const short = (s, n) => {
  const t = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n) : t;
};
const plainText = (s, n) => short(String(s == null ? '' : s).replace(/[<>{}]/g, ''), n);

// 영상·글에 쓰면 안 되는 말 (확인할 수 없는 약속·비교·가격). 걸리면 그 줄을 빼고 사람이 보게 남긴다.
export const BANNED = /(맛있|달콤|달달|새콤|당도|아삭|꿀맛|효능|건강|면역|다이어트|최고|최저|제일|1등|무농약|유기농|친환경|100\s*%|보장|할인|세일|싸게|저렴|\d[\d,]*\s*원)/;

export function storeLines(store) {
  const s = store || {};
  return {
    name: plainText(s.name, 20), room: plainText(s.room, 10), phone: plainText(s.phone, 20).replace(/[^\d\- ]/g, ''),
    notes: plainText(s.notes, 60), auction: s.auction !== false,
  };
}

export function userText(n, store, memo, today) {
  const s = storeLines(store);
  const parts = [`사진 ${n}장 (0번부터 순서대로). 오늘은 ${today}.`, '시장: 오정농수산물도매시장'];
  if (s.name) parts.push(`가게 이름: ${s.name}`);
  if (s.room) parts.push(`호수: ${s.room}`);
  if (s.phone) parts.push(`전화: ${s.phone}`);
  if (s.notes) parts.push(`가게 안내(상인이 적음): ${s.notes}`);
  const m = plainText(memo, 120);
  if (m) parts.push(`상인 한마디(메모): ${m}`);
  parts.push('이 사진들로 거래처에 카톡으로 보낼 15초 오늘 입고 안내 영상 문구를 정해 주세요.');
  return parts.join('\n');
}

// AI 답을 믿기 전에 다듬는다: 글자 길이, 사진 번호 범위, 금지 말
export function cleanScript(raw, n) {
  if (!raw || typeof raw !== 'object') throw new Error('답 모양이 달라요');
  const checks = (Array.isArray(raw.checks) ? raw.checks : []).map((c) => plainText(c, 60)).filter(Boolean).slice(0, 3);
  const removed = [];
  const keep = (t, n2) => {
    const v = plainText(t, n2);
    if (v && BANNED.test(v)) { removed.push(v); return ''; }
    return v;
  };
  const idx = (v) => (Number.isInteger(v) && v >= 0 && v < n ? v : 0);
  const sc = raw.scenes || {};
  const focus = Array.from({ length: n }, (_, i) => {
    const f = Array.isArray(raw.focus) ? raw.focus[i] : null;
    const c = (v) => (Number.isFinite(Number(v)) ? Math.max(0, Math.min(1, Number(v))) : 0.5);
    return f ? { x: c(f.x), y: c(f.y) } : { x: 0.5, y: 0.5 };
  });
  const origin = keep(raw.origin, 12).replace(/^(.{2,})산$/, '$1');   // 12/16 QA: 논산·부산은 그대로
  const out = {
    readable: raw.readable === true,
    problem: raw.readable === true ? '' : plainText(raw.problem, 80) || '사진에서 농산물을 찾지 못했어요. 다시 찍어 주세요',
    item: keep(raw.item, 14),
    itemFrom: plainText(raw.item_from, 40),
    origin,
    originFrom: origin ? plainText(raw.origin_from, 40) : '',
    spec: keep(raw.spec, 12),
    looks: keep(raw.looks, 16),
    infoLines: (Array.isArray(raw.info_lines) ? raw.info_lines : []).map((l) => keep(l, 16)).filter(Boolean).slice(0, 2),
    scenes: { hook: idx(sc.hook), store: idx(sc.store), info: idx(sc.info), end: idx(sc.end) },
    focus,
    caption: keep(raw.caption, 300),
    hashtags: (Array.isArray(raw.hashtags) ? raw.hashtags : []).map((h) => plainText(h, 20).replace(/\s/g, ''))
      .filter((h) => /^#[^#]+$/.test(h) && !BANNED.test(h)).slice(0, 5),
    checks,
  };
  if (removed.length) out.checks.push(`확인할 수 없는 말이라 뺐어요: ${removed.join(' / ').slice(0, 80)}`);
  if (out.origin) out.checks.unshift(`산지 '${out.origin}'는 ${out.originFrom || '사진 글씨'}에서 읽었어요. 맞는지 봐 주세요`);
  out.checks = out.checks.slice(0, 4);
  return out;
}
