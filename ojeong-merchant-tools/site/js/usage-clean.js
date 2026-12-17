// 12/17 이용 데이터 (docs/intent/ojeong-usage-data-sheet.md): 보내기 전에 걸러 내는 곳.
//   휴대폰(js/usage.js)과 서버(api/usage.js)가 같은 이 파일로 한 번씩 거른다.
//   정해 둔 칸만 남기고 나머지는 버린다 (거래처 이름·전화·계좌, 상인 이름·연락처, 사진, 카톡 글·영수증 원문은 칸이 없어서 못 지나감).
//   글 칸(누른 것·품목·규격)에서도 전화번호·계좌처럼 보이는 숫자, 메일, 인터넷 주소를 지운다.
//   12/17 카카오 닉네임: 묶음의 nick 칸은 서버(api/usage.js)가 로그인 표에서 꺼내 붙인다.
//     화면이 보낸 nick 은 batch() 가 버린다 (정해 둔 칸이 아니라서). 서버가 붙일 때는 nick() 으로 글만 거른다.
//   브라우저에서는 window.UsageClean, node(서버·시험)에서는 import 한 뒤 globalThis.UsageClean.
(function (root) {
  'use strict';
  var SCREENS = ['홈', '시세', '홍보 영상', '안내문', '정산', '알림', '따라 하기', '소개', '기타'];
  var KINDS = ['찾기', '내 품목 넣기', '내 품목 빼기', '알림 품목 넣기', '알림 품목 빼기'];
  var PHONES = ['아이폰', '아이패드', '안드로이드 폰', '안드로이드 태블릿', '컴퓨터', '기타 기기'];
  var BROWSERS = ['카톡 안', '네이버 앱', '삼성 인터넷', '크롬', '사파리', '엣지', '파이어폭스', '기타 브라우저'];
  var MAX_EVENTS = 60;

  // 사람 정보처럼 보이는 것 지우기 (순서 중요: 주소·메일 → 긴 숫자 → 전화. 전화를 먼저 지우면 긴 숫자 앞부분이 남음)
  var CUT = [
    /https?:\/\/\S+|www\.\S+/gi,                                   // 인터넷 주소
    /[^\s@]+@[^\s@]+\.[^\s@]+/g,                                   // 메일
    /\d[\d,]{5,}\d/g,                                          // 이어 붙은 긴 숫자 (계좌·전화 뭉치)
    /\d{2,6}(?:[-\s]\d{2,8}){2,}/g,                            // 계좌·사업자번호 (숫자-숫자-숫자)
    /\+?82[-.\s]?\d{1,2}[-.\s)]*\d{3,4}[-.\s]*\d{4}/g,         // +82 전화
    /0\d{1,2}[-.\s)]*\d{3,4}[-.\s]*\d{4}/g                     // 010-1234-5678, 042)123-4567
  ];
  function text(s, max) {
    s = String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, ' ');
    CUT.forEach(function (re) { s = s.replace(re, ' '); });
    s = s.replace(/[<>"'`=]/g, ' ').replace(/\s+/g, ' ').trim();   // 시트 수식(=)·꺾쇠는 빼서 칸에 글로만 들어가게
    if (s.length > max) s = s.slice(0, max).trim();
    return s;
  }
  function num(n, digits) {
    if (n === '' || n == null) return null;
    n = Number(n);
    if (!isFinite(n) || Math.abs(n) > 1e10) return null;
    var k = Math.pow(10, digits || 0);
    return Math.round(n * k) / k;
  }
  function pick(v, list, dflt) { return list.indexOf(v) >= 0 ? v : dflt; }
  function time(t) { return typeof t === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/.test(t) ? t : new Date().toISOString(); }
  function device(d) {
    var p = String(d || '').split(' · ');
    var out = [pick(p[0], PHONES, '기타 기기'), pick(p[1], BROWSERS, '기타 브라우저')];
    if (p[2] === '홈 화면 앱') out.push('홈 화면 앱');
    return out.join(' · ');
  }

  // 한 줄 거르기. 모르는 탭이거나 꼭 있어야 할 칸이 비면 null (버림)
  function event(ev) {
    if (!ev || typeof ev !== 'object') return null;
    var t = time(ev.t);
    if (ev.tab === 'use') {
      var what = text(ev.what, 40);
      if (!what) return null;
      return { tab: 'use', t: t, screen: pick(ev.screen, SCREENS, '기타'), what: what };
    }
    if (ev.tab === 'interest') {
      var item = text(ev.item, 20), kind = pick(ev.kind, KINDS, '');
      if (!item || !kind) return null;
      return { tab: 'interest', t: t, screen: pick(ev.screen, SCREENS, '기타'), kind: kind, item: item };
    }
    if (ev.tab === 'trade') {
      var name = text(ev.item, 20);
      var date = /^\d{4}-\d{2}-\d{2}$/.test(String(ev.date || '')) ? String(ev.date) : '';
      var row = { tab: 'trade', t: t, date: date, item: name, spec: text(ev.spec, 20),
        buyQty: num(ev.buyQty, 2), buyPrice: num(ev.buyPrice, 0), sellQty: num(ev.sellQty, 2), sellPrice: num(ev.sellPrice, 0), profit: num(ev.profit, 0) };
      if (!name || !date || (row.buyQty == null && row.sellQty == null)) return null;
      return row;
    }
    return null;
  }
  // 카카오 닉네임 거르기 (서버만 부름): 전화·계좌·메일·주소 지우기, 30자까지
  function nick(s) { return text(s, 30); }
  // 한 번에 보낼 묶음 거르기 (nick 칸은 없음: 화면이 꾸민 이름은 여기서 버려진다)
  function batch(o) {
    o = o && typeof o === 'object' ? o : {};
    var list = Array.isArray(o.events) ? o.events.slice(0, MAX_EVENTS) : [];
    return {
      v: 1,
      anon: typeof o.anon === 'string' && /^[a-z0-9]{8,16}$/.test(o.anon) ? o.anon : '',
      device: device(o.device),
      events: list.map(event).filter(Boolean)
    };
  }
  root.UsageClean = { batch: batch, event: event, text: text, nick: nick, device: device, SCREENS: SCREENS, KINDS: KINDS, PHONES: PHONES, BROWSERS: BROWSERS, MAX_EVENTS: MAX_EVENTS };
})(typeof window !== 'undefined' ? window : globalThis);
