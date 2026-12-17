// 12/16 홈 화면 설치 웹앱(PWA) — 의도: docs/intent/ojeong-pwa-install.md
//   1) 인터넷 없이도 열리게 service worker(sw.js) 등록 (모든 화면)
//   1b) 12/17 다시 켤 때(화면에 돌아올 때) 새 버전이 있으면 저절로 새로 고침 (쓰는 중이면 미룸)
//   2) 인터넷이 끊기면 맨 위에 '인터넷이 필요해요' 한 줄 (모든 화면, 다시 연결되면 사라짐)
//   2b) 12/17 홈·시세·영상·안내문·정산은 손대는 동안 화면 꺼짐 막기 (5분 손 안 대면 놓음)
//   3) 첫 화면 아래 작은 '앱으로 설치' 버튼 (#pwaGet). 처음 들어올 때 저절로 뜨는 창은 없다.
//      갤럭시 크롬: 설치 창(beforeinstallprompt) · 아이폰: '공유 → 홈 화면에 추가 → 추가' 그림 안내 (#pwaHow)
//      카톡 안 창: 설치가 안 되니 다른 브라우저로 열라고 안내 · 이미 앱으로 열었으면 버튼을 숨긴다.
//   4) 12/17 아래 메뉴·더보기로 화면을 옮길 때 방문 기록을 쌓지 않는다 (진짜 앱처럼 뒤로 한 번이면 홈, 홈에서 한 번 더면 닫힘)
//      홈 → 다른 화면: 그대로 한 칸 쌓음 (기록 = 홈 + 지금 화면)
//      다른 화면 → 다른 화면: 지금 칸을 바꿔 끼움 (location.replace) · 다른 화면 → 홈: 바로 뒤가 홈이면 뒤로, 아니면 바꿔 끼움
//      화면 안 단계(홈 #kakao 등)·화면 안 링크는 지금처럼 한 칸씩. 자바스크립트가 없으면 보통 링크로 동작.
//      history.state.ojBase = 바로 뒤 칸이 홈 · ojViaMenu = 메뉴로 바꿔 끼워 온 칸 (js/nav.js 가 '← 뒤로'·'… 열기'에서 봄)
(function () {
  'use strict';
  var KEY = 'oj.menuBase';
  function isHome(p) { return /\/(index\.html?)?$/.test(p); }
  function sameOrigin(u) { try { return new URL(u).origin === location.origin; } catch (e) { return false; } }
  var here = location.pathname;
  function setState(patch) {
    var st = {}, k, old = history.state;
    if (old && typeof old === 'object') for (k in old) st[k] = old[k];
    for (k in patch) st[k] = patch[k];
    try { history.replaceState(st, ''); } catch (e) { /* 못 하면 그냥 */ }
  }
  var base = null;   // 바로 뒤 칸이 홈인지 (홈에서는 쓰지 않음)
  if (!isHome(here)) {
    var st = history.state || {}, flag = null;
    try { flag = JSON.parse(sessionStorage.getItem(KEY) || 'null'); sessionStorage.removeItem(KEY); } catch (e) { flag = null; }
    var nav = (performance.getEntriesByType && performance.getEntriesByType('navigation')[0]) || {};
    if (flag && flag.to === here && Date.now() - flag.t < 15000) { base = !!flag.base; setState({ ojBase: base, ojViaMenu: true }); }
    else if (typeof st.ojBase === 'boolean') base = st.ojBase;
    else if (nav.type !== 'back_forward' && nav.type !== 'reload' && document.referrer && sameOrigin(document.referrer) && isHome(new URL(document.referrer).pathname)) { base = true; setState({ ojBase: true }); }
    // 같은 화면 안 # 이동(예: 더보기 '구글 시트 자동 채우기' = settle.html#sheet)으로 새 칸이 생기면 그 칸 바로 뒤는 홈이 아니다
    window.addEventListener('hashchange', function () {
      if (!(history.state && typeof history.state.ojBase === 'boolean')) setState({ ojBase: false });
    });
  }
  // 12/17 연타: 홈으로 '뒤로' 가는 중(아직 이 화면)에 다른 탭을 또 누르면 뒤로 가기는 멈출 수 없다
  //   → 그 탭을 적어 두고(oj.nextTab) 홈이 나타나자마자 그 탭으로 간다. 마지막에 누른 탭으로 가게 (js/vt.js 연타 처리와 짝)
  var NEXT = 'oj.nextTab', backing = false;
  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target.closest && e.target.closest('.t-tabs a[href], .t-more a[href]');
    if (!a || a.target || a.hasAttribute('download')) return;
    var to = new URL(a.getAttribute('href'), location.href);
    if (to.origin !== location.origin || to.pathname === here) return;   // 같은 화면 안 # 이동은 그대로
    if (isHome(here)) return;                                            // 홈 → 다른 화면: 한 칸 쌓음
    e.preventDefault();
    if (backing) {
      try { if (isHome(to.pathname)) sessionStorage.removeItem(NEXT); else sessionStorage.setItem(NEXT, JSON.stringify({ to: to.pathname + to.hash, t: Date.now() })); } catch (err) { /* 못 하면 홈에 머묾 */ }
      return;
    }
    var behindHome = !!(history.state && history.state.ojBase === true);   // 지금 칸 바로 뒤가 홈인지
    if (isHome(to.pathname) && behindHome) { backing = true; try { sessionStorage.removeItem(NEXT); } catch (err) { /* 없음 */ } history.back(); return; }
    if (!isHome(to.pathname)) { try { sessionStorage.setItem(KEY, JSON.stringify({ to: to.pathname, base: behindHome, t: Date.now() })); } catch (err) { /* 못 하면 표시 없이 */ } }
    location.replace(to.href);
  });
  window.addEventListener('pageshow', function () {
    backing = false;
    var n = null;
    try { n = JSON.parse(sessionStorage.getItem(NEXT) || 'null'); sessionStorage.removeItem(NEXT); } catch (e) { n = null; }
    if (!n || !isHome(here) || Date.now() - n.t > 3000) return;
    var go = [].filter.call(document.querySelectorAll('.t-tabs a[href]'), function (x) { var u = new URL(x.href, location.href); return u.pathname + u.hash === n.to || u.pathname === n.to.split('#')[0]; })[0];
    if (go) setTimeout(function () { go.click(); }, 0);
  });
})();

