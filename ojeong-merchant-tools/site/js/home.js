// 첫 화면 (12/13 A6 새벽): 열자마자 오늘 시세 + 같은 규격 다른 시장 값, 카톡 글 한 번, 품목 찾기.
// 12/16 사용자: 홈도 가락 먼저 (시안/가락먼저/). 큰 숫자 = 가락, 줄 아래 = 같은 규격 오정. 새벽에 오정 경매 전에도 오늘 값이 보이게.
//   (아래 주석의 '오정 줄'·'가락 값'은 이제 MAIN·SUB 시장 줄로 읽는다. 내 품목 값만 my-items.js 그대로 오정에서 받고 같은 가락 줄로 바꿔 보여 줌)
// 12/15: 카톡 글 버튼 → '오늘 시세 표 그림' (줄글은 작은 '글로 복사'로 남김)
// 숫자는 /api/live 그대로 쓴다 (계산은 서버 api/_lib/sise-core.js, 여기서는 고르고 늘어놓기만).
//   오정 줄 = 품목마다 물량 많은 2줄 (카톡 글과 같은 줄), 순서 = 카톡 글처럼 내린 것 → 오른 것 → 비슷 → 비교 못 함.
//   가락 값 = 같은 품종·규격 가락 평균, 30상자보다 적으면 안 붙임 (카톡 글의 괄호와 같은 규칙).
// 오늘 오정 기록이 아직 없으면 하루씩 거슬러(2차 통합: 6일까지) 그날 것을 보여 주고 제목·버튼에 그 날짜를 적는다.
//   (12/13 통합·D3 A3-3: 오정 품목을 aT에서 '못 가져온' 것이면 거슬러 가지 않고 못 가져왔다고 적는다)
// 시세를 못 가져오면 12/11 실제 기록(js/sise-sample.js)을 보여 주되, 제목을 그 날짜로 바꾸고
//   "오늘 시세가 아니에요 (예시)" 띠와 못 가져온 까닭, '다시 가져오기'를 붙인다 (12/13 통합: D1·D2·D3·D4).
//   예시 글은 보내기·복사 모두 막는다. 2차 E4(B4-1): 이미 받아 둔 실제 기록이 있으면 예시로 덮지 않는다.
// 2차 통합(12/14): E1·E2·E3·E4·E5·E6 방어 수정을 한 파일로 합침 (공방_1213/2차/통합_2차.md).
// 12/15 알림 설정: 맨 위 '내 품목' 칸 (js/my-items.js, docs/intent/ojeong-sise-alert-settings.md).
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
  // 12/16 시안: 홈도 가락 먼저. MAIN = 큰 숫자로 보여 줄 시장, SUB = 줄 아래 같은 규격으로 붙일 시장
  var MAIN = 'garak', SUB = 'ojeong', MK = '가락', SK = '오정';
  // 예시(js/sise-sample.js, 시세를 못 받았을 때)는 오정 줄 + 같은 규격 가락 값이라 그때만 이름을 거꾸로
  function mk() { return shown && shown.sample ? '오정' : MK; }
  function sk() { return shown && shown.sample ? '가락' : SK; }
  // 가락 포장 이름 중 긴 것('0.5kg 접시용기 트래이')은 보이는 글만 줄인다 (자료·카톡 글은 그대로)
  function unitTxt(u) { return String(u == null ? '' : u).replace(/\s*트래이$/, ''); }
  var shown = null;      // { date, label, sample, rows, ojeongAsOf, garakAsOf, failedOj, failedGa, prevDate }
  var lastReal = null;   // 마지막으로 그린 실제(예시 아닌) 기록 (2차 E4 B4-1: 다시 받기가 실패해도 이걸 그대로 둔다)
  var text = null, textFor = null, textWhy = '';
  var table = null;     // 12/15: 글과 같은 줄을 칸으로 (서버 view=text 의 table) → 표 그림 (js/sise-pic.js)
  var pic = null;       // { key, blob, url, name } 만든 표 그림
  var textBusy = null;   // 2차 E4(B4-10): 글 요청이 나가 있는 날짜 (같은 날 글을 겹쳐 부르지 않게)
  var loading = false, failed = false, loadedAt = 0, today = null;
  // 12/17: aT에 요청이 잠시 몰려(429) 못 받았으면 25·50·75초 뒤 저절로 다시 (3번까지). 서버는 그 실패 답을 20초 동안 같이 쓴다
  var AUTO_MAX = 3, AUTO_MS = 25000, autoTry = 0, autoT = null;
  var todayGarak = false;   // 2차 E1(B1-6): 오늘 가락 기록이 이미 있나 (오정은 아직 없어 지난 장날을 보여 줄 때 링크 글을 바꾼다)

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function won(n) { return n == null ? '—' : Math.round(n).toLocaleString('ko-KR'); }
  function hm(t) { return t ? String(t).slice(11, 16) : ''; }
  function label(iso) { var d = new Date(iso + 'T00:00:00Z'); return (d.getUTCMonth() + 1) + '/' + d.getUTCDate() + '(' + WEEK[d.getUTCDay()] + ')'; }
  function addDays(iso, n) { var d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function md(iso) { return iso ? Number(iso.slice(5, 7)) + '/' + Number(iso.slice(8, 10)) : ''; }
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
    var oj = d.markets[MAIN], ga = d.markets[SUB], out = [];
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

  // ---------- 그리기 (12/15 한눈 홈: 시안/한눈홈2.html) ----------
  // 값·규칙은 예전 그대로 (오르내린 원 = 화면에 보이는 반올림한 두 값의 차이, %는 카톡 글과 같은 반올림). 보이는 모양만 바뀜
  //   위 카드: 한 줄 요약 + 내 품목 / 오른 것 / 내린 것 탭 (줄을 누르면 전날·가락·물량이 펼쳐짐)
  //   아래 칸: 오정 전체 시세를 품목끼리 묶고, 품목 칩으로 거르고, 차례를 바꿈
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function moveOf(r) {
    var d = r.prev != null && r.price != null ? Math.round(r.price) - Math.round(r.prev) : null;
    if ((r.kind === 'up' || r.kind === 'down') && d) return { k: r.kind, d: d };
    if (r.kind === 'flat' || r.kind === 'same' || r.kind === 'up' || r.kind === 'down') return { k: 'same', d: 0 };
    return { k: 'none', d: null };
  }
  function tagHtml(r) {
    var m = moveOf(r);
    if (m.k === 'up' || m.k === 'down') return '<span class="t-tag ' + m.k + '">' + (m.k === 'up' ? '▲ ' : '▼ ') + won(Math.abs(m.d)) + '원</span>';
    if (m.k === 'same') return '<span class="t-tag same">━ 비슷</span>';
    return '<span class="t-tag none">' + (r.price == null ? '기록 없음' : r.prev ? (r.wild ? '규격 확인' : '비교 못 함') : '전날 없음') + '</span>';
  }
  function W(n) { return won(n) + '<span class="u">원</span>'; }
  function spark(r) {
    var m = moveOf(r);
    if (m.k === 'none') return '<svg class="t-spark" aria-hidden="true"></svg>';
    var c = m.k === 'up' ? '#E42939' : m.k === 'down' ? '#2F6FDB' : '#B0B8C1', a = r.prev, b = r.price, hi = Math.max(a, b), lo = Math.min(a, b);
    var y = function (v) { return (hi === lo || m.k === 'same' ? 15 : 4 + 22 * (1 - (v - lo) / (hi - lo))).toFixed(1); };
    return '<svg class="t-spark" viewBox="0 0 50 30" aria-hidden="true"><line x1="5" y1="' + y(a) + '" x2="45" y2="' + y(b) + '" stroke="' + c + '"/><circle r="3" cx="5" cy="' + y(a) + '" fill="#D1D6DB"/><circle r="3.4" cx="45" cy="' + y(b) + '" fill="' + c + '"/></svg>';
  }
  // 위 카드 오른쪽 작은 글: 오르내렸으면 %, 아니면 전날 값 (전날 값·가락 값은 줄을 누르면 펼쳐짐)
  function subTxt(r) { var m = moveOf(r); return (m.k === 'up' || m.k === 'down') && r.pct != null ? '전날보다 ' + r.pct + '%' : prevTxt(r) + (r.prev != null ? '원' : ''); }
  function prevTxt(r) { return r.prev == null ? '전날 기록 없음' : (r.prevOther ? '전날(' + r.prevOther + ') ' : '전날 ') + won(r.prev); }
  function detail(r) {
    var m = moveOf(r), h = '<dl><dt>' + (r.prevOther ? '전날(' + esc(r.prevOther) + ')' : '전날') + ' 평균</dt><dd>' + (r.prev != null ? won(r.prev) + '원' : '기록 없음') + '</dd>';
    if (m.k === 'up' || m.k === 'down') h += '<dt>전날보다</dt><dd class="' + m.k + '">' + (m.d > 0 ? '+' : '−') + won(Math.abs(m.d)) + '원' + (r.pct != null ? ' (' + r.pct + '%)' : '') + '</dd>';
    if (r.garak != null) h += '<dt>' + sk() + ' (같은 규격)</dt><dd>' + won(r.garak) + '원</dd>';
    if (r.qty) h += '<dt>물량</dt><dd>평소의 ' + esc(r.qty) + '</dd>';
    if (r.garak != null && r.price != null) { var g = Math.round(r.price) - Math.round(r.garak); h += '<p class="hint">' + (g ? mk() + '이 ' + sk() + '보다 <em>' + won(Math.abs(g)) + '원 ' + (g < 0 ? '낮아요' : '높아요') + '</em>' : mk() + '과 ' + sk() + '이 <em>같아요</em>') + '</p>'; }
    if (r.key) h += '<a class="go" href="live.html#item=' + encodeURIComponent(r.key) + '">이 품목 시세 자세히 →</a>';
    return h + '</dl>';
  }
  var rowSeq = 0;
  function topRow(r, i, anim) {
    if (r.empty) return '<div class="t-row' + (anim ? ' t-in' : '') + '" style="--d:' + (i * 0.07) + 's"><div class="t-rb" style="cursor:default">' + (window.ItemPic ? ItemPic.html(r.item) : '') +
      '<span class="t-rn"><small>' + esc(r.item) + '</small><b style="font-size:16px;color:var(--ink-2)">' + esc(r.why) + '</b></span></div></div>';
    var id = 'tx' + (++rowSeq), past = r.pastLabel ? ' · ' + r.pastLabel : '';
    return '<div class="t-row' + (anim ? ' t-in' : '') + '" style="--d:' + (i * 0.07) + 's"><button type="button" class="t-rb" aria-expanded="false" aria-controls="' + id + '" data-k="' + esc(r.item + '|' + r.unit) + '">' + (window.ItemPic ? ItemPic.html(r.item) : '') +
      '<span class="t-rn"><small>' + esc(r.item) + ' · ' + esc(unitTxt(r.unit).replace(/\s*상자$/, '')) + past + '</small><b class="num">' + W(r.price) + '</b></span>' + spark(r) +
      '<span class="t-rc">' + tagHtml(r) + '<small>' + subTxt(r) + '</small></span></button>' +
      '<div class="t-rx" id="' + id + '"><div>' + detail(r) + '</div></div></div>';
  }
  var tab = null, mine = null;   // mine: null = 저장한 내 품목 없음, [] = 가져오는 중, [줄…] = 다 받음
  function skel(n) {
    var o = ''; for (var i = 0; i < n; i++) o += '<div class="t-skrow"><span class="sk" style="width:46px;height:46px;border-radius:50%"></span><span style="flex:1"><span class="sk" style="display:block;height:12px;width:40%;margin-bottom:8px"></span><span class="sk" style="display:block;height:20px;width:62%"></span></span><span class="sk" style="width:64px;height:26px"></span></div>';
    return o;
  }
  function listFor(k) {
    if (k === 'mine') return mine;
    if (!shown) return null;
    return shown.rows.filter(function (r) { return moveOf(r).k === k; })
      .sort(function (a, b) { return ((b.pct || 0) - (a.pct || 0)) || (Math.abs(moveOf(b).d) - Math.abs(moveOf(a).d)); }).slice(0, 3);
  }
  function drawTop(anim) {
    var box = $('top'), L = listFor(tab);
    if (tab === 'mine' && !mine) { box.innerHTML = '<div class="t-empty">내 품목을 고르면 여기에 먼저 보여요.<br><a href="alert.html">내 품목 고르기</a></div>'; return; }
    if (!L || (tab === 'mine' && mine.loading)) { box.innerHTML = skel(3); return; }
    if (!L.length) { box.innerHTML = '<p class="t-empty">' + (tab === 'up' ? '오늘 전날보다 오른 품목이 없어요.' : '오늘 전날보다 내린 품목이 없어요.') + '</p>'; return; }
    // 12/16 QA: 3분 새로 받기에도 펼쳐 둔 줄은 펼친 채로
    var openK = Array.prototype.map.call(box.querySelectorAll('.t-rb[aria-expanded="true"]'), function (b) { return b.getAttribute('data-k'); });
    box.innerHTML = L.map(function (r, i) { return topRow(r, i, anim && !reduce); }).join('');
    Array.prototype.forEach.call(box.querySelectorAll('.t-rb[data-k]'), function (b) {
      if (openK.indexOf(b.getAttribute('data-k')) >= 0) { b.setAttribute('aria-expanded', 'true'); b.parentNode.classList.add('open'); }
    });
  }
  $('top').addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.t-rb[aria-expanded]');
    if (!b) return;
    var open = b.getAttribute('aria-expanded') !== 'true';
    b.setAttribute('aria-expanded', open); b.parentNode.classList.toggle('open', open);
  });
  function say() {
    // 내 품목 값을 하나도 못 받았으면(아직 기록 없음·못 가져옴) 오정 전체로 요약한다 (못 받은 걸 '안 바뀜'으로 말하지 않게)
    var got = mine && !mine.loading ? mine.filter(function (r) { return !r.empty; }) : [];
    var el = $('say'), useMine = got.length > 0, L = useMine ? got : shown ? shown.rows : null;
    if (!L) return;
    var u = 0, d = 0; L.forEach(function (r) { var k = moveOf(r).k; if (k === 'up') u++; else if (k === 'down') d++; });
    var n = L.length, who = useMine ? '내 품목 ' + n + '개 중' : mk() + ' 시세 ' + n + '개 중';
    var tail = u && d ? '<span class="up">' + u + '개 올랐고</span> <span class="down">' + d + '개 내렸어요</span>'
      : u ? '<span class="up">' + u + '개 올랐어요</span>' : d ? '<span class="down">' + d + '개 내렸어요</span>' : '전날보다 크게 바뀐 게 없어요';
    el.innerHTML = (n ? who + '<br>' + tail : '오늘 보여 드릴 시세가 없어요') + (shown && shown.sample ? '<small>12/11 실제 기록으로 만든 예시예요</small>' : '');
  }
  var seg = document.querySelector('.t-seg'), pill = seg.querySelector('.pill'), TABS = ['mine', 'up', 'down'];
  function setTab(k, anim) {
    tab = k;
    seg.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-selected', b.dataset.tab === k); b.tabIndex = b.dataset.tab === k ? 0 : -1; });
    pill.style.transform = 'translateX(' + (TABS.indexOf(k) * 100) + '%)';
    $('top').setAttribute('aria-labelledby', 'tb-' + k);
    drawTop(anim);
  }
  seg.addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) setTab(b.dataset.tab, true); });
  seg.addEventListener('keydown', function (e) {
    var i = TABS.indexOf(tab), n = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!n) return; e.preventDefault(); var k = TABS[(i + n + 3) % 3]; setTab(k, true); $('tb-' + k).focus();
  });

  // ---------- 오정 전체 시세: 품목끼리 묶기 · 칩 · 차례 ----------
  var chip = '전체', sortMode = 0, SORTS = ['품목 이름 순', '많이 오른 순', '많이 내린 순'], CUT = 5;
  function kindOf(r) { return String(r.item).split(' ')[0]; }
  function sv(r) { var m = moveOf(r); return m.k === 'up' || m.k === 'down' ? (m.k === 'up' ? 1 : -1) * (r.pct || 0) : 0; }
  function drawChips() {
    var kinds = []; shown.rows.forEach(function (r) { var k = kindOf(r); if (kinds.indexOf(k) < 0) kinds.push(k); });
    kinds.sort(function (a, b) { return a.localeCompare(b, 'ko'); });
    if (kinds.indexOf(chip) < 0) chip = '전체';
    $('chips').innerHTML = kinds.length < 2 ? '' : ['전체'].concat(kinds).map(function (k) {
      return '<button type="button" data-k="' + esc(k) + '" aria-pressed="' + (k === chip) + '"' + (k === '전체' ? ' class="all"' : '') + '>' + (k !== '전체' && window.ItemPic ? ItemPic.html(k) : '') + esc(k) + '</button>';
    }).join('');
  }
  $('chips').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    chip = b.dataset.k; drawChips(); drawAll(); $('chips').querySelector('[data-k="' + chip + '"]').focus();
  });
  $('sort').addEventListener('click', function () { sortMode = (sortMode + 1) % 3; this.querySelector('span').textContent = SORTS[sortMode]; drawAll(); });
  function drawAll() {
    var R = shown.rows.filter(function (r) { return chip === '전체' || kindOf(r) === chip; }), G = {}, order = [];
    R.forEach(function (r) { if (!G[r.item]) { G[r.item] = []; order.push(r.item); } G[r.item].push(r); });
    if (sortMode === 0) order.sort(function (a, b) { return a.localeCompare(b, 'ko'); });
    else order.sort(function (a, b) { var f = function (n) { return Math.max.apply(null, G[n].map(function (r) { return sortMode === 1 ? sv(r) : -sv(r); })); }; return f(b) - f(a); });
    $('rows').innerHTML = order.map(function (n, i) {
      return '<div class="t-grp' + (i >= CUT ? ' extra' : '') + '"><div class="t-gh">' + (window.ItemPic ? ItemPic.html(n) : '') + '<b>' + esc(n) + '</b></div>' + G[n].map(function (r) {
        return '<div class="t-sz"><div class="l1"><span>' + esc(unitTxt(r.unit)) + '</span><b class="num">' + W(r.price) + '</b>' + tagHtml(r) + '</div>' +
          '<div class="l2">' + prevTxt(r) + (r.prev != null ? '원' : '') + (r.garak != null ? ' · ' + sk() + ' ' + won(r.garak) + '원' : '') + (r.qty ? ' · 물량 ' + esc(r.qty) : '') + '</div></div>';
      }).join('') + '</div>';
    }).join('');
    $('board').classList.toggle('noga', shown.rows.every(function (r) { return r.garak == null; }));
    var more = $('moreRows');
    var keepOpen = refreshing && !$('board').classList.contains('cut');   // 12/16 QA: 3분 새로 받기가 '모두 보기'를 접지 않게
    more.hidden = order.length <= CUT;
    setMore(keepOpen && !more.hidden, order.length);
  }
  function setMore(open, n) {
    $('board').classList.toggle('cut', !open);
    $('moreRows').textContent = open ? '접기 ▴' : (n || $('rows').children.length) + '개 품목 모두 보기 ▾';
    $('moreRows').setAttribute('aria-expanded', open);
  }
  $('moreRows').addEventListener('click', function () { setMore($('board').classList.contains('cut')); });
  var drawnOnce = false, refreshing = false;
  function drawRows() {
    if (mineRaw) mineFromRaw();   // 오정 전체 표가 새로 오면 내 품목 줄의 가락 값·물량도 다시 맞춘다
    if (!tab) setTab(mine ? 'mine' : 'up', !drawnOnce); else drawTop(!drawnOnce);
    say(); drawChips(); drawAll();
    drawnOnce = true;
  }

  // 못 가져온 까닭 + 다시 가져오기 (12/13 통합·D3 A3-1)
  function band(on, why) {
    $('band').hidden = !on;
    $('bandWhy').textContent = why || '';
  }
  // 제목·노란 버튼·카톡 화면 제목: 오늘 기록일 때만 '오늘', 아니면 그 날짜 (2차 E1 B1-1 · E2 B2-6 · E3 B3-1)
  function titles(past, lab) {
    $('h-title').textContent = past ? lab + ' 경매 시세' : '오늘 새벽 경매 시세';
    $('kkLabel').textContent = (past ? String(lab).replace(/\(.\)$/, '') : '오늘') + ' 시세 ';   // 12/15 한눈 홈: 버튼이 두 줄이 되지 않게 요일은 뺌 (12/11 시세 표 그림)
    $('kk-title').textContent = (past ? lab : '오늘') + ' 시세 표 그림';
  }
  // 12/18 최종 심사: '오정 08:11'이 줄 끝에서 '오정 / 08:11까지'로 갈라지지 않게, ' · ' 사이 덩어리를 한 묶음으로 (모양은 js/gate.js CSS .nw)
  function keepTogether(el) {
    [].slice.call(el.childNodes).forEach(function (n) {
      if (n.nodeType !== 3 || n.nodeValue.indexOf(' · ') < 0) return;
      var f = document.createDocumentFragment();
      n.nodeValue.split(' · ').forEach(function (p, i) {
        if (i) f.appendChild(document.createTextNode(' · '));
        if (p) { var s = document.createElement('span'); s.className = 'nw'; s.textContent = p; f.appendChild(s); }
      });
      el.replaceChild(f, n);
    });
  }

  function show(s, why) {
    shown = s;
    if (!s.sample) lastReal = s;
    $('all-t').textContent = mk() + ' 전체 시세';
    $('subNote').textContent = sk() === '오정' ? '오정은 같은 규격 대전 값' : '가락은 같은 규격 서울 값';
    $('when').textContent = s.sample ? '예시' : '';   // 12/14: 날짜는 제목 아래 줄에만 (두 번 나오지 않게). 예시일 때만 머리에 '예시'
    var at = [];
    if (s.garakAsOf) at.push('가락 ' + s.garakAsOf);   // 12/16: 가락 먼저 (시세 화면 탭·카드와 같은 순서)
    if (s.ojeongAsOf) at.push('오정 ' + s.ojeongAsOf);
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
    keepTogether($('asof'));
    $('moreLink').textContent = past && todayGarak ? '오늘 가락(서울) 시세 보기 →' : '시세 자세히 →';   // 2차 E1(B1-6)
    $('board').classList.toggle('sample', !!s.sample);
    band(!!s.sample, s.sample ? why || '' : '');
    // 못 가져온 품목 (12/13 통합: D1 A1-6 · D2 A2-2 · D3 A3-2 · D4 A4-3)
    var oj = s.failedOj || [], ga = s.failedGa || [], parts = [];
    if (oj.length) parts.push(MK + ' ' + oj.join('·'));
    if (ga.length && MAIN !== 'garak') parts.push('가락 ' + ga.join('·'));
    $('miss').hidden = !parts.length;
    $('missText').textContent = parts.length ? parts.join(', ') + ' 값은 이번에 aT에서 못 가져왔어요. 기록이 없는 게 아니에요.' : '';
    drawRows();
    if (location.hash === '#kakao') makeText(); // 시세보다 먼저 카톡 화면을 열었으면 지금 글을 만든다 (D1 A1-4, D3 A3-5)
  }
  var noData = '';
  function state(msg, bad, final) {
    var p = '<p class="bstate' + (bad ? ' bad' : '') + '">' + msg + '</p>';
    $('rows').innerHTML = p; $('chips').innerHTML = '';
    if (final) { $('top').innerHTML = '<p class="t-empty">' + msg + '</p>'; $('say').textContent = bad ? '시세를 가져오지 못했어요' : '오늘 보여 드릴 시세가 없어요'; }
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
    table = sampleTable(S);
    show({ date: S.date, label: S.label, sample: true, rows: S.rows, ojeongAsOf: S.ojeongAsOf, garakAsOf: S.garakAsOf }, why);
  }

  // ---------- 불러오기: 오늘 → 없으면 하루씩 6일까지 ----------
  // 답이 없으면 끊는다 (12/13 통합·D3 A3-12, 2차 E4: 32초). cache:'no-store'는 뺐다 (D3 A3-4·D4 A4-1)
  function fetchJson(url) {
    var ctl = window.AbortController ? new AbortController() : null;
    var t = setTimeout(function () { if (ctl) ctl.abort(); }, WAIT_MS);
    // 12/17: 기본 답(/api/live)은 '내 품목'(js/my-items.js)과 한 번만 받아 나눠 쓴다 (같은 화면에서 aT를 두 번 부르지 않게)
    var M = window.MyItems, share = M && M.isMain && M.isMain(url);
    return (share ? M.fetchShared(url, WAIT_MS) : fetch(url, ctl ? { signal: ctl.signal } : {})).then(function (r) {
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
    // 12/17: 하루 한도가 아니라 잠깐 몰린 것 [확인: Vercel 로그 12/17]
    if (e && (e.limited || (e.server && /429|LIMIT|한도/i.test(e.message || '')))) return 'aT에 요청이 잠시 몰려 시세를 못 받았어요.';
    if (e && e.server) return e.status >= 500 ? '시세 서버에 문제가 생겨 시세를 못 받았어요.' : 'aT 시세 자료를 지금 못 받았어요.';
    return navigator.onLine === false ? '인터넷 연결이 안 돼요.' : '인터넷이나 시세 서버 연결이 안 돼요.';
  }
  function get(date) { return fetchJson('api/live' + (date ? '?date=' + date : '')); }
  function hasRows(d) { return d && d.ok && d.markets[MAIN].items.some(function (it) { return it.rows.length; }); }
  function load() {
    if (inArtifact) { useSample('미리 보기 화면이라 예시를 보여 드려요.'); return; }
    if (loading) return;
    // 12/16 앱 설치(PWA): 인터넷이 없으면 aT를 부르지 않고 바로 알린다. 연결되면 아래 'online'에서 다시 부름 (지난 시세를 저장해 두지 않음)
    if (navigator.onLine === false) {
      if (lastReal && loadedAt) keepOld('인터넷이 필요해요'); else useSample('인터넷이 필요해요. 연결되면 오늘 시세를 다시 가져와요.');
      return;
    }
    loading = true;
    var prevToday = today;
    refreshing = !!(lastReal && loadedAt);
    today = null;
    if (failed) $('bandWhy').textContent = '다시 가져오는 중이에요…';
    // 2차 E4(B4-6): 처음 열 때 15초 넘게 걸리면 아직 기다리는 중이라고 바꿔 적는다
    if (!shown && !lastReal) setTimeout(function () { if (loading && !shown && !lastReal) state('aT 기록이 느려 아직 가져오는 중이에요. 30초까지 기다려요…'); }, 15000);
    get(null).then(function step(d) {
      if (!d.ok) { var e = new Error(d.why || '가져오지 못함'); e.server = true; e.limited = !!d.limited; throw e; }
      if (!today) { today = d.date; todayGarak = d.markets.garak.items.some(function (it) { return it.rows.length; }); }
      var foj = failedOf(d.markets[MAIN]), fga = failedOf(d.markets.garak);
      if (hasRows(d)) {
        var m = d.markets;
        failed = false; loadedAt = Date.now(); autoTry = 0; clearTimeout(autoT); autoT = null;
        text = null; textFor = null; textWhy = ''; table = null;   // 다시 가져왔으면 글도 늘 새로 (2차 E2 B2-2: 자정·일요일을 넘겨 지난 장날 값을 다시 받아도)
        var sun = new Date(today + 'T00:00:00Z').getUTCDay() === 0;
        show({ date: d.date, label: label(d.date), rows: rowsOf(d), ojeongAsOf: hm(m.ojeong.asOf), garakAsOf: hm(m.garak.asOf), prevDate: m[MAIN].prevDate,
          failedOj: d.date === today ? foj : [], failedGa: d.date === today ? fga : [] },
          d.date === today ? '' : (sun && MAIN === 'ojeong' ? '일요일이라 ' + MK + ' 기록이 없어요' : '오늘(' + label(today) + ') ' + MK + ' 기록이 아직 없어요'));
        return;
      }
      // 오늘 오정 품목을 aT에서 못 가져온 것이면 지난 날로 거슬러 가지 않는다 (D3 A3-3)
      if (d.date === today && foj.length) { var e2 = new Error('LIMIT ' + foj.join(',')); e2.server = true; throw e2; }
      var back = Math.round((Date.parse(today) - Date.parse(d.date)) / 864e5) + 1;
      if (back > BACK_DAYS) { failed = false; loadedAt = Date.now(); band(false); state('최근 ' + (BACK_DAYS + 1) + '일 동안 ' + MK + ' 경매 기록이 없어요. 쉬는 날이거나 아직 aT에 안 올라왔어요.', false, true); $('asof').textContent = label(today) + ' · 기록 없음'; $('when').textContent = label(today); return; }
      if (back === 1 && !refreshing) state('오늘(' + label(today) + ') ' + MK + ' 기록이 아직 없어 지난 장날 기록을 찾는 중이에요…');
      return get(addDays(today, -back)).then(step);
    }).catch(function (e) {
      var why = whyOf(e), busyAt = e && (e.limited || (e.server && /429|LIMIT/i.test(e.message || '')));
      // 이미 기다리는 중이면(그 사이 탭 전환 등으로 한 번 더 실패) 시간을 늘리지 않고 그대로 둔다
      if (busyAt && !autoT && autoTry < AUTO_MAX) {
        autoTry++;
        autoT = setTimeout(function () { autoT = null; if (failed && !loading && document.visibilityState === 'visible') load(); }, AUTO_MS * autoTry);
      }
      if (busyAt && autoT) why = why.replace(/[.。]\s*$/, '') + '. 잠깐 뒤 저절로 다시 가져와요.';
      if (lastReal && loadedAt) { today = today || prevToday; keepOld(why); }
      else useSample(why);
    }).then(function () { loading = false; refreshing = false; });
  }
  $('again').addEventListener('click', function () { load(); });
  $('missAgain').addEventListener('click', function () { load(); });
  // 인터넷이 돌아오면, 탭으로 돌아왔는데 실패 상태이거나 10분 넘게 지났으면 다시 부른다 (D3 A3-1·A3-11)
  window.addEventListener('online', function () { if (failed) load(); });
  function back2() { if (document.visibilityState === 'visible' && (failed || (loadedAt && Date.now() - loadedAt > STALE_MS))) load(); }
  document.addEventListener('visibilitychange', back2);
  // 12/16: 첫 화면을 켜 둔 동안에도 3분마다 새로 받아 '가락 · 오정 몇 시까지' 줄을 최신으로 (시세 화면과 같은 주기, 서버가 10분 저장해 aT를 더 부르지 않음)
  setInterval(function () { if (document.visibilityState === 'visible' && !loading && !inArtifact && loadedAt) load(); }, 3 * 60 * 1000);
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
    var meta = $('kkMeta'), say = $('kkSay');
    var pre = { set textContent(v) { kkState(v); } };   // 12/15: 안내 글은 그림 자리에 보인다 (글은 '글로 복사'용으로 숨겨 둠)
    say.textContent = '';
    $('kkWarn').hidden = true;
    if (!shown) { meta.textContent = ''; pre.textContent = noData || '시세를 아직 가져오는 중이에요. 가져오면 바로 여기에 표 그림이 나와요.'; return; }
    if (ready()) { fill(); return; }
    pre.textContent = '표 그림을 만드는 중이에요…'; meta.textContent = shown.label + ' 기록';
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
      if (!b.ok || b.date !== want) { textWhy = b.why || '표 그림을 만들지 못했어요.'; pre.textContent = textWhy; return; }
      text = withLink(b.text); textFor = want; textWhy = ''; table = b.table || null;
      if (b.ojeongAsOf) shown.ojeongAsOf = hm(b.ojeongAsOf);
      if (b.garakAsOf) shown.garakAsOf = hm(b.garakAsOf);
      if (location.hash === '#kakao') fill();
    }).catch(function (e) { textBusy = null; if (shown !== mine) return; textWhy = whyOf(e) + ' 잠시 뒤 다시 열어 주세요.'; pre.textContent = textWhy; });
  }
  function fill() {
    $('kkText').textContent = text;
    drawPic();
    var at = [];
    if (shown.garakAsOf) at.push('가락 ' + shown.garakAsOf);
    if (shown.ojeongAsOf) at.push('오정 ' + shown.ojeongAsOf);
    $('kkMeta').textContent = shown.label + ' 기록' + (at.length ? ' · ' + at.join(' · ') + '까지' : '') + (shown.sample ? ' · 예시 그림 (보낼 수 없어요)' : '');
    // 글에 '가져오지 못함'이 있으면 보내기 전에 알린다 (D4 A4-3)
    var miss = [], re = /([^\s:,·]+)\s*\(가져오지 못함\)/g, m;
    while ((m = re.exec(text))) { if (miss.indexOf(m[1]) < 0) miss.push(m[1]); }
    // 2차 E3(B3-4): 보낼 방을 고르기 전에 한 줄. 이 글에는 낙찰가가 그대로 적혀 있다
    if (!shown.sample && !$('kkSay').textContent) $('kkSay').textContent = table ? '낙찰가가 그대로 적힌 그림이에요. 보낼 방을 확인해 주세요.' : '낙찰가가 그대로 적힌 글이에요. 보낼 방을 확인해 주세요.';
    var w = $('kkWarn');
    w.hidden = !miss.length || !!shown.sample;
    w.textContent = miss.length ? 'aT 자료를 잠시 못 받아 빠진 품목: ' + miss.join('·') + '. 10분쯤 뒤 다시 열면 채워질 수 있어요.' : '';
  }
  $('kkMake').addEventListener('click', function () {
    // 2차 E2(B2-7): 화면을 켜 둔 채 10분 넘게 지났으면 표부터 새로 받고, 그 표 날짜로 글을 만든다
    //   (2차 통합: 받아 둔 표는 lastReal 에 남아 있어, 새로 못 받으면 E4 B4-1 대로 그 표를 그대로 둔다)
    if (!failed && loadedAt && Date.now() - loadedAt > STALE_MS) { shown = null; text = null; textFor = null; table = null; load(); }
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
  var SAMPLE_SAY = '예시 그림이라 보내지 않아요(저장·복사도 안 해요). ' + (inArtifact ? '실제 화면에서는 카톡 공유 창에서 보낼 방을 고릅니다.' : '첫 화면의 "다시 가져오기"로 오늘 시세를 받은 뒤 다시 만들어 주세요.');
  // 2차 E2(B2-5)·E4(B4-10): 글이 못 나오는 까닭이 있으면 '만드는 중'이라고 하지 않는다
  function notReady() { $('kkSay').textContent = textWhy ? '보낼 그림이 없어요. 위 안내를 봐 주세요.' : '그림을 아직 만드는 중이에요. 그림이 나오면 다시 눌러 주세요.'; }

  // ---------- 12/15 표 그림 (강사님 피드백: 카톡 시세 글을 줄글 대신 표 모양 그림으로) ----------
  function kkState(msg) {
    var st = $('kkState'); st.textContent = msg || ''; st.hidden = !msg;
    if (msg) $('kkImg').hidden = true;
  }
  // 예시(js/sise-sample.js)는 오정 줄 + 같은 규격 가락 값만 있어서, 그걸로 표 하나를 만든다
  function sampleTable(S) {
    var arrow = function (k) { return k === 'down' ? '↓' : '↑'; };
    return { date: S.date, label: S.label, prevDate: null, garakNote: '같은 규격 가락 평균(등급 합침)', sections: [{ market: 'ojeong', title: '오정시장(대전)', time: S.ojeongAsOf || '', wait: [], miss: [],
      rows: S.rows.map(function (r) {
        var p = String(r.item).split(' ');
        return { kw: p[0], variety: p[1] || p[0], name: r.item, unit: r.unit, gradeTxt: '', avg: r.price, prevAvg: r.prev, kind: r.kind,
          pct: r.pct == null ? null : (r.kind === 'down' ? -r.pct : r.pct), change: '', qtyNote: r.qty ? '물량 ' + r.qty : '', otherPrev: null,
          garak: r.garak ? '가락 ' + won(r.garak) + '원' + (r.gkind === 'up' || r.gkind === 'down' ? ' ' + r.gpct + '%' + arrow(r.gkind) : r.gkind === 'flat' ? ' 비슷' : '') : null };
      }) }] };
  }
  function picKey() { return shown ? shown.date + (shown.sample ? ':예시' : '') + ':' + (text || '').length : ''; }
  function drawPic() {
    var P = window.SisePic, img = $('kkImg');
    if (!P || !table) { kkState('표 그림을 만들 자료가 없어요. 아래 "글로 복사"로 글을 보내 주세요.'); return; }
    var key = picKey();
    if (pic && pic.key === key) { kkState(''); img.hidden = false; return; }
    kkState('표 그림을 그리는 중이에요…');
    var mine = shown, t = table;
    P.fontsReady().then(function () {
      var spec = P.fromTable(t, { past: !!mine.sample || (!!today && t.date !== today), tag: mine.sample ? '예시' : '', sample: !!mine.sample });
      var cv = P.draw(spec);
      return P.toBlob(cv).then(function (b) { return { b: b, cv: cv, spec: spec }; });
    }).then(function (o) {
      if (shown !== mine || table !== t) return;   // 그 사이 표가 바뀌었으면 버린다
      if (pic && pic.url) URL.revokeObjectURL(pic.url);
      var url = o.b ? URL.createObjectURL(o.b) : o.cv.toDataURL('image/png');
      pic = { key: key, blob: o.b, url: o.b ? url : null, src: url, name: P.fileName(t.date) };
      img.src = url;
      img.alt = mine.label + ' 경매 시세 표 그림' + (o.spec.anyMine ? ' (내 품목 먼저)' : '');
      kkState(''); img.hidden = false;
    }).catch(function () { kkState('그림을 그리지 못했어요. 아래 "글로 복사"로 글을 보내 주세요.'); });
  }
  function picReady() { return !!(ready() && pic && pic.key === picKey() && pic.blob); }
  $('kkShare').addEventListener('click', function () {
    if (shown && shown.sample) { $('kkSay').textContent = SAMPLE_SAY; return; }
    if (!picReady()) { notReady(); return; }
    window.SisePic.share(pic.blob, pic.src, pic.name, shown.label + ' 경매 시세').then(function (r) {
      if (r === 'shared') $('kkSay').textContent = '공유 창에서 카톡을 고르면 방에 그림이 올라가요.';
      else if (r === 'saved') $('kkSay').textContent = '이 기기는 바로 올리기가 안 돼서 그림을 저장했어요. 카톡방에서 사진으로 올려 주세요.';
    });
  });
  $('kkSave').addEventListener('click', function () {
    if (shown && shown.sample) { $('kkSay').textContent = SAMPLE_SAY; return; }
    if (!picReady()) { notReady(); return; }
    window.SisePic.save(pic.src, pic.name);
    $('kkSay').textContent = '그림을 저장했어요. 안 보이면 그림을 길게 눌러 "사진에 저장"을 눌러 주세요.';
  });
  // 줄글은 지우지 않고 작은 '글로 복사'로 (글을 바로 붙여 넣던 사람)
  $('kkCopy').addEventListener('click', function () {
    if (!ready()) { notReady(); return; }
    if (shown && shown.sample) { $('kkSay').textContent = SAMPLE_SAY; return; }
    copy().then(function (ok) { $('kkSay').textContent = ok ? '글을 복사했어요. 카톡 단톡방에 붙여 넣으세요.' : '이 기기는 복사가 안 돼요. 표 그림을 저장해 올려 주세요.'; });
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

  // 12/15 한눈 홈: 저장한 '내 품목'(js/my-items.js, 이 휴대폰에만)을 위 카드 '내 품목' 탭에.
  //   값은 품목마다 오정만 받는다 (my-items.js 규칙 그대로, 3분 안에는 다시 부르지 않음).
  //   가락 값·물량은 오정 전체 표에 같은 날 같은 품종·규격 줄이 있을 때만 붙인다.
  //   알림 화면에서 바꾸고 '뒤로' 왔을 때(bfcache)도 새로 그린다
  var mineRaw = null;
  function fromMine(res) {
    var r = res.rows[0];
    if (!r) return { empty: true, key: res.key, item: res.name, why: res.failed ? '잠시 못 가져왔어요' : '오늘 ' + (window.MyItems.MK || '오정') + ' 기록 없음' };
    var o = { key: res.key, item: r.name, unit: r.unit, price: r.price, prev: r.prev, kind: r.kind, pct: r.pct == null ? null : Math.abs(roundEven(r.pct)), wild: r.wild,
      pastLabel: res.date && res.today && res.date !== res.today ? window.MyItems.label(res.date) : '' };
    // 12/16: 내 품목도 가락에서 받으면(MyItems.MKT === MAIN) 아래 같은 줄 찾기로 오정 값·물량만 붙인다
    if (MAIN === 'garak' && window.MyItems.MKT !== MAIN && shown && !shown.sample && shown.date === res.date) {
      var same = null, first = null;
      shown.rows.forEach(function (x) { if (x.item === o.item) { if (!first) first = x; if (x.unit === o.unit) same = x; } });
      var g = same || first;
      if (g) return { key: res.key, item: g.item, unit: g.unit, price: g.price, prev: g.prev, kind: g.kind, pct: g.pct, wild: g.wild, prevOther: g.prevOther, qty: g.qty,
        garak: same ? o.price : g.garak, pastLabel: o.pastLabel };
      return o;
    }
    if (shown && !shown.sample && shown.date === res.date) shown.rows.forEach(function (x) { if (x.item === o.item && x.unit === o.unit) { o.garak = x.garak; o.qty = x.qty; } });
    return o;
  }
  function mineFromRaw() { mine = mineRaw.map(fromMine); }
  function loadMine() {
    var c = window.MyItems && !inArtifact ? window.MyItems.get() : null;
    $('bcsubT').textContent = c && c.items.length ? '내 품목 바꾸기' : '내 품목 고르기';
    if (!c || !c.items.length) { mine = null; mineRaw = null; if (tab === 'mine') drawTop(false); return; }
    mine = []; mine.loading = true; mineRaw = null;
    if (!tab) setTab('mine', false); else if (tab === 'mine') drawTop(false);
    window.MyItems.loadAll(c.items).then(function (all) {
      mineRaw = all; mineFromRaw();
      if (tab === 'mine') drawTop(true);
      say();
    });
  }
  window.addEventListener('pageshow', function (e) { if (e.persisted) loadMine(); });

  // 더보기 (아래 메뉴판 '더보기'와 위 줄 세 개 단추가 같은 판을 엶)
  var moreBox = $('more'), opener = null;
  function openMore(btn) { opener = btn; moreBox.hidden = false; document.documentElement.style.overflow = 'hidden'; $('more-t').focus(); }
  function closeMore() { moreBox.hidden = true; document.documentElement.style.overflow = ''; if (opener) opener.focus(); }
  Array.prototype.forEach.call(document.querySelectorAll('.t-menu'), function (b) { b.addEventListener('click', function () { openMore(b); }); });
  moreBox.addEventListener('click', function (e) { if (e.target.closest('[data-close]')) closeMore(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !moreBox.hidden) closeMore(); });
  // Claude 미리 보기 안에서는 서버가 필요한 화면(시세·영상·안내문)을 정식 주소 새 창으로 (js/tabbar.js 와 같은 규칙)
  if (inArtifact) Array.prototype.forEach.call(document.querySelectorAll('a.ext'), function (a) { a.href = SITE + a.getAttribute('href'); a.target = '_blank'; a.rel = 'noopener'; });

  route();
  loadMine();
  if (!tab) setTab('up', false);
  load();
})();
