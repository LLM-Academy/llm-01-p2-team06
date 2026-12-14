/* 정산 AI 설명. 누를 때만 그날 정산 숫자(Settle.aiFacts 결과)를 이 사이트의 /api/settle-ai 로 보낸다.
   숫자는 이 화면이 계산한 것을 그대로 보여 주고, AI에게서는 '어느 줄을 왜 봐야 하는지'만 받는다.
   받은 설명은 화면에만 두고 저장하지 않는다. 숫자가 바뀌면 '다시 받기'를 띄운다. */
(function () {
  'use strict';
  var S = window.Settle;
  var $ = function (id) { return document.getElementById(id); };
  var out = $('aiOut'), go = $('aiGo');
  if (!out || !go) return;
  var facts = null, factsKey = '';
  var res = null;          // { facts, key, note, dropped }
  var busy = false, waitCode = false, myCode = '';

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
  var signWon = function (n) { return (n > 0 ? '+' : '') + won(n); };
  var q = function (n) { return S.fmtQty(n); };
  function getCode() { return (window.Receipts && window.Receipts.code && window.Receipts.code()) || myCode; }
  function setCode(c) { myCode = c; if (window.Receipts && window.Receipts.code) window.Receipts.code(c); }

  // 줄 이름(P1·C1·X1) → 이 화면이 계산한 숫자 한 줄
  function factLine(f, ref) {
    var all = f.groups.concat(f.customers, f.checks), x = null;
    for (var i = 0; i < all.length; i++) if (all[i].id === ref) { x = all[i]; break; }
    if (!x) return { name: ref, line: '' };
    if (ref[0] === 'P') return { name: x.name, line: '산 ' + q(x.boughtQty) + ' · 판 ' + q(x.soldQty) + ' · 남은 ' + q(x.remainQty) + ' · 판 금액 ' + won(x.soldAmt) + ' · 원가 ' + won(x.soldCost) + ' · 판매 − 원가 ' + signWon(x.margin), neg: x.margin < 0 };
    if (ref[0] === 'C') return { name: x.name, line: '판 금액 ' + won(x.soldAmt) + ' · 원가 ' + won(x.cost) + ' · 남은 돈 ' + signWon(x.margin) + (x.matchedAmt ? ' (' + x.rate + '%)' : '') + (x.unmatchedAmt ? ' · 품종 글자가 달라 원가를 못 맞춘 ' + won(x.unmatchedAmt) + ' 빼고 셈' : ''), neg: x.margin < 0 };
    return { name: x.what, line: x.text };
  }

  function render() {
    while (out.firstChild) out.removeChild(out.firstChild);
    go.disabled = busy || !facts;
    go.textContent = res ? (res.key === factsKey ? 'AI 설명 다시 받기' : '바뀐 숫자로 AI 설명 다시 받기') : 'AI 설명 받기';
    if (!facts && !res) { out.appendChild(h('p', { class: 'hint small' }, '정산 결과가 나오면 누를 수 있어요.')); return; }
    if (busy) { out.appendChild(h('p', { class: 'hint reading' }, 'AI가 오늘 정산을 보는 중이에요… (10~30초)')); return; }
    if (!res) return;
    var f = res.facts, n = res.note;
    var stale = res.key !== factsKey;
    var wrap = h('div', { class: 'aires' + (stale ? ' stale' : '') });
    if (stale) wrap.appendChild(h('div', { class: 'note' }, h('b', null, '숫자가 바뀌었어요. '), '아래 설명은 바뀌기 전 숫자로 만든 거예요. 위 버튼으로 다시 받아 주세요.'));
    if (n.summary) wrap.appendChild(h('p', { class: 'aisum' }, n.summary));
    if (!n.points.length) wrap.appendChild(h('p', { class: 'hint' }, 'AI가 오늘 따로 짚을 곳을 찾지 못했어요. 위 정산 결과를 한 번 훑어봐 주세요.'));
    else wrap.appendChild(h('ol', { class: 'aipts' }, n.points.map(function (p) {
      var fl = factLine(f, p.ref);
      return h('li', { class: 'aipt' },
        h('div', { class: 'aihead' }, h('span', { class: 'chip k-' + (p.kind === '손해' ? 'loss' : p.kind === '확인할 줄' ? 'check' : 'warn') }, p.kind), h('b', null, fl.name)),
        fl.line ? h('p', { class: 'aifact' + (fl.neg ? ' neg' : '') }, fl.line) : null,
        p.say ? h('p', { class: 'aisay' }, p.say) : null);
    })));
    wrap.appendChild(h('p', { class: 'hint small' }, '숫자는 이 화면의 정산 계산 그대로예요. 설명 문장은 AI(Claude)가 썼고 틀릴 수 있어요.' +
      (res.dropped ? ' 자료에 없는 숫자가 든 AI 문장 ' + res.dropped + '개는 뺐어요.' : '')));
    out.appendChild(wrap);
  }

  function showError(why) {
    while (out.firstChild) out.removeChild(out.firstChild);
    out.appendChild(h('div', { class: 'note red' }, why));
    go.disabled = !facts;
  }

  function run() {
    if (busy) return;
    if (!facts) { say('먼저 낙찰 내역을 넣어 주세요.'); return; }
    busy = true; render();
    var sent = facts, key = factsKey;
    var ctl = window.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); }, 65000);
    var headers = { 'Content-Type': 'application/json' };
    var c = getCode(); if (c) headers['x-receipt-code'] = c;
    fetch('api/settle-ai', { method: 'POST', headers: headers, body: JSON.stringify({ facts: sent }), signal: ctl ? ctl.signal : undefined, credentials: 'same-origin' })
      .then(function (r) { return r.json().catch(function () { return { ok: false, why: '서버 답을 읽지 못했어요 (' + r.status + ')' }; }); })
      .catch(function (e) { return { ok: false, why: e && e.name === 'AbortError' ? 'AI 답이 너무 늦어요. 다시 해 주세요' : '인터넷이 안 되는 것 같아요. 다시 해 주세요' }; })
      .then(function (o) {
        clearTimeout(timer); busy = false;
        if (o && o.ok && o.note) {
          res = { facts: sent, key: key, note: o.note, dropped: o.dropped || 0 };
          $('aiCode').hidden = true; render();
          say('AI 설명이 나왔어요. 짚을 곳 ' + o.note.points.length + '개.');
        } else if (o && o.needCode) {
          waitCode = true; render();
          var box = $('aiCode'); box.hidden = false; $('aiCodeWhy').textContent = o.why || '시범 코드를 넣어 주세요'; $('aiCodeIn').focus();
        } else { render(); showError((o && o.why) || '다시 해 주세요'); say('AI 설명을 받지 못했어요. ' + ((o && o.why) || '')); }
      });
  }

  go.addEventListener('click', run);
  $('aiCodeGo').addEventListener('click', function () {
    var v = $('aiCodeIn').value.trim();
    if (!v) return $('aiCodeIn').focus();
    setCode(v); $('aiCode').hidden = true;
    if (waitCode) { waitCode = false; run(); }
  });
  $('aiCodeIn').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('aiCodeGo').click(); });

  window.SettleAI = {
    update: function (f) { facts = f; factsKey = f ? JSON.stringify(f) : ''; if (!busy) render(); },
    run: run,
    snapshot: function () { return res; },
    clear: function () { res = null; render(); },
    restore: function (r) { res = r || null; render(); },
  };
  render();
})();
