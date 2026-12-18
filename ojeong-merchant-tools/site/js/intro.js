// 12/16 시작 화면 v2 (docs/intent/ojeong-start-intro-v2.md). 앞 판(새벽 남색 + 주황 크롬, 약 6초)은 백업/261216_시작화면v2전/
// 9장면 · 약 31초: 새벽 경매 끝 → '딸기' 검색 → 가락·오정 비교 → 사진이 홍보 영상으로 → 카톡 단톡방 → 정산 순이익
//   → 내 품목 표 그림 → 앱 화면 격자 → '오늘 오정'. 숫자는 모두 실제 기록에서 가져옴:
//   시세·비교·표 = js/sise-sample.js 의 12/11 aT 기록 (딸기 설향 1kg 상자 오정 13,075원 ▲22% · 전날 10,693원, 가락 15,491원 ▲43% 등)
//   정산 = 정산 화면 "예시 숫자로 해 보기"(settle.js SAMPLE_BUY·SAMPLE_SALES, 기타 비용 150,000원)를 계산한 값 (실제 장사 숫자 아님이라고 적음)
// 사이트를 '새로 열 때'만 홈 위에 띄운다: 카톡 링크·홈 화면 아이콘으로 연 첫 장. 사이트 안에서 홈으로 돌아오면 안 뜬다.
//   새로 열었는지 = 이 탭(창)에서 처음 연 페이지인지 (sessionStorage: 카톡 안 창·새 탭·앱 아이콘은 새로 시작).
//   주소 끝 ?intro 는 늘 띄움 (발표용). 움직임 줄이기 설정이면 장면은 그대로, 나타났다 사라지기만.
//   화면이 안 보이는 동안(뒤쪽 탭)은 멈춰 두었다가 보이면 이어서 흐른다.
// 홈 시세는 뒤에서 그대로 불러 두어, '시작하기'를 누르면 바로 보인다.
// 12/17 로그인해야 들어감 (docs/intent/ojeong-login.md): 로그인하지 않았으면(js/gate.js 가 html.lg-need 를 붙임)
//   이 시작 화면을 늘 띄우고, '시작하기' 자리에 '카카오로 시작하기'를 둔다. 아래 작은 버튼은 '시범 코드로 들어가기'(발표장 비상용).
//   로그인하기 전에는 닫히지 않는다. 다른 화면에서 로그인 안 한 채 오면 gate.js 가 ?back=그 화면 을 붙여 이리로 보낸다.
// 12/16: 홈 오른쪽 위 '30초 소개'(#introReplay, 12/17 이름 바꿈)를 누르면 언제든 1장면부터 다시 띄운다. 닫으면 초점은 그 버튼으로.
(function () {
  var KEY = 'ojeong.introSeen', q = new URLSearchParams(location.search), force = q.has('intro');
  var seen = false;
  try { seen = sessionStorage.getItem(KEY) === '1'; sessionStorage.setItem(KEY, '1'); } catch (e) { seen = false; }
  var inArtifact = /claude|anthropic|usercontent/.test(location.hostname);
  var internal = false;   // 다른 화면에서 '홈'을 눌러 온 것 (같은 사이트에서 넘어옴)
  try { internal = !!document.referrer && new URL(document.referrer).origin === location.origin; } catch (e) { internal = false; }
  var auto = force || !(seen || internal || location.hash || inArtifact);   // 저절로 띄울지 (안 띄워도 다시보기 버튼은 씀)
  var html = document.documentElement;
  if (auto) html.classList.add('intro-on');

  // 장면 시작 시각(초). 진행 막대도 이 값으로 채움
  var IN = [0, 3.8, 7.8, 11.4, 15.2, 18.6, 22.4, 26.0, 29.6], LAST = 2.4;
  // 12/16 재확인: 장면 사이에 빈 화면이 0.3~0.4초씩 생겨 뚝뚝 끊겨 보였음 →
  //   앞 장면은 다음 장면 0.45초 전부터 0.6초 동안 흐려지며 빠지고, 다음 장면 글자·카드는 적어 둔 시각보다 0.2초 먼저 겹쳐 들어옴
  var EARLY = 0.2;
  function sc(n, cls, body) {
    var out = n < IN.length ? IN[n] - 0.45 : 0, start = n > 1 ? IN[n - 1] - 0.25 : 0;
    if (n > 1) body = body.replace(/(--[dabm]:)([\d.]+)s/g, function (m, k, v) { return k + (Number(v) - EARLY).toFixed(2) + 's'; })
      .replace(/(linear )([\d.]+)s forwards/g, function (m, k, v) { return k + (Number(v) - EARLY).toFixed(2) + 's forwards'; });
    return '<section class="oi-sc oi-s' + n + (cls ? ' ' + cls : '') + '" style="--in:' + start.toFixed(2) + 's' + (out ? ';--out:' + out.toFixed(2) + 's' : '') + '">' + body + '</section>';
  }
  function kick(no, t, d) { return '<p class="oi-kick" style="--d:' + d + 's"><b>' + no + '</b>' + t + '</p>'; }
  function tt(lines, d, step) {
    return '<h2 class="oi-tt">' + lines.map(function (l, i) { return '<span class="oi-mk"><span style="--d:' + (d + i * (step || 0.18)).toFixed(2) + 's">' + l + '</span></span>'; }).join('') + '</h2>';
  }
  var ICON_SEARCH = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>';
  var ICON_CHAT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4.5c4.7 0 8.5 2.9 8.5 6.5s-3.8 6.5-8.5 6.5c-.8 0-1.6-.1-2.3-.2L5.5 19.5l1-3.3C4.6 15 3.5 13.1 3.5 11c0-3.6 3.8-6.5 8.5-6.5z"/></svg>';
  var ICON_RCPT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.5h12v17l-2-1.3-2 1.3-2-1.3-2 1.3-2-1.3-2 1.3z"/><path d="M9 8.5h6M9 12h6M9 15.5h3.5"/></svg>';
  var ICON_GO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h13M13 6.5l5.5 5.5-5.5 5.5"/></svg>';
  var ICON_KAKAO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5c-5 0-9 3.1-9 7 0 2.5 1.7 4.7 4.2 6l-1 3.6c-.1.3.3.6.6.4l4.2-2.8c.3 0 .7.1 1 .1 5 0 9-3.1 9-7s-4-7.3-9-7.3z"/></svg>';
  function needLogin() { return html.classList.contains('lg-need'); }
  function backPath() {
    var b = q.get('back') || '/';
    return /^\/(?![\/\\])[A-Za-z0-9._\-\/]{0,80}$/.test(b) && b.indexOf('..') < 0 ? b : '/';
  }
  var toLoginMode = null;   // 떠 있는 시작 화면을 로그인 모양으로 바꾸는 함수 (build 안에서 채움)
  var SRC = '<b>aT 공공 경매 기록</b> · 평균 낙찰가 · 판매가 아님';

  var prog = '<div class="oi-prog" aria-hidden="true">' + IN.map(function (t, i) {
    var len = i + 1 < IN.length ? IN[i + 1] - t : LAST;
    return '<i style="--d:' + t + 's;--len:' + len.toFixed(2) + 's"></i>';
  }).join('') + '</div>';

  var MARKUP = '<div id="intro" role="dialog" aria-label="오늘 오정 소개"><div class="oi-col">' + prog +
    // 1 새벽 경매가 끝남: 빛나는 지평선 위 제목
    sc(1, '', '<div class="oi-hz" style="--d:.15s"></div><div class="oi-in">' +
      '<p class="oi-type oi-mono" data-type="새벽 6시쯤 · 대전 오정시장" style="--d:.3s"></p>' +
      tt(['새벽 경매가', '끝났어요.'], .95, .2) +
      '<p class="oi-sub" style="--d:1.9s">오늘 값은 올랐을까, 내렸을까?</p></div>') +
    // 2 '딸기'를 치면 시세 카드
    sc(2, '', kick('01', '오늘 시세', 3.85) + tt(['품목만 치면', '<em>오늘 시세</em>가 바로'], 3.95) +
      '<div class="oi-search oi-wp" style="--d:4.25s">' + ICON_SEARCH + '<span class="oi-tp">' +
        '<span class="oi-ph" style="--a:4.4s;--b:4.85s">품목 이름</span><span style="--a:4.85s;--b:5s">ㄸ</span><span style="--a:5s;--b:5.15s">따</span>' +
        '<span style="--a:5.15s;--b:5.35s">딸</span><span style="--a:5.35s;--b:5.5s">딸ㄱ</span><span style="--a:5.5s">딸기</span></span></div>' +
      '<div class="oi-card oi-res oi-wp" style="--d:5.8s"><div class="oi-nm"><span class="oi-pic"><img src="assets/art/fruit-strawberry.webp" alt=""></span>' +
        '<div><p>딸기 설향 · 1kg 상자</p><p style="font-weight:500;color:var(--ink3);font-size:12.5px;margin-top:3px">대전 오정 · 12/11(금)</p></div></div>' +
        '<div class="oi-row"><span class="oi-num" data-roll="13,075" style="--d:5.95s"></span>' +
        '<div class="oi-ch oi-fu" style="--d:6.9s"><span class="oi-chip oi-up">▲ 2,382원</span><p>전날보다 22%</p></div></div>' +
        '<p class="oi-src oi-fu" style="--d:6.5s">' + SRC + '</p></div>') +
    // 3 가락과 오정 비교 (같은 규격)
    sc(3, '', kick('02', '가락과 비교', 7.85) + tt(['서울 가락과', '<em>나란히</em> 봐요'], 7.95) +
      '<div class="oi-card oi-cmp oi-wp" style="--d:8.35s"><h3>딸기 설향 1kg 상자 · 12/11(금)</h3>' +
        '<div class="oi-bar"><div class="oi-bl">대전 오정<b>13,075<small>원</small></b></div><div class="oi-tr"><i style="--w:84.4%;--c:var(--acc);--d:8.6s"></i></div><span class="oi-pc oi-up">▲ 전날보다 22%</span></div>' +
        '<div class="oi-bar"><div class="oi-bl">서울 가락<b>15,491<small>원</small></b></div><div class="oi-tr"><i style="--w:100%;--c:#8B95A1;--d:8.75s"></i></div><span class="oi-pc oi-up">▲ 전날보다 43%</span></div>' +
        '<p class="oi-gap oi-fu" style="--d:9.8s">같은 상자, 가락이 2,416원 높았어요</p>' +
        '<p class="oi-src oi-fu" style="--d:10s">' + SRC + '</p></div>') +
    // 4 사진 두 장 → 홍보 영상 (예시 영상은 딸기 사진 2장으로 만듦. 보이는 사진은 그 첫 장, 다음은 영상 첫 장면)
    sc(4, '', kick('03', '홍보 영상', 11.45) + tt(['사진 두 장이', '<em>홍보 영상</em>으로'], 11.55) +
      '<div class="oi-stage4"><div class="oi-frame oi-wp" style="--d:11.9s;--m:12.95s">' +
        '<img src="assets/photo-strawberry-1-720.webp" alt=""><img class="oi-poster" src="assets/reel-strawberry-poster-540.webp" alt="">' +
        '<span class="oi-tag" style="animation:oi-off .3s linear 12.95s forwards">사진 2장</span>' +
        '<span class="oi-tag oi-t2 oi-fu2" style="--d:13.45s">홍보 영상</span>' +
        '<span class="oi-play oi-fu2" style="--d:13.45s"><i style="--d:13.45s"></i></span></div></div>' +
      '<p class="oi-sub" style="--d:13.6s;text-align:center">글자·음악 넣은 세로 영상으로 만들어요</p>') +
    // 5 거래처 단톡방에 카톡 말풍선
    sc(5, '', kick('04', '카톡 보내기', 15.25) + tt(['거래처 단톡방에', '<em>한 번에</em> 보내요'], 15.35) +
      '<div class="oi-chat oi-wp" style="--d:15.7s"><div class="oi-ch-h">거래처 단톡방<span>오늘</span></div>' +
        '<div class="oi-msg oi-fu" style="--d:16s"><div class="oi-vid"><img src="assets/reel-strawberry-poster-540.webp" alt=""></div></div>' +
        '<div class="oi-msg oi-fu" style="--d:16.45s"><div class="oi-bub">경매에서 골라 온 딸기예요.<br>주문·문의는 전화 주세요</div></div>' +
        '<div class="oi-msg oi-you oi-fu" style="--d:17.2s"><span class="oi-who">거래처 가 (식당)</span><div class="oi-bub">내일 아침에 받을게요</div></div></div>') +
    // 6 정산: 판 금액 − 원가 − 쓴 돈 = 순이익 (정산 화면 예시 장부)
    sc(6, '', kick('05', '정산', 18.65) + tt(['밤마다 적던 장부,', '<em>순이익</em>까지 바로'], 18.75) +
      '<div class="oi-ins"><span class="oi-fu" style="--d:19.05s">' + ICON_CHAT + '주문 카톡</span><i class="oi-op oi-fu" style="--d:19.15s;font-style:normal">+</i>' +
        '<span class="oi-fu" style="--d:19.25s">' + ICON_RCPT + '영수증 사진</span></div>' +
      '<div class="oi-card oi-bill oi-wp" style="--d:19.45s">' +
        '<div class="oi-li oi-fu" style="--d:19.6s">판 금액<b>1,785,000원</b></div>' +
        '<div class="oi-li oi-fu" style="--d:19.75s">판 것의 매입 원가<b>− 1,465,500원</b></div>' +
        '<div class="oi-li oi-fu" style="--d:19.9s">쓴 돈<b>− 150,000원</b></div><hr>' +
        '<div class="oi-net oi-fu" style="--d:20.05s"><p>오늘 순이익<small class="oi-fu" style="--d:21.2s">이익률 9.5%</small></p><span class="oi-num" data-roll="169,500" style="--d:20.15s"></span></div>' +
        '<p class="oi-src oi-fu" style="--d:20.7s">정산 화면 <b>예시 숫자</b>로 계산 · 실제 장사 숫자 아님</p></div>') +
    // 7 내 품목만 골라 표 그림 (사이트의 남색 표 그림)
    sc(7, '', kick('06', '알림', 22.45) + tt(['내 품목만 골라', '<em>표 그림</em>으로'], 22.55) +
      '<div class="oi-pick">' + [['딸기 설향', 1], ['감귤 조생귤', 1], ['사과 후지', 1], ['배 신고', 0], ['대추방울', 0]].map(function (p, i) {
        return '<span class="oi-fu' + (p[1] ? ' oi-on' : '') + '" style="--d:' + (22.9 + i * .08).toFixed(2) + 's">' + (p[1] ? '✓ ' : '') + p[0] + '</span>';
      }).join('') + '</div>' +
      '<div class="oi-tbl oi-wp" style="--d:23.45s"><p class="oi-th">오늘 <em>오정</em></p><h3>내 품목 시세 12/11(금)</h3>' +
        '<p class="oi-ts">aT 경매 기록 평균 낙찰가 · 경매가는 판매가가 아니에요</p>' +
        [['딸기 설향', '1kg 상자', '13,075', 'up', '▲ 22%'], ['감귤 조생귤', '7.5kg 상자', '13,563', 'up', '▲ 12%'], ['사과 후지', '10kg 상자', '32,622', 'down', '▼ 10%']].map(function (r, i) {
          return '<div class="oi-tr2 oi-fu" style="--d:' + (23.75 + i * .15).toFixed(2) + 's"><p>' + r[0] + '<small>' + r[1] + '</small></p><b>' + r[2] + '<small>원</small></b><span class="oi-mv oi-' + r[3] + '">' + r[4] + '</span></div>';
        }).join('') + '</div>') +
    // 8 앱 화면들이 기울어진 격자로 흐름 (카드는 JS가 위 장면에서 복사)
    sc(8, 'oi-s8', '<div class="oi-grid" aria-hidden="true"></div><div class="oi-veil" style="--d:26.3s"></div>' +
      '<div class="oi-mid"><h2 class="oi-tt oi-chs" style="--d:26.55s">시세 · 영상<br>정산 · 알림</h2>' +
      '<p class="oi-sub" style="--d:27.5s">새벽 장사에 쓰는 네 가지를 한곳에</p></div>') +
    // 9 이름
    sc(9, 'oi-last', '<div class="oi-hz" style="--d:29.6s"></div><div class="oi-in">' +
      '<h1 class="oi-logo oi-chs" style="--d:29.9s">오늘 <em>오정</em></h1>' +
      '<p class="oi-sub" style="--d:30.75s">새벽 시장 일을, 휴대폰 하나로.</p>' +
      '<p class="oi-src oi-fu" style="--d:31.05s">대전 오정 농수산물도매시장 중도매인을 위한 도구</p>' +
      '<div class="oi-feats" style="--d:31.25s"><span style="--i:0">시세</span><span style="--i:1">영상</span><span style="--i:2">정산</span><span style="--i:3">알림</span></div></div>') +
    '<button type="button" class="oi-go" id="introGo" style="--d:.3s">시작하기' + ICON_GO + '</button>' +
    // 12/16: 처음 온 사람은 시작하기 아래 회색 버튼으로 따라 하기(사용법 그림)로 바로 감
    '<a class="oi-tut" href="guide.html" style="--d:.9s">처음이신가요? <b>따라 하기 시작</b><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></a>' +
    '</div></div>';

  function build(back) {
    var box = document.createElement('div'); box.innerHTML = MARKUP;
    var root = box.firstElementChild; document.body.insertBefore(root, document.body.firstChild);
    // 12/17: 흐림이 풀리며 나타나는 글자(oi-sp·oi-fu·oi-ch)는 다 나타난 뒤 흐림 효과를 아예 떼어 낸다.
    //   애니메이션 끝 값이 blur(0px)로 남아 있으면 아이폰이 글자를 그림처럼 굳혀 계속 흐릿하게 보임 (styles/intro.css .oi-clear)
    root.addEventListener('animationend', function (e) { if (/^oi-(sp|fu|ch)$/.test(e.animationName)) e.target.classList.add('oi-clear'); });
    // 한 글자씩 (장면 8 제목, 장면 9 이름). em 안 글자도 나눔
    root.querySelectorAll('.oi-chs').forEach(function (el) {
      var i = 0, label = el.textContent;
      (function walk(node) {
        Array.prototype.slice.call(node.childNodes).forEach(function (c) {
          if (c.nodeType === 1) { walk(c); return; }
          if (c.nodeType !== 3) return;
          var frag = document.createDocumentFragment();
          Array.from(c.textContent).forEach(function (ch) {
            if (ch === ' ') { frag.appendChild(document.createTextNode(' ')); return; }
            var s = document.createElement('span'); s.className = 'oi-c'; s.textContent = ch; s.style.setProperty('--i', i++); frag.appendChild(s);
          });
          node.replaceChild(frag, c);
        });
      })(el);
      el.setAttribute('aria-label', label);
    });
    // 쳐 넣는 한 줄
    root.querySelectorAll('[data-type]').forEach(function (el) {
      Array.from(el.getAttribute('data-type')).forEach(function (c, i) {
        var s = document.createElement('span'); s.className = 'oi-k'; s.textContent = c === ' ' ? ' ' : c; s.style.setProperty('--i', i); el.appendChild(s);
      });
      var cur = document.createElement('span'); cur.className = 'oi-cur'; el.appendChild(cur);
      el.setAttribute('aria-label', el.getAttribute('data-type'));
    });
    // 숫자 굴림: 자리마다 0~9를 두 바퀴 세워 두고 끝 숫자에서 멈춤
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
    // 장면 8: 앞 장면 카드들을 멈춘 모습으로 복사해 기울어진 세 줄로 흘림
    var pick = { res: '.oi-res', cmp: '.oi-cmp', frame: '.oi-frame', chat: '.oi-chat', bill: '.oi-bill', tbl: '.oi-tbl' };
    var cols = [['res', 'chat', 'tbl', 'cmp', 'bill'], ['frame', 'bill', 'res', 'chat', 'tbl'], ['cmp', 'tbl', 'bill', 'res', 'frame']];
    var grid = root.querySelector('.oi-grid'), n = 0;
    cols.forEach(function (list) {
      var col = document.createElement('div'); col.className = 'oi-gc'; col.style.setProperty('--d', (IN[7] - EARLY) + 's');
      list.forEach(function (k) {
        var tile = document.createElement('div'); tile.className = 'oi-tile'; tile.style.setProperty('--d', (IN[7] - EARLY) + 's'); tile.style.setProperty('--i', n++);
        var still = document.createElement('div'); still.className = 'oi-static';
        still.appendChild(root.querySelector(pick[k]).cloneNode(true)); tile.appendChild(still); col.appendChild(tile);
      });
      grid.appendChild(col);
    });
    // 보일 때만 흐르게: 숨은 동안 멈춤
    function hold() { root.classList.toggle('oi-hold', document.visibilityState === 'hidden'); }
    hold(); document.addEventListener('visibilitychange', hold);
    var done = false;
    function esc(e) { if (e.key === 'Escape') enter(); }
    function enter() {
      if (done || needLogin()) return; done = true;   // 로그인 전에는 닫지 않음
      toLoginMode = null;
      document.removeEventListener('visibilitychange', hold); document.removeEventListener('keydown', esc);
      root.classList.add('oi-leave');
      setTimeout(function () {
        root.remove(); html.classList.remove('intro-on');
        var h = back || document.querySelector('.brand');
        if (h) { if (!back) h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); }
      }, 600);
    }
    root.querySelector('#introGo').addEventListener('click', enter);
    document.addEventListener('keydown', esc);
    root.querySelector('#introGo').focus({ preventScroll: true });   // 시작하기는 처음부터 아래에 고정, 처음 초점도 여기

    // 로그인 모양: 시작하기 → 카카오로 시작하기, 따라 하기 → 시범 코드로 들어가기
    function loginMode() {
      if (root.querySelector('.oi-kko') || done) return;
      var back = backPath(), go = root.querySelector('#introGo'), tut = root.querySelector('.oi-tut');
      var a = document.createElement('a'); a.className = 'oi-go oi-kko'; a.id = 'introKakao';
      a.href = 'api/login?back=' + encodeURIComponent(back); a.style.setProperty('--d', '.3s');
      a.innerHTML = ICON_KAKAO + '<span>카카오로 시작하기</span>';
      var hadFocus = document.activeElement === go;
      go.replaceWith(a);
      var c = document.createElement('button'); c.type = 'button'; c.className = 'oi-tut'; c.style.setProperty('--d', '.9s');
      c.innerHTML = '카카오가 안 되면 <b>시범 코드로 들어가기</b>';
      tut.replaceWith(c);
      var box = document.createElement('div'); box.className = 'oi-lg';
      box.innerHTML = '<p class="oi-lg-say" role="status" aria-live="polite"></p>' +
        '<div class="oi-lg-code" hidden><label for="oiCode">시범 코드</label>' +
        '<div class="oi-lg-row"><input id="oiCode" autocomplete="off" autocapitalize="off" spellcheck="false"><button type="button">들어가기</button></div>' +
        '<p class="oi-lg-note">담당자에게 받은 코드예요. 카카오 로그인이 안 될 때만 써 주세요.</p></div>';
      root.querySelector('.oi-col').appendChild(box);
      var sayEl = box.querySelector('.oi-lg-say'), code = box.querySelector('.oi-lg-code'), inp = box.querySelector('input'), btn = box.querySelector('button');
      function say(t) { sayEl.textContent = t || ''; box.classList.toggle('oi-lg-on', !!t || !code.hidden); }
      if (q.get('login') === 'no') say('로그인을 취소했어요. 카카오로 시작하기를 다시 눌러 주세요.');
      c.addEventListener('click', function () { code.hidden = false; c.hidden = true; say(sayEl.textContent); inp.focus({ preventScroll: true }); });
      function send() {
        var v = inp.value.trim(); if (!v) { inp.focus({ preventScroll: true }); return; }
        btn.disabled = true; say('확인하고 있어요…');
        fetch('api/login?code=1', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: v }) })
          .then(function (r) { return r.json().catch(function () { return { ok: false, why: '서버 답을 읽지 못했어요' }; }); })
          .then(function (o) {
            if (!o.ok) { say(o.why || '들어가지 못했어요'); btn.disabled = false; return; }
            try { localStorage.setItem('ojeong.login', JSON.stringify({ nick: o.nick || '', code: true, until: Date.now() + 30 * 864e5 })); } catch (e) { /* 저장 못 해도 됨 */ }
            html.classList.remove('lg-need');
            if (window.OjBadge) window.OjBadge({ login: true, nick: o.nick, code: true });   // 12/18 맨 위 '시범 코드' 표 (js/gate.js)
            if (back !== '/' && back !== '/index.html') { location.replace(back); return; }
            try { history.replaceState(history.state, '', location.pathname); } catch (e) { /* 그대로 둠 */ }
            enter();
          }, function () { say('인터넷에 연결되지 않았어요. 연결된 뒤 다시 해 주세요.'); btn.disabled = false; });
      }
      root.addEventListener('scroll', function () { root.scrollTop = 0; root.scrollLeft = 0; });
      btn.addEventListener('click', send);
      inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') send(); });
      if (hadFocus) a.focus({ preventScroll: true });
    }
    toLoginMode = loginMode;
    if (needLogin()) loginMode();
    // 확인용: ?intro&introT=밀리초 로 그 순간에 멈춤 (녹화 도구는 window.seek 로 넘김)
    if (q.has('introT')) document.fonts.ready.then(function () {
      window.seek = function (ms) { root.getAnimations({ subtree: true }).forEach(function (a) { a.pause(); a.currentTime = ms; }); };
      window.seek(Number(q.get('introT'))); window.READY = true;
    });
  }
  function replay(e) {
    if (document.getElementById('intro')) return;   // 이미 떠 있거나 닫히는 중
    html.classList.add('intro-on'); build(e && e.currentTarget);
  }
  function ready() {
    var b = document.getElementById('introReplay'); if (b) b.addEventListener('click', replay);
    if (auto || needLogin()) { html.classList.add('intro-on'); build(); }
  }
  // 로그인 확인 답이 늦게 오면(js/gate.js) 그때 띄우거나, 떠 있는 화면을 로그인 모양으로
  document.addEventListener('oj-need-login', function () {
    if (document.readyState === 'loading') return;   // ready() 가 html.lg-need 를 보고 띄움
    if (toLoginMode) toLoginMode(); else if (!document.getElementById('intro')) replay();
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready); else ready();
})();
