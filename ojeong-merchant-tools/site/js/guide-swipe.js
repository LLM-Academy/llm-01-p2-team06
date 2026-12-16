// 12/16 따라 하기 그림 (시안 B): 옆으로 넘길 때 아래 점 표시
(function () {
  'use strict';
  document.querySelectorAll('.gv-swipe').forEach(function (ol) {
    var dots = ol.nextElementSibling && ol.nextElementSibling.classList.contains('gv-dots') ? ol.nextElementSibling.querySelectorAll('i') : [];
    if (!dots.length) return;
    var items = ol.children;
    function on() {
      var w = items[0].getBoundingClientRect().width + 12, k = Math.round(ol.scrollLeft / w);
      if (ol.scrollLeft + ol.clientWidth >= ol.scrollWidth - 4) k = items.length - 1;
      for (var i = 0; i < dots.length; i++) dots[i].classList.toggle('on', i === k);
    }
    ol.addEventListener('scroll', on, { passive: true });
    on();
  });
})();
