// 12/15 한눈: 따라 하기를 '한 단계씩 넘겨 보는 카드' + 단원별 진행 막대로 (시안/한눈_전체/guide.html)
//   - 단계는 아래 글(ol.steps > li 의 h3 · 첫 문단 · 버튼)을 그대로 읽어 온다. 글을 고치면 카드도 같이 바뀜
//   - "했어요"를 누른 단계는 이 휴대폰(localStorage)에만 남는다. 서버로 보내지 않음
//   - 아래 글 전체는 그대로 둔다 ('글로 전부 보기')
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var box = $('hnNow'), list = $('hnLessons');
  if (!box || !list) return;
  var KEY = 'ojeong.guideDone';
  var LESSONS = [
    { id: 'home', name: '휴대폰 첫 화면에 붙여 두기', c: 'c4' },
    { id: 'sise', name: '오늘 시세 읽기', c: 'c1' },
    { id: 'settle', name: '오늘 정산하기', c: 'c3' },
    { id: 'reels', name: '홍보 영상 만들기', c: 'c2' },
    { id: 'card', name: '거래처 카톡 안내문', c: 'c5' }
  ];
  LESSONS.forEach(function (L) {
    var sec = $(L.id);
    L.steps = sec ? Array.prototype.slice.call(sec.querySelectorAll('ol.steps > li')).filter(function (li) { return li.querySelector('h3'); }) : [];
  });
  LESSONS = LESSONS.filter(function (L) { return L.steps.length; });
  var done = {};
  try { done = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { done = {}; }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(done)); } catch (e) { /* 기억 못 해도 됨 */ } }
  function key(L, i) { return L.id + ':' + (i + 1); }
  function count(L) { var n = 0; L.steps.forEach(function (_, i) { if (done[key(L, i)]) n++; }); return n; }
  var cur = 0, step = 0;
  // 처음 열면: 아직 안 끝난 첫 단원의 안 한 첫 단계
  (function () {
    for (var a = 0; a < LESSONS.length; a++) {
      var L = LESSONS[a];
      for (var b = 0; b < L.steps.length; b++) if (!done[key(L, b)]) { cur = a; step = b; return; }
    }
  })();
  if (location.hash) LESSONS.forEach(function (L, a) { if ('#' + L.id === location.hash) { cur = a; step = 0; } });

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function drawNow() {
    var L = LESSONS[cur], li = L.steps[step], n = L.steps.length;
    $('hnNowT').textContent = L.name;
    $('hnNowCnt').textContent = (step + 1) + ' / ' + n;
    $('hnNowBar').style.width = Math.round((step + 1) / n * 100) + '%';
    $('hnNowNo').textContent = '단계 ' + (step + 1);
    $('hnNowH').innerHTML = li.querySelector('h3').innerHTML;
    var p = li.querySelector(':scope > div > p, :scope > div > .phones');
    var body = $('hnNowP');
    body.innerHTML = '';
    if (p) body.appendChild(p.cloneNode(true));
    var go = li.querySelector(':scope > div > .go');
    if (go) body.appendChild(go.cloneNode(true));
    var k = key(L, step), on = !!done[k];
    var chk = $('hnNowChk');
    chk.setAttribute('aria-pressed', on);
    chk.textContent = on ? '✓ 했어요' : '이 단계 했어요';
    $('hnPrev').disabled = step === 0 && cur === 0;
    $('hnNext').textContent = step < n - 1 ? '다음' : (cur < LESSONS.length - 1 ? '다음 단원' : '처음으로');
    $('hnNowMore').href = '#' + L.id;
  }
  function drawList() {
    var all = 0, fin = 0;
    list.innerHTML = LESSONS.map(function (L, a) {
      var c = count(L), n = L.steps.length; all++; if (c === n) fin++;
      return '<button type="button" class="hn-lesson' + (a === cur ? ' on' : '') + '" data-l="' + a + '"' + (a === cur ? ' aria-current="true"' : '') + '>' +
        '<span class="ic ' + L.c + '" aria-hidden="true">' + (c === n ? '✓' : (a + 1)) + '</span>' +
        '<span class="tx"><b>' + esc(L.name) + '</b><span class="pb" aria-hidden="true"><i style="width:' + Math.round(c / n * 100) + '%"></i></span></span>' +
        '<span class="ct">' + c + ' / ' + n + '</span></button>';
    }).join('');
    $('hnLessonSub').textContent = fin + ' / ' + all + ' 끝';
    // 아래 글에도 했어요 표시
    LESSONS.forEach(function (L) { L.steps.forEach(function (li, i) { li.classList.toggle('hn-done', !!done[key(L, i)]); }); });
  }
  function move(d) {
    var L = LESSONS[cur];
    step += d;
    if (step >= L.steps.length) { cur = (cur + 1) % LESSONS.length; step = 0; }
    else if (step < 0) { if (cur > 0) { cur--; step = LESSONS[cur].steps.length - 1; } else step = 0; }
    drawNow(); drawList();
  }
  $('hnPrev').addEventListener('click', function () { move(-1); });
  $('hnNext').addEventListener('click', function () { move(1); });
  $('hnNowChk').addEventListener('click', function () {
    var k = key(LESSONS[cur], step);
    if (done[k]) delete done[k]; else done[k] = 1;
    save(); drawNow(); drawList();
  });
  list.addEventListener('click', function (e) {
    var b = e.target.closest('[data-l]'); if (!b) return;
    cur = +b.getAttribute('data-l'); step = 0;
    var L = LESSONS[cur];
    for (var i = 0; i < L.steps.length; i++) if (!done[key(L, i)]) { step = i; break; }
    drawNow(); drawList();
    box.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  });
  $('hnReset').addEventListener('click', function () { done = {}; save(); drawNow(); drawList(); });
  // 옆으로 밀어서 넘기기
  var sx = null, sy = 0;
  box.addEventListener('touchstart', function (e) { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  box.addEventListener('touchend', function (e) {
    if (sx == null) return;
    var dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy; sx = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) move(dx < 0 ? 1 : -1);
  });
  box.hidden = false; $('hnLessonBox').hidden = false;
  drawNow(); drawList();
})();
