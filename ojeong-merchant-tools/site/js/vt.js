// 12/17 아래 메뉴로 화면을 옮길 때 '누르자마자' 반응하게 (사용자: 뚝뚝 끊기고 부자연스러움)
//   전에는 누른 뒤 새 화면을 인터넷에서 받는 동안 옛 화면이 멈춰 있다가 한 번에 바뀌었다.
//   이제: 누르는 즉시 ① 누른 탭이 검은 칸으로 바뀌고 ② 메뉴판 말고 내용이 0.09초에 빠진다.
//   새 화면이 오면 옛 화면은 바로 치우고 새 내용만 살짝 떠오르며 나타난다 (styles/site.css 끝. 두 화면을 겹쳐 비추지 않음: 사용자 "겹쳐 보임").
//   <head>에서 바로 읽는다. 다른 스크립트(pwa.js 의 '바꿔 끼우기' 이동)보다 먼저 클릭을 본다.
// 12/17 연타 (사용자: "하단 메뉴바 계속 누르면 화면 이리 갔다 저리 갔다 하고 버그 생김")
//   잰 결과: 새 화면이 막 나타나는 0.3초(넘김 모션) 동안 누른 탭은 브라우저가 화면 전체(html)로 받아 씹혔고,
//   그 뒤에 누른 탭만 먹어서 마지막에 누른 곳이 아닌 엉뚱한 화면에 멈췄다. 지금 화면 탭을 또 누르면 같은 화면을 통째로 다시 열었다.
//   이제: ① 그때 누른 자리가 메뉴판 칸이면 모션을 건너뛰고 그 칸을 누른 것으로 친다 → 언제 눌러도 마지막에 누른 탭으로 간다
//         ② 지금 화면 탭을 또 누르면 다시 열지 않고 맨 위로 올리기만 ③ 옮기는 중에 또 누르면 처음 검은 칸 기억은 그대로 (되돌릴 때 맞게)
(function () {
  'use strict';
  var d = document.documentElement, prev = null, timer = 0, FLAG = 'oj.tabNav';
  // 넘김 모션이 안 되는 폰: 탭으로 막 넘어온 화면이면 내용이 떠오르며 나타나게 (styles/site.css html.oj-enter)
  function fresh() {
    var t = 0;
    try { t = +sessionStorage.getItem(FLAG) || 0; sessionStorage.removeItem(FLAG); } catch (err) { /* 모름 */ }
    return t && Date.now() - t < 4000;
  }
  function enter() { d.classList.add('oj-enter'); setTimeout(function () { d.classList.remove('oj-enter'); }, 600); }
  var vt = null;   // 지금 돌고 있는 넘김 모션
  if ('onpagereveal' in window) {
    window.addEventListener('pagereveal', function (e) {
      if (e.viewTransition) {
        vt = e.viewTransition;
        vt.finished.then(function () { vt = null; }, function () { vt = null; });
        if (vt.ready) vt.ready.catch(function () { /* 연타로 모션이 끊겨도 오류로 남기지 않음 */ });
        if (vt.updateCallbackDone) vt.updateCallbackDone.catch(function () { /* 12/18 최종 심사: 'Page already revealed'로 끊길 때 콘솔 빨간 오류가 남던 것 */ });
      }
      if (fresh() && !e.viewTransition) enter();
    });
  } else if (fresh()) enter();
  // ① 넘김 모션·화면이 드러나기 전에는 누른 곳이 메뉴판이어도 대상이 html 로 온다 → 자리로 칸을 찾아 그 칸을 누른 것으로
  //    메뉴판이 아직 안 만들어졌을 때(화면 받는 중) 누른 자리는 적어 두었다가 판이 생기면 바로 본다
  var late = null;
  function pick(x, y) {
    var bar = document.querySelector('.t-tabs');
    if (!bar) return null;
    return [].filter.call(bar.querySelectorAll('a[href], button'), function (b) {
      var r = b.getBoundingClientRect();
      return r.width && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    })[0] || null;
  }
  function press(b) {
    if (vt) try { vt.skipTransition(); } catch (err) { /* 이미 끝남 */ }
    b.click();
  }
  function lateGo() {
    var l = late; late = null;
    var b = l && Date.now() - l.t < 1500 && pick(l.x, l.y);
    if (b) press(b);
  }
  document.addEventListener('click', function (e) {
    if ((e.target !== d && e.target !== document.body) || (!e.clientX && !e.clientY)) return;
    if (!document.querySelector('.t-tabs')) {
      if (document.readyState === 'loading') late = { x: e.clientX, y: e.clientY, t: Date.now() };
      return;
    }
    var b = pick(e.clientX, e.clientY);
    if (!b) return;
    e.preventDefault(); e.stopImmediatePropagation();
    press(b);
  }, true);
  document.addEventListener('DOMContentLoaded', function () { if (late) setTimeout(lateGo, 0); });
  function norm(p) { return p.replace(/\/index\.html?$/, '/'); }
  function off(x) { x.classList.remove('on'); x.removeAttribute('aria-current'); }
  function restore() {
    d.classList.remove('oj-leaving');
    clearTimeout(timer);
    if (!prev) return;
    var bar = document.querySelector('.t-tabs');
    if (bar) [].forEach.call(bar.querySelectorAll('.on, [aria-current=page]'), off);
    prev.forEach(function (p) { if (p[1]) p[0].classList.add('on'); if (p[2]) p[0].setAttribute('aria-current', 'page'); });
    prev = null;
  }
  document.addEventListener('click', function (e) {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target.closest && e.target.closest('.t-tabs a[href], .t-more a[href]');
    if (!a || a.target || a.hasAttribute('download')) return;
    var to = new URL(a.getAttribute('href'), location.href);
    if (to.origin !== location.origin) return;
    var bar = a.closest('.t-tabs');
    if (norm(to.pathname) === norm(location.pathname)) {
      // ② 지금 화면 탭: 다시 열지 않고 맨 위로 (다른 # 칸으로 가는 링크·더보기 판 링크는 그대로)
      if (bar && (!to.hash || to.hash === location.hash)) { e.preventDefault(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
      return;
    }
    if (bar) {
      // 다른 화면은 .on, 홈은 aria-current 로 검은 칸을 그린다 → 둘 다 옮긴다
      var now = [].slice.call(bar.querySelectorAll('.on, [aria-current=page]'));
      // ③ 이미 옮기는 중이면 처음 기억(원래 검은 칸)은 두고 지금 칸만 끈다
      if (!prev) prev = now.map(function (x) { return [x, x.classList.contains('on'), x.getAttribute('aria-current') === 'page']; });
      now.forEach(off);
      a.classList.add('on'); a.setAttribute('aria-current', 'page');
    }
    d.classList.add('oj-leaving');
    try { sessionStorage.setItem(FLAG, String(Date.now())); } catch (err) { /* 못 하면 그냥 */ }
    clearTimeout(timer);
    timer = setTimeout(restore, 8000);   // 어떤 까닭으로 화면이 안 바뀌면 되돌림
  });
  // 뒤로 가기로 이 화면이 그대로 되살아나면(bfcache) 원래대로
  window.addEventListener('pageshow', function (e) { if (e.persisted) restore(); });
})();
