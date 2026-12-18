/* 로그인해야 들어감 (12/17 사용자 결정, docs/intent/ojeong-login.md)
   화면마다 <head> 맨 앞에서 부른다. 로그인하지 않았으면 첫 화면의 시작 화면(js/intro.js)에 '카카오로 시작하기'를 띄운다.
   (12/17 사용자: 따로 열리는 로그인 화면 말고, 시작 화면에서 바로 로그인)
   다른 화면이면 첫 화면으로 보낸다 (?back=그 화면: 로그인한 뒤 돌아감).
   - 이 휴대폰에서 30일 안에 로그인한 적이 있으면(localStorage) 기다리지 않고 바로 그린다. 서버 확인은 뒤에서 하고, 로그인이 풀렸으면 그때 보낸다.
     (탭을 옮길 때마다 서버를 기다리지 않게. 진짜 문은 서버: AI는 로그인 표 쿠키가 없으면 열리지 않는다)
   - 처음이면 화면을 가린 채 서버에 묻는다.
   - 서버가 답하지 않으면(인터넷 없음, 아티팩트) 막지 않는다: 저장해 둔 화면·예시는 써야 하므로.
   - 소개 화면(about.html)에는 넣지 않는다.
   12/18 로그인한 것을 보이게 (docs/intent/ojeong-login-visible.md): 화면 맨 위 오른쪽에 '○○님' 표를 붙인다.
     누르면 '카카오로 로그인했어요 / 시범 코드로 들어왔어요'와 로그아웃 버튼. 첫 화면은 '오늘 오정' 아래 날짜 줄 오른쪽, 다른 화면은 '뒤로' 줄 오른쪽.
     이름은 저장해 둔 것(localStorage)으로 먼저 그리고, 서버 답이 오면 그 이름으로 고친다. 글자로만 넣는다(textContent). */
