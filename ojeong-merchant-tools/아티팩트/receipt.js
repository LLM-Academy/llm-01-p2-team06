/* 영수증·거래명세서 사진 → AI 분류 → 상인이 확인 → 오늘 정산의 쓴 돈.
   사진은 이 휴대폰에서 줄이고(위치 정보 같은 사진 속 기록도 빠짐) /api/receipt 로만 보낸다.
   돌아온 결과(칸·금액·거래처·근거)만 화면에 두고, 어디에도 저장하지 않는다. 새로 고치면 지워진다.
   settle.js 는 window.Receipts 로 쓴 돈 합계를 가져간다. */
(function () {
  'use strict';
  var CATS = ['물건값', '운송비', '포장재', '수수료', '인건비', '기타'];
  var NOT_IN_PROFIT = '물건값';      // 1번 낙찰 내역으로 원가를 계산하므로 순이익에서 다시 빼지 않는다
  var MAX_PHOTOS = 10, MAX_EDGE = 2000, MAX_PIXELS = 2400000;
  var $ = function (id) { return document.getElementById(id); };
  var box = $('rcptOut');
  if (!box) return;

  var items = [];      // { id, status: 'wait'|'reading'|'review'|'error'|'done', thumb, data, why, vendor, date, doc, lines, notes, edited }
  var code = '';
  var busy = false, seq = 0, listeners = [];

  var fmt = function (n) { return Math.round(n).toLocaleString('ko-KR'); };
  var won = function (n) { return fmt(n) + '원'; };
  // 12/16 QA: 정산 단가 칸과 같은 읽기('2만2천' → 22000). 못 읽으면 예전처럼 숫자만 모은다
  function num(s) {
    if (window.Settle && Settle.parseNum) { var v = Settle.parseNum(s); if (isFinite(v) && v >= 0) return Math.round(v); }
    var t = String(s == null ? '' : s).replace(/[^0-9]/g, ''); return t ? Number(t) : 0;
  }
  function h(tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === 'text') el.textContent = attrs[k];
      else if (k === 'on') Object.keys(attrs.on).forEach(function (ev) { el.addEventListener(ev, attrs.on[ev]); });
      else if (attrs[k] !== false && attrs[k] != null) el.setAttribute(k, attrs[k] === true ? '' : attrs[k]);
    });
    var add = function (x) {
      if (x == null || x === false) return;
      if (Array.isArray(x)) return x.forEach(add);          // 배열 안의 배열도 펼친다
      el.appendChild(typeof x === 'string' ? document.createTextNode(x) : x);
    };
    for (var i = 2; i < arguments.length; i++) add(arguments[i]);
    return el;
  }
  function say(msg) { var el = $('say'); if (!el) return; el.textContent = ''; setTimeout(function () { el.textContent = msg; }, 30); }
  function changed() { listeners.forEach(function (f) { try { f(); } catch (e) { /* 정산 화면 쪽 문제는 여기서 막지 않음 */ } }); }

  // ---------- 사진 줄이기 (이 휴대폰 안에서) ----------
  function shrink(file) {
    return new Promise(function (ok, no) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        var w = img.naturalWidth, hgt = img.naturalHeight;
        var s = Math.min(1, MAX_EDGE / Math.max(w, hgt), Math.sqrt(MAX_PIXELS / (w * hgt)));
        var c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(w * s)); c.height = Math.max(1, Math.round(hgt * s));
        var ctx = c.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(img, 0, 0, c.width, c.height);
        ok({ thumb: url, data: c.toDataURL('image/jpeg', 0.86).split(',')[1] });
      };
      img.onerror = function () { URL.revokeObjectURL(url); no(new Error('이 사진은 열 수 없어요. 다른 사진으로 해 주세요')); };
      img.src = url;
    });
  }

  // ---------- AI에게 보내기 (한 번에 한 장씩) ----------
  function send(it) {
    var ctl = window.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); }, 65000);
    var headers = { 'Content-Type': 'application/json' };
    if (code) headers['x-receipt-code'] = code;
    return fetch('api/receipt', { method: 'POST', headers: headers, body: JSON.stringify({ image: it.data, type: 'image/jpeg' }), signal: ctl ? ctl.signal : undefined, credentials: 'same-origin' })
      .then(function (r) { return r.json().catch(function () { return { ok: false, why: '서버 답을 읽지 못했어요 (' + r.status + ')' }; }); })
      .catch(function (e) { return { ok: false, why: e && e.name === 'AbortError' ? 'AI 답이 너무 늦어요. 다시 해 주세요' : '인터넷이 안 되는 것 같아요. 다시 해 주세요' }; })
      .then(function (out) { clearTimeout(timer); return out; });
  }

  function pump() {
    if (busy) return;
    var it = items.filter(function (x) { return x.status === 'wait'; })[0];
    if (!it) return;
    busy = true; it.status = 'reading'; render();
    send(it).then(function (out) {
      busy = false;
      if (items.indexOf(it) < 0) return pump();           // 기다리는 동안 뺐으면 버림
      if (out && out.ok && out.result) {
        var r = out.result;
        if (!r.readable) { it.status = 'error'; it.why = r.problem || '영수증 글자를 읽지 못했어요'; }
        else {
          it.status = 'review'; it.vendor = r.vendor || ''; it.date = r.date || ''; it.doc = r.doc || ''; it.notes = r.notes || [];
          it.lines = r.lines.map(function (l) { return { category: l.category, amount: l.amount, reason: l.reason, sure: l.sure, aiCategory: l.category, aiAmount: l.amount }; });
          it.data = null;                                    // 다 읽었으면 줄인 사진도 메모리에서 버림
        }
      } else if (out && out.needCode) {
        it.status = 'wait'; needCode(out.why); render(); return;   // 코드 받을 때까지 멈춤
      } else { it.status = 'error'; it.why = (out && out.why) || '다시 해 주세요'; }
      render();
      say(it.status === 'review' ? '영수증을 읽었어요. 칸과 금액을 확인해 주세요.' : '영수증을 읽지 못했어요. ' + it.why);
      pump();
    });
  }

  function needCode(why) {
    var c = $('rcptCode'); if (!c) return;
    c.hidden = false; $('rcptCodeWhy').textContent = why || '시범 코드를 넣어 주세요';
    $('rcptCodeIn').focus();
  }

  function addFiles(list) {
    var files = Array.prototype.slice.call(list || []).filter(function (f) { return /^image\//.test(f.type) || /\.(heic|heif|jpe?g|png|webp)$/i.test(f.name); });
    var room = MAX_PHOTOS - items.filter(function (x) { return x.status !== 'done'; }).length;
    if (files.length > room) say('한 번에 ' + MAX_PHOTOS + '장까지예요. 앞의 ' + Math.max(room, 0) + '장만 읽을게요.');
    files.slice(0, Math.max(room, 0)).forEach(function (f) {
      var it = { id: ++seq, status: 'prep', thumb: '', data: null, lines: [], notes: [] };
      items.push(it);
      shrink(f).then(function (s) { it.thumb = s.thumb; it.data = s.data; it.status = 'wait'; render(); pump(); },
        function (e) { it.status = 'error'; it.why = e.message; render(); });
    });
    render();
  }

  function drop(it) {
    var i = items.indexOf(it); if (i < 0) return;
    items.splice(i, 1); if (it.thumb) URL.revokeObjectURL(it.thumb);
    render(); changed();
  }

  // ---------- 화면 ----------
  function catSelect(line, label) {
    var sel = h('select', { class: 't', 'aria-label': label, on: { change: function () { line.category = sel.value; render(); } } });
    CATS.forEach(function (c) { sel.appendChild(h('option', { value: c, selected: line.category === c }, c === '물건값' ? '물건값 (경매 낙찰)' : c)); });
    return sel;
  }

  function reviewCard(it, n) {
    var vend = h('input', { class: 't', value: it.vendor, autocomplete: 'off', placeholder: '거래처 이름', 'aria-label': n + '번째 영수증 거래처', on: { input: function () { it.vendor = vend.value; } } });
    var lines = it.lines.map(function (l, j) {
      var amt = h('input', { class: 't', value: l.amount ? fmt(l.amount) : '', inputmode: 'numeric', autocomplete: 'off', placeholder: '0', 'aria-label': (j + 1) + '번째 줄 금액 (원)',
        on: { input: function () { l.amount = num(amt.value); }, change: function () { amt.value = l.amount ? fmt(l.amount) : ''; render(); } } });
      var fixed = l.category !== l.aiCategory || l.amount !== l.aiAmount;
      return h('div', { class: 'rline' + (l.sure === '애매' ? ' unsure' : '') },
        h('div', { class: 'rrow' }, catSelect(l, (j + 1) + '번째 줄 칸'), amt),
        h('p', { class: 'why' }, h('b', null, l.aiCategory), ' — ', l.reason),
        l.sure === '애매' ? h('p', { class: 'warn' }, 'AI도 헷갈려 했어요. 칸과 금액을 꼭 봐 주세요.') : null,
        fixed ? h('p', { class: 'mine' }, '직접 고침: ' + l.category + ' ' + won(l.amount)) : null,
        it.lines.length > 1 ? h('button', { type: 'button', class: 'b3', on: { click: function () { it.lines.splice(j, 1); render(); } } }, '이 줄 빼기') : null);
    });
    var sum = it.lines.reduce(function (a, l) { return a + l.amount; }, 0);
    return [
      h('div', { class: 'rhead' }, h('span', { class: 'chip' }, it.doc || '영수증'), it.date ? h('span', { class: 'rdate' }, it.date) : null),
      h('label', { class: 'f' }, '거래처', vend),
      lines,
      it.notes && it.notes.length ? h('div', { class: 'note' }, it.notes.join(' · ')) : null,
      h('div', { class: 'btns' },
        h('button', { type: 'button', class: 'b1', on: { click: function () {
          if (!it.lines.some(function (l) { return l.amount > 0; })) { say('금액을 먼저 적어 주세요.'); amtFocus(it); return; }
          it.status = 'done'; it.lines = it.lines.filter(function (l) { return l.amount > 0; }); render(); changed();
          say((it.vendor || '영수증') + ' ' + won(sum) + '을 쓴 돈에 넣었어요.');
        } } }, '확인 · 쓴 돈에 넣기 (' + won(sum) + ')'),
        h('button', { type: 'button', class: 'b3', on: { click: function () { drop(it); say('영수증을 뺐어요.'); } } }, '빼기')),
    ];
  }
  function amtFocus(it) { setTimeout(function () { var el = document.querySelector('[data-rid="' + it.id + '"] .rline input'); if (el) el.focus(); }, 0); }

  function itemCard(it, n) {
    var thumb = it.thumb ? h('img', { src: it.thumb, alt: n + '번째 영수증 사진', class: 'rthumb', on: { click: function () { this.classList.toggle('big'); } } }) : h('div', { class: 'rthumb empty' });
    var body;
    if (it.status === 'prep' || it.status === 'wait') body = h('p', { class: 'hint' }, it.status === 'prep' ? '사진을 줄이는 중이에요…' : '차례를 기다려요…');
    else if (it.status === 'reading') body = h('p', { class: 'hint reading' }, 'AI가 읽는 중이에요… (10~20초)');
    else if (it.status === 'error') body = [h('div', { class: 'note red' }, it.why),
      h('div', { class: 'btns' },
        it.data ? h('button', { type: 'button', class: 'b2', on: { click: function () { it.status = 'wait'; render(); pump(); } } }, '다시 읽기') : null,
        h('button', { type: 'button', class: 'b3', on: { click: function () { drop(it); } } }, '빼기'))];
    else if (it.status === 'review') body = reviewCard(it, n);
    else body = [h('p', { class: 'done' }, '✓ ', h('b', null, it.vendor || '거래처 없음'), ' · ',
        it.lines.map(function (l) { return l.category + ' ' + won(l.amount); }).join(' · ')),
      h('div', { class: 'btns' },
        h('button', { type: 'button', class: 'b3', on: { click: function () { it.status = 'review'; render(); changed(); } } }, '고치기'),
        h('button', { type: 'button', class: 'b3', on: { click: function () { drop(it); say('쓴 돈에서 뺐어요.'); } } }, '빼기'))];
    return h('div', { class: 'rcard rc-' + it.status, 'data-rid': String(it.id), role: 'group', 'aria-label': n + '번째 영수증' }, thumb, h('div', { class: 'rbody' }, body));
  }

  function render() {
    while (box.firstChild) box.removeChild(box.firstChild);
    items.forEach(function (it, i) { box.appendChild(itemCard(it, i + 1)); });
    var s = summary();
    if (s.count) {
      var parts = CATS.filter(function (c) { return s.by[c]; }).map(function (c) { return c + ' ' + won(s.by[c]); });
      box.appendChild(h('div', { class: 'rsum' },
        h('p', null, h('b', null, '쓴 돈에 넣은 영수증 ' + s.count + '장 · ' + won(s.spent)), ' (순이익에서 빼요)'),
        h('p', { class: 'hint' }, parts.join(' · ')),
        s.by[NOT_IN_PROFIT] ? h('p', { class: 'hint' }, '물건값 ' + won(s.by[NOT_IN_PROFIT]) + '은 1번 낙찰 내역으로 원가를 계산해서 순이익에서 다시 빼지 않아요.') : null));
    }
  }

  function summary() {
    var by = {}, spent = 0, count = 0;
    items.forEach(function (it) {
      if (it.status !== 'done') return;
      count++;
      it.lines.forEach(function (l) { by[l.category] = (by[l.category] || 0) + l.amount; if (l.category !== NOT_IN_PROFIT) spent += l.amount; });
    });
    return { by: by, spent: spent, count: count };
  }

  // ---------- 연결 ----------
  var pick = $('rcptPick'), file = $('rcptFile');
  pick.addEventListener('click', function () { file.click(); });
  file.addEventListener('change', function () { addFiles(file.files); file.value = ''; });
  $('rcptCodeGo').addEventListener('click', function () {
    code = $('rcptCodeIn').value.trim();
    if (!code) return $('rcptCodeIn').focus();
    $('rcptCode').hidden = true; pump();
  });
  $('rcptCodeIn').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('rcptCodeGo').click(); });

  window.Receipts = {
    summary: summary,
    count: function () { return items.length; },
    onChange: function (f) { listeners.push(f); },
    // 정산 '모두 지우기'·'되돌리기'용. 기다리는 사진은 되돌리지 않고 확인 전·후 결과만 남긴다
    snapshot: function () { return items.filter(function (x) { return x.status === 'review' || x.status === 'done'; }); },
    clear: function () { items = []; render(); changed(); },
    restore: function (snap) { items = (snap || []).slice(); render(); changed(); },
    // 시범 코드는 정산 AI 설명(settle-ai.js)과 같이 쓴다 (한 번만 넣으면 되게)
    code: function (v) { if (v != null) code = String(v); return code; },
    // 시험용: 화면 없이 AI 답을 넣어 본다
    _addResult: function (result) {
      var it = { id: ++seq, status: 'review', thumb: '', data: null, vendor: result.vendor, date: result.date, doc: result.doc, notes: result.notes || [],
        lines: result.lines.map(function (l) { return { category: l.category, amount: l.amount, reason: l.reason, sure: l.sure, aiCategory: l.category, aiAmount: l.amount }; }) };
      items.push(it); render(); return it.id;
    },
  };
  render();
})();
