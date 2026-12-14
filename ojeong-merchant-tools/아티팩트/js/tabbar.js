// 휴대폰 아래 메뉴: 처음 · 시세 · 영상 · 안내문 · 정산 (넓은 화면에서는 숨김, styles/site.css의 .tabbar)
(function () {
  'use strict';
  if (document.querySelector('.tabbar')) return;
  var SITE = 'https://ojeong-merchant-tools.vercel.app/';
  // Claude 아티팩트 안에서는 서버가 필요한 화면(시세·영상·안내문)을 정식 주소 새 창으로 엶
  var inArtifact = /claude|anthropic|usercontent/.test(location.hostname);
  var I = {
    home: '<path d="M3.5 10.5 12 3.5l8.5 7V20a1 1 0 0 1-1 1H15v-6H9v6H4.5a1 1 0 0 1-1-1z"/>',
    live: '<path d="M3.5 17.5 9 12l4 4 7.5-7.5"/><path d="M15 8.5h5.5V14"/>',
    reel: '<rect x="3.5" y="4.5" width="17" height="15" rx="3"/><path d="M10 9.2v5.6l4.8-2.8z" fill="currentColor" stroke="none"/>',
    card: '<path d="M4 5.5h16v10.5H10l-4.5 3.5V16H4z"/><path d="M8 9.5h8M8 12.5h5"/>',
    settle: '<path d="M6 3.5h12v17l-3-2-3 2-3-2-3 2z"/><path d="M9 8.5h6M9 12h6M9 15.5h3"/>'
  };
  var TABS = [
    ['home', 'index.html', '처음', false],
    ['live', 'live.html', '시세', true],
    ['reel', 'reel.html', '영상', true],
    ['card', 'card.html', '안내문', true],
    ['settle', 'settle.html', '정산', false]
  ];
  var here = (location.pathname.split('/').pop() || 'index.html').replace(/\.html?$/, '') || 'index';
  if (here === 'index') here = 'home';
  var nav = document.createElement('nav');
  nav.className = 'tabbar'; nav.setAttribute('aria-label', '아래 메뉴');
  nav.innerHTML = TABS.map(function (t) {
    var ext = inArtifact && t[3];
    return '<a href="' + (ext ? SITE + t[1] : t[1]) + '"' + (ext ? ' target="_blank" rel="noopener"' : '') +
      (t[0] === here ? ' aria-current="page"' : '') + '>' +
      '<svg viewBox="0 0 24 24" aria-hidden="true">' + I[t[0]] + '</svg><span>' + t[2] + '</span></a>';
  }).join('');
  document.body.appendChild(nav);
  document.documentElement.classList.add('has-tabs');
})();
