// 실시간 시세 화면의 '오늘 시세 카톡 글': /api/live?view=text 로 글을 받아 보여 주고, 카톡 공유·복사.
// 서버는 아무 데도 보내지 않는다. 보낼 방은 사장님이 카톡 공유 창에서 고른다.
(function () {
  var make = document.getElementById('txMake'), box = document.getElementById('txBox');
  var pre = document.getElementById('txText'), when = document.getElementById('txWhen');
  var shareBtn = document.getElementById('txShare'), copyBtn = document.getElementById('txCopy');
  var say = document.getElementById('txSay');
  var text = '';
  if (!make) return;
  if (navigator.share) shareBtn.hidden = false;

  function hm(s) { return s ? s.slice(11, 16) : ''; }
  // 12/13 통합(D4 A4-8): 글 끝에 사이트 주소 두 줄 (받은 사람도 바로 열어 볼 수 있게)
  var SITE = 'https://ojeong-merchant-tools.vercel.app/';
  function withLink(t) { return String(t).replace(/\s+$/, '') + '\n\n경매 시세 바로 보기 · 오정시장 상인 도구\n' + SITE; }   // 2차 E3(B3-1)
  function missOf(t) { var out = [], re = /([^\s:,·]+)\s*\(가져오지 못함\)/g, m; while ((m = re.exec(t))) if (out.indexOf(m[1]) < 0) out.push(m[1]); return out; }

  make.addEventListener('click', function () {
    make.disabled = true; say.textContent = '오늘 기록을 가져오는 중이에요…';
    // 12/13 통합(D3 A3-12): 답이 없으면 끊는다. 2차 E4(B4-6): 서버 한도 30초보다 길게 32초
    var ctl = window.AbortController ? new AbortController() : null, tm = setTimeout(function () { if (ctl) ctl.abort(); }, 32000);
    fetch('/api/live?view=text', ctl ? { signal: ctl.signal } : {}).then(function (r) { return r.json(); }).then(function (b) {
      clearTimeout(tm);
      if (!b.ok) { box.hidden = true; say.textContent = /429|LIMIT|Error/.test(b.why || '') ? 'aT 시세 자료를 지금 못 받아 글을 만들지 못했어요. 잠시 뒤 다시 눌러 주세요.' : (b.why || '글을 만들지 못했어요.'); return; }
      text = withLink(b.text);
      pre.textContent = text;
      var parts = [];
      if (b.garakAsOf) parts.push('가락 ' + hm(b.garakAsOf) + '까지');
      if (b.ojeongAsOf) parts.push('오정 ' + hm(b.ojeongAsOf) + '까지');
      when.textContent = '오늘 기록 ' + (parts.join(' · ') || '') + ' · 경매가 이어지는 중이면 나중에 다시 만들면 늘어나요';
      box.hidden = false;
      var miss = missOf(b.text);   // 12/13 통합(D4 A4-3): 빠진 품목을 보내기 전에 알린다
      // 2차 E3(B3-4): 빠진 품목이 없으면 보내기 전에 한 줄
      say.textContent = miss.length ? 'aT 자료를 잠시 못 받아 빠진 품목: ' + miss.join('·') + '. 10분쯤 뒤 다시 만들면 채워질 수 있어요.' : '낙찰가가 그대로 적힌 글이에요. 보낼 방을 확인해 주세요.';
      make.textContent = '다시 만들기';
    }).catch(function (e) {
      clearTimeout(tm);
      say.textContent = e && e.name === 'AbortError' ? '30초를 기다려도 답이 없어요. 잠시 뒤 다시 눌러 주세요.' : '인터넷 연결을 확인하고 다시 눌러 주세요.';
    }).then(function () { make.disabled = false; });
  });

  shareBtn.addEventListener('click', function () {
    if (!text) return;
    navigator.share({ text: text }).catch(function (e) {
      if (e && e.name === 'AbortError') return;
      say.textContent = '공유 창을 열지 못했어요. "글 복사"를 눌러 붙여 넣어 주세요.';
    });
  });

  function selectPre() {
    var r = document.createRange(); r.selectNodeContents(pre);
    var s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
  }
  copyBtn.addEventListener('click', function () {
    if (!text) return;
    var done = function () { say.textContent = '복사했어요. 카톡 단톡방에 붙여 넣으세요.'; };
    var fallback = function () {
      selectPre();
      var okCopy = false; try { okCopy = document.execCommand('copy'); } catch (e) {}
      say.textContent = okCopy ? '복사했어요. 카톡 단톡방에 붙여 넣으세요.' : '글을 길게 눌러 복사해 주세요.';
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fallback);
    else fallback();
  });
})();