(function () {
  if (/claude|anthropic|usercontent/.test(location.hostname) || location.protocol === 'file:') return;
  var KEY = 'ojeong.login', html = document.documentElement;
  var home = /^\/(index\.html)?$/.test(location.pathname);
  var path = location.pathname.replace(/[^A-Za-z0-9._\-\/]/g, '').slice(0, 80) || '/';
  var known = null;
  try { known = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { known = null; }
  var fresh = !!(known && known.until > Date.now());
  if (!fresh) html.classList.add('lg-wait');
  function open() { html.classList.remove('lg-wait'); }
  function toLogin() {
    if (!home) { location.replace('./?back=' + encodeURIComponent(path)); return; }
    html.classList.add('lg-need');   // js/intro.js 가 보고 시작 화면을 로그인 모양으로 띄움
    try { document.dispatchEvent(new Event('oj-need-login')); } catch (e) { /* 옛 브라우저 */ }
    open();
  }
  window.OjMe = fetch('api/login?me=1', { cache: 'no-store' })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (o) {
      if (!o || typeof o.login !== 'boolean') { open(); return null; }
      if (o.login) {
        try { localStorage.setItem(KEY, JSON.stringify({ nick: o.nick || '', code: !!o.code, until: Date.now() + 30 * 864e5 })); } catch (e) { /* 저장 못 해도 됨 */ }
        open(); badge(o);
        // 로그인하고 막 돌아온 주소의 ?login=ok 는 지운다 (정산·영상 화면은 js/login.js 가 알림과 함께 지움)
        if (/[?&]login=ok/.test(location.search) && !document.querySelector('script[src*="js/login.js"]')) {
          try { history.replaceState(history.state, '', path + location.hash); } catch (e) { /* 그대로 둠 */ }
        }
      } else {
        try { localStorage.removeItem(KEY); } catch (e) { /* 없음 */ }
        badge(null); toLogin();
      }
      return o;
    }, function () { open(); return null; });
  // 혹시 서버가 오래 답하지 않으면 5초 뒤에는 보여 준다
  setTimeout(open, 5000);

  // ── 로그인 표 (12/18) ──
  var CSS = 'details.me{position:relative;flex:none;margin:0 0 0 auto;padding:0;border:0;border-radius:0;box-shadow:none;background:none;font-size:14px;line-height:1.2}' +
    '.me>summary::after,.me>summary::before{content:none;display:none}' +
    '.t-status .asof .nw{white-space:nowrap}.t-status details.me{margin:-6px 0 -6px auto}.t-status .me>summary{min-height:32px}' +
    '.me>summary{list-style:none;cursor:pointer;display:inline-flex;align-items:center;gap:6px;min-height:36px;max-width:9.5em;padding:0 11px 0 9px;border-radius:999px;' +
      'border:1px solid color-mix(in srgb,currentColor 28%,transparent);color:var(--ink-2,inherit);font-weight:700;white-space:nowrap}' +
    '.me>summary::-webkit-details-marker{display:none}' +
    '.me>summary{position:relative}.me>summary::before{content:"";display:block;position:absolute;inset:-6px -2px}' +   // 12/18 최종 심사: 누르는 곳 32~36px → 위아래로 넓힘
    '.me>summary i{flex:none;width:8px;height:8px;border-radius:50%;background:#3DBE6B}' +
    '.me>summary span{overflow:hidden;text-overflow:ellipsis}' +
    '.me>summary:focus-visible{outline:3px solid #FFC24A;outline-offset:2px}' +
    '.me-pop{position:absolute;z-index:60;top:calc(100% + 6px);right:0;width:min(270px,82vw);padding:14px;border-radius:14px;background:#fff;color:#191F28;' +
      'box-shadow:0 10px 30px rgba(0,0,0,.25);font-weight:500;font-size:15px;line-height:1.5;white-space:normal;word-break:keep-all}' +

    '.me-pop p{margin:0 0 4px}.me-pop small{display:block;color:#4E5968;font-size:13px;margin-bottom:10px}' +
    '.me-pop button{font:inherit;font-weight:700;min-height:44px;width:100%;border-radius:10px;border:1px solid #D1D6DB;background:#F2F4F6;color:#191F28;cursor:pointer}' +
    '.me-pop button:disabled{opacity:.6}';
  function badge(o) {
    if (!document.body) { document.addEventListener('DOMContentLoaded', function () { badge(o); }); return; }
    var old = document.querySelector('details.me');
    if (!o || !o.login) { if (old) old.remove(); return; }
    var spot = document.querySelector('.t-head .t-status') || document.querySelector('header.top .row');
    if (!spot) return;
    if (!document.getElementById('meCss')) { var st = document.createElement('style'); st.id = 'meCss'; st.textContent = CSS; document.head.appendChild(st); }
    var code = !!o.code || o.nick === '시범 코드', name = code ? '시범 코드' : (o.nick || '카카오');
    var d = old || document.createElement('details');
    d.className = 'me'; d.innerHTML = '';
    var s = document.createElement('summary'); s.setAttribute('aria-label', code ? '시범 코드로 들어옴. 로그아웃 보기' : name + '님으로 로그인함. 로그아웃 보기');
    var dot = document.createElement('i'); dot.setAttribute('aria-hidden', 'true');
    var t = document.createElement('span'); t.textContent = code ? '시범 코드' : name + '님';
    s.appendChild(dot); s.appendChild(t); d.appendChild(s);
    var pop = document.createElement('div'); pop.className = 'me-pop';
    var p = document.createElement('p');
    if (code) p.textContent = '시범 코드로 들어왔어요.';
    else { var b = document.createElement('b'); b.textContent = name; p.appendChild(b); p.appendChild(document.createTextNode('님, 카카오로 로그인했어요.')); }
    var sm = document.createElement('small'); sm.textContent = '이 휴대폰에서 30일 동안 로그인이 이어져요.';
    var out = document.createElement('button'); out.type = 'button'; out.textContent = '로그아웃';
    out.addEventListener('click', function () {
      out.disabled = true; out.textContent = '로그아웃하는 중…';
      try { localStorage.removeItem(KEY); } catch (e) { /* 없음 */ }
      fetch('api/login?out=1', { method: 'POST' }).then(function () { location.replace('./'); }, function () { out.disabled = false; out.textContent = '로그아웃'; });
    });
    pop.appendChild(p); pop.appendChild(sm); pop.appendChild(out); d.appendChild(pop);
    if (!old) {
      var link = spot.querySelector('.toplink');
      if (link) spot.insertBefore(d, link); else spot.appendChild(d);
    }
  }
  // 바깥을 누르거나 Esc 면 닫는다
  document.addEventListener('click', function (e) { var d = document.querySelector('details.me[open]'); if (d && !d.contains(e.target)) d.open = false; });
  document.addEventListener('keydown', function (e) { var d = document.querySelector('details.me[open]'); if (d && e.key === 'Escape') { d.open = false; d.querySelector('summary').focus(); } });
  if (fresh) badge({ login: true, nick: known.nick, code: known.code });
  window.OjBadge = badge;   // js/intro.js: 첫 화면에서 시범 코드로 들어온 뒤 (새로 고침 없이) 표를 붙임
})();
