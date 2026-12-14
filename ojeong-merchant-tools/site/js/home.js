// 첫 화면 (12/13 A6 새벽): 열자마자 오늘 오정 시세 + 같은 규격 가락 값, 카톡 글 한 번, 품목 찾기.
// 숫자는 /api/live 그대로 쓴다 (계산은 서버 api/_lib/sise-core.js, 여기서는 고르고 늘어놓기만).
//   오정 줄 = 품목마다 물량 많은 2줄 (카톡 글과 같은 줄), 순서 = 카톡 글처럼 내린 것 → 오른 것 → 비슷 → 비교 못 함.
//   가락 값 = 같은 품종·규격 가락 평균, 30상자보다 적으면 안 붙임 (카톡 글의 괄호와 같은 규칙).
// 오늘 오정 기록이 아직 없으면 하루씩 거슬러(2차 통합: 6일까지) 그날 것을 보여 주고 제목·버튼에 그 날짜를 적는다.
//   (12/13 통합·D3 A3-3: 오정 품목을 aT에서 '못 가져온' 것이면 거슬러 가지 않고 못 가져왔다고 적는다)
// 시세를 못 가져오면 12/11 실제 기록(js/sise-sample.js)을 보여 주되, 제목을 그 날짜로 바꾸고
//   "오늘 시세가 아니에요 (예시)" 띠와 못 가져온 까닭, '다시 가져오기'를 붙인다 (12/13 통합: D1·D2·D3·D4).
//   예시 글은 보내기·복사 모두 막는다. 2차 E4(B4-1): 이미 받아 둔 실제 기록이 있으면 예시로 덮지 않는다.
// 2차 통합(12/14): E1·E2·E3·E4·E5·E6 방어 수정을 한 파일로 합침 (공방_1213/2차/통합_2차.md).
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var SITE = 'https://ojeong-merchant-tools.vercel.app/';
  var inArtifact = /claude|anthropic|usercontent/.test(location.hostname);
  // 2차 E2(B2-3): 연휴 뒤에도 빈 화면이 안 되게 6일 전까지 거슬러 본다 (서버 전날 찾기 7일과 맞춤)
  // 2차 E4(B4-6): 서버 한도 30초(vercel.json)보다 길게 32초
  var MIN_QTY = 30, PER_ITEM = 2, BACK_DAYS = 6, WAIT_MS = 32000, STALE_MS = 10 * 60 * 1000;
  var ORDER = { down: 0, up: 1, flat: 2, same: 2, none: 3 };
  var WEEK = '일월화수목금토';
  var shown = null;      // { date, label, sample, rows, ojeongAsOf, garakAsOf, failedOj, failedGa, prevDate }
  var lastReal = null;   // 마지막으로 그린 실제(예시 아닌) 기록 (2차 E4 B4-1: 다시 받기가 실패해도 이걸 그대로 둔다)
  var text = null, textFor = null, textWhy = '';
  var textBusy = null;   // 2차 E4(B4-10): 글 요청이 나가 있는 날짜 (같은 날 글을 겹쳐 부르지 않게)
  var loading = false, failed = false, loadedAt = 0, today = null;
  var todayGarak = false;   // 2차 E1(B1-6): 오늘 가락 기록이 이미 있나 (오정은 아직 없어 지난 장날을 보여 줄 때 링크 글을 바꾼다)

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function won(n) { return n == null ? '—' : Math.round(n).toLocaleString('ko-KR'); }
  function hm(t) { return t ? String(t).slice(11, 16) : ''; }
  function label(iso) { var d = new Date(iso + 'T00:00:00Z'); return (d.getUTCMonth() + 1) + '/' + d.getUTCDate() + '(' + WEEK[d.getUTCDay()] + ')'; }
  function addDays(iso, n) { var d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function md(iso) { return iso ? Number(iso.slice(5, 7)) + '/' + Number(iso.slice(8, 10)) : ''; }
  function first() {   // 처음 보이는 줄 수 (12/13 통합·D2 A2-8: 키 작은 휴대폰은 3줄, 예시 띠가 붙으면 한 줄 덜)
    var n = window.innerHeight && window.innerHeight <= 700 ? 3 : 4;
    return shown && shown.sample ? n - 1 : n;
  }
  // 오름·내림: 색과 함께 화살표·글자로 (12/13 통합·D2 A2-7: 시세 화면과 같은 말)
  function move(kind, pct, prev, wild) {
    if (kind === 'up') return '<span class="up">▲ ' + pct + '%</span>';
    if (kind === 'down') return '<span class="down">▼ ' + pct + '%</span>';
    if (kind === 'flat' || kind === 'same') return '<span class="same">━ 비슷</span>';
    // 2차 E2(B2-9): 하루에 60% 넘게 움직인 줄은 카톡 글처럼 '규격 확인'으로 (서버 change 글 그대로 씀)
    if (kind === 'none') return '<span class="same">' + (prev ? (wild ? '규격 확인' : '비교 못 함') : '전날 없음') + '</span>';
    return '';
  }

  // ---------- /api/live 답 → 표 줄 ----------
  // 2차 E3(B3-12): %는 카톡 글(서버 sise-core judge)과 같은 반올림(짝수 쪽)으로. 화면과 보낸 글의 %가 달라지지 않게
  function roundEven(x) { var f = Math.floor(x), d = x - f; return Math.abs(d - 0.5) < 1e-9 ? (f % 2 === 0 ? f : f + 1) : Math.round(x); }
  function pctOf(r) { return r.pct == null ? null : Math.abs(roundEven(r.pct)); }
  var WILD = 60;
  function garakOf(ga, kw, r) {
    var it = null;
    ga.items.forEach(function (x) { if (x.kw === kw) it = x; });
    if (!it) return null;
    for (var i = 0; i < it.rows.length; i++) {
      var g = it.rows[i];
      if (g.name !== r.name || g.unit !== r.unit) continue;
      if ((g.qty || 0) < MIN_QTY) return null;
      // 2차 E3(B3-3): 서버가 '차이가 너무 커서 비교 안 함 · 규격 확인 필요'라고 한 가락 값은 같은 규격이라 믿기 어려워 안 붙임 (카톡 글 괄호와 같은 규칙)
      if (g.kind === 'none' && g.pct != null && Math.abs(g.pct) > WILD) return null;
      return g;
    }
    return null;
  }
  function rowsOf(d) {
    var oj = d.markets.ojeong, ga = d.markets.garak, out = [];
    oj.items.forEach(function (it) {
      it.rows.slice(0, PER_ITEM).forEach(function (r) {
        var g = garakOf(ga, it.kw, r);
        out.push({ item: r.name, unit: r.unit, price: r.avg, kind: r.kind, pct: pctOf(r), prev: r.prevAvg, wild: /너무 커서/.test(r.change || ''),
          prevOther: r.prevDate && oj.prevDate && r.prevDate !== oj.prevDate ? md(r.prevDate) : '',   // 2차 E3(B3-5)
          qty: r.qtyNote ? r.qtyNote.replace('물량 ', '') : '', garak: g ? g.avg : null, gkind: g ? g.kind : null, gpct: g ? pctOf(g) : null });
      });
    });
    out.sort(function (a, b) { return (ORDER[a.kind] - ORDER[b.kind]) || ((b.pct || 0) - (a.pct || 0)); });
    return out;
  }
  // aT에서 '못 가져온' 품목 이름 (서버가 주는 missing 그대로, 계산 안 함)
  function failedOf(m) {
    return (m.missing || []).filter(function (x) { return /가져오지 못함/.test(x); }).map(function (x) { return String(x).replace(/\s*\(.*\)\s*$/, ''); });
  }

  // ---------- 그리기 ----------
  function drawRows() {
    var box = $('rows'), more = $('moreRows'), rows = shown.rows, n = first();
    box.innerHTML = rows.map(function (r, i) {
      return '<div class="row' + (i >= n ? ' extra' : '') + '"><div class="name">' + esc(r.item) + '<small>' + esc(r.unit) + '</small></div>' +
        // 2차 E5(B5-8): 화면 읽기 프로그램이 '오정'·'가락'을 같이 읽게 (눈에 보이는 화면은 그대로)
        '<div class="oj num"><span class="sr">오정 </span>' + won(r.price) + '</div><div class="ojm">' + move(r.kind, r.pct, r.prev, r.wild) + '</div>' +
        '<div class="prev num">' + won(r.prev) + (r.prevOther ? '<small> ' + r.prevOther + '</small>' : '') + '</div><div class="qty">' + esc(r.qty || '') + '</div>' +
        // 12/14 상인 눈 점검: '같은 규격 없음'이 줄마다 붙으면 고장처럼 보여서 '—' 하나로 (뜻은 아래 설명 줄 · 화면 읽기용 글로).
        // 가락 쪽 '비교 못 함'도 빈칸으로 (오정 쪽은 그대로). 붙이는 규칙은 그대로.
        (r.garak == null ? '<div class="ga none" title="같은 규격 가락 값 없음"><span aria-hidden="true">—</span><span class="sr">가락 같은 규격 값 없음</span></div>'
          : '<div class="ga num"><span class="sr">가락 </span>' + won(r.garak) + '</div><div class="gam">' + (r.gkind === 'none' ? '' : move(r.gkind, r.gpct, true)) + '</div>') + '</div>';
    }).join('');
    // 2차 통합 안 비교: 보이는 줄에 가락 값이 하나도 없으면 가락 칸을 숨김('같은 규격 없음'만 줄줄이 나오지 않게)
    $('board').classList.toggle('noga', rows.every(function (r) { return r.garak == null; }));
    more.hidden = rows.length <= n;
    setMore(false);
  }
  function setMore(open) {
    $('board').classList.toggle('all', open);
    $('moreRows').textContent = open ? '접기 ▴' : '오정 ' + shown.rows.length + '줄 모두 보기 ▾';
    $('moreRows').setAttribute('aria-expanded', open);
  }
  $('moreRows').addEventListener('click', function () { setMore(!$('board').classList.contains('all')); });

  // 못 가져온 까닭 + 다시 가져오기 (12/13 통합·D3 A3-1)
  function band(on, why) {
    $('band').hidden = !on;
    $('bandWhy').textContent = why || '';
  }
  // 제목·노란 버튼·카톡 화면 제목: 오늘 기록일 때만 '오늘', 아니면 그 날짜 (2차 E1 B1-1 · E2 B2-6 · E3 B3-1)
  function titles(past, lab) {
    $('h-title').textContent = past ? lab + ' 경매 시세' : '오늘 새벽 경매 시세';
    $('kkLabel').textContent = (past ? lab : '오늘') + ' 시세 ';
    $('kk-title').textContent = (past ? lab : '오늘') + ' 시세 카톡 글';
  }
  function show(s, why) {
    shown = s;
    if (!s.sample) lastReal = s;
    $('when').textContent = s.sample ? '예시' : '';   // 12/14: 날짜는 제목 아래 줄에만 (두 번 나오지 않게). 예시일 때만 머리에 '예시'
    var at = [];
    if (s.ojeongAsOf) at.push('오정 ' + s.ojeongAsOf);
    if (s.garakAsOf) at.push('가락 ' + s.garakAsOf);
    // 12/13 통합(D2 A2-1, D1 A1-2): 예시(옛날) 기록이면 제목을 그 날짜로, 바로 아래 '오늘 시세가 아니에요' 띠
    var past = !s.sample && !!today && s.date !== today;
    titles(s.sample || past, s.label);
    $('prevWhen').textContent = s.prevDate ? label(s.prevDate) : '전날';   // 2차 E2(B2-11): 무엇과 비교했는지
    $('asof').classList.remove('warn');
    $('asof').textContent = s.sample ? s.label + ' 기록 · ' + (at.length ? at.join(' · ') + '까지' : '')
      : (why && !past ? why + ' · ' : s.label + ' · ') + (at.length ? at.join(' · ') + '까지' : '');
    if (past && why) {   // 2차 E1(B1-1): 날짜는 제목으로 옮겼으니 까닭만 호박색 굵게 (글자 크기·줄 수는 그대로)
      var wb = document.createElement('b'); wb.textContent = why;
      $('asof').textContent = at.length ? ' · ' + at.join(' · ') + '까지' : '';
      $('asof').insertBefore(wb, $('asof').firstChild);
    }
    $('moreLink').textContent = past && todayGarak ? '오늘 가락(서울) 시세 보기 →' : '시세 자세히 →';   // 2차 E1(B1-6)
    $('board').classList.toggle('sample', !!s.sample);
    band(!!s.sample, s.sample ? why || '' : '');
    // 못 가져온 품목 (12/13 통합: D1 A1-6 · D2 A2-2 · D3 A3-2 · D4 A4-3)
    var oj = s.failedOj || [], ga = s.failedGa || [], parts = [];
    if (oj.length) parts.push('오정 ' + oj.join('·'));
    if (ga.length) parts.push('가락 ' + ga.join('·'));
    $('miss').hidden = !parts.length;
    $('missText').textContent = parts.length ? parts.join(', ') + ' 값은 이번에 aT에서 못 가져왔어요. 기록이 없는 게 아니에요.' : '';
    drawRows();
    if (location.hash === '#kakao') makeText(); // 시세보다 먼저 카톡 화면을 열었으면 지금 글을 만든다 (D1 A1-4, D3 A3-5)
  }
  var noData = '';
  function state(msg, bad, final) {
    $('rows').innerHTML = '<p class="bstate' + (bad ? ' bad' : '') + '">' + msg + '</p>';
    $('moreRows').hidden = true;
    if (final) { noData = msg; textWhy = msg; if (location.hash === '#kakao') makeText(); }
  }

  // 2차 E4(B4-1): 이미 받아 둔 실제 기록이 있으면 예시로 바꾸지 않고 그대로 두고, 새로 못 받았다고만 한 줄 적는다
  function keepOld(why) {
    failed = true;
    shown = lastReal;
    var t = new Date(loadedAt), at = ('0' + t.getHours()).slice(-2) + ':' + ('0' + t.getMinutes()).slice(-2);
    var day = new Date(loadedAt).toDateString() !== new Date(Date.now()).toDateString();
    if (day) titles(true, shown.label);   // 날이 바뀌었으면 '오늘'이라 하지 않는다
    $('asof').textContent = at + '에 받은 기록 그대로예요 · 새로 못 받았어요 (' + why.replace(/[.。]\s*$/, '') + ')';
    $('asof').classList.add('warn');
    drawRows();
    if (location.hash === '#kakao') makeText();
  }
  function useSample(why) {
    failed = true;
    var S = window.SISE_SAMPLE;
    if (!S) { state(esc(why) + ' 시세를 가져오지 못했어요.', true, true); band(true, why); return; }
    text = withLink(S.text); textFor = S.date; // show()가 카톡 화면 글을 바로 채우므로 먼저 넣는다
    show({ date: S.date, label: S.label, sample: true, rows: S.rows, ojeongAsOf: S.ojeongAsOf, garakAsOf: S.garakAsOf }, why);
  }

  // ---------- 불러오기: 오늘 → 없으면 하루씩 6일까지 ----------
  // 답이 없으면 끊는다 (12/13 통합·D3 A3-12, 2차 E4: 32초). cache:'no-store'는 뺐다 (D3 A3-4·D4 A4-1)
  function fetchJson(url) {
    var ctl = window.AbortController ? new AbortController() : null;
    var t = setTimeout(function () { if (ctl) ctl.abort(); }, WAIT_MS);
    return fetch(url, ctl ? { signal: ctl.signal } : {}).then(function (r) {
      var type = r.headers.get('content-type') || '';
      // 2차 E4(B4-8): 오류 번호가 있는 글 답(429·500·504)은 서버 쪽 문제. 와이파이 안내는 200인데 JSON이 아닐 때만
      if (!/json/.test(type)) { var e0 = new Error('json 아님 ' + r.status); if (r.ok) e0.portal = true; else { e0.server = true; e0.status = r.status; e0.plain = true; } throw e0; }
      if (!r.ok && r.status !== 502) return r.json().catch(function () { return {}; }).then(function (b) { var e = new Error(b.why || ('없음 ' + r.status)); e.server = true; e.status = r.status; throw e; });
      return r.json();
    }, function (e) {
      if (e && e.name === 'AbortError') { var e1 = new Error('시간 넘음'); e1.timeout = true; throw e1; }
      throw e;
    }).then(function (b) { clearTimeout(t); return b; }, function (e) { clearTimeout(t); throw e; });
  }
  // 못 가져온 까닭을 4갈래로 (12/13 통합: D3 A3-1 + D4 A4-3 말)
  function whyOf(e) {
    if (e && e.timeout) return '30초를 기다려도 시세 서버가 답이 없어요.';
    if (e && e.server && e.status === 429 && e.plain) return '시세 서버에 접속이 몰려 잠시 못 받았어요.';
    if (e && e.portal) return '와이파이 로그인 화면이 떠 있거나 다른 곳으로 연결돼 시세를 못 받았어요.';
    if (e && e.server && /429|LIMIT|한도/i.test(e.message || '')) return 'aT에 접속이 몰렸거나 오늘 조회 한도를 다 써서 시세를 못 받았어요.';
    if (e && e.server) return e.status >= 500 ? '시세 서버에 문제가 생겨 시세를 못 받았어요.' : 'aT 시세 자료를 지금 못 받았어요.';
    return navigator.onLine === false ? '인터넷 연결이 안 돼요.' : '인터넷이나 시세 서버 연결이 안 돼요.';
  }
  function get(date) { return fetchJson('api/live' + (date ? '?date=' + date : '')); }
  function hasRows(d) { return d && d.ok && d.markets.ojeong.items.some(function (it) { return it.rows.length; }); }
  function load() {
    if (inArtifact) { useSample('미리 보기 화면이라 예시를 보여 드려요.'); return; }
    if (loading) return;
    loading = true;
    var prevToday = today;
    today = null;
    if (failed) $('bandWhy').textContent = '다시 가져오는 중이에요…';
    // 2차 E4(B4-6): 처음 열 때 15초 넘게 걸리면 아직 기다리는 중이라고 바꿔 적는다
    if (!shown && !lastReal) setTimeout(function () { if (loading && !shown && !lastReal) state('aT 기록이 느려 아직 가져오는 중이에요. 30초까지 기다려요…'); }, 15000);
    get(null).then(function step(d) {
      if (!d.ok) { var e = new Error(d.why || '가져오지 못함'); e.server = true; throw e; }
      if (!today) { today = d.date; todayGarak = d.markets.garak.items.some(function (it) { return it.rows.length; }); }
      var foj = failedOf(d.markets.ojeong), fga = failedOf(d.markets.garak);
      if (hasRows(d)) {
        var m = d.markets;
        failed = false; loadedAt = Date.now();
        text = null; textFor = null; textWhy = '';   // 다시 가져왔으면 글도 늘 새로 (2차 E2 B2-2: 자정·일요일을 넘겨 지난 장날 값을 다시 받아도)
        var sun = new Date(today + 'T00:00:00Z').getUTCDay() === 0;
        show({ date: d.date, label: label(d.date), rows: rowsOf(d), ojeongAsOf: hm(m.ojeong.asOf), garakAsOf: hm(m.garak.asOf), prevDate: m.ojeong.prevDate,
          failedOj: d.date === today ? foj : [], failedGa: d.date === today ? fga : [] },
          d.date === today ? '' : (sun ? '일요일이라 오정 기록이 없어요' : '오늘(' + label(today) + ') 오정 기록이 아직 없어요'));
        return;
      }
      // 오늘 오정 품목을 aT에서 못 가져온 것이면 지난 날로 거슬러 가지 않는다 (D3 A3-3)
      if (d.date === today && foj.length) { var e2 = new Error('LIMIT ' + foj.join(',')); e2.server = true; throw e2; }
      var back = Math.round((Date.parse(today) - Date.parse(d.date)) / 864e5) + 1;
      if (back > BACK_DAYS) { failed = false; loadedAt = Date.now(); band(false); state('최근 ' + (BACK_DAYS + 1) + '일 동안 오정 경매 기록이 없어요. 쉬는 날이거나 아직 aT에 안 올라왔어요.', false, true); $('asof').textContent = label(today) + ' · 기록 없음'; $('when').textContent = label(today); return; }
      if (back === 1) state('오늘(' + label(today) + ') 오정 기록이 아직 없어 지난 장날 기록을 찾는 중이에요…');
      return get(addDays(today, -back)).then(step);
    }).catch(function (e) {
      if (lastReal && loadedAt) { today = today || prevToday; keepOld(whyOf(e)); }
      else useSample(whyOf(e));
    }).then(function () { loading = false; });
  }
  $('again').addEventListener('click', function () { load(); });
  $('missAgain').addEventListener('click', function () { load(); });
  // 인터넷이 돌아오면, 탭으로 돌아왔는데 실패 상태이거나 10분 넘게 지났으면 다시 부른다 (D3 A3-1·A3-11)
  window.addEventListener('online', function () { if (failed) load(); });
  function back2() { if (document.visibilityState === 'visible' && (failed || (loadedAt && Date.now() - loadedAt > STALE_MS))) load(); }
  document.addEventListener('visibilitychange', back2);
  window.addEventListener('pageshow', function (e) { if (e.persisted) back2(); });

  // ---------- 카톡 글 화면 (#kakao) ----------
  // 글 끝에 사이트 주소 두 줄 (12/13 통합·D4 A4-8: 받은 사람도 바로 열어 볼 수 있게)
  // 2차 E3(B3-1): 지난 경매일 글에도 맞게 '오늘' 대신 '경매 시세 바로 보기'
  function withLink(t) { return t ? String(t).replace(/\s+$/, '') + '\n\n경매 시세 바로 보기 · 오정시장 상인 도구\n' + SITE : t; }
  function route() {
    var kk = location.hash === '#kakao';
    $('home').hidden = kk; $('kakao').hidden = !kk;
    if (kk) makeText();
    window.scrollTo(0, 0);
    // 2차 E5(B5-8): 화면 읽기 프로그램이 카톡 글 화면으로 바뀐 것을 알도록 제목으로 초점을 옮김
    if (kk) { try { $('kk-title').focus({ preventScroll: true }); } catch (e) { /* 옛 브라우저 */ } }
  }
  function makeText() {
    var pre = $('kkText'), meta = $('kkMeta'), say = $('kkSay');
    say.textContent = '';
    $('kkWarn').hidden = true;
    if (!shown) { meta.textContent = ''; pre.textContent = noData || '시세를 아직 가져오는 중이에요. 가져오면 바로 여기에 글이 나와요.'; return; }
    if (ready()) { fill(); return; }
    pre.textContent = '글을 만드는 중이에요…'; meta.textContent = shown.label + ' 기록';
    var want = shown.date;
    if (textBusy === want) return;   // 2차 E4(B4-10): 같은 날 글 요청이 이미 나가 있으면 다시 보내지 않는다
    textBusy = want; textWhy = '';
    var mine = shown;
    // 오늘 글은 시세 화면과 같은 주소로 받는다 (D4 A4-1: 같은 글을 두 주소로 받으면 aT를 두 번 부름)
    // 2차 E2(B2-7): 받은 글의 날짜가 표 날짜와 다르면(자정을 넘겼거나 서버가 다른 때 답을 줌) 표 날짜로 한 번 더 받는다
    var url = 'api/live?view=text' + (want === today ? '' : '&date=' + want);
    fetchJson(url).then(function (b) {
      return b && b.date && b.date !== want ? fetchJson('api/live?view=text&date=' + want) : b;
    }).then(function (b) {
      textBusy = null;
      if (shown !== mine) return;   // 그 사이 표가 바뀌었으면 버린다 (새 표가 글을 다시 만든다)
      if (!b.ok || b.date !== want) { textWhy = b.why || '글을 만들지 못했어요.'; pre.textContent = textWhy; return; }
      text = withLink(b.text); textFor = want; textWhy = '';
      if (b.ojeongAsOf) shown.ojeongAsOf = hm(b.ojeongAsOf);
      if (b.garakAsOf) shown.garakAsOf = hm(b.garakAsOf);
      if (location.hash === '#kakao') fill();
    }).catch(function (e) { textBusy = null; if (shown !== mine) return; textWhy = whyOf(e) + ' 잠시 뒤 다시 열어 주세요.'; pre.textContent = textWhy; });
  }
  function fill() {
    $('kkText').textContent = text;
    var at = [];
    if (shown.ojeongAsOf) at.push('오정 ' + shown.ojeongAsOf);
    if (shown.garakAsOf) at.push('가락 ' + shown.garakAsOf);
    $('kkMeta').textContent = shown.label + ' 기록' + (at.length ? ' · ' + at.join(' · ') + '까지' : '') + (shown.sample ? ' · 예시 글 (보낼 수 없어요)' : '');
    // 글에 '가져오지 못함'이 있으면 보내기 전에 알린다 (D4 A4-3)
    var miss = [], re = /([^\s:,·]+)\s*\(가져오지 못함\)/g, m;
    while ((m = re.exec(text))) { if (miss.indexOf(m[1]) < 0) miss.push(m[1]); }
    // 2차 E3(B3-4): 보낼 방을 고르기 전에 한 줄. 이 글에는 낙찰가가 그대로 적혀 있다
    if (!shown.sample && !$('kkSay').textContent) $('kkSay').textContent = '낙찰가가 그대로 적힌 글이에요. 보낼 방을 확인해 주세요.';
    var w = $('kkWarn');
    w.hidden = !miss.length || !!shown.sample;
    w.textContent = miss.length ? 'aT 자료를 잠시 못 받아 빠진 품목: ' + miss.join('·') + '. 10분쯤 뒤 다시 열면 채워질 수 있어요.' : '';
  }
  $('kkMake').addEventListener('click', function () {
    // 2차 E2(B2-7): 화면을 켜 둔 채 10분 넘게 지났으면 표부터 새로 받고, 그 표 날짜로 글을 만든다
    //   (2차 통합: 받아 둔 표는 lastReal 에 남아 있어, 새로 못 받으면 E4 B4-1 대로 그 표를 그대로 둔다)
    if (!failed && loadedAt && Date.now() - loadedAt > STALE_MS) { shown = null; text = null; textFor = null; load(); }
    if (location.hash !== '#kakao') history.pushState({ inApp: true }, '', '#kakao');   // 두 번 눌러도 기록은 하나 (D3 A3-20)
    route();
  });
  $('kkBack').addEventListener('click', function (e) {
    e.preventDefault();
    if (history.state && history.state.inApp) history.back();
    else { history.replaceState(null, '', location.pathname + location.search); route(); }
  });
  window.addEventListener('popstate', route);

  // 보낼 글은 지금 표와 같은 날짜 것만 (2차 E2 B2-2·B2-7)
  function ready() { return !!(text && shown && textFor === shown.date); }
  function copy() {
    if (!ready()) return Promise.resolve(false);
    var fallback = function () {
      var r = document.createRange(); r.selectNodeContents($('kkText'));
      var s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
      var ok = false; try { ok = document.execCommand('copy'); } catch (e) { /* 안 됨 */ }
      return ok;
    };
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text).then(function () { return true; }, fallback);
    return Promise.resolve(fallback());
  }
  var SAMPLE_SAY = '예시 글이라 보내지 않아요(복사도 안 해요). ' + (inArtifact ? '실제 화면에서는 카톡 공유 창에서 보낼 방을 고릅니다.' : '첫 화면의 "다시 가져오기"로 오늘 시세를 받은 뒤 다시 만들어 주세요.');
  // 2차 E2(B2-5)·E4(B4-10): 글이 못 나오는 까닭이 있으면 '만드는 중'이라고 하지 않는다
  function notReady() { $('kkSay').textContent = textWhy ? '보낼 글이 없어요. 위 안내를 봐 주세요.' : '글을 아직 만드는 중이에요. 글이 나오면 다시 눌러 주세요.'; }
  $('kkCopy').addEventListener('click', function () {
    if (!ready()) { notReady(); return; }
    if (shown && shown.sample) { $('kkSay').textContent = SAMPLE_SAY; return; }
    copy().then(function (ok) { $('kkSay').textContent = ok ? '복사했어요. 카톡 단톡방에 붙여 넣으세요.' : '글을 길게 눌러 복사해 주세요.'; });
  });
  $('kkShare').addEventListener('click', function () {
    if (!ready()) { notReady(); return; }
    if (shown && shown.sample) { $('kkSay').textContent = SAMPLE_SAY; return; }
    if (navigator.share) {
      navigator.share({ text: text }).catch(function (e) {
        if (e && e.name === 'AbortError') return;
        $('kkSay').textContent = '공유 창을 열지 못했어요. "글 복사"를 눌러 붙여 넣어 주세요.';
      });
    } else {
      copy().then(function (ok) { $('kkSay').textContent = ok ? '이 기기는 바로 보내기가 안 돼서 글을 복사했어요. 카톡에 붙여 넣으세요.' : '이 기기는 바로 보내기가 안 돼요. 글을 길게 눌러 복사해 주세요.'; });
    }
  });

  // ---------- 품목 찾기: 시세 화면(live.html)의 같은 규칙, 고르면 그 품목 시세로 ----------
  var LIST = window.LIVE_ITEMS || [], q = $('q'), ul = $('sugg');
  function norm(t) { return String(t || '').replace(/[\s()·]/g, '').toLowerCase(); }
  // 2차 E1(B1-3): 상인이 부르는 이름(샤인머스캣·청양고추·대추토마토·부사…)은 js/item-alias.js 로 aT 이름에 잇는다
  var ALIAS = window.ITEM_ALIAS || {};
  function aliasOf(k) {
    if (ALIAS[k]) return norm(ALIAS[k]);
    if (k.length < 3) return null;
    for (var a in ALIAS) if (a.indexOf(k) === 0) return norm(ALIAS[a]);
    return null;
  }
  function search(t) {
    var k = norm(t); if (!k) return [];
    var al = aliasOf(k), z = [], a = [], b = [], c = [];
    LIST.forEach(function (x) {
      var n = norm(x[1]);
      if (al && n === al) z.push(x); else if (n === k) a.push(x); else if (n.indexOf(k) === 0) b.push(x); else if (n.indexOf(k) >= 0 || norm(x[2]).indexOf(k) === 0) c.push(x);
    });
    return z.concat(a, b, c).slice(0, 6);
  }
  function pick(x) {
    ul.hidden = true;
    var url = (inArtifact ? SITE : '') + 'live.html#item=' + encodeURIComponent(x[0]);
    if (inArtifact) window.open(url, '_blank', 'noopener'); else location.href = url;
  }
  function showSugg() {
    var l = search(q.value), al = aliasOf(norm(q.value));
    if (!q.value.trim()) { ul.hidden = true; ul.innerHTML = ''; return; }
    ul.innerHTML = l.length ? '' : '<li class="none">"' + esc(q.value.trim()) + '" 품목을 못 찾았어요. 다른 이름이나 앞 두 글자로 적어 보세요.</li>';
    l.forEach(function (x) {
      var li = document.createElement('li'), b = document.createElement('button');
      b.type = 'button';
      // 2차 E1(B1-3): 다른 이름으로 이어 찾은 줄은 상인이 친 말을 같이 (예: 대추방울 — 대추토마토 · 방울토마토 품종)
      // 2차 E3(B3-15): '감자 서류' 같은 aT 분류 이름은 안 보이고 품종일 때만 '○○ 품종'
      var bits = [];
      if (al && norm(x[1]) === al) bits.push(q.value.trim());
      if (x[2]) bits.push(x[2] + ' 품종');
      b.innerHTML = esc(x[1]) + (bits.length ? ' <span>' + esc(bits.join(' · ')) + '</span>' : '');
      b.addEventListener('click', function () { pick(x); });
      li.appendChild(b); ul.appendChild(li);
    });
    ul.hidden = false;
    roomForSugg();
  }
  // 2차 E5(B5-6): 키보드가 올라와 제안 목록이 화면 아래로 밀리면, 찾기 칸이 화면 위쪽에 오도록 그만큼만 올린다
  function roomForSugg() {
    if (ul.hidden || !ul.lastElementChild || document.activeElement !== q) return;
    var vv = window.visualViewport, h = vv ? vv.height + vv.offsetTop : window.innerHeight;
    var lb = ul.lastElementChild.getBoundingClientRect().bottom, qt = q.getBoundingClientRect().top;
    if (lb > h && qt > 8) window.scrollBy(0, Math.min(lb - h + 8, qt - 8));
  }
  (window.visualViewport || window).addEventListener('resize', function () { setTimeout(roomForSugg, 50); });
  q.addEventListener('input', showSugg);
  // 2차 E5(B5-6): 찾기 칸에 글을 쓰는 동안 아래 노란 버튼을 숨겨 제안 목록을 덮지 않게.
  //   칸을 떠난 뒤 0.4초 기다렸다가 되살린다 (제안을 누르는 순간 버튼이 다시 나타나 대신 눌리는 일 막기)
  var typingOff = 0;
  q.addEventListener('focus', function () { clearTimeout(typingOff); document.body.classList.add('typing'); });
  q.addEventListener('blur', function () { clearTimeout(typingOff); typingOff = setTimeout(function () { if (document.activeElement !== q) document.body.classList.remove('typing'); }, 400); });
  q.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); var l = search(q.value); if (l.length) pick(l[0]); else showSugg(); }
    if (e.key === 'Escape') { q.value = ''; showSugg(); }
  });

  route();
  load();
})();
