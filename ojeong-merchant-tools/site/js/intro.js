// 12/16 시작 화면 (시안/시작화면/intro.html 의 B 새벽 남색 + 주황 크롬을 사용자가 고름. docs/intent/ojeong-start-intro.md)
// 사이트를 '새로 열 때'만 홈 위에 띄운다: 카톡 링크·홈 화면 아이콘으로 연 첫 장. 사이트 안에서 홈으로 돌아오면 안 뜬다.
//   새로 열었는지 = 이 탭(창)에서 처음 연 페이지인지 (sessionStorage: 카톡 안 창·새 탭·앱 아이콘은 새로 시작).
//   주소 끝 ?intro 는 늘 띄움 (발표용). 움직임 줄이기 설정이면 장면은 그대로, 나타났다 사라지기만.
//   화면이 안 보이는 동안(뒤쪽 탭)은 멈춰 두었다가 보이면 처음부터 흐른다.
// 홈 시세는 뒤에서 그대로 불러 두어, '시작하기'를 누르면 바로 보인다.
(function () {
  var KEY = 'ojeong.introSeen', q = new URLSearchParams(location.search), force = q.has('intro');
  var seen = false;
  try { seen = sessionStorage.getItem(KEY) === '1'; sessionStorage.setItem(KEY, '1'); } catch (e) { seen = false; }
  var inArtifact = /claude|anthropic|usercontent/.test(location.hostname);
  var internal = false;   // 다른 화면에서 '홈'을 눌러 온 것 (같은 사이트에서 넘어옴)
  try { internal = !!document.referrer && new URL(document.referrer).origin === location.origin; } catch (e) { internal = false; }
  if (!force && (seen || internal || location.hash || inArtifact)) return;
  var html = document.documentElement;
  html.classList.add('intro-on');
  var MARKUP = "<div id=\"intro\" role=\"dialog\" aria-label=\"오늘 오정 소개\">\n  <div class=\"oi-band oi-t\"></div><div class=\"oi-band oi-b\"></div><div class=\"oi-streaks\"></div>\n\n  <p class=\"oi-hud oi-tl oi-mono\">OJEONG · 오늘 오정<br>DAWN AUCTION TOOL</p>\n  <p class=\"oi-hud oi-bl oi-mono\">대전 오정 250001<br>서울 가락 110001</p>\n  <p class=\"oi-hud oi-br oi-mono\">aT 공공 경매 기록<br>휴대폰 하나로</p>\n  \n  <!-- 1 훅 -->\n  <section class=\"oi-sc\" style=\"--in:0s;--out:3.1s\">\n    <p class=\"oi-type oi-mono\" data-type=\"> 03:30  대전 오정시장\"></p>\n    <h1 class=\"oi-chrome oi-hook\"><span class=\"oi-split\" style=\"--d:.55s\">새벽 경매</span><br><span class=\"oi-split\" style=\"--d:.95s\">끝나면,</span></h1>\n    <div class=\"oi-strikes\">\n      <span class=\"oi-st\" style=\"--d:1.45s\">가락 시세 찾아보기</span>\n      <span class=\"oi-st\" style=\"--d:1.7s\">밤에 장부 적기</span>\n      <span class=\"oi-st\" style=\"--d:1.95s\">홍보 글 따로 쓰기</span>\n    </div>\n  </section>\n\n  <!-- 2 시세 -->\n  <section class=\"oi-sc\" style=\"--in:3.35s;--out:5.75s\">\n    <p class=\"oi-lab oi-mono\" style=\"--d:3.4s\"><b>01</b>오늘 시세<span class=\"oi-ln\"></span></p>\n    <h2 class=\"oi-chrome oi-giant\"><span class=\"oi-split\" style=\"--d:3.5s\">시세</span></h2>\n    <p class=\"oi-sub oi-up\" style=\"--d:3.95s\">가락 · 오정 새벽 경매 평균,<br><em>열자마자 오르내림까지</em></p>\n    <div class=\"oi-tick oi-up\" style=\"--d:4.15s\">\n      <div class=\"oi-nm\"><span><img src=\"assets/art/fruit-strawberry.webp\" alt=\"\">딸기 설향 1kg 상자</span><span class=\"oi-mono\" style=\"font-size:11px;opacity:.7\">오정</span></div>\n      <div class=\"oi-row\"><span class=\"oi-price\" data-roll=\"13,075\" style=\"--d:4.25s\"></span><span class=\"oi-pct\" style=\"--d:4.25s\">▲ 22%</span></div>\n      <p class=\"oi-src oi-mono\">12/11 오정 · aT 경매 기록 (실제 값)</p>\n    </div>\n  </section>\n\n  <!-- 3 영상 -->\n  <section class=\"oi-sc\" style=\"--in:6s;--out:8.35s\">\n    <div class=\"oi-tilt\" style=\"--d:6.05s\">\n      <div style=\"--i:0\"><img src=\"assets/art/fruit-tomato.webp\" alt=\"\"></div><div style=\"--i:1\"><img src=\"assets/art/fruit-strawberry.webp\" alt=\"\"></div><div style=\"--i:2\"><img src=\"assets/art/home-reel-warm.webp\" alt=\"\"></div><div style=\"--i:3\"><img src=\"assets/art/fruit-apple.webp\" alt=\"\"></div>\n      <div style=\"--i:4\"><img src=\"assets/art/fruit-tangerine.webp\" alt=\"\"></div><div style=\"--i:5\"><img src=\"assets/art/fruit-pear.webp\" alt=\"\"></div><div style=\"--i:6\"><img src=\"assets/art/fruit-tomato.webp\" alt=\"\"></div><div style=\"--i:7\"><img src=\"assets/art/home-reel-warm.webp\" alt=\"\"></div>\n    </div>\n    <div style=\"margin-top:-210px\">\n      <p class=\"oi-lab oi-mono\" style=\"--d:6.1s\"><b>02</b>홍보 영상<span class=\"oi-ln\"></span></p>\n      <h2 class=\"oi-chrome oi-giant\"><span class=\"oi-split\" style=\"--d:6.2s\">영상</span></h2>\n      <p class=\"oi-two oi-up\" style=\"--d:6.7s\">사진 넣고, <b>영상 받고.</b></p>\n      <p class=\"oi-sub oi-up\" style=\"--d:6.95s;margin-top:8px\"><em>거래처 카톡방에 바로 보내요</em></p>\n    </div>\n  </section>\n\n  <!-- 4 정산 -->\n  <section class=\"oi-sc\" style=\"--in:8.6s;--out:11s\">\n    <p class=\"oi-lab oi-mono\" style=\"--d:8.65s\"><b>03</b>오늘 정산<span class=\"oi-ln\"></span></p>\n    <h2 class=\"oi-chrome oi-giant\"><span class=\"oi-split\" style=\"--d:8.75s\">정산</span></h2>\n    <div class=\"oi-strikes\" style=\"margin-top:8px\"><span class=\"oi-st\" style=\"--d:9.15s\">밤마다 손으로 적던 장부</span></div>\n    <div class=\"oi-flow\">\n      <span class=\"oi-it\" style=\"--d:9.6s\"><img src=\"assets/art/settle-kakao-warm.webp\" alt=\"\">카톡 주문</span>\n      <span class=\"oi-ar\" style=\"--d:9.75s\">+</span>\n      <span class=\"oi-it\" style=\"--d:9.85s\"><img src=\"assets/art/settle-photo-warm.webp\" alt=\"\">낙찰 영수증</span>\n      <span class=\"oi-ar\" style=\"--d:10s\">→</span>\n      <span class=\"oi-it\" style=\"--d:10.1s\"><span class=\"oi-net\">순이익</span></span>\n    </div>\n  </section>\n\n  <!-- 5 끝 -->\n  <section class=\"oi-sc oi-last\" style=\"--in:11.25s\">\n    <h2 class=\"oi-chrome oi-mark\"><span class=\"oi-split\" style=\"--d:11.3s\">오늘 오정</span></h2>\n    <p class=\"oi-tag oi-up\" style=\"--d:11.95s\">새벽 시장 일을, 휴대폰 하나로.<em>시세 · 홍보 영상 · 정산</em></p>\n    <div class=\"oi-feats\" style=\"--d:12.2s\"><span style=\"--i:0\">01 시세</span><span style=\"--i:1\">02 영상</span><span style=\"--i:2\">03 정산</span></div>\n  </section>\n  <button type=\"button\" class=\"oi-go\" id=\"introGo\" style=\"--d:.5s\">시작하기</button>\n  <div class=\"oi-vig\"></div><div class=\"oi-grain\"></div>\n</div>";
  function build() {
    var box = document.createElement('div'); box.innerHTML = MARKUP;
    var root = box.firstElementChild; document.body.insertBefore(root, document.body.firstChild);
    // 글자를 한 자씩 (크롬은 글자마다 칠함)
    root.querySelectorAll('.oi-split').forEach(function (el) {
      var t = el.textContent, i = 0; el.textContent = '';
      Array.from(t).forEach(function (c) {
        if (c === ' ') { el.appendChild(document.createTextNode(' ')); return; }
        var s = document.createElement('span'); s.className = 'oi-ch'; s.textContent = c; s.style.setProperty('--i', i++); el.appendChild(s);
      });
      el.setAttribute('aria-label', t);
    });
    root.querySelectorAll('[data-type]').forEach(function (el) {
      Array.from(el.getAttribute('data-type')).forEach(function (c, i) {
        var s = document.createElement('span'); s.className = 'oi-k'; s.textContent = c === ' ' ? '\u00a0' : c; s.style.setProperty('--i', i); el.appendChild(s);
      });
      var cur = document.createElement('span'); cur.className = 'oi-cur'; el.appendChild(cur);
    });
    // 숫자 굴림: 자리마다 0~9를 두 바퀴 세워 두고 끝 숫자에서 멈춤 (12/11 오정 aT 실제 기록)
    root.querySelectorAll('[data-roll]').forEach(function (el) {
      var i = 0, v = el.getAttribute('data-roll');
      Array.from(v).forEach(function (c) {
        if (!/\d/.test(c)) { var p = document.createElement('span'); p.textContent = c; el.appendChild(p); return; }
        var dg = document.createElement('span'); dg.className = 'oi-dg'; dg.setAttribute('aria-hidden', 'true');
        var st = document.createElement('span'); st.style.setProperty('--n', 10 + Number(c)); st.style.setProperty('--i', i++);
        for (var k = 0; k < 20; k++) { var d = document.createElement('i'); d.textContent = k % 10; st.appendChild(d); }
        dg.appendChild(st); el.appendChild(dg);
      });
      var u = document.createElement('span'); u.className = 'oi-u'; u.textContent = '원'; el.appendChild(u);
      el.setAttribute('aria-label', v + '원');
    });
    // 보일 때만 흐르게: 숨은 동안 멈춤 (12/16 '오늘 오정만 떠요' — 늦게 보면 이미 끝 장면이었음)
    function hold() { root.classList.toggle('oi-hold', document.visibilityState === 'hidden'); }
    hold(); document.addEventListener('visibilitychange', hold);
    var done = false;
    function enter() {
      if (done) return; done = true;
      root.classList.add('oi-leave');
      setTimeout(function () { root.remove(); html.classList.remove('intro-on'); var h = document.querySelector('.brand'); if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); } }, 600);
    }
    root.querySelector('#introGo').addEventListener('click', enter);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') enter(); });
    root.querySelector('#introGo').focus({ preventScroll: true });   // 12/16: 시작하기는 처음부터 아래에 고정 (건너뛰기는 겹쳐서 뺌)
    // 확인용: ?intro&introT=밀리초 로 그 순간에 멈춤 (녹화 도구는 window.seek 로 넘김)
    if (q.has('introT')) document.fonts.ready.then(function () {
      window.seek = function (ms) { root.getAnimations({ subtree: true }).forEach(function (a) { a.pause(); a.currentTime = ms; }); };
      window.seek(Number(q.get('introT'))); window.READY = true;
    });
  }
  if (document.body) build(); else document.addEventListener('DOMContentLoaded', build);
})();
