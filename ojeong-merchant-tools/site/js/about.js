// 발표 자료: 유저플로우 탭 (고른 탭만 Tab 키로 들어가고, 화살표로 옮김)
(function () {
  'use strict';
  var tabs = Array.prototype.slice.call(document.querySelectorAll('.seg [role=tab]'));
  var panel = document.getElementById('flow');
  function select(tab, focus) {
    tabs.forEach(function (t) {
      var on = t === tab;
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.tabIndex = on ? 0 : -1;
    });
    var img = panel.querySelector('img');
    img.src = tab.dataset.src; img.alt = tab.dataset.alt;
    panel.setAttribute('aria-labelledby', tab.id);
    if (focus) tab.focus();
  }
  tabs.forEach(function (t, i) {
    t.addEventListener('click', function () { select(t); });
    t.addEventListener('keydown', function (e) {
      var n = null;
      if (e.key === 'ArrowRight') n = tabs[(i + 1) % tabs.length];
      else if (e.key === 'ArrowLeft') n = tabs[(i + tabs.length - 1) % tabs.length];
      else if (e.key === 'Home') n = tabs[0];
      else if (e.key === 'End') n = tabs[tabs.length - 1];
      if (n) { e.preventDefault(); select(n, true); }
    });
  });
})();
