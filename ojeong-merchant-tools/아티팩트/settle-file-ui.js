/* 정산 '파일로 한 번에 넣기' 칸. 파일은 이 휴대폰 안에서만 읽는다 (settle-file.js).
   읽은 표는 window.SettleUI 로 1번(낙찰 내역)·2번(판매 표 붙여 넣기) 칸에 넣어, 붙여넣기와 똑같이 계산한다.
   '정산하고 AI 설명 보기'는 결과로 내려가 AI 설명(settle-ai.js)을 부른다. */
(function () {
  'use strict';
  var F = window.SettleFile, S = window.Settle;
  var $ = function (id) { return document.getElementById(id); };
  var out = $('fileOut');
  if (!F || !out) return;
  var MAX_BYTES = 15 * 1024 * 1024;
  var slots = { buy: null, sale: null };     // { name, how, sheets, pick, warn }
  var reading = 0;
  var LABEL = { buy: '낙찰 내역', sale: '판매 · 거래처 장부' };
  var TO = { buy: '낙찰 내역으로', sale: '판매 · 거래처 장부로' };   // 받침에 맞춘 '으로/로'

  function h(tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === 'on') Object.keys(attrs.on).forEach(function (ev) { el.addEventListener(ev, attrs.on[ev]); });
      else if (attrs[k] !== false && attrs[k] != null) el.setAttribute(k, attrs[k] === true ? '' : attrs[k]);
    });
    var add = function (x) { if (x == null || x === false) return; if (Array.isArray(x)) return x.forEach(add); el.appendChild(typeof x === 'string' ? document.createTextNode(x) : x); };
    for (var i = 2; i < arguments.length; i++) add(arguments[i]);
    return el;
  }
  function say(msg) { var el = $('say'); if (!el) return; el.textContent = ''; setTimeout(function () { el.textContent = msg; }, 30); }
  var won = function (n) { return S.fmt(n) + '원'; };

  function apply(kind) {
    var UI = window.SettleUI, f = slots[kind];
    if (!UI) return;
    var text = f ? f.sheets[f.pick].text : '';
    if (kind === 'buy') UI.setBuy(text); else UI.setSale(text);
  }

  // 12/14: 농협 공판장 '외상판매내역서'처럼 공판장 쪽에서 '판매'라고 적은 산 내역인지 (머리줄에 판매금액, 거래처 열 없음)
  function sellerDoc(f) {
    var rows = f.sheets[f.pick].rows || [], hi = S.findHeader(rows);
    if (hi < 0) return /판매내역/.test(f.name);
    var hd = rows[hi].join('|');
    return /판매금액|판매단가/.test(hd) || /판매내역/.test(f.name);
  }
  // 12/14: 파일 아래쪽 외상(미수금) 칸. 숫자끼리 안 맞으면 공판장 원본으로 확인하게
  function ledgerView(f, st) {
    var L = S.ledger(f.sheets[f.pick].rows || []);
    if (!L) return null;
    var parts = ['전일 ' + won(L.prev)];
    if (isFinite(L.sold)) parts.push('산 것 ' + won(L.sold));
    if (isFinite(L.paid)) parts.push('갚은 돈 ' + won(L.paid));
    if (isFinite(L.interest) && L.interest) parts.push('이자 ' + won(L.interest));
    var probs = [];
    if (!L.ok) probs.push('전일 + 산 것' + (L.interest ? ' + 이자' : '') + ' − 갚은 돈 = ' + won(L.calc).replace('-', '−') + '인데 남은 외상은 ' + won(L.now) + '으로 적혀 있어요');
    if (st && isFinite(L.sold) && Math.round(L.sold) !== Math.round(st.sum)) probs.push('외상 칸의 산 것 ' + won(L.sold) + '이 위 표 합계 ' + won(st.sum) + '과 달라요');
    return [h('span', { class: 'fok' }, '남은 외상 ' + won(L.now) + ' (' + parts.join(' · ') + ')'),
      probs.length ? h('span', { class: 'fbad' }, '파일 숫자끼리 안 맞아요: ' + probs.join('. ') + '. 공판장 원본 문서로 확인해 주세요') : null];
  }
  function slotView(kind) {
    var f = slots[kind];
    if (!f) return h('div', { class: 'fslot empty' }, h('b', null, LABEL[kind]), h('span', null, kind === 'buy' ? '아직 없어요' : '아직 없어요 (없어도 돼요. 아래 2번에 직접 적어도 돼요)'));
    var st = window.SettleUI ? window.SettleUI.status(kind) : null, line, bad = false;
    if (!st) line = '표를 못 찾았어요';
    else if (st.missing.length) { bad = true; line = '열 이름을 다 못 알아봤어요. 아래 ' + (kind === 'buy' ? '1번' : '2번 "영수증 표를 한꺼번에 붙여 넣기"') + '에서 노란 칸의 뜻을 골라 주세요'; }
    else {
      line = st.rows + '줄 읽음 · 합계 ' + won(st.sum);
      var t = st.totals.filter(function (x) { return isFinite(x.amount); })[0];
      if (t) line += Math.round(t.amount) === Math.round(st.sum) ? ' · ✓ 파일의 합계 줄과 같아요' : ' · 파일의 합계 줄(' + won(t.amount) + ')과 달라요';
      if (t && Math.round(t.amount) !== Math.round(st.sum)) bad = true;
    }
    var sp = kind === 'buy' && window.SettleUI && window.SettleUI.split ? window.SettleUI.split() : null;
    var splitLine = sp && sp.names.length ? h('span', { class: 'fok' }, '거래처 열 ' + sp.names.join('·') + ' → 2번에 판 것 ' + sp.lines + '줄을 채웠어요' +
      (sp.noPrice.lines ? '. 단가만 넣어 주세요 (남은 ' + sp.noPrice.lines + '줄)' : '')) : null;
    var sheetSel = null;
    if (f.sheets.length > 1) {
      sheetSel = h('select', { class: 't', 'aria-label': LABEL[kind] + ' 시트 고르기', on: { change: function () { f.pick = Number(sheetSel.value); apply(kind); render(); } } });
      f.sheets.forEach(function (sh, i) { sheetSel.appendChild(h('option', { value: String(i), selected: i === f.pick }, '시트: ' + sh.name + (sh.headerFound ? '' : ' (표 없음)'))); });
    }
    var other = kind === 'buy' ? 'sale' : 'buy';
    return h('div', { class: 'fslot' + (bad ? ' warn' : ' good') },
      h('b', null, LABEL[kind]),
      h('span', { class: 'fname' }, f.name + ' · ' + f.how),
      h('span', { class: bad ? 'fbad' : 'fok' }, line),
      splitLine,
      kind === 'buy' ? ledgerView(f, st) : null,
      kind === 'buy' && sellerDoc(f) ? h('span', { class: 'fok' }, '공판장 판매내역서의 \'판매금액\'은 공판장이 사장님께 판 값, 곧 사장님이 산 값이에요. 그래서 낙찰 내역(산 것)으로 넣었어요. 순이익은 거래처에 판 것을 넣어야 나와요') : null,
      f.warn ? h('span', { class: 'fbad' }, f.warn) : null,
      sheetSel,
      h('div', { class: 'btns tight' },
        h('button', { type: 'button', class: 'b3', on: { click: function () {
          var a = slots[kind], b = slots[other]; slots[kind] = b; slots[other] = a;
          apply(kind); apply(other); render(); say(f.name + ' 파일을 ' + TO[other] + ' 바꿨어요.');
        } } }, TO[other] + ' 바꾸기'),
        h('button', { type: 'button', class: 'b3', on: { click: function () { slots[kind] = null; apply(kind); render(); say(LABEL[kind] + ' 파일을 뺐어요.'); } } }, '빼기')));
  }

  function render() {
    while (out.firstChild) out.removeChild(out.firstChild);
    if (reading) out.appendChild(h('p', { class: 'hint reading' }, '파일을 읽는 중이에요…'));
    out.appendChild(slotView('buy'));
    out.appendChild(slotView('sale'));
    var go = $('fileGo');
    if (go) go.disabled = !(window.SettleUI && window.SettleUI.hasBuy());
    var gh = $('fileGoHint');   // 12/13 통합(D2 A2-14): 꺼진 버튼이 왜 꺼졌는지
    if (gh && go) gh.hidden = !go.disabled;
  }

  function readOne(file) {
    if (file.size > MAX_BYTES) return Promise.reject(new Error(file.name + ': 파일이 너무 커요 (15MB까지)'));
    var buf = file.arrayBuffer ? file.arrayBuffer() : new Promise(function (ok, no) { var r = new FileReader(); r.onload = function () { ok(r.result); }; r.onerror = no; r.readAsArrayBuffer(file); });
    return buf.then(function (ab) { return F.readFile({ name: file.name, bytes: new Uint8Array(ab) }); })
      .catch(function (e) { throw new Error(file.name + ': ' + (e && e.message || '읽지 못했어요')); });
  }

  // 여러 파일을 한 번에: 거래처 열이 있으면 판매 장부, 아니면 낙찰 내역. 같은 쪽이 겹치면 빈 쪽으로 보낸다.
  function addFiles(list) {
    var files = Array.prototype.slice.call(list || []).slice(0, 4);
    if (!files.length) return Promise.resolve();
    reading++; render();
    var errs = [];
    return Promise.all(files.map(function (f) { return readOne(f).catch(function (e) { errs.push(e.message); return null; }); })).then(function (res) {
      reading--;
      var got = res.filter(Boolean), used = {}, where = [];
      got.forEach(function (r) {
        var k = r.kind;
        if (used[k]) k = k === 'buy' ? 'sale' : 'buy';
        if (used[k]) return;
        // 12/13 통합(D3 A3-7): 어느 칸에 들어갔는지, 무엇을 대신했는지 말한다
        var before = slots[k];
        where.push(r.name + ' → ' + LABEL[k] + ' 칸' + (before && before.name !== r.name ? ' (' + before.name + ' 대신)' : ''));
        used[k] = 1; slots[k] = r;
      });
      Object.keys(used).forEach(apply);
      render();
      var box = $('fileErr');
      if (box) { box.hidden = !errs.length; box.textContent = errs.join(' / '); }
      var msg = got.length ? got.length + '개 파일을 읽었어요. ' + where.join(' / ') + '. 칸이 틀렸으면 "바꾸기"를 눌러 주세요.' + (errs.length ? ' 못 읽은 파일도 있어요.' : '') : '파일을 읽지 못했어요. ' + errs.join(' ');
      say(msg);
      var info = $('fileInfo'); if (info) { info.hidden = !got.length; info.textContent = got.length ? where.join(' / ') + '. 칸이 틀렸으면 "바꾸기"를 눌러 주세요.' : ''; }
    });
  }

  function loadSample() {
    // 12/13 D1: 예시는 같은 표를 CSV로 (엑셀 읽기 도구 0.9MB를 안 받아도 돼서 약한 인터넷에서도 몇 초 안에 끝남).
    //   CSV 두 개는 sample-*.xlsx 를 이 화면이 읽은 표 그대로 옮긴 것. 받기용 엑셀 예시(guide.html)는 그대로 둔다.
    var names = [['assets/sample/sample-buy.csv', '낙찰내역_예시.csv'], ['assets/sample/sample-sales.csv', '판매장부_예시.csv']];
    reading++; render();
    return Promise.all(names.map(function (n) {
      return fetch(n[0], { credentials: 'same-origin' }).then(function (r) { if (!r.ok) throw new Error('예시 파일이 없어요'); return r.arrayBuffer(); })
        .then(function (ab) { return F.readFile({ name: n[1], bytes: new Uint8Array(ab) }); });
    })).then(function (res) {
      reading--;
      slots.buy = res[0]; slots.sale = res[1];
      if (window.SettleUI) window.SettleUI.setDay('2026-12-09');
      apply('buy'); apply('sale'); render();
      say('예시 파일 두 개를 넣었어요. 예시 숫자이며 실제 장사 숫자가 아니에요.');
    }, function (e) {
      reading--; render(); say(e.message || '예시 파일을 못 불러왔어요');
      // 2차 E4(B4-5): 위 '예시로 해 보기' 칸도 바로 알게 (숨은 알림 칸만으로는 화면에 안 보임)
      document.dispatchEvent(new CustomEvent('settle:samplefail', { detail: e && e.message || '' }));
    });
  }

  // ---------- 연결 ----------
  var input = $('fileIn');
  input.setAttribute('accept', F.ACCEPT);
  $('filePick').addEventListener('click', function () { input.click(); });
  input.addEventListener('change', function () { var l = input.files; addFiles(l).then(function () { input.value = ''; }); });
  $('fileSample').addEventListener('click', loadSample);
  $('fileGo').addEventListener('click', function () {
    var res = document.querySelector('.result');
    if (res) res.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    // 2차 E6(B6-1): 이 버튼은 결과로 내려가기만 한다. AI 설명은 결과 칸의 'AI 설명 받기'로 따로 (시범 코드가 없어도 정산은 끝난 것으로 보이게).
  });
  // 파일을 끌어다 놓기 (컴퓨터에서 열었을 때)
  var card = $('fileCard');
  if (card) {
    card.addEventListener('dragover', function (e) { e.preventDefault(); card.classList.add('drop'); });
    card.addEventListener('dragleave', function () { card.classList.remove('drop'); });
    card.addEventListener('drop', function (e) { e.preventDefault(); card.classList.remove('drop'); addFiles(e.dataTransfer && e.dataTransfer.files); });
  }
  // 1번·2번 칸을 손으로 고쳐도 버튼 상태·줄 수를 맞춘다
  if (window.Receipts) window.Receipts.onChange(render);
  document.addEventListener('settle:computed', render);

  window.SettleFilesUI = {
    snapshot: function () { return { buy: slots.buy, sale: slots.sale }; },
    clear: function () { slots = { buy: null, sale: null }; render(); },
    restore: function (s) { slots = s ? { buy: s.buy, sale: s.sale } : { buy: null, sale: null }; render(); },
    _add: addFiles,
  };
  render();
})();
