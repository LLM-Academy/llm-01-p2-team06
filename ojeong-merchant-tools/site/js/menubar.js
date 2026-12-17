// 12/15 아래 메뉴판: 홈 · 시세 · 영상 · 정산 · 더보기 (홈 index.html 과 같은 B안 모양, styles/menubar.css)
//   홈 말고 다른 화면 7개(시세·영상·정산·알림·따라 하기·소개·안내문)에 붙인다. 홈은 판이 html 안에 이미 있음.
//   더보기: 시세 알림 · 영수증 찍기(12/17, 앱 바로가기와 같은 settle.html#kt) · 구글 시트 자동 채우기 · 거래처 카톡 안내문 · 따라 하기 · 소개
//   글을 쓰는 동안(키보드가 올라온 동안)은 판을 숨겨 입력칸·버튼을 가리지 않게 한다.
(function () {
  'use strict';
  if (document.querySelector('.t-tabs')) return;
  var SITE = 'https://ojeong-merchant-tools.vercel.app/';
  // Claude 미리 보기 안에서는 서버가 필요한 화면(시세·영상·안내문·알림)을 정식 주소 새 창으로 (예전 tabbar.js 와 같은 규칙)
  var inArtifact = /claude|anthropic|usercontent/.test(location.hostname);
  var here = (location.pathname.split('/').pop() || 'index.html').replace(/\.html?$/, '') || 'index';
  var I = {
    home: '<path d="M4 11l8-6.5 8 6.5V20h-5.5v-5.5h-5V20H4z"/>',
    live: '<path d="M4 18.5 9 12l3.5 3.5L20 7"/><path d="M15 7h5v5"/>',
    reel: '<rect x="3.5" y="4.5" width="17" height="15" rx="3"/><path d="M10 9.2v5.6l4.8-2.8z"/>',
    settle: '<path d="M6 3.5h12v17l-3-2-3 2-3-2-3 2z"/><path d="M9 8.5h6M9 12h6"/>',
    more: '<circle cx="5.5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="18.5" cy="12" r="1.3"/>',
    alert: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
    sheet: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 9.5h16M4 14.5h16M9.5 4v16"/>',
    card: '<path d="M4 5.5h16v10.5H10l-4.5 3.5V16H4z"/><path d="M8 9.5h8M8 12.5h5"/>',
    guide: '<circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.5a2.5 2.5 0 1 1 3.4 2.3c-.6.3-1 .8-1 1.5v.4M12 16.8v.2"/>',
    receipt: '<path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.8l1.4-2h4.6l1.4 2h1.8A2.5 2.5 0 0 1 20 8.5v9a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5z"/><circle cx="12" cy="13" r="3.5"/>',
    about: '<rect x="3.5" y="5" width="17" height="11.5" rx="2"/><path d="M12 16.5V20M8.5 20h7"/>'
  };
  var EXT = { live: 1, reel: 1, card: 1, alert: 1 };
  function svg(k) { return '<svg viewBox="0 0 24 24" aria-hidden="true">' + I[k] + '</svg>'; }
  function href(page, url) { return inArtifact && EXT[page] ? SITE + url : url; }
  function extra(page) { return inArtifact && EXT[page] ? ' target="_blank" rel="noopener"' : ''; }
  var TABS = [['home', 'index.html', '홈', 't1'], ['live', 'live.html#ojeong', '시세', 't2'], ['reel', 'reel.html', '영상', 't3'], ['settle', 'settle.html', '정산', 't4']];
  var MORE = [
    ['alert', 'alert.html', '시세 알림 · 내 품목', '받을 품목과 시간 고르기', 'c1', 'alert'],
    ['settle#kt', 'settle.html#kt', '영수증 찍기', '판매·낙찰 영수증을 찍어 정산', 'c6', 'receipt'],
    ['settle#sheet', 'settle.html#sheet', '구글 시트 자동 채우기', '시트로 장부 쓰는 분', 'c2', 'sheet'],
    ['card', 'card.html', '거래처 카톡 안내문', '오늘 들어온 물건을 카톡 그림·글로', 'c3', 'card'],
    ['guide', 'guide.html', '따라 하기', '처음이면 여기부터', 'c4', 'guide'],
    ['about', 'about.html', '이 도구 소개 · 발표 자료', '대전 오정시장 사장님을 위한 도구', 'c5', 'about']
  ];
  var inMore = MORE.some(function (m) { return m[0] === here; });

  var nav = document.createElement('nav');
  nav.className = 't-tabs'; nav.setAttribute('aria-label', '화면 이동');
  nav.innerHTML = TABS.map(function (t) {
    var on = t[0] === here;
    return '<a class="' + t[3] + (on ? ' on' : '') + '" href="' + href(t[0], t[1]) + '"' + extra(t[0]) + (on ? ' aria-current="page"' : '') + '><i>' + svg(t[0]) + '</i>' + t[2] + '</a>';
  }).join('') + '<button type="button" class="t5' + (inMore ? ' on' : '') + '" aria-haspopup="dialog" aria-controls="mbMore"><i>' + svg('more') + '</i>더보기</button>';

  var box = document.createElement('div');
  box.className = 't-more'; box.id = 'mbMore'; box.hidden = true;
  box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'mbMoreT');
  box.innerHTML = '<div class="t-dim" data-close></div><div class="t-sheet"><div class="t-sheeth"><h2 id="mbMoreT" tabindex="-1">더보기</h2>' +
    '<button type="button" class="t-x" data-close aria-label="닫기"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>' +
    MORE.map(function (m) {
      var page = m[0].split('#')[0];
      return '<a href="' + href(page, m[1]) + '"' + extra(page) + (m[0] === here ? ' aria-current="page"' : '') + '><i class="' + m[4] + '">' + svg(m[5]) + '</i><span><b>' + m[2] + '</b>' + m[3] + '</span></a>';
    }).join('') + '</div>';

  document.body.appendChild(nav);
  document.body.appendChild(box);
  document.documentElement.classList.add('has-mb');

  var btn = nav.querySelector('button');
  function open() { box.hidden = false; document.documentElement.style.overflow = 'hidden'; document.getElementById('mbMoreT').focus(); }
  function close() { box.hidden = true; document.documentElement.style.overflow = ''; btn.focus(); }
  btn.addEventListener('click', open);
  box.addEventListener('click', function (e) {
    if (e.target.closest('[data-close]')) close();
    else if (e.target.closest('a')) {
      box.hidden = true; document.documentElement.style.overflow = '';   // 같은 화면 안 #sheet 로 갈 때도 판은 닫힘
      // 12/17: 같은 화면 안 칸(정산 화면에서 '영수증 찍기' #kt, '구글 시트' #sheet)은 판이 화면을 잠근 채 이동해 안 내려갔다
      //   → 판을 먼저 닫고, 주소(#)를 직접 바꾼 뒤 그 칸으로 내려간다 (#sheet 는 접힌 칸 sheetIn 을 펴서)
      var u = new URL(e.target.closest('a').href, location.href);
      if (u.pathname === location.pathname && u.hash) {
        var id = u.hash.slice(1), t = id === 'sheet' ? document.getElementById('sheetIn') : document.getElementById(id);
        if (t) {
          e.preventDefault();
          if (location.hash !== u.hash) location.hash = u.hash;
          setTimeout(function () { if (t.tagName === 'DETAILS') t.open = true; t.scrollIntoView({ block: 'start' }); }, 60);
        }
      }
    }
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !box.hidden) close(); });

  // 글을 쓰는 동안 판 숨기기 (떠난 뒤 0.4초 기다렸다 되살림: 되살아난 판이 대신 눌리는 일 막기)
  var T = /^(INPUT|TEXTAREA|SELECT)$/, off = 0;
  function typing(el) { return el && T.test(el.tagName) && !/^(button|checkbox|radio|file|submit|range|color)$/i.test(el.type || ''); }
  document.addEventListener('focusin', function (e) { if (typing(e.target)) { clearTimeout(off); document.documentElement.classList.add('mb-typing'); } });
  document.addEventListener('focusout', function () {
    clearTimeout(off);
    off = setTimeout(function () { if (!typing(document.activeElement)) document.documentElement.classList.remove('mb-typing'); }, 400);
  });
})();
