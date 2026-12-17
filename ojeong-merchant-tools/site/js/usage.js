// 12/17 이용 데이터 모으기 (docs/intent/ojeong-usage-data-sheet.md): 모든 화면 공통.
//   쓴 기록(화면·누른 것·휴대폰 종류·익명 번호), 관심 흐름(찾은 품목·내 품목 넣기/빼기·알림 품목),
//   거래 흐름(정산 결과의 날짜·품목·규격·산 값·판 값·수량·이익)을 모아 /api/usage 로 보낸다 → 운영자 구글 시트.
//   - 받는 곳 켜고 끄기: Vercel 환경변수 USAGE_SHEET_URL (비면 /api/usage 가 {on:false} → 이 휴대폰은 아무것도 안 보냄).
//     이 파일 맨 위 ENDPOINT 를 '' 로 바꿔도 모두 꺼진다.
//   - 보내기 전에 js/usage-clean.js 로 거른다. 누른 것은 단추 id·링크 주소로만 적고, 칸에 적은 글·사진·카톡 글은 읽지 않는다.
//   - 화면을 느리게 하지 않게: 모아 두었다가 화면을 떠날 때(또는 20초마다) navigator.sendBeacon 한 번.
(function () {
  'use strict';
  var ENDPOINT = '/api/usage';
  var C = window.UsageClean;
  if (!C || !ENDPOINT || !/^https?:$/.test(location.protocol)) return;
  var $ = function (id) { return document.getElementById(id); };
  var LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);

  // ---------- 화면 · 휴대폰 종류 · 익명 번호 ----------
  var PAGES = { '': '홈', 'index.html': '홈', 'live.html': '시세', 'reel.html': '홍보 영상', 'card.html': '안내문', 'settle.html': '정산', 'alert.html': '알림', 'guide.html': '따라 하기', 'about.html': '소개' };
  var page = location.pathname.split('/').pop();
  var SCREEN = PAGES[page] || '기타';
  function deviceOf(ua) {
    var phone = /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? '아이패드' : /iPhone|iPod/.test(ua) ? '아이폰'
      : /Android/.test(ua) ? (/Mobile/.test(ua) ? '안드로이드 폰' : '안드로이드 태블릿') : /Windows|Macintosh|Linux|CrOS/.test(ua) ? '컴퓨터' : '기타 기기';
    var br = /KAKAOTALK/i.test(ua) ? '카톡 안' : /NAVER/.test(ua) ? '네이버 앱' : /SamsungBrowser/.test(ua) ? '삼성 인터넷' : /Edg\//.test(ua) ? '엣지'
      : /Firefox|FxiOS/.test(ua) ? '파이어폭스' : /Chrome|CriOS/.test(ua) ? '크롬' : /Safari/.test(ua) ? '사파리' : '기타 브라우저';
    var app = false;
    try { app = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true; } catch (e) { /* 옛 브라우저 */ }
    return phone + ' · ' + br + (app ? ' · 홈 화면 앱' : '');
  }
  // 같은 휴대폰인지만 알아보는 무작위 번호 (이름·전화와 이어지지 않음). 브라우저 기록을 지우면 새 번호
  function anonId() {
    var K = 'ojeong-anon', v = '';
    try { v = localStorage.getItem(K) || ''; } catch (e) { /* 개인 정보 보호 모드 */ }
    if (/^[a-z0-9]{12}$/.test(v)) return v;
    var a = 'abcdefghijklmnopqrstuvwxyz0123456789', b = new Uint8Array(12);
    if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(b); else for (var i = 0; i < 12; i++) b[i] = Math.floor(Math.random() * 256);
    v = Array.prototype.map.call(b, function (x) { return a[x % 36]; }).join('');
    try { localStorage.setItem(K, v); } catch (e) { /* 이번만 씀 */ }
    return v;
  }
  var DEVICE = deviceOf(navigator.userAgent || ''), ANON = anonId();

  // ---------- 모아 두기 · 보내기 ----------
  var queue = [], trade = null, on = null, timer = 0;
  try { var s = sessionStorage.getItem('ojeong-usage-on'); if (s === '1' || s === '0') on = s === '1'; } catch (e) { /* 없음 */ }
  if (on === null) {
    // 받는 곳이 켜져 있는지 한 번만 묻는다 (서버 답은 5분 CDN 저장). /api 가 없는 곳(아티팩트 미리 보기 등)은 꺼짐
    fetch(ENDPOINT, { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : { on: false }; })
      .then(function (o) { on = !!(o && o.on); }, function () { on = false; })
      .then(function () { try { sessionStorage.setItem('ojeong-usage-on', on ? '1' : '0'); } catch (e) { /* 없음 */ } if (!on) queue = []; else soon(); });
  }
  function add(ev) {
    if (on === false) return;
    ev.t = new Date().toISOString();
    if (!ev.screen) ev.screen = SCREEN;
    queue.push(ev);
    if (queue.length > C.MAX_EVENTS * 2) queue.splice(0, queue.length - C.MAX_EVENTS * 2);
    soon();
  }
  function soon() { if (!timer && queue.length) timer = setTimeout(function () { timer = 0; flush(); }, 20000); }
  // 지금 보낼 것 (걸러 낸 뒤). 시험·확인용으로 OjUsage.peek() 로도 본다
  //   정산 결과(trade)는 숫자를 고치는 동안 여러 번 바뀌므로 화면을 떠날 때(숨길 때)의 마지막 것만 보낸다
  function pending(withTrade) {
    var evs = queue.slice(0, C.MAX_EVENTS);
    if (trade && withTrade !== false) evs = evs.concat(trade.rows);
    return C.batch({ anon: ANON, device: DEVICE, events: evs });
  }
  function flush(e) {
    if (on !== true) return;
    var leaving = !!(e && e.type);   // pagehide · visibilitychange 로 부를 때만 정산 결과도
    var b = pending(leaving);
    queue = queue.slice(C.MAX_EVENTS);
    if (trade && leaving) { markSent(trade); trade = null; }
    if (!b.events.length) return;
    var body = JSON.stringify(b);
    if (LOCAL && window.console) console.info('[이용 기록] 보냄', b);
    var sent = false;
    try { sent = navigator.sendBeacon && navigator.sendBeacon(ENDPOINT, body); } catch (e) { sent = false; }
    if (!sent) { try { fetch(ENDPOINT, { method: 'POST', body: body, keepalive: true }).catch(function () {}); } catch (e) { /* 못 보내도 화면은 그대로 */ } }
    if (queue.length) soon();
  }
  document.addEventListener('visibilitychange', function (e) { if (document.visibilityState === 'hidden') flush(e); });
  window.addEventListener('pagehide', flush);

  // ---------- 쓴 기록: 화면 열기 · 누른 것 ----------
  add({ tab: 'use', what: '화면 열기' + (location.hash && /^#[a-z]+$/.test(location.hash) ? ' ' + location.hash : '') });
  // 누른 것 이름: 단추 id(화면에 원래 있는 단추) · 링크 주소 · 단추가 든 칸 id 만. 단추 글자는 쓰지 않는다
  //   (거래처 그룹 이름처럼 상인이 적은 글이 단추 글자·aria-label 에 들어가는 곳이 있어서)
  var SAFE_DATA = ['kind', 'time', 'theme', 'l', 'tab', 'view'];
  function nameOf(el) {
    if (el.id) return '#' + el.id;
    if (el.tagName === 'A' && el.getAttribute('href')) {
      var u; try { u = new URL(el.getAttribute('href'), location.href); } catch (e) { return '링크'; }
      if (u.origin !== location.origin) return '바깥 링크 ' + u.hostname;
      return '→ ' + (u.pathname.split('/').pop() || 'index.html') + (/^#[a-z]+$/.test(u.hash) ? u.hash : '');
    }
    var box = el.parentElement && el.parentElement.closest('[id]'), extra = '';
    for (var i = 0; i < SAFE_DATA.length; i++) { var v = el.getAttribute('data-' + SAFE_DATA[i]); if (v && /^[a-z0-9-]{1,20}$/i.test(v)) { extra = ' ' + SAFE_DATA[i] + '=' + v; break; } }
    var cls = el.className && typeof el.className === 'string' ? el.className.trim().split(/\s+/)[0] : '';
    return (box ? '#' + box.id + ' 안 ' : '') + (cls ? '.' + cls : ({ A: '링크', SUMMARY: '펼침' }[el.tagName] || '단추')) + extra;
  }
  document.addEventListener('click', function (e) {
    var el = e.target && e.target.closest ? e.target.closest('button, a[href], summary, [role="button"], [role="radio"], [role="tab"]') : null;
    if (!el) return;
    var what = nameOf(el);
    if (el.tagName === 'SUMMARY' && el.parentElement) what = (el.parentElement.id ? '#' + el.parentElement.id : what) + (el.parentElement.open ? ' 접기' : ' 펼치기');
    add({ tab: 'use', what: what });
    exampleWatch(el);
    later(diffInterest);
  }, true);
  document.addEventListener('change', function (e) {
    var el = e.target;
    if (!el || !el.id) return;
    // 적은 값은 보내지 않는다. 켬/끔 · 파일 고름 · 바꿈만
    var how = el.type === 'checkbox' ? (el.checked ? ' 켬' : ' 끔') : el.type === 'file' ? ' 파일 ' + (el.files ? el.files.length : 0) + '개' : ' 바꿈';
    if (el.type === 'text' || el.type === 'search' || el.type === 'tel' || el.tagName === 'TEXTAREA') how = ' 적음';
    add({ tab: 'use', what: '#' + el.id + how });
    exampleWatch(el);
    later(diffInterest);
  }, true);
  function later(f) { setTimeout(f, 60); }

  // ---------- 관심 흐름: 찾은 품목 · 내 품목 넣기/빼기 · 알림 품목 ----------
  //   품목은 이름표(js/live-items.js)에 있는 이름만 (상인이 적은 글은 보내지 않음)
  function itemName(k) {
    var L = window.LIVE_ITEMS || [];
    for (var i = 0; i < L.length; i++) if (L[i][0] === k) return L[i][2] ? L[i][2] + ' ' + L[i][1] : L[i][1];
    return '';
  }
  function readList(key, f) { try { var o = JSON.parse(localStorage.getItem(key) || 'null'); return f(o) || []; } catch (e) { return []; } }
  var mine = function () { return readList('ojeong-my-items', function (o) { return o && Array.isArray(o.items) ? o.items.slice() : null; }); };
  var recent = function () { return readList('ojeong-live-recent', function (o) { return Array.isArray(o) ? o.slice() : null; }); };
  var lastMine = mine(), lastRecent = recent();
  function interest(kind, k) { var n = itemName(k); if (n) add({ tab: 'interest', kind: kind, item: n }); }
  function diffInterest() {
    var m = mine(), r = recent(), alert = SCREEN === '알림';
    m.forEach(function (k) { if (lastMine.indexOf(k) < 0) interest(alert ? '알림 품목 넣기' : '내 품목 넣기', k); });
    lastMine.forEach(function (k) { if (m.indexOf(k) < 0) interest(alert ? '알림 품목 빼기' : '내 품목 빼기', k); });
    if (r.length && r[0] !== lastRecent[0]) interest('찾기', r[0]);
    lastMine = m; lastRecent = r;
  }
  // 첫 화면에서 품목을 골라 시세 화면으로 온 것 (live.html#item=키)
  var fromHome = /^#item=([^&]+)$/.exec(location.hash);
  if (fromHome) { try { interest('찾기', decodeURIComponent(fromHome[1])); } catch (e) { /* 잘못된 주소 */ } }
  // 시세 화면의 '최근 찾은 품목' 단추를 다시 누른 것 (목록 순서가 안 바뀌어도 찾기로 셈)
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('#chips button[data-key]') : null;
    if (b && b.getAttribute('data-key') === lastRecent[0]) interest('찾기', b.getAttribute('data-key'));
  }, true);
  document.addEventListener('keydown', function (e) { if (e.key === 'Enter') later(diffInterest); }, true);

  // ---------- 거래 흐름: 정산 결과 (품종·규격마다 한 줄) ----------
  //   예시(예시로 해 보기 · 예시 파일 · 영수증 예시)로 계산한 것은 보내지 않는다. 거래처 이름·카톡 글·사진은 읽지 않는다.
  var example = false;
  var EX_ON = ['sample', 'fileSample', 'ktTry', 'ktTryR'], EX_OFF = ['ktNew', 'clearAll', 'fileIn', 'ktFile', 'ktSaleFile', 'ktPaste', 'pasteBuy', 'filePick', 'ktPick', 'ktSalePick'];
  function exampleWatch(el) {
    if (SCREEN !== '정산' || !el.id) return;
    if (EX_ON.indexOf(el.id) >= 0) example = true;
    else if (EX_OFF.indexOf(el.id) >= 0) example = false;
  }
  function tradeKey(t) { return t.date + '|' + JSON.stringify(t.rows.map(function (r) { return [r.item, r.spec, r.buyQty, r.buyPrice, r.sellQty, r.sellPrice]; })); }
  function sentMap() { try { var o = JSON.parse(localStorage.getItem('ojeong-usage-trade') || '{}'); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; } }
  function markSent(t) {
    var o = sentMap(); o[t.date] = tradeKey(t);
    var ks = Object.keys(o).sort(); while (ks.length > 14) delete o[ks.shift()];
    try { localStorage.setItem('ojeong-usage-trade', JSON.stringify(o)); } catch (e) { /* 없음 */ }
  }
  function readTrade() {
    var U = window.SettleUI, day = $('day');
    var L = U && U.last ? U.last() : null;
    if (!L || !L.r || !day || example || day.dataset.ex || !/^\d{4}-\d{2}-\d{2}$/.test(day.value)) return null;
    var rows = (L.r.groups || []).filter(function (g) { return g.boughtQty > 0 || g.soldQty > 0; }).slice(0, 40).map(function (g) {
      return { tab: 'trade', t: new Date().toISOString(), date: day.value, item: g.variety, spec: g.spec,
        buyQty: g.boughtQty, buyPrice: g.boughtQty ? g.avgCost : null,
        sellQty: g.soldQty, sellPrice: g.soldQty ? g.soldAmt / g.soldQty : null, profit: g.soldQty ? g.margin : null };
    });
    return rows.length ? { date: day.value, rows: rows } : null;
  }
  if (SCREEN === '정산') {
    document.addEventListener('settle:computed', function () {
      var t = readTrade();
      // 같은 날 같은 결과를 이미 보냈으면 다시 안 보냄 (숫자를 고치면 고친 결과를 한 번 더 보냄 → 시트에서 같은 번호·날짜의 마지막 것을 쓰면 됨)
      trade = t && sentMap()[t.date] !== tradeKey(t) ? t : null;
    });
  }

  window.OjUsage = { peek: function () { return pending(true); }, flush: function () { flush({ type: 'manual' }); }, isOn: function () { return on; } };
})();