(function () {
  'use strict';
  var inArtifact = /claude|anthropic|usercontent/.test(location.hostname);
  var framed = false;
  try { framed = window.top !== window.self; } catch (e) { framed = true; }
  if (inArtifact || framed || !/^https?:$/.test(location.protocol)) return;

  var standalone = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  var ua = navigator.userAgent || '';
  var ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  var kakao = /KAKAOTALK/i.test(ua);
  var $ = function (id) { return document.getElementById(id); };

  // ---------- 1) service worker ----------
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || /^(localhost|127\.0\.0\.1)$/.test(location.hostname))) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () { /* 못 하면 그냥 웹으로 */ });
    });
    upgrade();
  }

  // ---------- 1b) 12/17 다시 켤 때 새 버전이면 저절로 새로 고침 ----------
  //   아이폰 홈 화면 앱은 닫아도 뒤에 살아 있어서, 다시 누르면 예전 화면을 이어서 보여 준다.
  //   그래서 화면에 돌아올 때마다(1분에 한 번까지) 새 sw.js 가 있는지 묻고, 새 버전이 자리 잡으면 화면을 새로 고친다.
  //   글을 쓰는 중·적어 둔 글·고른 사진이 있으면(예시 포함) 새로 고치지 않고, 다음에 돌아왔을 때 비어 있으면 그때 고친다.
  function upgrade() {
    var sw = navigator.serviceWorker, had = !!sw.controller, pending = false, asked = 0, away = false, KEY = 'oj.swReload';
    // 처음 열고 2초 뒤 칸 값을 적어 둔다 (정산 날짜처럼 화면이 스스로 채우는 값은 '쓴 것'이 아님)
    var base = typeof WeakMap === 'function' ? new WeakMap() : null;
    function fields() { return document.querySelectorAll('textarea, input'); }
    function plain(el) { return !/^(button|submit|reset|hidden|checkbox|radio|range|color|file)$/i.test(el.type || ''); }
    window.addEventListener('load', function () { setTimeout(function () { if (base) fields().forEach(function (el) { if (plain(el)) base.set(el, el.value); }); }, 2000); });
    // 화면 안 버튼을 눌렀으면(예시 정산 결과·예시 영상 등) 그 결과를 보는 중일 수 있다 → 30분 넘게 떠나 있던 게 아니면 고치지 않음
    var touched = 0, hiddenAt = 0, LONG = 30 * 60 * 1000;
    document.addEventListener('click', function (e) {
      var t = e.target.closest && e.target.closest('button, summary, label, [role=button], [role=tab]');
      if (t && !t.closest('.t-tabs, .t-more, #pwaHow, .pwa-get')) touched = Date.now();
    }, true);
    document.addEventListener('visibilitychange', function () { if (document.visibilityState !== 'visible') hiddenAt = Date.now(); });
    function busy() {
      if (touched && !(hiddenAt > touched && Date.now() - hiddenAt > LONG)) return true;
      var a = document.activeElement;
      if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && plain(a)) return true;
      var f = fields(), i, el, was;
      for (i = 0; i < f.length; i++) {
        el = f[i];
        if (el.type === 'file') { if (el.files && el.files.length) return true; continue; }
        if (!plain(el)) continue;
        was = base && base.has(el) ? base.get(el) : el.defaultValue;
        if (el.value !== was) return true;
      }
      return false;
    }
    window.OjPwa = { busy: busy };   // 시험(시안/앱설치/새버전확인.mjs)에서 봄
    function reload() {
      if (busy()) { pending = true; return; }
      var last = 0;
      try { last = +sessionStorage.getItem(KEY) || 0; } catch (e) { /* 모름 */ }
      if (Date.now() - last < 30000) return;   // 같은 일로 거듭 새로 고치지 않게
      try { sessionStorage.setItem(KEY, String(Date.now())); } catch (e) { /* 못 하면 그냥 */ }
      location.reload();
    }
    sw.addEventListener('controllerchange', function () {
      if (!had) { had = true; return; }   // 처음 설치될 때는 새로 고치지 않음
      // 12/17 화면·코드를 저장본 먼저 쓰게 바꿈(sw.js): 새 배포 직후 방금 연 화면은 옛 버전일 수 있다.
      //   → 연 지 15초 안이면(아직 쓰기 전) 바로 새 버전으로 새로 고친다. 그보다 오래 보던 화면은 그대로 두고 다음 탭 이동 때부터 새 화면.
      // 다른 앱에 갔다 온 화면(아이폰이 이어 보여 주는 예전 화면)은 예전처럼 고친다. (쓰는 중이면 reload() 가 미룸)
      if (away || performance.now() < 15000) reload();
    });
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState !== 'visible') { away = true; return; }
      if (pending) { reload(); return; }
      if (!had || navigator.onLine === false || Date.now() - asked < 60000) return;
      asked = Date.now();
      sw.getRegistration().then(function (r) { if (r) return r.update(); }).catch(function () { /* 다음에 */ });
    });
  }

  // ---------- 2) 인터넷 없음 한 줄 ----------
  var off = null;
  function net() {
    if (navigator.onLine === false) {
      if (!off) {
        off = document.createElement('p');
        off.className = 'pwa-off';
        off.setAttribute('role', 'status');
        off.innerHTML = '<b>인터넷이 필요해요</b> 시세 받기·AI 읽기는 인터넷이 되면 돼요. 예시는 그대로 해 볼 수 있어요.';
        document.body.insertBefore(off, document.body.firstChild);
      }
    } else if (off) { off.remove(); off = null; }
  }
  window.addEventListener('online', net);
  window.addEventListener('offline', net);
  if (document.body) net(); else document.addEventListener('DOMContentLoaded', net);

  // ---------- 2b) 12/17 화면 꺼짐 막기 (홈·시세·영상·안내문·정산) ----------
  //   새벽 시장에서 시세를 보거나 영상·정산을 만드는 동안 폰 화면이 꺼지지 않게 (Screen Wake Lock).
  //   배터리를 아끼려고 5분 동안 손대지 않으면 놓아 주고, 다시 만지면 다시 잡는다. 화면을 떠나면 브라우저가 알아서 놓는다.
  //   지원하지 않는 폰(오래된 아이폰 등)·거절되면 아무 일도 하지 않는다.
  (function () {
    if (!('wakeLock' in navigator) || !window.isSecureContext) return;
    var page = (location.pathname.split('/').pop() || 'index.html').replace(/\.html?$/, '') || 'index';
    if (!/^(index|live|reel|card|settle)$/.test(page)) return;
    var lock = null, asking = false, idle = 0, IDLE_MS = 5 * 60 * 1000;
    function hold() {
      if (lock || asking || document.visibilityState !== 'visible') return;
      asking = true;
      navigator.wakeLock.request('screen').then(function (l) {
        lock = l; asking = false;
        l.addEventListener('release', function () { if (lock === l) lock = null; });
      }, function () { asking = false; /* 거절(배터리 절약 모드 등): 그냥 둔다 */ });
    }
    function letGo() { if (lock) { var l = lock; lock = null; l.release().catch(function () {}); } }
    function touched() { clearTimeout(idle); idle = setTimeout(letGo, IDLE_MS); hold(); }
    ['pointerdown', 'keydown', 'scroll'].forEach(function (t) { window.addEventListener(t, touched, { passive: true, capture: true }); });
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') touched(); });
    touched();
  })();

  // ---------- 3) 첫 화면 '앱으로 설치' ----------
  var box = $('pwaGet'), btn = $('pwaBtn'), how = $('pwaHow');
  if (!box || !btn) return;
  if (standalone) return;   // 이미 앱으로 열었음
  var deferred = null;
  function showBtn() { box.hidden = false; }

  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();          // 저절로 뜨는 설치 띠를 막고, 버튼을 누를 때만 띄운다
    deferred = e;
    showBtn();
  });
  window.addEventListener('appinstalled', function () {
    deferred = null;
    btn.hidden = true;
    var s = $('pwaSay'); if (s) s.textContent = '설치했어요. 홈 화면의 \'오늘 오정\'을 눌러 여세요.';
  });
  if (ios || kakao) showBtn();   // 아이폰·카톡 안 창은 설치 창이 없으니 안내로

  var lastFocus = null;
  function openHow(kind) {
    if (!how) return;
    how.querySelectorAll('[data-for]').forEach(function (el) { el.hidden = el.getAttribute('data-for') !== kind; });
    lastFocus = document.activeElement;
    how.hidden = false;
    var h = $('pwaHowT'); if (h) h.focus();
  }
  function closeHow() { if (!how || how.hidden) return; how.hidden = true; if (lastFocus && lastFocus.focus) lastFocus.focus(); }
  if (how) {
    how.addEventListener('click', function (e) { if (e.target.closest('[data-close]')) closeHow(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeHow(); });
  }

  btn.addEventListener('click', function () {
    if (deferred && !ios && !kakao) {
      var d = deferred; deferred = null;   // 한 번만 쓸 수 있음. 닫으면 다음에 브라우저가 다시 줄 때 다시
      try { var p = d.prompt(); if (p && p.catch) p.catch(function () { openHow('other'); }); return; } catch (e) { /* 아래 안내로 */ }
    }
    openHow(kakao ? (ios ? 'kakao-ios' : 'kakao-and') : ios ? 'ios' : 'other');
  });
})();
