/* 카카오 로그인 (12/17, docs/intent/ojeong-login.md)
   - 화면을 열 때 api/login?me=1 로 로그인했는지 한 번 묻는다. 답이 없으면(아티팩트·서버 없음) 아무것도 바꾸지 않는다.
   - 시범 코드 칸(#ktCode #aiCode #rcptCode #codeBox)에 '카카오로 로그인' 버튼을 넣고, 코드 입력은 작은 '코드로 열기' 뒤로 접는다 (발표장 비상용).
   - 정산 화면 위 안내(.kt-codenote)와 영상 화면 AI 버튼 아래에 로그인 상태를 보여 준다.
   - 로그인 표는 서버가 HttpOnly 쿠키로 준다. 이 파일은 아무것도 저장하지 않는다.
   - 로그인하면 이 화면으로 다시 돌아온다 (고른 사진은 한 번 더 골라야 함). */
(function () {
  var BOXES = ['ktCode', 'aiCode', 'rcptCode', 'codeBox'];
  var me = null;   // { login, nick }
  var path = location.pathname.replace(/[^A-Za-z0-9._\-\/]/g, '').slice(0, 80) || '/';
  var loginHref = 'api/login?back=' + encodeURIComponent(path);
  var BUBBLE = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M12 3.5c-5 0-9 3.1-9 7 0 2.5 1.7 4.7 4.2 6l-1 3.6c-.1.3.3.6.6.4l4.2-2.8c.3 0 .7.1 1 .1 5 0 9-3.1 9-7s-4-7.3-9-7.3z"/></svg>';

  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function loginBtn() { var a = el('a', 'btn btn-kakao lg-btn', BUBBLE + '<span>카카오로 로그인</span>'); a.href = loginHref; return a; }

  // 코드 칸: [왜] → [카카오로 로그인] [안내] [코드로 열기] → (접힌) 원래 코드 입력
  function enhance(id) {
    var box = document.getElementById(id);
    if (!box || box.getAttribute('data-lg')) return;
    box.setAttribute('data-lg', '1');
    var why = document.getElementById(id === 'codeBox' ? 'codeWhy' : id + 'Why');
    var code = el('div', 'lg-code'); code.hidden = true;
    Array.prototype.slice.call(box.childNodes).forEach(function (n) { if (n !== why) code.appendChild(n); });
    var go = el('div', 'lg-go');
    go.appendChild(loginBtn());
    go.appendChild(el('p', 'hint small lg-note', '로그인하면 이 휴대폰에서 30일 동안 AI를 바로 써요. 로그인하고 돌아오면 한 번만 다시 눌러 주세요.'));
    var open = el('button', 'lg-open', '시범 코드로 열기'); open.type = 'button';
    open.addEventListener('click', function () { openCode(box); });
    go.appendChild(open);
    if (why) { box.appendChild(why); why.classList.add('lg-why'); }
    box.appendChild(go); box.appendChild(code);
    // 코드가 틀렸다는 답이면 코드 칸을 바로 펼친다
    new MutationObserver(function () { if (!box.hidden && why && /코드/.test(why.textContent)) openCode(box); })
      .observe(box, { attributes: true, attributeFilter: ['hidden'] });
  }
  function openCode(box) {
    var code = box.querySelector('.lg-code'), open = box.querySelector('.lg-open');
    if (!code) return;
    code.hidden = false; if (open) open.hidden = true;
    var inp = code.querySelector('input'); if (inp) inp.focus();
  }

  // 정산 화면 위 안내 한 줄
  function note() {
    var p = document.querySelector('.kt-codenote'); if (!p) return;
    var has = document.getElementById('ktCodeHas');
    p.textContent = '';
    if (me.login) {
      var b = el('b'); b.textContent = me.nick || '카카오';
      p.appendChild(b); p.appendChild(document.createTextNode(' 님으로 로그인했어요. AI를 바로 쓸 수 있어요. '));
      p.appendChild(outBtn());
      if (has) { has.hidden = true; p.appendChild(has); }
    } else {
      p.innerHTML = '내 장사로 하려면 <b>카카오 로그인</b>이 필요해요. 처음이면 위 <b>예시로 해 보기</b>부터 해 보세요.';
      var row = el('span', 'lg-row'); row.appendChild(loginBtn());
      if (has) { has.textContent = '시범 코드로 열기'; has.classList.remove('linkish'); has.classList.add('lg-open'); row.appendChild(has);
        has.addEventListener('click', function () { var b = document.getElementById('ktCode'); if (b) openCode(b); }); }
      p.appendChild(row);
    }
  }
  // 영상 화면: AI 버튼 아래 한 줄 (로그인 안 했을 때만)
  function reelLine() {
    var ai = document.getElementById('ai'); if (!ai || !ai.parentNode || document.querySelector('.lg-line')) return;
    var line = el('p', 'hint lg-line');
    if (me.login) { line.appendChild(document.createTextNode('카카오로 로그인했어요. ')); line.appendChild(outBtn()); }
    else { line.innerHTML = 'AI에게 맡기려면 카카오 로그인이 필요해요. '; var a = el('a', 'lg-open', '카카오로 로그인'); a.href = loginHref; line.appendChild(a); }
    ai.parentNode.parentNode.insertBefore(line, ai.parentNode.nextSibling);
  }
  function outBtn() {
    var b = el('button', 'lg-open', '로그아웃'); b.type = 'button';
    b.addEventListener('click', function () {
      b.disabled = true;
      try { localStorage.removeItem('ojeong.login'); } catch (e) { /* 없음 */ }   // js/gate.js 가 기억하는 것
      fetch('api/login?out=1', { method: 'POST' }).then(function () { location.replace('./'); /* 첫 화면 시작 화면에서 다시 로그인 */ }, function () { b.disabled = false; });
    });
    return b;
  }
  // 로그인하고 돌아왔을 때 한 줄 알림, 주소의 ?login= 은 지운다
  function arrived() {
    var m = /[?&]login=(ok|no)/.exec(location.search); if (!m) return;
    try { history.replaceState(history.state, '', path + location.hash); } catch (e) { /* 그대로 둠 */ }
    var say = document.getElementById('ktSay') || document.getElementById('msg');
    if (say) say.textContent = m[1] === 'ok' ? '카카오로 로그인했어요. 이제 AI를 바로 쓸 수 있어요.' : '로그인을 취소했어요. AI 없이 하는 것은 그대로 돼요.';
  }

  function start(o) {
    if (!o || typeof o.login !== 'boolean') return;   // 서버가 없는 곳(아티팩트)에서는 원래 코드 칸 그대로
    me = o;
    document.documentElement.classList.add(o.login ? 'lg-in' : 'lg-out');
    if (!o.login) BOXES.forEach(enhance);
    note(); reelLine(); arrived();
    window.OjLogin = { me: me, href: loginHref };
  }
  // js/gate.js 가 이미 물었으면 그 답을 같이 쓴다 (서버에 두 번 묻지 않게)
  (window.OjMe || fetch('api/login?me=1', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }))
    .then(start, function () { /* 인터넷·서버 없음: 그대로 */ });
})();
