// 정산 화면 '예시로 해 보기' 이른 누름 (12/13 D1): 약한 인터넷(3G)에서는 버튼이 보이고 3~4초 뒤에야 js/try.js 가 온다.
// 그 사이에 누른 것을 기억해 두었다가 try.js 가 오면 바로 시작한다. 화면에 '불러오는 중'을 적어 눌린 줄 알게 한다.
// 이 화면은 CSP(script-src 'self') 때문에 인라인 스크립트를 못 써서, 머리에 async 로 작은 파일 하나를 둔다.
(function () {
  'use strict';
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest && e.target.closest('#tryGo');
    if (!b || window.__tryReady) return;
    window.__tryEarly = 1;
    var s = document.getElementById('trySay');
    if (s) s.textContent = '예시를 불러오는 중이에요…';
  }, true);
})();
