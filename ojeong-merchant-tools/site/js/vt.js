// 12/17 아래 메뉴로 화면을 옮길 때 '누르자마자' 반응하게 (사용자: 뚝뚝 끊기고 부자연스러움)
//   전에는 누른 뒤 새 화면을 인터넷에서 받는 동안 옛 화면이 멈춰 있다가 한 번에 바뀌었다.
//   이제: 누르는 즉시 ① 누른 탭이 검은 칸으로 바뀌고 ② 메뉴판 말고 내용이 0.09초에 빠진다.
//   새 화면이 오면 옛 화면은 바로 치우고 새 내용만 살짝 떠오르며 나타난다 (styles/site.css 끝. 두 화면을 겹쳐 비추지 않음: 사용자 "겹쳐 보임").
//   <head>에서 바로 읽는다. 다른 스크립트(pwa.js 의 '바꿔 끼우기' 이동)보다 먼저 클릭을 본다.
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
  if ('onpagereveal' in window) {
    window.addEventListener('pagereveal', function (e) { if (fresh() && !e.viewTransition) enter(); });
  } else if (fresh()) enter();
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
    if (to.origin !== location.origin || norm(to.pathname) === norm(location.pathname)) return;   // 같은 화면 안 # 이동은 그대로
    var bar = a.closest('.t-tabs');
    if (bar) {
      // 다른 화면은 .on, 홈은 aria-current 로 검은 칸을 그린다 → 둘 다 옮긴다
      prev = [].map.call(bar.querySelectorAll('.on, [aria-current=page]'), function (x) { return [x, x.classList.contains('on'), x.getAttribute('aria-current') === 'page']; });
      prev.forEach(function (p) { off(p[0]); });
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
