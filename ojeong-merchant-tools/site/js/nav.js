// 모든 화면 왼쪽 위 '← 뒤로' (12/13 A6): 이 사이트 안에서 왔으면 앞 화면으로, 카톡 링크 등으로 바로 열었으면 첫 화면으로.
// 자바스크립트가 없어도 링크(index.html)라서 첫 화면으로 간다. 아래 탭·위 메뉴는 없앴다.
(function () {
  'use strict';
  function sameRef() {
    try { return !!document.referrer && new URL(document.referrer).origin === location.origin; } catch (err) { return false; }
  }
  // 2차 E4(B4-4): 따라 하기 화면의 '… 열기' 버튼이 방금 지나온 화면이면 새로 열지 않고 뒤로 (적어 둔 것이 그대로)
  var moved = false, len = history.length;
  window.addEventListener('hashchange', function () { moved = true; });
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('.go a[href]');
    if (!a || moved || history.length !== len || !sameRef()) return;
    if (history.state && history.state.ojViaMenu) return;   // 12/17: 아래 메뉴로 바꿔 끼워 온 화면이면 바로 뒤 칸이 지나온 화면이 아님 (js/pwa.js)
    var to = new URL(a.getAttribute('href'), location.href), from = new URL(document.referrer);
    if (to.pathname === from.pathname && !to.hash) { e.preventDefault(); history.back(); }
  });
  var b = document.querySelector('a.back');
  if (!b) return;
  b.addEventListener('click', function (e) {
    var same = false;
    try { same = !!document.referrer && new URL(document.referrer).origin === location.origin; } catch (err) { /* 모름 */ }
    var st = history.state || {};
    // 12/17: 아래 메뉴로 바꿔 끼워 왔으면 바로 뒤 칸이 홈일 때만 뒤로, 아니면 링크대로 첫 화면 (js/pwa.js)
    if (st.ojViaMenu) { if (st.ojBase === true) { e.preventDefault(); history.back(); } return; }
    if (same && history.length > 1) { e.preventDefault(); history.back(); }
  });
})();
