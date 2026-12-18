// 12/15 C안: 품목 그림 한 곳에서 고르기
//   기본 시세 다섯 품목(딸기 · 대추방울 · 감귤 · 사과 · 배)은 그림(assets/art/fruit-*.webp),
//   그 밖의 품목은 장부 종이색 동그라미 안에 첫 글자 (그림을 그리지 않음, 시안/그림프롬프트_C안_사이트그림.md 결정)
//   ItemPic.html(이름, 덧붙일 class) → HTML 글,  ItemPic.node(이름, class) → 요소
window.ItemPic = (function () {
  var MAP = [
    [/딸기|설향|금실|킹스베리|매향|장희|죽향|비타베리|홍희|메리퀸|고슬|왕딸기|비타킹/, 'strawberry', '딸기'],
    [/대추방울|방울토마토/, 'tomato', '대추방울'],
    [/감귤|조생귤|극조생|온주|하우스감귤|타이벡|비가림감귤/, 'tangerine', '감귤'],
    [/사과|후지|부사|홍로|시나노|아리수|감홍|미시마|미얀마|미야비|엠부|케이원/, 'apple', '사과'],
    [/(^|\s)배(\s|$)|신고|원황/, 'pear', '배']
  ];
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function find(name) {
    var t = String(name || '').trim();
    for (var i = 0; i < MAP.length; i++) if (MAP[i][0].test(t)) return MAP[i];
    return null;
  }
  // 첫 글자: 맨 앞 낱말의 첫 한글(없으면 첫 글자). '(수입)' 같은 괄호는 건너뜀
  function letter(name) {
    var t = String(name || '').replace(/\([^)]*\)/g, '').trim();
    var m = t.match(/[가-힣]/);
    return m ? m[0] : (t.charAt(0) || '?');
  }
  function html(name, cls) {
    var f = find(name), c = 'ipic' + (cls ? ' ' + cls : '');
    if (f) return '<span class="' + c + ' img" aria-hidden="true"><img src="assets/art/fruit-' + f[1] + '.webp" alt="" width="44" height="44" decoding="async"></span>';
    return '<span class="' + c + ' txt" aria-hidden="true">' + esc(letter(name)) + '</span>';
  }
  function node(name, cls) {
    var box = document.createElement('span');
    box.innerHTML = html(name, cls);
    return box.firstChild;
  }
  return { html: html, node: node, find: find, letter: letter };
})();
