// 12/15 시세 알림 설정 (docs/intent/ojeong-sise-alert-settings.md): 상인이 고른 '내 품목'과 받을 시간.
//   알림 화면(alert.html)·첫 화면(index.html)·시세 화면(live.html)이 같이 쓴다.
// 설정은 이 휴대폰(localStorage)에만 둔다. 서버에는 아무것도 남기지 않는다 (시세를 받을 때 주소에 품목 키만 붙음).
// 시세는 /api/live?item=키&view=garak (12/16 사용자: 알림도 가락 먼저. 가락만 → aT를 덜 부름. 전에는 view=ojeong).
//   첫 화면 ↔ 시세 화면 ↔ 알림 화면을 오가도 3분 안에는 다시 부르지 않는다 (sessionStorage).
//   오늘 기록이 없을 때 지난 장날로 거슬러 가는 것은 '새벽 9시 전이거나 일요일'일 때만, 이틀까지 (aT를 덜 부르려고).
// 12/17: 기본 5품목(딸기·대추방울·감귤·사과·배, api/_lib/sise-items.js)은 따로 부르지 않고 첫 화면·시세 화면이 받는
//   /api/live 기본 답에서 그 품목만 꺼내 쓴다. 같은 화면에서 같은 주소를 두 번 보내지 않게 fetchShared 로 한 번만 받아 나눠 쓴다
//   (home.js·live.js 도 기본 답을 이것으로 받음). 첫 화면 한 번에 서버 실행이 4개 → 1개 (aT 429를 줄이려고, Vercel 로그 12/17 확인).
(function () {
  'use strict';
  var KEY = 'ojeong-my-items', CACHE = 'ojeong-my-cache:', TTL = 3 * 60 * 1000, MAX = 5, WAIT_MS = 32000;
  var WEEK = '일월화수목금토';
  var MKT = 'garak', MK = '가락';   // 내 품목·시세 알림이 받는 시장 (기본)
  // 12/16: 시세 화면은 고른 탭(가락·오정)을 따라 내 품목 칸 시장을 바꾼다 → 아래 함수들이 시장(m)을 받음, 안 주면 MKT
  var NAME = { garak: '가락', ojeong: '오정' };
  function mkt(m) { return m === 'ojeong' || m === 'garak' ? m : MKT; }
  var TIMES = [
    { id: 'dawn', label: '새벽 경매 끝나고', sub: '새벽 4시쯤, 가락 경매가 끝나면', short: '새벽 경매 끝나고' },   // 가락은 새벽 1~4시에 끝남 (발표대본 v5 6번)
    { id: 'am7', label: '아침 7시', sub: '가게 문 열 때', short: '아침 7시' },
    { id: 'night', label: '밤 11시', sub: '그날 시세를 한 번에 정리해서', short: '밤 11시' }
  ];
  var LIST = window.LIVE_ITEMS || [];

  function byKey(k) { for (var i = 0; i < LIST.length; i++) if (LIST[i][0] === k) return LIST[i]; return null; }
  function timeOf(id) { for (var i = 0; i < TIMES.length; i++) if (TIMES[i].id === id) return TIMES[i]; return TIMES[0]; }
  function get() {
    try {
      var c = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (!c || !Array.isArray(c.items)) return null;
      c.items = c.items.filter(byKey).slice(0, MAX);
      c.time = timeOf(c.time).id;
      return c;
    } catch (e) { return null; }
  }
  function set(c) {
    try { localStorage.setItem(KEY, JSON.stringify({ items: c.items.filter(byKey).slice(0, MAX), time: timeOf(c.time).id, savedAt: new Date().toISOString() })); return true; } catch (e) { return false; }
  }

  // ---------- 날짜·글 ----------
  function addDays(iso, n) { var d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function dow(iso) { return new Date(iso + 'T00:00:00Z').getUTCDay(); }
  function label(iso) { return iso ? Number(iso.slice(5, 7)) + '/' + Number(iso.slice(8, 10)) + '(' + WEEK[dow(iso)] + ')' : ''; }
  function won(n) { return n == null ? '—' : Math.round(n).toLocaleString('ko-KR'); }
  // 카톡 글(서버 sise-core judge)·첫 화면과 같은 반올림(짝수 쪽)
  function roundEven(x) { var f = Math.floor(x), d = x - f; return Math.abs(d - 0.5) < 1e-9 ? (f % 2 === 0 ? f : f + 1) : Math.round(x); }
  // 오르내림: 첫 화면 moveBig 과 같은 규칙 (오르내린 원 = 보이는 오늘 값 − 보이는 전날 값)
  function move(r) {
    var d = r.prev != null && r.price != null ? Math.round(r.price) - Math.round(r.prev) : null;
    var pct = r.pct == null ? null : Math.abs(roundEven(r.pct));
    if ((r.kind === 'up' || r.kind === 'down') && d) {
      var up = r.kind === 'up';
      return { cls: up ? 'up' : 'down', big: (up ? '▲ ' : '▼ ') + won(Math.abs(d)) + '원', small: (up ? '올랐어요' : '내렸어요') + (pct != null ? ' · ' + pct + '%' : '') };
    }
    if (r.kind === 'flat' || r.kind === 'same' || r.kind === 'up' || r.kind === 'down') return { cls: 'same', big: '━ 비슷', small: '전날과 거의 같아요' };
    if (r.price == null) return { cls: 'none', big: '기록 없음', small: '' };
    return { cls: 'none', big: r.prev ? (r.wild ? '규격 확인' : '비교 못 함') : '전날 없음', small: r.prev ? '차이가 크거나 물량이 적어요' : '전날 기록이 없어요' };
  }

  // ---------- 시세 받기 ----------
  // 기본 답(/api/live, ?date=)을 한 화면 안에서 한 번만 받아 나눠 쓴다. 받는 중이거나 받은 지 15초 안이면 같은 답을 복사해 준다.
  //   (메모리에만, 화면을 닫으면 없어짐. 지난 날 숫자를 저장해 두는 것이 아님)
  var BASE = { '0804': '딸기', '080603': '대추방울', '0614': '감귤', '0601': '사과', '0602': '배' };
  var SHARE_MS = 15000, shared = {};
  function isMain(url) { return /^\/?api\/live(\?date=\d{4}-\d{2}-\d{2})?$/.test(url); }
  function fetchShared(url, ms) {
    var key = new URL(url, location.href).href, s = shared[key];
    if (!s || (!s.pending && Date.now() - s.at > SHARE_MS)) {
      s = shared[key] = { pending: true, at: Date.now() };
      s.p = fetch(url).then(function (r) { s.pending = false; s.at = Date.now(); return r; },
        function (e) { if (shared[key] === s) delete shared[key]; throw e; });
    }
    var p = s.p.then(function (r) { return r.clone(); });
    if (!ms) return p;
    return new Promise(function (ok, no) {
      var t = setTimeout(function () { var e = new Error('시간 넘음'); e.name = 'AbortError'; no(e); }, ms);
      p.then(function (r) { clearTimeout(t); ok(r); }, function (e) { clearTimeout(t); no(e); });
    });
  }
  // 기본 답에서 품목 하나만 꺼내 품목 답(?item=키&view=시장)과 같은 모양으로
  function pickItem(j, key, m) {
    if (!j || !j.ok) return j;
    var name = BASE[key], mk = j.markets && j.markets[m];
    if (!mk) return { ok: false, why: '시세 답에 ' + NAME[m] + ' 기록이 없어요.' };
    var mine = function (x) { x = String(x); return x.indexOf(name + ' (') === 0 || x.indexOf(name + ':') === 0; };
    var it = (mk.items || []).filter(function (x) { return x.kw === name; })[0];
    var one = { asOf: mk.asOf, prevDate: mk.prevDate, missing: (mk.missing || []).filter(mine), errors: (mk.errors || []).filter(mine), items: it ? [it] : [] };
    var out = { ok: true, date: j.date, madeAt: j.madeAt, busy: j.busy, item: { key: key, name: name }, markets: {} };
    out.markets[m] = one;
    return out;
  }
  function fetchJson(url) {
    var ctl = window.AbortController ? new AbortController() : null;
    var t = setTimeout(function () { if (ctl) ctl.abort(); }, WAIT_MS);
    return (isMain(url) ? fetchShared(url, WAIT_MS) : fetch(url, ctl ? { signal: ctl.signal } : {})).then(function (r) {
      if (!/json/.test(r.headers.get('content-type') || '')) throw new Error(r.status === 429 ? '시세 서버에 접속이 몰려 잠시 못 받았어요.' : '시세 서버에 잠시 연결이 안 돼요.');
      return r.json();
    }).then(function (j) { clearTimeout(t); return j; }, function (e) {
      clearTimeout(t);
      throw new Error(e && e.name === 'AbortError' ? '30초를 기다려도 답이 없어요.' : (e && e.message && /시세 서버/.test(e.message) ? e.message : '인터넷이나 시세 서버 연결이 안 돼요.'));
    });
  }
  function cached(url) {
    try {
      var c = JSON.parse(sessionStorage.getItem(CACHE + url) || 'null');
      if (c && Date.now() - c.at < TTL) return c.body;
    } catch (e) { /* 없음 */ }
    return null;
  }
  function keep(url, body) { try { sessionStorage.setItem(CACHE + url, JSON.stringify({ at: Date.now(), body: body })); } catch (e) { /* 저장 못 해도 됨 */ } }
  function getDay(key, date, m) {
    var url = 'api/live?item=' + encodeURIComponent(key) + '&view=' + mkt(m) + (date ? '&date=' + date : '');
    var c = cached(url);
    if (c) return Promise.resolve(c);
    if (Object.prototype.hasOwnProperty.call(BASE, key)) {
      return fetchJson('api/live' + (date ? '?date=' + date : '')).then(function (j) { j = pickItem(j, key, mkt(m)); if (j && j.ok) keep(url, j); return j; });
    }
    return fetchJson(url).then(function (j) { if (j && j.ok) keep(url, j); return j; });
  }
  function rowsOf(j, m) {
    m = mkt(m);
    var it = j && j.ok && j.markets && j.markets[m] && j.markets[m].items[0];
    return it ? it.rows.map(function (r) {
      return { name: r.name, unit: r.unit, price: r.avg, prev: r.prevAvg, kind: r.kind, pct: r.pct, qty: r.qty, wild: /너무 커서/.test(r.change || '') };
    }) : [];
  }
  function failed(j, mk) {
    var m = j && j.markets && j.markets[mkt(mk)];
    return !j || !j.ok || !!(m && ((m.errors && m.errors.length) || (m.missing || []).some(function (x) { return /가져오지 못함/.test(x); })));
  }
  // 품목 하나의 가장 최근 기록 (MKT 시장): { key, name, date, today, rows, failed, why }
  function latest(key, m) {
    m = mkt(m);
    var x = byKey(key), name = x ? x[1] : key;
    return getDay(key, null, m).then(function (first) {
      if (failed(first, m)) return { key: key, name: name, mkt: m, rows: [], failed: true, why: (first && first.why) || '' };
      var hr = +String(first.madeAt || '').slice(11, 13), today = first.date;
      var out = function (j) { return { key: key, name: name, mkt: m, date: j.date, today: today, rows: rowsOf(j, m), failed: false }; };
      if (rowsOf(first, m).length || !(hr < 9 || dow(today) === 0)) return out(first);
      // 오늘 기록이 아직 없음: 어제 → (어제가 일요일이면) 그저께
      return getDay(key, addDays(today, -1), m).then(function (j1) {
        if (!failed(j1, m) && rowsOf(j1, m).length) return out(j1);
        if (dow(addDays(today, -1)) !== 0) return out(first);
        return getDay(key, addDays(today, -2), m).then(function (j2) { return !failed(j2, m) && rowsOf(j2, m).length ? out(j2) : out(first); });
      }).catch(function () { return out(first); });
    }).catch(function (e) { return { key: key, name: name, mkt: m, rows: [], failed: true, why: e.message }; });
  }
  function loadAll(keys, m) { return Promise.all(keys.map(function (k) { return latest(k, m); })); }

  // ---------- 첫 화면·시세 화면의 '내 품목' 칸 ----------
  //   품목마다 물량 가장 많은 한 줄. link(key) 가 주소를 주면 링크, 아니면 data-key 버튼 (시세 화면은 눌러서 그 품목 자세히)
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function rowHtml(res, link) {
    var r = res.rows[0], href = link ? link(res.key) : null;
    var open = href ? '<a class="mrow" href="' + esc(href) + '">' : '<button type="button" class="mrow" data-key="' + esc(res.key) + '">';
    var close = href ? '</a>' : '</button>';
    if (!r) {   // 값이 없는 품목은 한 줄로 짧게
      return open.replace('class="mrow"', 'class="mrow empty"') + (window.ItemPic ? ItemPic.html(res.name, 'mpic') : '') + '<span class="mn"><b>' + esc(res.name) + '</b></span><span class="mv none"><b>' +
        (res.failed ? '잠시 못 가져옴' : '오늘 ' + NAME[mkt(res.mkt)] + ' 기록 없음') + '</b></span>' + close;
    }
    var m = move(r), past = res.date && res.today && res.date !== res.today ? ' · ' + label(res.date) : '';
    return open + (window.ItemPic ? ItemPic.html(res.name + ' ' + r.name, 'mpic') : '') + '<span class="mn"><b>' + esc(r.name) + '</b><small>' + esc(r.unit) + past + '</small></span>' +
      '<span class="mp num">' + won(r.price) + '<small>원</small></span>' +
      '<span class="mv ' + m.cls + '"><b>' + esc(m.big) + '</b>' + (m.small ? '<span>' + esc(m.small) + '</span>' : '') + '</span>' + close;
  }
  // box: 칸(section) 요소. 저장한 품목이 없으면 숨긴다. 그린 품목 키 목록을 돌려준다
  function render(box, link, m) {
    m = mkt(m);
    var c = get();
    if (!box) return [];
    if (!c || !c.items.length) { box.hidden = true; return []; }
    box.hidden = false;
    var list = box.querySelector('.mrows'), when = box.querySelector('.mwhen');
    if (when) when.textContent = '고른 시간 ' + timeOf(c.time).short + ' · ' + NAME[m] + ' 새벽 경매 평균';
    list.innerHTML = c.items.map(function (k) {
      var x = byKey(k);
      return '<div class="mrow wait"><span class="mn"><b>' + esc(x ? x[1] : k) + '</b><small>가져오는 중…</small></span></div>';
    }).join('');
    var seq = box._seq = (box._seq || 0) + 1;   // 탭을 빨리 바꾸면 늦게 온 앞 시장 값이 덮지 않게
    loadAll(c.items, m).then(function (all) { if (seq === box._seq) list.innerHTML = all.map(function (r) { return rowHtml(r, link); }).join(''); });
    return c.items.slice();
  }

  window.MyItems = { MKT: MKT, MK: MK, MAX: MAX, TIMES: TIMES, get: get, set: set, byKey: byKey, timeOf: timeOf, latest: latest, loadAll: loadAll,
    move: move, label: label, won: won, render: render, isMain: isMain, fetchShared: fetchShared };
})();
