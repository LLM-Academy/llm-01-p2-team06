/* 카톡·사진 정산 (12/15 멘토링 개편, 의도: docs/intent/ojeong-mentoring-redesign.md)
   판 것 = 거래처 주문 카톡 글을 그대로 붙여 넣기 / 산 것 = 낙찰 영수증·외상판매내역서 사진.
   AI(/api/settle-read)는 '읽기만' 하고, 읽은 줄을 settle.js 의 입력(낙찰 내역 표 + 판 것 줄)으로 넣는다.
   숫자 계산(원가·순이익)은 settle-core.js 가 하고, 이 파일은 그 결과를 거래처별·품목별 그림 카드로 그리기만 한다.
   사진은 이 휴대폰에서 줄여(사진 속 위치 기록도 빠짐) 누를 때만 보내고, 어디에도 저장하지 않는다.
   '예시로 해 보기'는 만든 예시 카톡 글·종이와 미리 만들어 둔 AI 답을 쓴다 (서버·AI를 부르지 않음). */
(function () {
  'use strict';
  var S = window.Settle, U = function () { return window.SettleUI; };
  var $ = function (id) { return document.getElementById(id); };
  if (!$('kt') || !S) return;
  var MAX_PHOTOS = 3, MAX_EDGE = 1600, MAX_PIXELS = 2000000;
  var photos = [];   // { id, url, data, sample }
  var code = '', busy = false, example = false, seq = 0;
  var gen = 0;   // 12/16: '새로 쓰기'를 누를 때마다 +1 → 그 전에 시작한 읽기 결과가 늦게 오면 버린다 (예시 숫자가 기록에 남던 것)
  var smooth = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';

  function h(tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === 'text') el.textContent = attrs[k];
      else if (k === 'on') Object.keys(attrs.on).forEach(function (ev) { el.addEventListener(ev, attrs.on[ev]); });
      else if (attrs[k] !== false && attrs[k] != null) el.setAttribute(k, attrs[k] === true ? '' : attrs[k]);
    });
    var add = function (x) { if (x == null || x === false) return; if (Array.isArray(x)) return x.forEach(add); el.appendChild(typeof x === 'string' ? document.createTextNode(x) : x); };
    for (var i = 2; i < arguments.length; i++) add(arguments[i]);
    return el;
  }
  function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }
  var won = function (n) { return S.fmt(n) + '원'; };
  function say(msg, bad) { var el = $('ktSay'); el.textContent = msg || ''; el.classList.toggle('bad', !!bad); var sr = $('say'); if (sr) { sr.textContent = ''; setTimeout(function () { sr.textContent = msg; }, 30); } }

  // ---------- 품목 그림 (글자 그림, 그리지 않음) ----------
  var PICS = [[/딸기|설향|금실|킹스베리|매향/, '🍓'], [/방울|토마토|대추/, '🍅'], [/사과|후지|부사|홍로|시나노|아리수/, '🍎'], [/귤|감귤|한라봉|레드향|천혜향|만감/, '🍊'],
    [/배$|신고|원황|^배/, '🍐'], [/포도|샤인|캠벨|거봉/, '🍇'], [/수박/, '🍉'], [/참외|멜론/, '🍈'], [/복숭아|천도/, '🍑'], [/바나나/, '🍌'], [/키위|참다래/, '🥝'],
    [/레몬/, '🍋'], [/파인/, '🍍'], [/감$|단감|홍시|곶감|대봉/, '🟠'], [/고추|청양|꽈리/, '🌶️'], [/오이/, '🥒'], [/가지/, '🍆'], [/파$|대파|쪽파|배추|상추|양배추|시금치/, '🥬'],
    [/감자/, '🥔'], [/고구마/, '🍠'], [/양파|마늘/, '🧅'], [/당근/, '🥕'], [/버섯/, '🍄'], [/옥수수/, '🌽'], [/호박/, '🎃']];
  function pic(name) { var t = String(name || ''); for (var i = 0; i < PICS.length; i++) if (PICS[i][0].test(t)) return PICS[i][1]; return '📦'; }

  // ---------- 만든 예시 (실제 상인 카톡·종이가 아님) ----------
  var EX_TEXT = ['[가 식당] [오전 5:42] 사장님 설향 2키로 10박스 내일 아침에요',
    '[가 식당] [오전 5:43] 대추방울도 5키로 5박스요 단가는 어제처럼 13000',
    '[나 과일가게] [오전 6:05] 후지 10키로 8개 부탁드려요 개당 34000',
    '[나 과일가게] [오전 6:06] 설향 2kg 6박스 추가요~ 15,000원',
    '[다 마트] [오전 6:20] 조생귤 5k 20박 만원에 주세요 감사합니다'].join('\n');
  var EX_ANSWER = { readable: true, problem: '', notes: ['가 식당 설향 단가가 카톡에 없어요'],
    buys: [
      { photo: 0, date: '2026-12-09', item: '딸기', variety: '설향', spec: '2kg 상자', qty: 20, price: 11000, amount: 220000 },
      { photo: 0, date: '2026-12-09', item: '방울토마토', variety: '대추방울', spec: '5kg 상자', qty: 10, price: 10500, amount: 105000 },
      { photo: 0, date: '2026-12-09', item: '사과', variety: '후지', spec: '10kg 상자', qty: 10, price: 29000, amount: 290000 },
      { photo: 0, date: '2026-12-09', item: '감귤', variety: '조생귤', spec: '5kg 상자', qty: 25, price: 8200, amount: 205000 }],
    sales: [
      { customer: '가 식당', said: '설향 2키로 10박스 내일 아침에요', variety: '설향', spec: '2kg 상자', qty: 10, price: 0, buy: 0 },
      { customer: '가 식당', said: '대추방울도 5키로 5박스요 … 13000', variety: '대추방울', spec: '5kg 상자', qty: 5, price: 13000, buy: 1 },
      { customer: '나 과일가게', said: '후지 10키로 8개 … 개당 34000', variety: '후지', spec: '10kg 상자', qty: 8, price: 34000, buy: 2 },
      { customer: '나 과일가게', said: '설향 2kg 6박스 추가요~ 15,000원', variety: '설향', spec: '2kg 상자', qty: 6, price: 15000, buy: 0 },
      { customer: '다 마트', said: '조생귤 5k 20박 만원에 주세요', variety: '조생귤', spec: '5kg 상자', qty: 20, price: 10000, buy: 3 }] };

  // 예시 '사진' 자리: 그림 파일 대신 만든 예시 낙찰 계산서를 글자로 보여 준다
  function exPaper() {
    return h('div', { class: 'expaper', role: 'img', 'aria-label': '만든 예시 낙찰 계산서' },
      h('b', null, '낙찰 계산서'), h('i', null, '만든 예시'),
      h('table', null, h('tbody', null, EX_ANSWER.buys.map(function (b) {
        return h('tr', null, h('td', null, b.variety + ' ' + b.spec.replace(' 상자', '')), h('td', null, String(b.qty)), h('td', null, S.fmt(b.price)));
      }))));
  }

  // ---------- 사진 ----------
  function shrink(file) {
    return new Promise(function (ok, no) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var w = img.naturalWidth, hh = img.naturalHeight;
        var k = Math.min(1, MAX_EDGE / Math.max(w, hh), Math.sqrt(MAX_PIXELS / (w * hh)));
        var c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(hh * k));
        var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
        ok({ url: url, data: c.toDataURL('image/jpeg', 0.82).split(',')[1] });
      };
      img.onerror = function () { URL.revokeObjectURL(url); no(new Error('이 사진은 열 수 없어요. 다른 사진으로 해 주세요')); };
      img.src = url;
    });
  }
  function drawPhotos() {
    var box = clear($('ktPhotos'));
    photos.forEach(function (p, i) {
      box.appendChild(h('figure', { class: 'ktph' }, p.sample ? exPaper() : (p.url ? h('img', { src: p.url, alt: (i + 1) + '번째 사진' }) : h('span', { class: 'wait' }, '줄이는 중…')),
        h('button', { type: 'button', class: 'x', 'aria-label': (i + 1) + '번째 사진 빼기', on: { click: function () { drop(p); } } }, '✕')));
    });
    $('ktPick').textContent = photos.length ? '사진 더 넣기' : '사진 찍기 · 고르기';
    $('ktPick').hidden = photos.length >= MAX_PHOTOS;
    $('ktPhotoHint').textContent = photos.length ? photos.length + '장 넣었어요 · ' + MAX_PHOTOS + '장까지' : '한 번에 ' + MAX_PHOTOS + '장까지. 사진은 남기지 않아요.';
    newBtn();
  }
  function drop(p) {
    var i = photos.indexOf(p); if (i < 0) return;
    photos.splice(i, 1); if (p.url) URL.revokeObjectURL(p.url);
    if (p.sample) example = false;
    drawPhotos();
  }
  $('ktPick').addEventListener('click', function () { $('ktFile').click(); });
  $('ktFile').addEventListener('change', function () {
    var files = Array.prototype.slice.call(this.files || []).filter(function (f) { return /^image\//.test(f.type) || /\.(heic|heif|jpe?g|png|webp)$/i.test(f.name); });
    this.value = '';
    if (example) { photos = photos.filter(function (p) { return !p.sample; }); example = false; }
    var room = MAX_PHOTOS - photos.length;
    if (files.length > room) say('사진은 한 번에 ' + MAX_PHOTOS + '장까지예요. 앞의 ' + Math.max(room, 0) + '장만 넣었어요.');
    files.slice(0, Math.max(room, 0)).forEach(function (f) {
      var p = { id: ++seq, url: '', data: null };
      photos.push(p);
      shrink(f).then(function (s) { p.url = s.url; p.data = s.data; drawPhotos(); }, function (e) { drop(p); say(e.message, true); });
    });
    drawPhotos();
  });

  // ---------- 카톡 글 ----------
  var ta = $('ktText');
  ta.addEventListener('input', function () { if (example && ta.value !== EX_TEXT) example = false; newBtn(); });
  if (navigator.clipboard && navigator.clipboard.readText) {
    $('ktPaste').addEventListener('click', function () {
      navigator.clipboard.readText().then(function (t) { if (t) { ta.value = (ta.value.trim() ? ta.value.replace(/\s+$/, '') + '\n' : '') + t; example = false; newBtn(); } else ta.focus(); }, function () { ta.focus(); });
    });
  } else $('ktPaste').hidden = true;

  // ---------- AI로 읽기 ----------
  function send(body) {
    var ctl = window.AbortController ? new AbortController() : null;
    var t = setTimeout(function () { if (ctl) ctl.abort(); }, 70000);
    var headers = { 'Content-Type': 'application/json' };
    var c = code || (window.Receipts && window.Receipts.code && window.Receipts.code()) || '';
    if (c && /[^\x20-\x7e]/.test(c)) { clearTimeout(t); return Promise.resolve({ ok: false, needCode: true, why: '시범 코드가 맞지 않아요. 받은 코드를 그대로 넣어 주세요' }); }
    if (c) headers['x-receipt-code'] = c;
    return fetch('api/settle-read', { method: 'POST', headers: headers, body: JSON.stringify(body), signal: ctl ? ctl.signal : undefined, credentials: 'same-origin' })
      .then(function (r) { return r.json().catch(function () { return { ok: false, why: r.status === 413 ? '사진이 너무 커요. 2장씩 나눠 넣어 주세요' : '서버 답을 읽지 못했어요 (' + r.status + ')' }; }); })
      .catch(function (e) { return { ok: false, why: e && e.name === 'AbortError' ? 'AI 답이 너무 늦어요. 사진을 줄여 다시 해 주세요' : '인터넷이 안 되는 것 같아요. 다시 해 주세요' }; })
      .then(function (out) { clearTimeout(t); return out; });
  }
  function setBusy(on, msg) {
    busy = on; $('ktGo').disabled = on; $('ktGo').classList.toggle('reading', on);
    $('ktGo').textContent = on ? 'AI가 읽는 중… (20초쯤)' : 'AI로 읽고 순이익 보기';
    if (msg != null) say(msg);
  }
  function go() {
    if (busy) return;
    var text = ta.value.trim();
    var ready = photos.filter(function (p) { return p.data; });
    if (photos.some(function (p) { return !p.sample && !p.data; })) { say('사진을 줄이는 중이에요. 잠깐 뒤 다시 눌러 주세요.'); return; }
    if (!text && !photos.length) { say('판 것 카톡 글을 붙이거나 산 것 사진을 넣어 주세요.', true); ta.focus(); return; }
    $('ktCode').hidden = true;
    if (!example && photos.some(function (p) { return p.sample; })) { say('예시 종이는 AI로 보낼 수 없어요. 예시 종이를 ✕로 빼고 실제 사진을 넣거나, 위 "새로 쓰기"를 눌러 주세요.', true); return; }
    if (example && text === EX_TEXT) {   // 만든 예시: 미리 만들어 둔 답 (AI를 부르지 않음)
      setBusy(true, '예시를 읽는 중이에요… (만든 예시라 AI를 부르지 않아요)');
      var g0 = gen;
      setTimeout(function () { if (g0 !== gen) return; setBusy(false); apply(JSON.parse(JSON.stringify(EX_ANSWER)), true); }, 700);
      return;
    }
    setBusy(true, '사진과 카톡 글을 AI에게 보내 읽는 중이에요. 화면을 켜 두세요.');
    var g1 = gen;
    send({ images: ready.filter(function (p) { return !p.sample; }).map(function (p) { return { data: p.data, type: 'image/jpeg' }; }), text: text }).then(function (out) {
      if (g1 !== gen) return;   // 읽는 사이 '새로 쓰기'를 누름
      setBusy(false);
      if (out && out.ok && out.result) {
        if (!out.result.readable) { say(out.result.problem || '읽지 못했어요. 다시 넣어 주세요.', true); return; }
        apply(out.result, false);
      } else if (out && out.needCode) {
        $('ktCode').hidden = false; $('ktCodeWhy').textContent = out.why || '시범 코드를 넣어 주세요'; $('ktCodeIn').focus(); say('');
      } else say((out && out.why) || '다시 해 주세요', true);
    });
  }
  $('ktGo').addEventListener('click', go);
  $('ktCodeGo').addEventListener('click', function () {
    code = $('ktCodeIn').value.trim(); if (!code) return;
    if (window.Receipts && window.Receipts.code) window.Receipts.code(code);   // 영수증 칸도 같은 코드
    $('ktCode').hidden = true;
    if ($('ktCodeHas')) $('ktCodeHas').textContent = '코드를 넣었어요';
    // 12/16 팀 피드백 2: 맨 위 '코드 넣기'로 먼저 넣은 경우 → 글·사진이 아직 없으면 기억만 하고 안내
    if (!ta.value.trim() && !photos.length) { say('시범 코드를 넣었어요. 판 것 카톡 글과 산 것 사진을 넣고 "AI로 읽고 순이익 보기"를 눌러 주세요.'); ta.focus(); return; }
    go();
  });
  if ($('ktCodeHas')) $('ktCodeHas').addEventListener('click', function () {
    $('ktCode').hidden = false; $('ktCodeWhy').textContent = '받은 시범 코드를 넣어 주세요'; $('ktCodeIn').focus();
  });
  $('ktCodeIn').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); $('ktCodeGo').click(); } });

  // 읽은 줄 → 정산 입력. 낙찰 내역은 표 글로 1번 칸에, 판 것은 2번 줄로 (계산은 settle-core.js)
  function cell(x) { return String(x == null ? '' : x).replace(/[\t\r\n]+/g, ' '); }
  function apply(res, isEx) {
    var ui = U(); if (!ui) return;
    var buys = res.buys || [], sales = res.sales || [];
    if (buys.length) {
      var tsv = ['경매일\t품목\t품종\t규격\t수량\t낙찰 단가\t낙찰 금액'].concat(buys.map(function (b) {
        return [b.date, b.item, b.variety, b.spec, b.qty, b.price > 0 ? b.price : '', b.amount > 0 ? b.amount : ''].map(cell).join('\t');
      })).join('\n');
      ui.setBuy(tsv);
      var d = buys.map(function (b) { return b.date; }).filter(Boolean)[0];
      if (d) { if (example) $('day').dataset.ex = '1'; else delete $('day').dataset.ex; ui.setDay(d); }   // 12/16 최종 QA: 예시 날짜는 기록에 안 남김
    } else ui.setBuy('');
    ui.setKakao(sales.map(function (s) {
      var b = s.buy >= 0 ? buys[s.buy] : null;
      return { customer: s.customer || '이름 없는 거래처', variety: b ? b.variety : s.variety, spec: b ? b.spec : s.spec, qty: s.qty, price: s.price, said: s.said, matched: !!b };
    }));
    var notes = clear($('ktNotes'));
    (res.notes || []).forEach(function (n) { notes.appendChild(h('li', null, n)); });
    var miss = sales.filter(function (s) { return !(s.price > 0); }).length;
    say((isEx ? '만든 예시를 읽었어요. ' : 'AI가 읽었어요. ') + '산 것 ' + buys.length + '줄 · 판 것 ' + sales.length + '줄이에요.' + (miss ? ' 단가가 없는 ' + miss + '줄은 아래 거래처 카드에서 넣어 주세요.' : '') + ' 틀린 줄이 있으면 고쳐 주세요.');
    newBtn();
    var res2 = $('ktCards');
    if (res2 && res2.firstChild) setTimeout(function () { res2.scrollIntoView({ behavior: smooth, block: 'start' }); }, 60);
  }

  // ---------- 예시로 해 보기 · 새로 쓰기 ----------
  // 12/16 팀 피드백 1: 내가 적은 글·넣은 사진이 있을 때만 지우기 전에 묻는다 (예시 그대로면 묻지 않음)
  function mine() {
    var ui = U(), t = ta.value.trim();
    if (t && !(example && ta.value === EX_TEXT)) return true;
    if (photos.some(function (p) { return !p.sample; })) return true;
    return !example && !!(ui && (ui.hasBuy() || ui.sales().some(function (s) { return s.variety || s.qty || s.price; })));
  }
  function okWipe(q) { return !mine() || window.confirm(q); }
  $('ktTry').addEventListener('click', function () {
    if (!okWipe('적은 글이 지워지고 예시로 바뀌어요. 바꿀까요?')) return;
    reset(true);
    example = true;
    ta.value = EX_TEXT;
    photos = [{ id: ++seq, sample: true, data: 'sample' }];
    drawPhotos();
    $('ktTrySay').textContent = '만든 예시 카톡 글과 낙찰 종이를 넣었어요. 실제 장사 숫자가 아니에요.';
    go();
  });
  function reset(quiet) {
    gen++; if (busy) setBusy(false);
    photos.forEach(function (p) { if (p.url) URL.revokeObjectURL(p.url); });
    photos = []; example = false; ta.value = ''; clear($('ktNotes')); editing = {};
    $('ktCode').hidden = true; $('ktTrySay').textContent = '';
    if (U()) U().reset();
    drawPhotos(); cards(); say('');
    if (!quiet) { say('모두 비웠어요. 새로 쓰면 돼요.'); $('kt').scrollIntoView({ behavior: smooth, block: 'start' }); }
  }
  function wipe() { if (okWipe('적은 글이 모두 지워져요. 새로 쓸까요?')) reset(false); }
  $('ktNew').addEventListener('click', wipe);
  function hasAny() {
    var ui = U();
    return !!(ta.value.trim() || photos.length || (ui && (ui.hasBuy() || ui.sales().some(function (s) { return s.variety || s.qty || s.price; }))));
  }
  function newBtn() { $('ktNew').hidden = !hasAny(); hnSteps(); }

  // ---------- 12/15 한눈: 맨 위 '오늘 순이익' 칸 · 단계 막대 · 지난 정산 (시안/한눈_전체/settle.html) ----------
  var hnDone = false;
  function hnSteps() {
    var bar = $('hnSteps'); if (!bar) return;
    var st = [!!ta.value.trim(), photos.length > 0, hnDone];
    Array.prototype.forEach.call(bar.children, function (b, i) { b.classList.toggle('on', st[i]); });
    Array.prototype.forEach.call($('hnStepl').children, function (b, i) { b.classList.toggle('on', st[i]); });
  }
  function hnHero(L, r, noPrice) {
    var box = $('hnHero'); if (!box) return;
    hnDone = !!(L && !L.buyOnly);
    var big = $('hnNet'), sub = $('hnNetSub'), io = clear($('hnIO')), warn = $('hnWarn');
    $('hnNetT').textContent = hnDone && r.profit < 0 ? '오늘 손해' : '오늘 순이익';
    box.classList.toggle('neg', hnDone && r.profit < 0);
    if (hnDone) {
      big.textContent = S.fmt(r.profit); big.classList.remove('wait');
      sub.textContent = example ? '만든 예시로 계산했어요 (실제 장사 숫자 아님)' : '';
      io.appendChild(h('div', null, h('em', null, '판 돈'), h('b', { class: 'num' }, won(r.soldAmt))));
      io.appendChild(h('div', null, h('em', null, '판 것 원가'), h('b', { class: 'num' }, '− ' + won(r.soldCost))));
      if (r.other) io.appendChild(h('div', null, h('em', null, '쓴 돈'), h('b', { class: 'num' }, '− ' + won(r.other))));
      var lt = leftText(r); if (lt) io.appendChild(h('p', { class: 'hn-left' }, lt));
      io.hidden = false;
      warn.hidden = !noPrice.length;
      if (noPrice.length) warn.textContent = '단가가 없는 ' + noPrice.length + '줄은 아직 안 들어갔어요';
      if (!example) hnSave(r.profit);
    } else {
      big.textContent = '아직 몰라요'; big.classList.add('wait');
      sub.textContent = L && L.buyOnly ? '판 것 카톡을 넣으면 나와요.' : '① 판 것 ② 산 것을 넣고 아래 "AI로 읽고 순이익 보기"를 눌러요.';
      io.hidden = true; warn.hidden = true;
    }
    hnSteps();
  }
  // 지난 정산: 순이익 숫자만 날짜별로 이 휴대폰(localStorage)에 남긴다. 예시는 남기지 않음
  var LOGK = 'ojeong.settleLog';
  function hnLog() { try { var o = JSON.parse(localStorage.getItem(LOGK) || '{}'); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; } }
  function hnDay() { var v = $('day') && $('day').value; if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v; var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function hnSave(profit) {
    if (!isFinite(profit)) return;
    if ($('day') && $('day').dataset.ex) return;   // 12/16 최종 QA: 예시 날짜(12/9)로 계산한 숫자는 남기지 않음 (예시 뒤 새로 쓰기·글 고치기 등)
    var o = hnLog(); o[hnDay()] = Math.round(profit);
    var keys = Object.keys(o).sort(); while (keys.length > 60) delete o[keys.shift()];
    try { localStorage.setItem(LOGK, JSON.stringify(o)); } catch (e) {}
    hnWeek();
  }
  function hnShort(n) { var a = Math.abs(n), t = a >= 10000 ? (Math.round(a / 1000) / 10).toString().replace(/\.0$/, '') + '만' : S.fmt(a); return (n < 0 ? '−' : '') + t; }
  function hnWeek() {
    var box = $('hnWeek'); if (!box) return;
    var o = hnLog(), today = new Date(), out = clear(box), any = false;
    for (var i = 6; i >= 0; i--) {
      var d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
      var k = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      var v = o[k]; if (v != null) any = true;
      out.appendChild(h('div', { class: (i === 0 ? 'today ' : '') + (v != null ? 'has' + (v < 0 ? ' neg' : '') : '') },
        '일월화수목금토'[d.getDay()], h('b', null, String(d.getDate())), h('small', null, v != null ? hnShort(v) : '—')));
    }
    $('hnWeekSay').textContent = any ? '정산한 날만 순이익이 붙어요. 숫자는 이 휴대폰에만 남아요.' : '아직 기록이 없어요. 정산하면 그날 순이익이 여기 붙어요 (예시는 안 남겨요).';
    $('hnWeekClear').hidden = !any;
  }
  if ($('hnWeekClear')) $('hnWeekClear').addEventListener('click', function () { try { localStorage.removeItem(LOGK); } catch (e) {} hnWeek(); });

  // ---------- 결과 그림 카드 (숫자는 settle-core.js 결과 그대로) ----------
  function nm(v, s) { return v + (s ? ' ' + s : ''); }
  var editing = {};   // 12/16 팀 피드백 4: '고치기'를 누른 줄 (넣기 전까지 순이익은 원래 단가로)
  function focusEdit(i) { setTimeout(function () { var el = document.querySelector('input[data-edit="' + i + '"]'); if (el) { el.focus(); el.select(); } }, 30); }
  function cards() {
    var box = clear($('ktCards')), ui = U(); if (!ui) return;
    var L = ui.last(), raw = ui.sales();
    var lines = raw.map(function (s, i) { return { s: s, i: i }; }).filter(function (x) { return x.s.variety && isFinite(S.parseNum(x.s.qty)); });
    newBtn();
    if (!L && !lines.length) { box.hidden = true; hnHero(null, null, []); return; }
    box.hidden = false;
    var r = L ? L.r : S.settle([], ui.allSales(), 0, {});
    var noPrice = lines.filter(function (x) { return !isFinite(S.parseNum(x.s.price)); });
    hnHero(L, r, noPrice);

    // 1) 큰 숫자 카드
    if (!L) {
      box.appendChild(h('div', { class: 'kc-main wait' }, h('span', null, '판 금액'), h('b', { class: 'num' }, won(r.allSaleAmt)),
        h('p', null, '산 것(낙찰 종이) 사진을 넣으면 원가를 빼고 순이익이 나와요.')));
    } else if (L.buyOnly) {
      box.appendChild(h('div', { class: 'kc-main' }, h('span', null, '오늘 산 것'), h('b', { class: 'num' }, won(r.boughtAmt)),
        h('p', null, '판 것 카톡 글을 넣으면 순이익이 나와요. 아래 품목 카드의 본전 단가보다 비싸게 팔면 남아요.')));
    } else {
      box.appendChild(h('div', { class: 'kc-main' + (r.profit < 0 ? ' neg' : '') },
        h('span', null, r.profit < 0 ? '오늘 손해' : '오늘 순이익'), h('b', { class: 'num' }, won(r.profit)),
        h('div', { class: 'kc-three' },
          h('div', null, h('span', null, '판 돈'), h('b', null, won(r.soldAmt))),
          h('div', null, h('span', null, '판 것 원가'), h('b', null, '− ' + won(r.soldCost))),
          h('div', null, h('span', null, '쓴 돈 ', h('button', { type: 'button', class: 'linkish kc-add', 'aria-label': r.other ? '쓴 돈 고치기' : '쓴 돈 넣기', on: { click: openOther } }, r.other ? '고치기' : '+ 넣기')), h('b', null, '− ' + won(r.other)))),
        leftLine(r)));
    }
    var sn = L && !L.buyOnly && ui.skipNote ? ui.skipNote() : null;
    if (sn) box.appendChild(h('p', { class: 'kc-warn' }, sn));
    if (noPrice.length) box.appendChild(h('p', { class: 'kc-warn' }, '단가가 없는 ' + noPrice.length + '줄은 아직 순이익에 안 들어갔어요. 거래처 카드에서 단가를 넣어 주세요.'));
    if (L && r.unmatched.length) box.appendChild(h('p', { class: 'kc-warn' }, '산 것에 없는 품목 ' + r.unmatched.length + '줄 (' + won(r.unmatchedAmt) + ')은 빠졌어요. ',
      h('button', { type: 'button', class: 'linkish', on: { click: openMore } }, '같은 품목 고르기 →')));

    // 2) 거래처별 카드
    if (lines.length) {
      box.appendChild(h('h3', { class: 'kc-h' }, '거래처별 · ' + countCust(lines) + '곳'));
      var groups = [], idx = {};
      lines.forEach(function (x) {
        var k = (x.s.customer || '').trim() || '(거래처 없음)';
        if (idx[k] == null) { idx[k] = groups.length; groups.push({ name: k, lines: [] }); }
        groups[idx[k]].lines.push(x);
      });
      var dl = ui.dayLabel();
      var grid = h('div', { class: 'kc-grid' });
      groups.forEach(function (g) {
        var c = r.customers.filter(function (x) { return x.name === g.name; })[0];
        var card = h('article', { class: 'kc-cust' }, h('header', null, h('span', { class: 'av', 'aria-hidden': 'true' }, g.name.replace(/^\(|\)$/g, '').slice(0, 1)), h('b', null, g.name)));
        var ul = h('ul', null);
        g.lines.forEach(function (x) {
          var s = x.s, q = S.parseNum(s.qty), p = S.parseNum(s.price);
          var right;
          // 12/16 점검: 넣은 단가는 '고치기'로 다시 넣을 수 있게
          var ed = isFinite(p) && editing[x.i];
          if (isFinite(p) && !ed) right = h('span', { class: 'amt' }, S.fmtQty(q) + ' × ' + S.fmt(p) + ' = ', h('b', null, won(q * p)), ' ',
            h('button', { type: 'button', class: 'linkish', 'aria-label': g.name + ' ' + s.variety + ' 단가 고치기', on: { click: function () { editing[x.i] = true; cards(); focusEdit(x.i); } } }, '고치기'));
          else {
            var inp = h('input', { class: 't', inputmode: 'numeric', autocomplete: 'off', placeholder: '한 상자 단가', 'aria-label': g.name + ' ' + s.variety + ' 단가 (원)', 'data-edit': String(x.i) });
            if (ed) inp.value = String(Math.round(p));
            var msg = h('small', { class: 'kc-perr', role: 'alert' });
            // 12/16 점검: '1만5천'을 15원으로 읽던 것 → 만·천도 읽고, 못 읽으면 숫자로 적어 달라고
            var put = function () {
              var raw = inp.value.trim(); if (!raw) return;
              var v = S.parseNum(raw);
              if (!isFinite(v) || v <= 0) { msg.textContent = '"' + raw + '"을 못 읽었어요. 16000처럼 숫자로 적어 주세요.'; inp.focus(); return; }
              delete editing[x.i];
              ui.setPrice(x.i, String(Math.round(v)));
            };
            inp.addEventListener('change', put);
            inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); put(); } });
            right = h('span', { class: 'needp' }, h('span', { class: 'nq' }, S.fmtQty(q) + '상자 · ' + (ed ? '단가를 고쳐 주세요' : '단가를 넣어 주세요')), inp, msg, h('button', { type: 'button', class: 'b2', on: { click: put } }, '넣기'),
              ed ? h('button', { type: 'button', class: 'linkish', on: { click: function () { delete editing[x.i]; cards(); } } }, '그대로 두기') : null);
          }
          ul.appendChild(h('li', null, (window.ItemPic ? ItemPic.node(s.variety, 'pic') : h('span', { class: 'pic', 'aria-hidden': 'true' }, pic(s.variety))), h('span', { class: 'it' }, h('b', null, nm(s.variety, s.spec)),
            s.said ? h('q', null, s.said) : null), right));
        });
        card.appendChild(ul);
        if (c && c.total) {
          var txt = S.receipt(c, dl, ui.pendingFor ? ui.pendingFor(g.name) : []);
          var cb = h('button', { type: 'button', class: 'b2', on: { click: function () { copyText(txt, cb); } } }, '영수증 글 복사');
          card.appendChild(h('footer', null, h('div', null, h('span', null, '합계 '), h('b', { class: 'num' }, won(c.total)),
            L && c.matchedAmt ? h('small', { class: c.margin < 0 ? 'neg' : null }, (c.margin < 0 ? ' · 손해 ' : ' · 이익 ') + won(Math.abs(c.margin))) : null), cb));
        }
        grid.appendChild(card);
      });
      box.appendChild(grid);
    }

    // 3) 품목별 카드
    if (L && r.groups.length) {
      box.appendChild(h('h3', { class: 'kc-h' }, '품목별 · ' + r.groups.length + '가지'));
      var ig = h('div', { class: 'kc-grid items' });
      r.groups.forEach(function (g) {
        // 12/16 최종 QA: 단가 미정으로 판 것도 '판'에 넣어 산 − 판 = 남은 이 맞게 ('산 20 · 판 16(단가 미정 10) · 남은 4')
        var pend = g.pendQty || 0, soldAll = g.soldQty + pend;
        var sold = Math.max(0, Math.min(1, g.boughtQty ? soldAll / g.boughtQty : 0));
        var bar = h('div', { class: 'bar', role: 'img', 'aria-label': '산 ' + S.fmtQty(g.boughtQty) + ' 가운데 판 ' + S.fmtQty(soldAll) }, h('i', { style: 'width:' + Math.round(sold * 100) + '%' }));
        var tail = L.buyOnly ? h('p', { class: 'kc-be' }, '본전 단가 ', h('b', { class: 'num' }, won(g.avgCost * (1 + L.beRate))))
          : h('p', { class: 'kc-m' + (g.margin < 0 ? ' neg' : '') }, g.margin < 0 ? '손해 ' : '이익 ', h('b', { class: 'num' }, (g.margin < 0 ? '− ' : '+ ') + won(Math.abs(g.margin))));
        ig.appendChild(h('article', { class: 'kc-item' }, (window.ItemPic ? ItemPic.node(g.variety + ' ' + (g.item || ''), 'pic big') : h('span', { class: 'pic big', 'aria-hidden': 'true' }, pic(g.variety + ' ' + (g.item || '')))),
          h('div', { class: 'body' }, h('b', null, g.variety), h('small', null, g.spec || ''),
            bar,
            h('p', { class: 'qn' }, '산 ' + S.fmtQty(g.boughtQty) + ' · 판 ' + S.fmtQty(soldAll) + (pend ? '(단가 미정 ' + S.fmtQty(pend) + ')' : '') + ' · ', g.remainQty < 0 ? h('b', { class: 'neg' }, S.fmtQty(-g.remainQty) + ' 더 팖') : h('b', null, '남은 ' + S.fmtQty(g.remainQty))),
            h('p', { class: 'qn' }, '평균 낙찰가 ' + won(g.avgCost)), tail)));
      });
      box.appendChild(ig);
    }
    box.appendChild(h('div', { class: 'kc-end' },
      h('button', { type: 'button', class: 'linkish', on: { click: openMore } }, '숫자 표 · 엑셀로 받기 · 오정 평균과 비교 →'),
      h('button', { type: 'button', class: 'btn btn-line', on: { click: wipe } }, '새로 쓰기')));
  }
  // 12/16 팀 피드백 5: 남은 물건은 순이익에서 안 뺐다는 한 줄 (숫자는 settle.js '남은 물건' 칸과 같은 셈)
  function leftOf(r) {
    return r.groups.reduce(function (a, g) { if (g.remainQty > 0) { a.qty += g.remainQty; a.cost += g.remainQty * g.avgCost; if (!/상자/.test(g.spec || '')) a.box = false; } return a; }, { qty: 0, cost: 0, box: true });
  }
  function leftText(r) { var l = leftOf(r); return l.qty > 0 ? '남은 물건 ' + S.fmtQty(l.qty) + (l.box ? '상자' : '개') + '(원가 ' + won(l.cost) + ')는 순이익에서 안 뺐어요' : ''; }
  function leftLine(r) { var t = leftText(r); return t ? h('p', { class: 'kc-left' }, t) : null; }
  // 12/16 팀 피드백 3: '쓴 돈 + 넣기' → 맨 아래 접힌 '기타 비용' 칸을 펼쳐 바로 적게
  function openOther() {
    var o = $('oldIn'), m = $('moreBox'), inp = $('other'); if (!inp) return;
    if (o) o.open = true; if (m) m.open = true;
    inp.scrollIntoView({ behavior: smooth, block: 'center' });
    setTimeout(function () { inp.focus(); }, 250);
  }
  function countCust(lines) { var o = {}; lines.forEach(function (x) { o[(x.s.customer || '').trim() || '(거래처 없음)'] = 1; }); return Object.keys(o).length; }
  function openMore() { var d = $('resMore'); if (!d) return; d.open = true; d.scrollIntoView({ behavior: smooth, block: 'start' }); }
  function copyText(text, btn) {
    var done = function (ok) { var t = btn.textContent; btn.textContent = ok ? '복사했어요' : '복사 안 됨'; say(ok ? '영수증 글을 복사했어요. 카톡에서 그 거래처에 붙여 보내세요.' : '복사가 안 됐어요. 아래 "숫자 표"에서 글을 길게 눌러 복사해 주세요.'); setTimeout(function () { btn.textContent = t; }, 1600); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(false); });
    else done(false);
  }
  document.addEventListener('settle:computed', cards);

  // 그림 파일(ChatGPT로 만든 것)이 있으면 보이고, 없으면 자리 그림(선 아이콘)이 그대로 남는다
  Array.prototype.forEach.call(document.querySelectorAll('img.art'), function (im) {
    var show = function () { if (im.naturalWidth) { im.hidden = false; im.parentNode.classList.add('has'); } };
    im.addEventListener('load', show); if (im.complete) show();
  });
  drawPhotos();
  cards();
  hnWeek();
})();
