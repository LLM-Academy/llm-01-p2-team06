// 정산 화면 「구글 시트로 장부를 쓰면」 (12/15, docs/intent/ojeong-sheet-site-merge.md)
//   ① 시트에 깔 스크립트 복사  ② 휴대폰에서 날짜를 골라 시트 채우기 (미리 보기 → 쓰기)
//   사장님 시트의 웹 앱(시트자동/정산자동.gs 의 doPost)을 휴대폰이 바로 부른다. 이 사이트 서버를 거치지 않는다.
//   웹 앱 주소 · 연결 코드는 이 휴대폰에만 저장 (localStorage). 시트 쪽이 코드를 확인한다.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  if (!$('sheetIn')) return;
  var KEY = 'ojeong-sheet-link';
  var load = function () { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { return {}; } };
  var save = function (o) { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) { /* 저장 안 돼도 이번엔 씀 */ } };
  var won = function (n) { return Math.round(n || 0).toLocaleString('ko-KR') + '원'; };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  function kstToday() { return new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10); }
  // 사장님 시트 웹 앱 주소만 (컴퓨터 시험 때는 같은 사이트의 가짜 문 /fake-sheet)
  function okUrl(u) {
    if (/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(u)) return true;
    return /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && u === location.origin + '/fake-sheet';
  }

  // 첫 화면 「구글 시트 자동 채우기」(settle.html#sheet)로 오면 펼치고 그 자리로
  if (location.hash === '#sheet') { $('sheetIn').open = true; setTimeout(function () { $('sheetIn').scrollIntoView({ block: 'start' }); }, 60); }

  var saved = load();
  if (saved.url) $('shUrl').value = saved.url;
  if (saved.code) $('shCode').value = saved.code;
  $('shDate').value = kstToday();

  // ① 스크립트 복사: 칸을 열 때 미리 받아 두고, 누르는 순간 바로 복사 (받아 온 뒤 복사하면 아이폰에서 '누름'이 끊겨 막힘)
  var script = '';
  function fetchScript() { if (script) return Promise.resolve(script); return fetch('sheet/settle-auto.txt', { cache: 'no-cache' }).then(function (r) { return r.ok ? r.text() : ''; }).then(function (t) { script = t; return t; }); }
  $('sheetIn').addEventListener('toggle', function () { if ($('sheetIn').open) fetchScript().catch(function () {}); });
  if ($('sheetIn').open) fetchScript().catch(function () {});
  $('shCopy').addEventListener('click', function () {
    var say = $('shCopySay');
    var fail = function () { say.textContent = '이 기기는 복사가 안 돼요. 「스크립트 보기」를 열어 전부 골라 복사해 주세요.'; };
    var done = function () { say.textContent = '복사했어요. 시트의 Apps Script 편집기에 붙여 넣고 저장해 주세요.'; };
    // 클립보드 API가 막히면 예전 방식(숨은 글상자를 골라 복사)으로 한 번 더
    var old = function (t) {
      var ta = document.createElement('textarea'); ta.value = t; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, t.length);
      var ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      document.body.removeChild(ta);
      if (ok) done(); else fail();
    };
    var copy = function (t) {
      if (!t) return fail();
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done, function () { old(t); });
      else old(t);
    };
    if (script) copy(script);
    else fetchScript().then(copy).catch(fail);
  });

  // ② 시트 부르기
  var busy = false;
  function call(action) {
    var url = $('shUrl').value.trim(), code = $('shCode').value.trim(), date = $('shDate').value;
    if (!okUrl(url)) return Promise.resolve({ ok: false, why: '웹 앱 주소를 확인해 주세요 (https://script.google.com/macros/s/…/exec)' });
    if (!code) return Promise.resolve({ ok: false, why: '연결 코드를 넣어 주세요' });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return Promise.resolve({ ok: false, why: '날짜를 골라 주세요' });
    save({ url: url, code: code });
    var ctl = window.AbortController ? new AbortController() : null;
    var t = setTimeout(function () { if (ctl) ctl.abort(); }, 90000);
    // 머리말을 붙이지 않는다 (붙이면 구글 웹 앱이 사전 확인 요청을 받지 못해 막힘). 본문은 글로 보냄
    return fetch(url, { method: 'POST', body: JSON.stringify({ code: code, date: date, action: action }), signal: ctl ? ctl.signal : undefined, redirect: 'follow' })
      .then(function (r) { return r.json().catch(function () { return { ok: false, why: '시트 답을 읽지 못했어요 (' + r.status + '). 웹 앱 배포의 액세스가 「모든 사용자」인지 확인해 주세요' }; }); })
      .catch(function (e) { return { ok: false, why: e && e.name === 'AbortError' ? '시트 답이 너무 늦어요. 잠시 뒤 다시 해 주세요' : '시트에 닿지 못했어요. 인터넷과 웹 앱 주소를 확인해 주세요' }; })
      .then(function (o) { clearTimeout(t); return o || { ok: false, why: '빈 답이에요' }; });
  }
  function render(o, after) {
    var out = $('shOut');
    if (!o.ok) { out.innerHTML = '<p class="note shbad">' + esc(o.why) + '</p>'; return; }
    var day = o.key.slice(5).replace('-', '/');
    var h = '<div class="shres"><p class="shhead">' + esc(day) + ' (' + esc(o.tab) + ' 탭) ' + (o.wrote ? '시트에 썼어요' : '미리 보기') + '</p>';
    if (o.lines.length) {
      h += '<ul class="shlines">' + o.lines.map(function (l) {
        return '<li><b>' + esc(l.tab) + '</b> ' + l.count + '줄' + (l.empty ? ' · <span class="shred">단가 빈 줄 ' + l.empty + '</span>' : '') + ' · 어림 ' + won(l.total) + '</li>';
      }).join('') + '</ul>';
    } else h += '<p class="hint">' + (o.wrote ? '' : '새로 만들 덩어리가 없어요.') + '</p>';
    if (o.skips.length) h += '<p class="hint small">건너뜀: ' + o.skips.map(esc).join(' / ') + '</p>';
    if (o.skippedCols.length) h += '<p class="hint small">설정에 없는 칸(시트에서 손으로): ' + o.skippedCols.map(esc).join(', ') + '</p>';
    if (o.wrote) h += '<p class="hint">' + o.notes.map(esc).join('<br>') + '<br>시트에서 노란 · 빨간 단가 칸을 확인해 주세요.</p>';
    else if (o.lines.length) h += '<div class="btns"><button type="button" class="b1" id="shWrite">시트에 쓰기</button></div><p class="hint small">노란 칸 = 지난 단가를 넣어 둔 곳, 빨간 칸 = 단가를 넣어야 하는 곳. 잘못 쓰면 시트의 파일 → 버전 기록에서 되돌릴 수 있어요.</p>';
    out.innerHTML = h + '</div>';
    if (after) after();
  }
  function run(action, btn, label) {
    if (busy) return;
    busy = true; btn.disabled = true; var old = btn.textContent; btn.textContent = label;
    $('shOut').innerHTML = '<p class="hint">' + (action === 'write' ? '시트에 쓰는 중이에요… (10~30초)' : '시트를 읽는 중이에요…') + '</p>';
    call(action).then(function (o) {
      render(o, function () {
        var w = $('shWrite');
        if (w) w.addEventListener('click', function () {
          if (!window.confirm('미리 보기대로 시트에 쓸까요? 같은 날짜는 두 번 만들지 않아요.')) return;
          run('write', w, '쓰는 중…');
        });
      });
    }).then(function () { busy = false; btn.disabled = false; btn.textContent = old; });
  }
  $('shPreview').addEventListener('click', function () { run('preview', $('shPreview'), '읽는 중…'); });
})();
