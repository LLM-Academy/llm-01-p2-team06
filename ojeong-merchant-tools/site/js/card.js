// 거래처 카톡 입고 안내문: 오늘 들어온 물건을 적으면 1080×1350 이미지와 카톡 글을 이 휴대폰에서 만든다.
// 서버·AI를 쓰지 않는다 (비용 0). 가게 정보는 입고 영상 화면과 같은 저장 칸(ojeong-reel-store)을 쓴다.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var KEEP = 'ojeong-reel-store', LAST = 'ojeong-card-last', SF = ['sName', 'sRoom', 'sPhone', 'sNotes'];
  var MAXROWS = 8, QTY = ['넉넉', '보통', '조금', ''];
  var QTYTXT = { '넉넉': '물량 넉넉', '보통': '물량 보통', '조금': '물량 조금', '': '' };
  var rows = [];
  var cv = $('cv'), ctx = cv.getContext('2d'), W = 1080, H = 1350;
  // 12/14 디자인 검토 3번: 거래처에 나가는 그림도 사이트 새벽 색으로 (이름은 예전 그대로: plum = 새벽 남색, lime = 호박)
  var C = { bg: '#F7F5F0', plum: '#0C132E', ink: '#151A28', ink2: '#5A5F6E', lime: '#FFC24A', lilac: '#EFEBE2', line: '#E2DDD2', onDark2: '#C3C7D3' };
  // 12/15 한눈: 바탕(머리·바닥 띠) 색 4가지. 기본은 예전 그대로 '밤하늘'. 고른 것은 이 휴대폰에 기억
  var THEMES = [
    { id: 'night', label: '밤하늘', plum: '#0C132E', lime: '#FFC24A' },
    { id: 'orange', label: '귤빛', plum: '#B23A0B', lime: '#FFE3C7' },
    { id: 'board', label: '칠판', plum: '#22372B', lime: '#F5D76E' },
    { id: 'ink', label: '깔끔', plum: '#191F28', lime: '#E5E8EB' }
  ];
  var themeId = 'night';
  try { themeId = localStorage.getItem('ojeong.cardTheme') || 'night'; } catch (e) { /* 기억 못 해도 됨 */ }
  function setTheme(id, keep) {
    var t = THEMES.filter(function (x) { return x.id === id; })[0] || THEMES[0];
    themeId = t.id; C.plum = t.plum; C.lime = t.lime;
    var box = document.getElementById('theme');
    if (box) Array.prototype.forEach.call(box.querySelectorAll('[data-theme]'), function (b) { b.setAttribute('aria-checked', b.getAttribute('data-theme') === themeId); });
    if (keep) { try { localStorage.setItem('ojeong.cardTheme', themeId); } catch (e) { /* 없음 */ } }
  }
  (function () {
    var box = document.getElementById('theme'); if (!box) return;
    box.innerHTML = THEMES.map(function (t) {
      return '<button type="button" role="radio" aria-checked="false" data-theme="' + t.id + '"><i style="background:linear-gradient(180deg,' + t.plum + ' 0 34%,#F7F5F0 34% 82%,' + t.plum + ' 82%)"><b style="background:' + t.lime + '"></b></i>' + t.label + '</button>';
    }).join('');
    box.addEventListener('click', function (e) {
      var b = e.target.closest('[data-theme]'); if (!b) return;
      setTheme(b.getAttribute('data-theme'), true); schedule();
    });
  })();
  setTheme(themeId, false);
  var FONT = 'CardSans, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';

  // ---------- 가게 정보 (입고 영상 화면과 같이 씀) ----------
  try {
    var kept = JSON.parse(localStorage.getItem(KEEP) || 'null');
    if (kept) SF.forEach(function (k) { if (kept[k]) $(k).value = kept[k]; });
  } catch (e) { /* 없음 */ }
  var saveFail = false;   // 12/13 통합(D3 A3-20): 저장 못 하면 다음 안내 끝에 알린다
  function keepStore() {
    try {
      if ($('remember').checked) { var o = {}; SF.forEach(function (k) { o[k] = $(k).value.trim(); }); localStorage.setItem(KEEP, JSON.stringify(o)); }
    } catch (e) { saveFail = true; }
  }
  function keepRows() {
    try { if ($('remember').checked) localStorage.setItem(LAST, JSON.stringify({ rows: rows, extra: $('extra').value.trim() })); } catch (e) { saveFail = true; }
  }

  // ---------- 품목 이름 목록 (aT 이름표에서, 중복 없이) ----------
  (function () {
    var seen = {}, html = '';
    (window.LIVE_ITEMS || []).forEach(function (x) {
      var n = x[1];
      if (seen[n] || /^(기타|-)$/.test(n)) return;
      seen[n] = 1; html += '<option value="' + esc(n) + '"></option>';
    });
    $('names').innerHTML = html;
  })();

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function priceTxt(p) {
    p = String(p || '').trim();
    if (!p) return '';
    // 12/13 통합(D3 A3-15): 전각 숫자는 바꿔 읽고, 바른 숫자 모양(12000, 12,000)일 때만 '12,000원'으로. 아니면 적은 그대로
    // 2차 E3(B3-16): '12000원'처럼 끝에 '원'을 붙여 적어도 숫자 모양이면 '12,000원'으로
    var q = p.replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); }).replace(/\s*원$/, '');
    if (/^[1-9]\d*$/.test(q) || /^[1-9]\d{0,2}(,\d{3})+$/.test(q)) return Number(q.replace(/,/g, '')).toLocaleString('ko-KR') + '원';
    // 12/18 최종 심사: 안내 글이 '1.2만원'처럼 적으라는데 '1.2만'·'1만2천'은 '원' 없이 그대로 나갔음 → 만·천도 숫자로 (정산 단가 칸과 같은 읽기)
    var k = q.replace(/\s/g, ''), v = 0, mm = k.match(/^(\d+(?:\.\d+)?)만(?:(\d+)천|(\d{1,4}))?$/), mt = k.match(/^(\d+(?:\.\d+)?)천$/);
    if (mm) v = Math.round(parseFloat(mm[1]) * 10000 + (mm[2] ? Number(mm[2]) * 1000 : mm[3] ? Number(mm[3]) : 0));
    else if (mt) v = Math.round(parseFloat(mt[1]) * 1000);
    if (v > 0) return v.toLocaleString('ko-KR') + '원';
    return p;
  }
  function dayTxt() {
    var off = Number((document.querySelector('input[name=day]:checked') || {}).value || 0);
    var d = new Date(Date.now() + off * 86400000);
    return { long: (d.getMonth() + 1) + '월 ' + d.getDate() + '일 (' + '일월화수목금토'[d.getDay()] + ')',
      short: (d.getMonth() + 1) + '/' + d.getDate() + '(' + '일월화수목금토'[d.getDay()] + ')',
      file: String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0'), off: off };
  }

  // ---------- 물건 줄 입력 ----------
  function blank() { return { item: '', spec: '', qty: '', price: '' }; }
  function drawRows() {
    var html = '';
    rows.forEach(function (r, i) {
      var q = QTY.map(function (v) {
        return '<label><input type="radio" name="q' + i + '" value="' + v + '"' + (r.qty === v ? ' checked' : '') + ' data-i="' + i + '" data-k="qty">' + (v || '안 적기') + '</label>';
      }).join('');
      html += '<div class="rowc"><span class="rno">물건 ' + (i + 1) + '</span>' +
        (rows.length > 1 ? '<button type="button" class="del" data-del="' + i + '" aria-label="물건 ' + (i + 1) + ' 지우기">✕</button>' : '') +
        '<div class="two"><div class="f"><label for="it' + i + '">품목</label><input id="it' + i + '" type="text" list="names" maxlength="16" placeholder="예: 대추방울토마토" value="' + esc(r.item) + '" data-i="' + i + '" data-k="item"></div>' +
        '<div class="f"><label for="sp' + i + '">규격</label><input id="sp' + i + '" type="text" maxlength="14" placeholder="예: 3kg 상자" value="' + esc(r.spec) + '" data-i="' + i + '" data-k="spec"></div></div>' +
        '<div class="f"><span class="lab" id="ql' + i + '">물량</span><div class="seg" role="radiogroup" aria-labelledby="ql' + i + '">' + q + '</div></div>' +
        '<div class="f"><label for="pr' + i + '">가격 <small>(비우면 "가격 문의")</small></label><input id="pr' + i + '" type="text" inputmode="text" maxlength="14" placeholder="예: 12000 또는 1.2만원" value="' + esc(r.price) + '" data-i="' + i + '" data-k="price"></div></div>';
    });
    $('rows').innerHTML = html;
    $('addRow').disabled = rows.length >= MAXROWS;
    $('addRow').textContent = rows.length >= MAXROWS ? '한 장에 ' + MAXROWS + '줄까지 넣을 수 있어요' : '＋ 물건 한 줄 더';
  }
  $('rows').addEventListener('input', function (e) {
    var t = e.target, i = t.getAttribute('data-i'), k = t.getAttribute('data-k');
    if (i == null || !k) return;
    rows[+i][k] = t.value; schedule();
  });
  $('rows').addEventListener('change', function (e) {
    var t = e.target, i = t.getAttribute('data-i'), k = t.getAttribute('data-k');
    if (i != null && k) { rows[+i][k] = t.value; schedule(); }
  });
  $('rows').addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-del]');
    if (!b) return;
    rows.splice(+b.getAttribute('data-del'), 1); drawRows(); schedule();
  });
  $('addRow').addEventListener('click', function () {
    if (rows.length >= MAXROWS) return;
    rows.push(blank()); drawRows(); schedule();
    var el = $('it' + (rows.length - 1)); if (el) el.focus();
  });
  var last = null;
  try { last = JSON.parse(localStorage.getItem(LAST) || 'null'); } catch (e) { last = null; }
  if (last && last.rows && last.rows.length) $('loadLast').hidden = false;
  $('loadLast').addEventListener('click', function () {
    if (!last || !last.rows) return;
    rows = last.rows.slice(0, MAXROWS).map(function (r) { return { item: r.item || '', spec: r.spec || '', qty: r.qty || '', price: r.price || '' }; });
    if (last.extra && !$('extra').value) $('extra').value = last.extra;
    drawRows(); schedule(); say('지난번 목록을 불러왔어요. 오늘 물량·가격을 고쳐 주세요.');
  });
  ['extra'].concat(SF).forEach(function (k) { $(k).addEventListener('input', schedule); });
  Array.prototype.forEach.call(document.querySelectorAll('input[name=day]'), function (r) { r.addEventListener('change', schedule); });

  // ---------- 이미지 그리기 ----------
  function rr(x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  // 글자가 maxW 안에 들어가게 크기를 줄이고, 그래도 넘치면 끝을 … 로 자른다
  function fit(text, maxW, size, weight, min) {
    var s = size;
    ctx.font = weight + ' ' + s + 'px ' + FONT;
    while (ctx.measureText(text).width > maxW && s > (min || 24)) { s -= 2; ctx.font = weight + ' ' + s + 'px ' + FONT; }
    var t = text;
    while (ctx.measureText(t).width > maxW && t.length > 1) t = t.slice(0, -1);
    if (t !== text) t = t.slice(0, -1) + '…';
    return { t: t, s: s };
  }
  function text(t, x, y, size, weight, color, align, maxW, min) {
    var f = maxW ? fit(t, maxW, size, weight, min) : { t: t, s: size };
    ctx.font = weight + ' ' + f.s + 'px ' + FONT; ctx.fillStyle = color; ctx.textAlign = align || 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillText(f.t, x, y);
    return ctx.measureText(f.t).width;
  }
  function used() { return rows.filter(function (r) { return r.item.trim(); }); }
  function draw() {
    var d = dayTxt(), name = $('sName').value.trim() || '가게 이름', room = $('sRoom').value.trim(), phone = $('sPhone').value.trim();
    var notes = $('sNotes').value.split('/').map(function (x) { return x.trim(); }).filter(Boolean).slice(0, 2);
    var list = used(), X = 72, R = W - 72;
    ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
    // 머리
    ctx.fillStyle = C.plum; ctx.fillRect(0, 0, W, 300);
    ctx.fillStyle = C.lime; rr(X, 64, 250, 58, 29); ctx.fill();
    text(d.off ? '내일 입고 안내' : '오늘 입고 안내', X + 125, 104, 32, 800, C.plum, 'center');
    text(d.long, X, 200, 76, 800, '#FFFFFF', 'left', R - X);
    text(name, X, 262, 46, 700, C.lime, 'left', R - X);
    // 물건 줄
    var top0 = 340, bottom = $('extra').value.trim() ? 1090 : 1170, n = Math.max(list.length, 1);
    var rh = Math.min(200, (bottom - top0) / n);
    var top = top0 + Math.max(0, ((bottom - top0) - rh * n) / 2);   // 물건이 적으면 가운데로
    ctx.fillStyle = '#FFFFFF'; rr(X - 24, top - 20, W - 2 * (X - 24), rh * n + 40, 28); ctx.fill();
    if (!list.length) text('물건을 적으면 여기에 나와요', W / 2, top + rh / 2 + 14, 38, 700, C.ink2, 'center');
    var big = Math.min(64, rh * 0.4), small = Math.min(36, rh * 0.25);
    list.forEach(function (r, i) {
      var y = top + rh * i, mid = y + rh / 2;
      if (i) { ctx.fillStyle = C.line; ctx.fillRect(X, y, R - X, 2); }
      var price = priceTxt(r.price) || '가격 문의';
      var pw = text(price, R, mid + big * 0.36, big, 800, r.price.trim() ? C.ink : C.ink2, 'right', 330, 26);
      var left = R - pw - 36 - X;
      var hasSub = r.spec.trim() || r.qty;
      text(r.item.trim(), X, hasSub ? mid - 4 : mid + big * 0.36, big, 800, C.ink, 'left', left, 26);
      if (hasSub) {
        var sx = X;
        if (r.spec.trim()) sx += text(r.spec.trim(), X, mid + small + 10, small, 700, C.ink2, 'left', left * 0.6, 20) + 16;
        if (r.qty) {
          var qt = QTYTXT[r.qty]; ctx.font = '700 ' + (small - 4) + 'px ' + FONT;
          var qw = ctx.measureText(qt).width + 28;
          ctx.fillStyle = r.qty === '넉넉' ? C.lime : C.lilac; rr(sx, mid + 10, qw, small + 12, (small + 12) / 2); ctx.fill();
          text(qt, sx + qw / 2, mid + small + 6, small - 4, 700, C.plum, 'center');
        }
      }
    });
    // 한마디
    var ex = $('extra').value.trim();
    if (ex) { ctx.fillStyle = C.lilac; rr(X - 24, 1110, W - 2 * (X - 24), 72, 22); ctx.fill(); text(ex, W / 2, 1157, 34, 700, C.ink, 'center', W - 2 * X); }
    // 바닥: 전화·호수
    ctx.fillStyle = C.plum; ctx.fillRect(0, 1210, W, 140);
    text(phone ? '주문·문의 ' + phone : '주문·문의는 카톡 주세요', X, 1272, 46, 800, '#FFFFFF', 'left', R - X);
    text(['오정농수산물도매시장' + (room ? ' ' + room : '')].concat(notes).join(' · '), X, 1320, 28, 700, C.onDark2, 'left', R - X, 20);
  }
  function plain() {
    var d = dayTxt(), name = $('sName').value.trim(), room = $('sRoom').value.trim(), phone = $('sPhone').value.trim();
    var lines = ['[' + (name || '가게') + ' · ' + d.short + ' ' + (d.off ? '내일' : '오늘') + ' 입고 안내]'];
    used().forEach(function (r) {
      var bits = [r.item.trim() + (r.spec.trim() ? ' ' + r.spec.trim() : '')];
      if (r.qty) bits.push(QTYTXT[r.qty]);
      bits.push(priceTxt(r.price) || '가격 문의');
      lines.push('· ' + bits.join(' / '));
    });
    var ex = $('extra').value.trim(); if (ex) lines.push('', ex);
    lines.push('', phone ? '주문·문의 ' + phone : '주문·문의는 카톡 주세요');   // 12/18: 전화번호가 없으면 '전화 주세요'만 나가던 것
    lines.push('오정농수산물도매시장' + (room ? ' ' + room : ''));
    $('sNotes').value.split('/').map(function (x) { return x.trim(); }).filter(Boolean).forEach(function (x) { lines.push(x); });
    return lines.join('\n');
  }
  var raf = 0;
  function schedule() { cancelAnimationFrame(raf); raf = requestAnimationFrame(function () { draw(); $('txt').textContent = plain(); }); }
  function say(t, bad) { $('msg').textContent = t + (saveFail && !bad ? ' (가게 정보는 기억하지 못했어요)' : ''); $('msg').className = 'msg' + (bad ? ' bad' : ''); }
  function ready() {
    if (!used().length) { say('물건을 한 줄 이상 적어 주세요.', true); var el = $('it0'); if (el) el.focus(); return false; }
    keepStore(); keepRows(); return true;
  }
  function fileName() { return '입고안내_' + dayTxt().file + '.png'; }

  // ---------- 보내기 ----------
  $('share').addEventListener('click', function () {
    if (!ready()) return;
    draw();
    cv.toBlob(function (blob) {
      var file = blob && window.File ? new File([blob], fileName(), { type: 'image/png' }) : null;
      if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
        navigator.share({ files: [file] }).then(function () { say('보냈어요. 카톡에서 거래처를 골라 주세요.'); })
          .catch(function (e) { if (e && e.name !== 'AbortError') say('보내지 못했어요. "이미지 저장" 뒤 카톡에서 사진으로 보내 주세요.', true); });
      } else {
        say('이 휴대폰·브라우저는 바로 보내기가 안 돼요. "이미지 저장" 뒤 카톡에서 사진으로 보내 주세요.', true);
      }
    }, 'image/png');
  });
  $('save').addEventListener('click', function (e) {
    if (!ready()) { e.preventDefault(); return; }
    draw();
    this.href = cv.toDataURL('image/png'); this.download = fileName();
    say('저장했어요. 카톡에서 사진으로 보내면 돼요.');
  });
  $('copy').addEventListener('click', function () {
    if (!ready()) return;
    var t = plain();
    var done = function () { say('글을 복사했어요. 카톡 대화방에 붙여 넣어 주세요.'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done, fallback); else fallback();
    function fallback() {
      var ta = document.createElement('textarea'); ta.value = t; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      // 12/13 2차 E5(B5-3): execCommand 가 false 를 돌려주면(카톡 안 브라우저 등) '복사했어요'라고 하지 않는다
      var ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      if (ok) done(); else { say('복사가 안 됐어요. 미리 보기의 글을 길게 눌러 복사해 주세요.', true); pickText(); }
      document.body.removeChild(ta);
    }
    function pickText() {   // 아래 글 미리 보기를 골라 두어 길게 누르기 쉽게
      $('notice-text-view').checked = true;
      try { var el = $('txt'), r = document.createRange(); r.selectNodeContents(el); var s = window.getSelection(); s.removeAllRanges(); s.addRange(r); el.scrollIntoView({ block: 'nearest' }); } catch (e) { /* 옛 브라우저 */ }
    }
  });

  // ---------- 글꼴 (Pretendard, SIL OFL, jsDelivr) ----------
  function loadFonts() {
    if (!window.FontFace) return Promise.resolve();
    // 12/18 최종 심사: 전체 글꼴 2개가 약 1.5MB라 느린 LTE에서 그림 글자가 늦었음 → 같은 글꼴의 흔한 글자판(KS X 1001 한글 2,350자 + 영문·숫자, 2개 약 540KB).
    //   드문 글자(예: 똠)는 그 글자만 휴대폰 기본 글꼴로 그려진다.
    var base = 'https://cdn.jsdelivr.net/npm/pretendard@1.3.9/dist/web/static/woff2-subset/';
    return Promise.all([['Pretendard-ExtraBold.subset.woff2', '800'], ['Pretendard-Bold.subset.woff2', '700']].map(function (f) {
      return new FontFace('CardSans', 'url(' + base + f[0] + ')', { weight: f[1] }).load()
        .then(function (x) { document.fonts.add(x); }).catch(function () { /* 기본 글꼴로 */ });
    }));
  }

  rows = [blank()];
  // 입고 영상 화면의 '이 물건으로 카톡 안내문도 만들기'에서 오면 품목 이름을 첫 줄에 채운다 (card.html?item=이름)
  try { var fromReel = new URLSearchParams(location.search).get('item'); if (fromReel) rows[0].item = fromReel.trim().slice(0, 20); } catch (e) { /* 옛 브라우저 */ }
  drawRows(); schedule();
  loadFonts().then(schedule);
})();
