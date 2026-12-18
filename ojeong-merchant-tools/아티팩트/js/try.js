// 영상·정산 화면 맨 위 '예시로 해 보기' (12/13): 이미 있는 예시 자료로 결과를 바로 보여 준다. 새 계산·새 기능 없음.
//   영상: 12/10 대추방울토마토 사진 1장 → 완성 영상(assets/reel-pile.mp4)과 카톡 글. 보내기는 예시라 하지 않는다.
//   (12/14: 상자 사진이 남의 블로그 사진이라 빼고, 영상도 상자 장면을 잘라 7초로 줄임)
//   정산: '예시 파일로 해 보기'(assets/sample 두 파일)를 눌러 넣고, 계산이 끝나면 결과 칸으로 내려간다.
//   영상을 직접 다 만든 뒤에는 '이 물건으로 카톡 안내문도 만들기'가 품목 이름을 안내문 화면에 넘긴다.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var go = $('tryGo'), say = $('trySay');
  var smooth = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
  var pg = document.body.className;

  if (/pg-reel/.test(pg)) {
    if (go) go.addEventListener('click', function () {
      var out = $('tryOut'), vid = $('tryVid');
      out.hidden = false; go.hidden = true; go.setAttribute('aria-expanded', 'true');
      out.scrollIntoView({ behavior: smooth, block: 'start' });
      if (vid) { vid.preload = 'auto'; var p = vid.play(); if (p && p.catch) p.catch(function () { /* 눌러서 보면 됨 */ }); }
    });
    var send = $('trySend');
    if (send) send.addEventListener('click', function () {
      say.textContent = '예시라서 보내지 않았어요. 내 영상은 아래에서 만든 뒤 마지막 칸에서 거래처 그룹을 골라 카톡으로 보내요.';
    });
    var to = $('toCard');
    if (to) to.addEventListener('click', function () {
      var it = $('item') && $('item').value.trim();
      to.href = 'card.html' + (it ? '?item=' + encodeURIComponent(it) : '');
    });
  }

  if (/pg-settle/.test(pg) && go) {
    var waiting = false, timer = null;
    function done() {
      if (!waiting) return;
      clearTimeout(timer);
      timer = setTimeout(function () {
        waiting = false; go.disabled = false; go.textContent = '예시로 다시 해 보기';
        say.textContent = '예시 파일 두 개(낙찰 내역·판매 장부)로 계산했어요. 아래 "오늘 정산 · 영수증"에서 순이익과 거래처 영수증 글을 보세요.';
        var res = document.querySelector('.result');
        if (res) res.scrollIntoView({ behavior: smooth, block: 'start' });
      }, 300);
    }
    document.addEventListener('settle:computed', done);
    // 2차 E4(B4-5): 예시 파일을 못 받았으면 45초를 기다리지 않고 바로 알린다
    var FAIL = '예시 파일을 못 불러왔어요. 인터넷을 확인하고 다시 눌러 주세요. 아래 "예시 숫자로 해 보기"는 인터넷 없이도 돼요.';
    document.addEventListener('settle:samplefail', function () { if (!waiting) return; waiting = false; go.disabled = false; say.textContent = FAIL; });
    // 12/13 D1: 약한 인터넷(3G)에서는 엑셀 읽기 도구(약 0.9MB)를 받는 데 20초 넘게 걸린다.
    //   8초에 '못 불러왔어요'로 끝내지 않고, 받는 중이라고 알리며 계속 기다렸다가 결과로 내려간다.
    //   진짜 실패(파일·도구를 못 받음)는 settle-file-ui 의 알림 칸(#say)이 이미 알려 주므로 45초까지만 기다린다.
    function start() {
      var f = $('fileSample');
      if (!f || waiting) return;
      waiting = true; go.disabled = true; say.textContent = '예시 파일을 넣고 계산하는 중이에요…';
      f.click();
      setTimeout(function () { if (waiting) say.textContent = '인터넷이 느려 예시 파일을 불러오는 중이에요. 30초쯤 걸릴 수 있어요. 화면을 켜 두세요…'; }, 8000);
      setTimeout(function () { if (waiting) { waiting = false; go.disabled = false; say.textContent = FAIL; } }, 45000);
    }
    window.__tryReady = true;
    go.addEventListener('click', start);
    if (window.__tryEarly) start(); // 화면 글이 다 오기 전에 누른 것 (settle.html 버튼의 onclick)
  }
})();
