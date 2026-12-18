// 12/15 한눈: 맨 위에 붙는 단계 줄 (홍보 영상 · 카톡 안내문). 시안/한눈_전체/reel.html
//   <nav class="hn-stepnav"><a href="#칸id">① 사진</a>…</nav>
//   - 누르면 그 칸으로 (아직 숨은 칸이면 흐리게, 누르면 안내만)
//   - 지금 보는 칸에 표시(aria-current), 지나온 칸은 막대가 주황
(function () {
  'use strict';
  var nav = document.querySelector('.hn-stepnav');
  if (!nav) return;
  var links = Array.prototype.slice.call(nav.querySelectorAll('a[href^="#"]'));
  function target(a) { return document.getElementById(a.getAttribute('href').slice(1)); }
  function hiddenOf(el) { return !el || !!el.closest('[hidden]'); }
  var smooth = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
  var ticking = false;
  function update() {
    ticking = false;
    var line = (nav.getBoundingClientRect().bottom || 0) + 80, cur = -1;
    links.forEach(function (a, i) {
      var el = target(a), off = hiddenOf(el);
      a.classList.toggle('later', off);
      a.setAttribute('aria-disabled', off ? 'true' : 'false');
      if (!off && el.getBoundingClientRect().top <= line) cur = i;
    });
    if (cur < 0) cur = 0;
    links.forEach(function (a, i) {
      if (i === cur) a.setAttribute('aria-current', 'step'); else a.removeAttribute('aria-current');
      a.classList.toggle('past', i <= cur);
    });
    // 칩 목차(소개 화면): 지금 칸 칩이 안 보이면 옆으로 밀어 보여 줌
    var row = nav.querySelector('.wrap'), on = links[cur];
    if (row && on && row.scrollWidth > row.clientWidth) {
      var l = on.offsetLeft - row.offsetLeft, r = l + on.offsetWidth;
      if (l < row.scrollLeft || r > row.scrollLeft + row.clientWidth) row.scrollLeft = Math.max(0, l - 16);
    }
  }
  function soon() { if (!ticking) { ticking = true; requestAnimationFrame(update); } }
  nav.addEventListener('click', function (e) {
    var a = e.target.closest('a'); if (!a) return;
    e.preventDefault();
    var el = target(a);
    if (hiddenOf(el)) { a.title = '앞 칸을 마치면 열려요'; nav.setAttribute('data-say', '앞 칸을 마치면 열려요'); setTimeout(function () { nav.removeAttribute('data-say'); }, 1600); return; }
    var y = el.getBoundingClientRect().top + window.pageYOffset - nav.offsetHeight - 12;
    window.scrollTo({ top: y, behavior: smooth });
  });
  addEventListener('scroll', soon, { passive: true });
  addEventListener('resize', soon);
  // 숨은 칸이 열리면(영상 4·5·6 칸) 다시 그림
  new MutationObserver(soon).observe(document.querySelector('main') || document.body, { attributes: true, attributeFilter: ['hidden'], subtree: true });
  update();
})();
