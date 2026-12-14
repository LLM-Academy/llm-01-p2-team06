/* 정산 화면. 계산은 settle-core.js. 저장(localStorage 등)·전송(fetch 등)을 쓰지 않는다.
   영수증 사진 분류(receipt.js)만 사진을 /api/receipt 로 보내고, 확인한 쓴 돈 합계를 window.Receipts 로 넘겨준다.
   파일 넣기(settle-file-ui.js)는 window.SettleUI 로 1번·2번 칸에 표 글을 넣고, AI 설명(settle-ai.js)은 계산이 끝날 때마다 그날 숫자를 받는다. */
(function () {
  'use strict';
  var S = window.Settle;
  var $ = function (id) { return document.getElementById(id); };
  var state = { buyMap: null, saleMap: null, aliases: {}, sales: [], buy: null, salePaste: null };
  var ROLE_ORDER = ['variety', 'spec', 'qty', 'price', 'amount', 'customer', 'item', 'date', 'shipper', 'ignore'];

  function h(tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === 'text') el.textContent = attrs[k];
      else if (k === 'on') Object.keys(attrs.on).forEach(function (ev) { el.addEventListener(ev, attrs.on[ev]); });
      else if (attrs[k] !== false && attrs[k] != null) el.setAttribute(k, attrs[k] === true ? '' : attrs[k]);
    });
    for (var i = 2; i < arguments.length; i++) {
      var c = arguments[i];
      if (c == null || c === false) continue;
      (Array.isArray(c) ? c : [c]).forEach(function (x) { if (x != null && x !== false) el.appendChild(typeof x === 'string' ? document.createTextNode(x) : x); });
    }
    return el;
  }
  function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }
  var won = function (n) { return S.fmt(n) + '원'; };

  // 화면 읽기 프로그램에도 결과를 알린다 (settle.html 의 #say)
  function say(msg) { var el = $('say'); if (!el) return; el.textContent = ''; setTimeout(function () { el.textContent = msg; }, 30); }
  function copy(text, btn, who) {
    var done = function () {
      var t = btn.textContent; btn.textContent = '복사했어요';
      var bx = btn.parentNode && btn.parentNode.parentNode, old = bx && bx.querySelector('.cfail'); if (old) old.parentNode.removeChild(old);   // 앞서 실패 알림이 있었으면 지움 (B5-3)
      say((who ? who + ' ' : '') + '영수증 글을 복사했어요. 카톡에 붙여 보내세요.');
      setTimeout(function () { btn.textContent = t; }, 1500);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fallback);
    else fallback();
    function fallback() {
      var ta = h('textarea', { readonly: true, style: 'position:fixed;top:-1000px' }); ta.value = text;
      document.body.appendChild(ta); ta.select();
      // 12/13 2차 E5(B5-3): execCommand 가 false 면(카톡 안 브라우저 등) '복사했어요'라고 하지 않고, 아래 글을 골라 두고 길게 눌러 복사하라고 알린다
      var ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      document.body.removeChild(ta);
      if (ok) { done(); return; }
      var box = btn.parentNode && btn.parentNode.parentNode, pre = box && box.querySelector('pre');
      var t = btn.textContent; btn.textContent = '복사 안 됨';
      setTimeout(function () { btn.textContent = t; }, 4000);
      var note = box && box.querySelector('.cfail');
      if (box && !note) { note = h('p', { class: 'note red cfail', role: 'status' }, '복사가 안 됐어요. 아래 글을 길게 눌러 복사해 주세요.'); box.insertBefore(note, pre || null); }
      say((who ? who + ' ' : '') + '영수증 글 복사가 안 됐어요. 글을 길게 눌러 복사해 주세요.');
      if (pre) { try { var r = document.createRange(); r.selectNodeContents(pre); var s = window.getSelection(); s.removeAllRanges(); s.addRange(r); } catch (e) { /* 옛 브라우저 */ } }
    }
  }

  // ---------- 1. 낙찰 내역 ----------
  function mappingEditor(t, kind, onChange) {
    var box = h('div', { class: 'cols', role: 'group', 'aria-label': '알아본 열' });
    t.header.forEach(function (name, i) {
      var sel = h('select', { 'aria-label': (name || ('열' + (i + 1))) + ' 열의 뜻', on: { change: function () {
        var m = t.mapping.slice(); m[i] = sel.value;
        // 같은 뜻을 두 열에 고르면 앞의 것을 '안 씀'으로
        if (sel.value !== 'ignore') m.forEach(function (r, j) { if (j !== i && r === sel.value) m[j] = 'ignore'; });
        onChange(m);
      } } });
      ROLE_ORDER.forEach(function (r) {
        if (kind === 'buy' && r === 'customer') return;
        sel.appendChild(h('option', { value: r, selected: t.mapping[i] === r }, S.ROLE_NAMES[r]));
      });
      box.appendChild(h('div', { class: 'col' + (t.mapping[i] === 'ignore' ? ' unk' : '') }, h('div', { class: 'h', title: name }, name || ('열' + (i + 1))), sel));
    });
    return box;
  }

  function tableReport(t, kind, onMap) {
    var out = [];
    var need = t.missing.map(function (r) { return r === 'amount' ? '금액 또는 단가' : S.ROLE_NAMES[r]; });
    out.push(h('p', { class: 'hint' }, t.headerFound ? '이렇게 알아봤어요. 틀린 열은 눌러서 고쳐 주세요. 노란 칸은 계산에 안 쓰는 열이에요.' :
      '맨 윗줄(열 이름)을 못 찾았어요. 열마다 뜻을 골라 주세요. 고르기 전에는 계산하지 않아요.'));
    out.push(mappingEditor(t, kind, onMap));
    if (need.length) out.push(h('div', { class: 'note red' }, h('b', null, need.join(', ') + ' 열을 골라 주세요. '), '고르기 전에는 계산에 넣지 않아요.'));
    else {
      out.push(h('div', { class: 'status' },
        h('span', null, h('b', null, String(t.rows.length)), '줄 읽음'),
        h('span', null, '합계 ', h('b', null, won(t.sum)))));
      t.totals.forEach(function (tt) {
        if (!isFinite(tt.amount)) return;
        var same = Math.round(tt.amount) === Math.round(t.sum);
        out.push(same ? h('p', { class: 'ok' }, '✓ 붙여 넣은 표의 합계 줄(' + won(tt.amount) + ')과 같아요')
          : h('div', { class: 'note red' }, h('b', null, '붙여 넣은 표의 합계 줄은 ' + won(tt.amount) + '이에요. '), '읽은 줄의 합과 ' + won(Math.abs(tt.amount - t.sum)) + ' 차이가 나요. 빠진 줄이 없는지 봐 주세요.'));
      });
    }
    var flags = t.rows.filter(function (r) { return r.flag; });
    if (flags.length) out.push(h('div', { class: 'note' }, h('b', null, '금액이 수량×단가와 다른 줄 ' + flags.length + '개'),
      h('ul', null, flags.slice(0, 5).map(function (r) { return h('li', null, r.variety + ' ' + r.spec + ': ' + r.flag); }))));
    if (t.skipped.length && !need.length) out.push(h('details', null, h('summary', null, '못 읽어서 뺀 줄 ' + t.skipped.length + '개 보기'),
      h('ul', { class: 'hint' }, t.skipped.slice(0, 30).map(function (s) { return h('li', null, s.why + ': ' + s.line); }))));
    return out;
  }

  function readBuy() {
    var text = $('buyText').value;
    var box = clear($('buyOut'));
    if (!text.trim()) { state.buy = null; return; }
    state.buy = S.readTable(text, 'buy', state.buyMap);
    tableReport(state.buy, 'buy', function (m) { state.buyMap = m; readBuy(); renderSales(); compute(); }).forEach(function (n) { box.appendChild(n); });
    fillSplitSales();
  }

  // 낙찰 표에 거래처 수량 열(예: 도매정산시트의 도마·송촌)이 있으면 2번 판 것 줄을 채운다. 단가는 상인이 넣는다.
  // 다시 읽을 때는 파일에서 채운 줄만 바꾸고, 이미 넣은 단가와 손으로 적은 줄은 남긴다.
  function fillSplitSales() {
    var auto = state.buy && !state.buy.missing.length ? S.splitSales(state.buy) : [];
    var had = state.sales.some(function (s) { return s.auto; });
    if (!auto.length && !had) return;
    var price = {};
    state.sales.forEach(function (s) { if (s.auto && s.price !== '') price[s.customer + '|' + s.key] = s.price; });
    var manual = state.sales.filter(function (s) { return !s.auto && (s.customer || s.key || s.qty || s.price); });
    state.sales = auto.map(function (a) {
      return { customer: a.customer, key: a.key, variety: a.variety, spec: a.spec, qty: String(a.qty), price: price[a.customer + '|' + a.key] || '', auto: true };
    }).concat(manual);
  }
  function noPrice() {
    var n = 0, q = 0;
    state.sales.forEach(function (s) { if (s.auto && s.variety && !isFinite(S.parseNum(s.price))) { n++; q += S.parseNum(s.qty) || 0; } });
    return { lines: n, qty: q };
  }

  // ---------- 2. 판 것 ----------
  function groupsNow() {
    if (!state.buy || state.buy.missing.length) return [];
    var seen = {}, g = [];
    state.buy.rows.forEach(function (r) {
      var k = S.keyOf(r.variety, r.spec);
      if (!seen[k]) { seen[k] = 1; g.push({ key: k, variety: r.variety, spec: r.spec }); }
    });
    return g;
  }

  function newSale() { return { customer: '', key: '', variety: '', spec: '', qty: '', price: '' }; }

  function renderSales() {
    var box = clear($('sales'));
    var groups = groupsNow();
    var custList = h('datalist', { id: 'custList' });
    var names = {};
    state.sales.forEach(function (s) { if (s.customer && !names[s.customer]) { names[s.customer] = 1; custList.appendChild(h('option', { value: s.customer })); } });
    box.appendChild(custList);
    if (!state.sales.length) state.sales.push(newSale());
    state.sales.forEach(function (s, i) {
      var id = 'sale' + i;
      var amt = h('b', null, '');
      var upd = function () {
        var q = S.parseNum(s.qty), p = S.parseNum(s.price);
        amt.textContent = isFinite(q) && isFinite(p) ? won(q * p) : (badNum(s) ? '숫자로 못 읽음' : '—');
        if (s.auto) { row.classList.toggle('needp', !isFinite(p)); autoNote.textContent = autoText(); }
        compute();
      };
      var autoText = function () { return '파일에서 채움 · 나간 수량 ' + s.qty + (isFinite(S.parseNum(s.price)) ? '' : ' · 단가를 넣어 주세요'); };
      var autoNote = s.auto ? h('p', { class: 'wide auto' }, autoText()) : null;
      var row;
      var sel = h('select', { class: 't', id: id + 'v', on: { change: function () {
        s.key = sel.value;
        var g = groups.filter(function (x) { return x.key === s.key; })[0];
        s.variety = g ? g.variety : ''; s.spec = g ? g.spec : '';
        upd();
      } } }, h('option', { value: '' }, groups.length ? '— 품종 고르기 —' : '먼저 1번을 붙여 넣어 주세요'));
      groups.forEach(function (g) { sel.appendChild(h('option', { value: g.key, selected: s.key === g.key }, g.variety + (g.spec ? ' · ' + g.spec : ''))); });
      if (s.key && !groups.some(function (g) { return g.key === s.key; })) { s.key = ''; s.variety = ''; s.spec = ''; }
      var field = function (key, label, mode, ph) {
        var inp = h('input', { class: 't', id: id + key, value: s[key], inputmode: mode || null, autocomplete: 'off', placeholder: ph || '',
          list: key === 'customer' ? 'custList' : null, on: { input: function () { s[key] = inp.value; upd(); } } });
        return [h('label', { for: id + key }, label), inp];
      };
      row = h('div', { class: 'sale' + (s.auto && !isFinite(S.parseNum(s.price)) ? ' needp' : ''), role: 'group', 'aria-label': (i + 1) + '번째 판 것' },
        autoNote,
        h('div', { class: 'wide' }, field('customer', '거래처', null, '예: 거래처 가 (식당)')),
        h('div', { class: 'wide' }, h('label', { for: id + 'v' }, '품종 · 규격'), sel),
        h('div', null, field('qty', '수량', 'decimal', '0')),
        h('div', null, field('price', '단가 (원)', 'numeric', s.auto ? '단가 넣기' : '0')),
        h('div', { class: 'amt' }, h('span', null, '금액 ', amt),
          h('button', { type: 'button', class: 'b3', 'aria-label': (i + 1) + '번째 줄 지우기', on: { click: function () { state.sales.splice(i, 1); renderSales(); compute(); say((i + 1) + '번째 줄을 지웠어요.'); } } }, '이 줄 지우기')));
      box.appendChild(row);
      var q = S.parseNum(s.qty), p = S.parseNum(s.price);
      amt.textContent = isFinite(q) && isFinite(p) ? won(q * p) : (badNum(s) ? '숫자로 못 읽음' : '—');
    });
  }
  // 12/13 통합(D3 A3-6): 칸에 무언가 적었는데 숫자로 못 읽은 줄 ('1만3천' 등). 계산 규칙은 그대로(빠짐), 알리기만 한다
  function badNum(s) {
    var q = String(s.qty || '').trim(), p = String(s.price || '').trim();
    return (q !== '' && !isFinite(S.parseNum(q))) || (p !== '' && !isFinite(S.parseNum(p)));
  }

  function readSalePaste() {
    var text = $('saleText').value, box = clear($('saleOut'));
    if (!text.trim()) { state.salePaste = null; return; }
    state.salePaste = S.readTable(text, 'sale', state.saleMap);
    tableReport(state.salePaste, 'sale', function (m) { state.saleMap = m; readSalePaste(); compute(); }).forEach(function (n) { box.appendChild(n); });
  }

  function allSales() {
    var out = [];
    state.sales.forEach(function (s) {
      var q = S.parseNum(s.qty), p = S.parseNum(s.price);
      if (!s.variety || !isFinite(q) || !isFinite(p)) return;
      out.push({ customer: s.customer.trim() || '(거래처 없음)', variety: s.variety, spec: s.spec, qty: q, price: p, amount: q * p });
    });
    if (state.salePaste && !state.salePaste.missing.length) state.salePaste.rows.forEach(function (r) { out.push(r); });
    return out;
  }

  // ---------- 3. 결과 ----------
  function dayLabel() {
    var v = $('day').value;
    if (!v) return '';
    var d = new Date(v + 'T00:00:00');
    return (d.getMonth() + 1) + '/' + d.getDate() + '(' + '일월화수목금토'[d.getDay()] + ')';
  }

  function compute() {
    computeBody();
    try { document.dispatchEvent(new Event('settle:computed')); } catch (e) { /* 옛 브라우저 */ }
  }
  function computeBody() {
    var box = clear($('resOut'));
    var buy = state.buy && !state.buy.missing.length ? state.buy.rows : null;
    var sales = allSales();
    var rc = window.Receipts ? window.Receipts.summary() : { spent: 0, count: 0, by: {} };
    if (!buy || !buy.length) {
      if (window.SettleAI) window.SettleAI.update(null);
      box.appendChild(h('p', { class: 'empty' }, '낙찰 내역을 붙여 넣고 판 것을 적으면 여기에 바로 나와요.' +
        (rc.count ? ' 영수증 쓴 돈 ' + won(rc.spent) + '은 이미 들어가 있어요.' : '')));
      return;
    }
    var other = S.parseNum($('other').value);
    var manual = isFinite(other) ? other : 0;
    var r = S.settle(buy, sales, manual + rc.spent, state.aliases);
    var np = noPrice();
    if (window.SettleAI) window.SettleAI.update(S.aiFacts(r, { day: $('day').value, buy: state.buy, sale: state.salePaste && !state.salePaste.missing.length ? state.salePaste : null, noPrice: np }));

    var left = r.groups.reduce(function (a, g) { if (g.remainQty > 0) { a.qty += g.remainQty; a.cost += g.remainQty * g.avgCost; } return a; }, { qty: 0, cost: 0 });
    // 12/14: 판 것이 없으면(공판장 판매내역서처럼 산 것만 넣었을 때) 순이익 대신 산 것 정리와 본전 단가를 보여 준다
    var buyOnly = !sales.length;
    var beRate = buyOnly && r.boughtAmt > 0 ? r.other / r.boughtAmt : 0;   // 기타 비용을 산 금액 비율로 나눠 단가에 얹음
    if (buyOnly) {
      var qtyAll = r.groups.reduce(function (a, g) { return a + g.boughtQty; }, 0);
      box.appendChild(h('div', { class: 'big' },
        h('div', { class: 'main' }, h('span', null, '오늘 산 것'), h('b', null, h('span', { class: 'nw' }, won(r.boughtAmt))),
          h('span', null, '판 것이 아직 없어서 순이익은 몰라요. 대신 아래에 품종·규격마다 본전 단가(이 값보다 비싸게 팔아야 남는 값)를 적었어요')),
        h('div', null, h('span', null, '산 수량'), h('b', null, S.fmtQty(qtyAll))),
        h('div', null, h('span', null, '품종 · 규격'), h('b', null, r.groups.length + '가지')),
        h('div', null, h('span', null, rc.count ? '쓴 돈 (기타 비용 + 영수증)' : '기타 비용'), h('b', null, won(r.other)))));
      box.appendChild(h('p', { class: 'formula' }, '본전 단가 = 평균 낙찰 단가' + (r.other > 0 ? ' + 쓴 돈 ' + won(r.other) + '을 산 금액 비율로 나눈 몫(단가의 ' + (beRate * 100).toFixed(1) + '%)' : '') +
        '. 거래처에 판 것(판매 장부 파일이나 아래 2번)을 넣으면 순이익과 거래처 영수증이 나와요.'));
    } else {
      box.appendChild(h('div', { class: 'big' },
        h('div', { class: 'main' }, h('span', null, '오늘 순이익 · 이익률'), h('b', null, h('span', { class: 'nw' }, won(r.profit)), ' ', h('span', { class: 'nw' }, '· ' + (r.rate * 100).toFixed(1) + '%'))),
        h('div', null, h('span', null, '판 금액'), h('b', null, won(r.soldAmt))),
        h('div', null, h('span', null, '판 것의 매입 원가'), h('b', null, won(r.soldCost))),
        h('div', null, h('span', null, '산 금액 (낙찰 합계)'), h('b', null, won(r.boughtAmt))),
        h('div', null, h('span', null, rc.count ? '쓴 돈 (기타 비용 + 영수증)' : '기타 비용'), h('b', null, won(r.other))),
        // 2차 E3(B3-11): 순이익은 '판 것'만 센다. 남은 물건과 그 원가를 같은 칸에 보여 줘 '오늘 번 현금'으로 읽지 않게 (계산은 그대로, 표의 남은 수량 × 평균 단가를 더해 보여 주기만)
        left.qty > 0 ? h('div', null, h('span', null, '남은 물건 (순이익에 안 들어감)'), h('b', null, S.fmtQty(left.qty) + ' · 원가 ' + won(left.cost))) : null));
      box.appendChild(h('p', { class: 'formula' }, '순이익 = 판 금액 − 판 것의 매입 원가 − ' + (rc.count ? '쓴 돈' : '기타 비용') + '. 매입 원가는 품종·규격별 평균 낙찰 단가 × 판 수량이에요.'));
    }
    if (rc.count) {
      var cats = ['운송비', '포장재', '수수료', '인건비', '기타'].filter(function (c) { return rc.by[c]; }).map(function (c) { return c + ' ' + won(rc.by[c]); });
      box.appendChild(h('p', { class: 'formula' }, '쓴 돈 ' + won(r.other) + ' = 직접 적은 기타 비용 ' + won(manual) + ' + 영수증 ' + rc.count + '장 ' + won(rc.spent) +
        (cats.length ? ' (' + cats.join(' · ') + ')' : '') + (rc.by['물건값'] ? '. 영수증의 물건값 ' + won(rc.by['물건값']) + '은 낙찰 원가와 겹쳐서 빼지 않았어요.' : '.')));
    }

    // 짚어 줄 것
    // 12/13 통합(D3 A3-6·A3-9): 숫자로 못 읽은 칸, 기타 비용, 여러 날·날짜 다름
    var bad = state.sales.filter(function (s) { return s.variety && badNum(s); });
    if (bad.length) box.appendChild(h('div', { class: 'note red' }, h('b', null, '숫자로 못 읽은 판 것 ' + bad.length + '줄이 판 금액·영수증에서 빠졌어요'),
      h('p', null, '수량·단가 칸에는 숫자만 적어 주세요 (예: 1만3천 → 13000). ' + bad.map(function (s) { return (s.customer || '거래처 없음') + ' ' + s.variety + ' "' + (isFinite(S.parseNum(s.qty)) ? s.price : s.qty) + '"'; }).join(', '))));
    var otherRaw = String($('other').value || '').trim();
    if (otherRaw && !isFinite(other)) box.appendChild(h('div', { class: 'note red' }, h('b', null, '기타 비용 "' + otherRaw + '"을 숫자로 못 읽어 0원으로 셌어요'), h('p', null, '숫자만 적어 주세요 (예: 15만 → 150000).')));
    else if (isFinite(other) && other < 0) box.appendChild(h('div', { class: 'note red' }, h('b', null, '기타 비용이 마이너스(' + won(other) + ')예요'), h('p', null, '쓴 돈은 0보다 큰 숫자로 적어 주세요. 지금은 순이익이 그만큼 커져요.')));
    var dates = {};
    buy.forEach(function (b) { var d = String(b.date || '').slice(0, 10); if (d) dates[d] = 1; });
    var dl = Object.keys(dates);
    if (dl.length > 1) box.appendChild(h('div', { class: 'note red' }, h('b', null, '낙찰 내역에 날짜가 ' + dl.length + '가지 있어요 (' + dl.join(', ') + ')'), h('p', null, '여러 날을 평균 원가로 합쳐 계산해요. 하루치만 넣어 주세요.')));
    else if (dl.length === 1 && /^\d{4}-\d{2}-\d{2}$/.test(dl[0]) && $('day').value && dl[0] !== $('day').value) box.appendChild(h('div', { class: 'note' }, h('b', null, '영수증 날짜가 낙찰 내역 날짜와 달라요'), h('p', null, '낙찰 내역은 ' + dl[0] + ', 위 날짜 칸은 ' + $('day').value + '예요. 영수증에는 날짜 칸의 날이 찍혀요.')));
    if (np.lines) box.appendChild(h('div', { class: 'note' }, h('b', null, '단가를 아직 안 넣은 판 것 ' + np.lines + '줄 (나간 수량 ' + S.fmtQty(np.qty) + ')'),
      h('p', null, '파일의 거래처 열에서 채운 줄이에요. 2번에서 단가를 넣은 줄만 판 금액·원가·순이익에 들어가요.')));
    if (r.unmatched.length) {
      var groups = r.groups;
      box.appendChild(h('div', { class: 'note' }, h('b', null, '낙찰 내역과 품종·규격 글자가 다른 줄 ' + r.unmatched.length + '개'),
        h('p', null, '같은 물건이면 골라 주세요. 고르기 전에는 순이익 계산에서 빼요 (' + won(r.unmatchedAmt) + ').'),
        h('ul', null, r.unmatched.map(function (u) {
          var sel = h('select', { class: 't', 'aria-label': u.sale.variety + ' 을 어느 품종으로 볼지', on: { change: function () {
            if (sel.value) state.aliases[u.key] = sel.value; else delete state.aliases[u.key];
            compute();
          } } }, h('option', { value: '' }, '— 같은 품종 고르기 —'));
          var cand = {};
          u.candidates.forEach(function (c) { cand[c.key] = 1; sel.appendChild(h('option', { value: c.key }, '추천: ' + c.label)); });
          groups.forEach(function (g) { if (!cand[g.key]) sel.appendChild(h('option', { value: g.key }, g.variety + (g.spec ? ' ' + g.spec : ''))); });
          return h('li', null, '판 것 「' + u.sale.variety + (u.sale.spec ? ' ' + u.sale.spec : '') + '」 (' + u.sale.customer + ', ' + won(u.sale.amount) + ')', sel);
        }))));
    }
    if (r.over.length) box.appendChild(h('div', { class: 'note' }, h('b', null, '산 것보다 많이 판 품종'),
      h('ul', null, r.over.map(function (g) { return h('li', null, g.variety + ' ' + g.spec + ': 산 ' + S.fmtQty(g.boughtQty) + ', 판 ' + S.fmtQty(g.soldQty) + '. 전날 남은 물건이면 맞을 수 있어요.'); }))));

    // 품종별
    if (buyOnly) {
      box.appendChild(h('h3', null, '본전 단가 · 이 값보다 비싸게 팔아야 남아요 (' + r.groups.length + '개)'));
      var tb0 = h('tbody');
      r.groups.forEach(function (g) {
        tb0.appendChild(h('tr', null, h('td', null, g.variety + (g.spec ? ' ' + g.spec : '')), h('td', null, S.fmtQty(g.boughtQty)),
          h('td', null, S.fmt(g.boughtAmt)), h('td', null, h('b', null, S.fmt(g.avgCost * (1 + beRate))))));
      });
      box.appendChild(h('div', { class: 'scroll', tabindex: '0', 'aria-label': '본전 단가 표' }, h('table', null,
        h('thead', null, h('tr', null, ['품종 · 규격', '산 수량', '산 금액', '본전 단가'].map(function (x) { return h('th', { scope: 'col' }, x); }))),
        tb0, h('tfoot', null, h('tr', null, h('td', null, '합계'), h('td', null, ''), h('td', null, S.fmt(r.boughtAmt)), h('td', null, ''))))));
      var same0 = Math.round(r.boughtAmt) === Math.round(r.buyLineSum);
      box.appendChild(h('p', { class: same0 ? 'ok' : 'note red', style: 'margin-top:8px;font-size:14.5px' },
        same0 ? '✓ 품종별 산 금액의 합 ' + won(r.boughtAmt) + ' = 낙찰 내역 ' + buy.length + '줄의 합계' : '품종별 합 ' + won(r.boughtAmt) + '이 낙찰 내역 합계 ' + won(r.buyLineSum) + '와 달라요'));
      box.appendChild(h('h3', null, '거래처별 합계 · 카톡 영수증'));
      box.appendChild(h('p', { class: 'empty' }, '2번에 판 것을 적으면 거래처마다 영수증 글이 생겨요.'));
      return;
    }
    box.appendChild(h('h3', null, '품종별 원가 · 판매 (' + r.groups.length + '개)'));
    var tb = h('tbody');
    r.groups.forEach(function (g) {
      tb.appendChild(h('tr', null, h('td', null, g.variety + (g.spec ? ' ' + g.spec : '')),
        h('td', null, S.fmtQty(g.boughtQty)), h('td', null, S.fmt(g.boughtAmt)), h('td', null, S.fmt(g.avgCost)),
        h('td', null, S.fmtQty(g.soldQty)), h('td', null, S.fmt(g.soldAmt)), h('td', { class: g.margin < 0 ? 'neg' : null }, S.fmt(g.margin)),
        h('td', { class: g.remainQty < 0 ? 'neg' : null }, S.fmtQty(g.remainQty))));
    });
    var sumMargin = r.groups.reduce(function (a, g) { return a + g.margin; }, 0);
    box.appendChild(h('p', { class: 'swipe' }, '표가 옆으로 길어요. 손가락으로 표를 왼쪽으로 밀면 판매 − 원가(품종별 손익)가 나와요 →'));   // 12/13 통합(D2 A2-13)
    box.appendChild(h('div', { class: 'scroll', tabindex: '0', 'aria-label': '품종별 표, 옆으로 밀어 보기' }, h('table', null,
      h('thead', null, h('tr', null, ['품종 · 규격', '산 수량', '산 금액', '평균 단가', '판 수량', '판 금액', '판매 − 원가', '남은 수량'].map(function (x) { return h('th', { scope: 'col' }, x); }))),
      tb,
      h('tfoot', null, h('tr', null, h('td', null, '합계'), h('td', null, ''), h('td', null, S.fmt(r.boughtAmt)), h('td', null, ''), h('td', null, ''),
        h('td', null, S.fmt(r.soldAmt)), h('td', null, S.fmt(sumMargin)), h('td', null, ''))))));
    var same = Math.round(r.boughtAmt) === Math.round(r.buyLineSum);
    box.appendChild(h('p', { class: same ? 'ok' : 'note red', style: 'margin-top:8px;font-size:14.5px' },
      same ? '✓ 품종별 산 금액의 합 ' + won(r.boughtAmt) + ' = 낙찰 내역 ' + buy.length + '줄의 합계' : '품종별 합 ' + won(r.boughtAmt) + '이 낙찰 내역 합계 ' + won(r.buyLineSum) + '와 달라요'));

    // 거래처별 · 영수증
    box.appendChild(h('h3', null, '거래처별 합계 · 카톡 영수증'));
    if (!r.customers.length) box.appendChild(h('p', { class: 'empty' }, '2번에 판 것을 적으면 거래처마다 영수증 글이 생겨요.'));
    var label = dayLabel();
    r.customers.forEach(function (c) {
      var text = S.receipt(c, label);
      var btn = h('button', { type: 'button', class: 'b2', 'aria-label': c.name + ' 영수증 복사', on: { click: function () { copy(text, btn, c.name); } } }, '복사');
      var cb = bad.filter(function (s) { return (s.customer.trim() || '(거래처 없음)') === c.name; }).length;
      box.appendChild(h('div', { class: 'cust' }, h('div', { class: 'top2' }, h('b', null, c.name + ' · ' + won(c.total)), btn),
        cb ? h('p', { class: 'note red' }, '숫자로 못 읽은 줄 ' + cb + '개가 이 영수증에서 빠졌어요.') : null, h('pre', null, text)));
    });
    if (r.customers.length) box.appendChild(h('p', { class: 'hint' }, '복사한 뒤 카톡에서 그 거래처에 직접 붙여 보내세요. 이 화면은 아무것도 보내지 않아요.'));
  }

  // ---------- 예시 (실제 장사 숫자가 아님) ----------
  var SAMPLE_BUY = ['경매일\t품목\t품종\t규격\t출하자\t수량(상자)\t낙찰 단가(원)\t낙찰 금액(원)',
    '2026-12-09\t방울토마토\t대추방울\t5kg 상자\t출하자 A\t40\t10,500\t420,000',
    '2026-12-09\t딸기\t설향\t0.5kg 상자\t출하자 B\t120\t4,800\t576,000',
    '2026-12-09\t감귤\t조생귤\t5kg 상자\t출하자 C\t60\t8,200\t492,000',
    '2026-12-09\t사과\t후지\t10kg 상자\t출하자 D\t30\t29,000\t870,000'].join('\n');
  var SAMPLE_SALES = [
    ['거래처 가 (식당)', '대추방울', '5kg 상자', '15', '13000'], ['거래처 나 (과일 가게)', '대추방울', '5kg 상자', '20', '12500'],
    ['거래처 나 (과일 가게)', '설향', '0.5kg 상자', '100', '6000'], ['거래처 다 (식당)', '조생귤', '5kg 상자', '40', '10000'],
    ['거래처 가 (식당)', '후지', '10kg 상자', '10', '34000']];

  function loadSample() {
    $('buyText').value = SAMPLE_BUY; state.buyMap = null; readBuy();
    state.sales = SAMPLE_SALES.map(function (x) { return { customer: x[0], key: S.keyOf(x[1], x[2]), variety: x[1], spec: x[2], qty: x[3], price: x[4] }; });
    $('other').value = '150,000'; $('day').value = '2026-12-09';
    $('moreBox').open = true;   // 12/14: 접어 둔 기타 비용 칸도 예시 값이 보이게
    renderSales(); compute();
  }

  // ---------- 연결 ----------
  var timer;
  // 12/13 통합(D3 A3-17): 손으로 적은 것이 있으면 떠나기 전에 묻는다 (예시·파일로 채운 것은 묻지 않음)
  var dirty = false;
  ['buyText', 'saleText', 'other'].forEach(function (id) { $(id).addEventListener('input', function (e) { if (e.isTrusted) dirty = true; }); });
  $('sales').addEventListener('input', function (e) { if (e.isTrusted) dirty = true; });
  // 2차 E4(B4-4): 이 사이트 '따라 하기'로 갈 때는 묻지 않는다 (← 뒤로 오면 적은 것이 그대로 있음)
  var toGuide = 0;
  document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('a[href^="guide.html"]')) toGuide = Date.now(); }, true);
  window.addEventListener('beforeunload', function (e) { if (Date.now() - toGuide < 3000) return; if (dirty && ($('buyText').value.trim() || $('saleText').value.trim() || state.sales.some(function (s) { return !s.auto && (s.qty || s.price); }))) { e.preventDefault(); e.returnValue = ''; } });
  $('buyText').addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(function () { state.buyMap = null; readBuy(); renderSales(); compute(); }, 250); });
  $('saleText').addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(function () { state.saleMap = null; readSalePaste(); compute(); }, 250); });
  $('other').addEventListener('input', compute);
  $('day').addEventListener('input', compute);
  $('addSale').addEventListener('click', function () {
    var last = state.sales[state.sales.length - 1];
    var s = newSale(); if (last) s.customer = last.customer;   // 같은 거래처를 이어 적기 쉽게
    state.sales.push(s); renderSales();
    var el = document.getElementById('sale' + (state.sales.length - 1) + 'v'); if (el) el.focus();
  });
  $('sample').addEventListener('click', loadSample);
  // 모두 지우기: 바로 지우되, 10초 동안 되돌릴 수 있게 (점검표 '먼저 고칠 것')
  var undoTimer, undoSnap = null;
  function hideUndo() { clearTimeout(undoTimer); undoSnap = null; $('undoBar').hidden = true; }
  $('clearAll').addEventListener('click', function () {
    var R = window.Receipts, FU = window.SettleFilesUI, AI = window.SettleAI;
    var had = $('buyText').value || $('saleText').value || $('other').value || state.sales.length || (R && R.count());
    undoSnap = had ? { buyText: $('buyText').value, saleText: $('saleText').value, other: $('other').value, day: $('day').value, state: state, receipts: R ? R.snapshot() : null,
      files: FU ? FU.snapshot() : null, ai: AI ? AI.snapshot() : null } : null;
    if (FU) FU.clear(); if (AI) AI.clear();
    $('buyText').value = ''; $('saleText').value = ''; $('other').value = '';
    state = { buyMap: null, saleMap: null, aliases: {}, sales: [], buy: null, salePaste: null };
    if (R) R.clear();
    readBuy(); readSalePaste(); renderSales(); compute();
    if (!undoSnap) { say('지울 것이 없어요.'); return; }
    $('undoBar').hidden = false; say('모두 지웠어요. 10초 안에 되돌릴 수 있어요.');
    clearTimeout(undoTimer); undoTimer = setTimeout(hideUndo, 10000);
  });
  $('undo').addEventListener('click', function () {
    if (!undoSnap) return hideUndo();
    var u = undoSnap;
    $('buyText').value = u.buyText; $('saleText').value = u.saleText; $('other').value = u.other; $('day').value = u.day;
    if (u.other) $('moreBox').open = true;
    state = u.state; if (window.Receipts) window.Receipts.restore(u.receipts);
    if (window.SettleFilesUI) window.SettleFilesUI.restore(u.files); if (window.SettleAI) window.SettleAI.restore(u.ai);
    readBuy(); readSalePaste(); renderSales(); compute();
    hideUndo(); say('되돌렸어요.'); $('buyText').focus();
  });
  var pb = $('pasteBuy');
  if (navigator.clipboard && navigator.clipboard.readText) {
    pb.addEventListener('click', function () {
      navigator.clipboard.readText().then(function (t) { $('buyText').value = t; state.buyMap = null; readBuy(); renderSales(); compute(); },
        function () { $('buyText').focus(); });
    });
  } else pb.hidden = true;
  var now = new Date();
  $('day').value = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
  if (window.Receipts) window.Receipts.onChange(compute);
  // 파일 넣기 칸이 쓰는 문 (settle-file-ui.js)
  window.SettleUI = {
    setBuy: function (text) { $('buyText').value = text || ''; state.buyMap = null; readBuy(); renderSales(); compute(); },
    setSale: function (text) { $('saleText').value = text || ''; state.saleMap = null; if (text) $('salePasteBox').open = true; readSalePaste(); compute(); },
    setDay: function (v) { $('day').value = v; compute(); },
    status: function (kind) {
      var t = kind === 'buy' ? state.buy : state.salePaste;
      return t ? { rows: t.rows.length, sum: t.sum, missing: t.missing.slice(), totals: t.totals.slice() } : null;
    },
    hasBuy: function () { return !!(state.buy && !state.buy.missing.length && state.buy.rows.length); },
    split: function () { return { names: state.buy && state.buy.split ? state.buy.split.map(function (x) { return x.name; }) : [], lines: state.sales.filter(function (s) { return s.auto; }).length, noPrice: noPrice() }; }
  };
  renderSales(); compute();
})();
