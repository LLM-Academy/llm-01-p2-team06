/* 로그인해야 들어감 (12/17 사용자 결정, docs/intent/ojeong-login.md)
   화면마다 <head> 맨 앞에서 부른다. 로그인하지 않았으면 첫 화면의 시작 화면(js/intro.js)에 '카카오로 시작하기'를 띄운다.
   (12/17 사용자: 따로 열리는 로그인 화면 말고, 시작 화면에서 바로 로그인)
   다른 화면이면 첫 화면으로 보낸다 (?back=그 화면: 로그인한 뒤 돌아감).
   - 이 휴대폰에서 30일 안에 로그인한 적이 있으면(localStorage) 기다리지 않고 바로 그린다. 서버 확인은 뒤에서 하고, 로그인이 풀렸으면 그때 보낸다.
     (탭을 옮길 때마다 서버를 기다리지 않게. 진짜 문은 서버: AI는 로그인 표 쿠키가 없으면 열리지 않는다)
   - 처음이면 화면을 가린 채 서버에 묻는다.
   - 서버가 답하지 않으면(인터넷 없음, 아티팩트) 막지 않는다: 저장해 둔 화면·예시는 써야 하므로.
   - 소개 화면(about.html)에는 넣지 않는다. */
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
        try { localStorage.setItem(KEY, JSON.stringify({ nick: o.nick || '', until: Date.now() + 30 * 864e5 })); } catch (e) { /* 저장 못 해도 됨 */ }
        open();
        // 로그인하고 막 돌아온 주소의 ?login=ok 는 지운다 (정산·영상 화면은 js/login.js 가 알림과 함께 지움)
        if (/[?&]login=ok/.test(location.search) && !document.querySelector('script[src*="js/login.js"]')) {
          try { history.replaceState(history.state, '', path + location.hash); } catch (e) { /* 그대로 둠 */ }
        }
      } else {
        try { localStorage.removeItem(KEY); } catch (e) { /* 없음 */ }
        toLogin();
      }
      return o;
    }, function () { open(); return null; });
  // 혹시 서버가 오래 답하지 않으면 5초 뒤에는 보여 준다
  setTimeout(open, 5000);
})();
