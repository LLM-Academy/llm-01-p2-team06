// 시세 알림 맞추기 (12/15, docs/intent/ojeong-sise-alert-settings.md)
//   ① 품목 고르기 (자주 찾는 품목 + 품목 찾기: 시세 화면과 같은 이름표 js/live-items.js · js/item-alias.js)
//   ② 받을 시간  ③ "이렇게 와요": 줄글 대신 표 그림(canvas → PNG). 휴대폰 저장 · 카톡방에 올리기(공유 창)
//   ④ 고른 것은 바뀔 때마다 이 휴대폰(localStorage)에 저장 (js/my-items.js). 서버로 보내지 않는다. 실제 카톡 발송 없음.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var M = window.MyItems, LIST = window.LIVE_ITEMS || [], ALIAS = window.ITEM_ALIAS || {};
  var QUICK = ['0804', '0614', '0601', '0602', '080603', '0803', '0901', '090201', '1205', '1202'];   // 딸기·감귤·사과·배·대추방울·토마토·오이·애호박·풋고추·대파
  var cfg = M.get() || { items: [], time: 'dawn' };
  var blob = null, fileName = '', busy = false;

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function nameOf(k) { var x = M.byKey(k); return x ? x[1] : k; }
  function store(msg) {
    var ok = M.set(cfg);
    $('saved').textContent = ok ? (msg || '이 휴대폰에 저장했어요.') : '이 휴대폰에 저장하지 못했어요 (개인 정보 보호 모드인지 봐 주세요).';
  }

  // ---------- ① 품목 ----------
  function drawPicked() {
    var p = $('picked');
    p.innerHTML = cfg.items.length ? cfg.items.map(function (k) {
      return '<button type="button" class="pk" data-del="' + esc(k) + '" aria-label="' + esc(nameOf(k)) + ' 빼기">' + esc(nameOf(k)) + '<span aria-hidden="true">✕</span></button>';
    }).join('') : '<p class="none">아직 고른 품목이 없어요. 아래에서 눌러 고르세요.</p>';
    Array.prototype.forEach.call($('quick').querySelectorAll('button'), function (b) {
      var k = b.getAttribute('data-add');
      b.setAttribute('aria-pressed', cfg.items.some(function (x) { return inGroup(x, k); }));
    });
    $('make').disabled = !cfg.items.length;
    hnBubble();
  }

  // ---------- 12/15 한눈: 맨 위 알림 모양 미리 보기 (날씨 앱처럼 문장으로). 시안/한눈_전체/alert.html ----------
  var hnSeq = 0, hnT = null;
  function hnBubble() {
    var box = $('hnBub'); if (!box) return;
    $('hnBubT').textContent = '오늘 오정 · ' + M.timeOf(cfg.time).label;
    if (!cfg.items.length) { $('hnBubL').innerHTML = '<span class="dim">품목을 고르면 여기 알림 모양이 나와요.</span>'; $('hnBubCap').textContent = ''; return; }
    $('hnBubL').innerHTML = cfg.items.map(function (k) { return '<span class="dim">' + esc(nameOf(k)) + ' · 가져오는 중…</span>'; }).join('<br>');
    clearTimeout(hnT);
    var my = ++hnSeq;
    hnT = setTimeout(function () {
      M.loadAll(cfg.items.slice()).then(function (all) {
        if (my !== hnSeq) return;
        var past = '';
        $('hnBubL').innerHTML = all.map(function (res) {
          var r = res.rows[0];
          if (!r) return '<span class="dim">' + esc(res.name) + ' · ' + (res.failed ? '잠시 못 가져옴' : '오늘 ' + M.MK + ' 기록 없음') + '</span>';
          if (res.date && res.today && res.date !== res.today) past = M.label(res.date);
          var m = M.move(r);
          return esc(r.name) + ' ' + esc(String(r.unit).replace(/ 상자$/, '')) + ' <b class="' + m.cls + '">' + M.won(r.price) + '원 ' + esc(m.cls === 'up' || m.cls === 'down' ? m.big.slice(0, 1) + (r.pct != null ? Math.abs(Math.round(r.pct)) + '%' : '') : m.big) + '</b>';
        }).join('<br>');
        $('hnBubCap').textContent = (past ? past + ' 기록 · ' : '실제 aT 기록 · ') + '전날 평균보다';
      });
    }, 250);
  }
  // 12/18 최종 심사: '조생귤'을 골라도 '감귤' 칩이 꺼져 보였음 → 품목(4자리) 칩은 그 아래 품종(6자리)을 골라도 켜짐, 누르면 그 품목·품종을 함께 뺌
  function inGroup(x, k) { return x === k || (k.length === 4 && x.length > 4 && x.indexOf(k) === 0); }
  function add(k) {
    if (cfg.items.indexOf(k) >= 0) return;
    if (cfg.items.length >= M.MAX) { $('saved').textContent = '품목은 ' + M.MAX + '개까지 고를 수 있어요. 하나를 빼고 골라 주세요.'; return; }
    cfg.items.push(k); drawPicked(); store('\'' + nameOf(k) + '\' 넣고 저장했어요.'); stale();
  }
  function del(k) {
    cfg.items = cfg.items.filter(function (x) { return x !== k; }); drawPicked(); store('\'' + nameOf(k) + '\' 빼고 저장했어요.'); stale();
  }
  $('quick').innerHTML = QUICK.filter(M.byKey).map(function (k) {
    return '<button type="button" data-add="' + esc(k) + '" aria-pressed="false">' + esc(nameOf(k)) + '</button>';
  }).join('');
  document.addEventListener('click', function (e) {
    var t = e.target.closest ? e.target : null; if (!t) return;
    var a = t.closest('[data-add]'), d = t.closest('[data-del]'), s = t.closest('[data-pick]');
    if (a) {
      var k = a.getAttribute('data-add'), hit = cfg.items.filter(function (x) { return inGroup(x, k); });
      if (!hit.length) add(k);
      else if (hit.length === 1) del(hit[0]);
      else { cfg.items = cfg.items.filter(function (x) { return !inGroup(x, k); }); drawPicked(); store(hit.map(nameOf).join(', ') + ' 빼고 저장했어요.'); stale(); }
    }
    if (d) del(d.getAttribute('data-del'));
    if (s) { add(s.getAttribute('data-pick')); $('q').value = ''; showSugg(); }
  });

  // 품목 찾기: 시세 화면(js/live.js)과 같은 규칙
  function norm(t) { return String(t || '').replace(/[\s()·]/g, '').toLowerCase(); }
  function aliasOf(k) {
    if (ALIAS[k]) return norm(ALIAS[k]);
    if (k.length < 3) return null;
    for (var a in ALIAS) if (a.indexOf(k) === 0) return norm(ALIAS[a]);
    return null;
  }
  function search(t) {
    var q = norm(t); if (!q) return [];
    var al = aliasOf(q), z = [], a = [], b = [], c = [];
    LIST.forEach(function (x) {
      var n = norm(x[1]);
      if (al && n === al) z.push(x); else if (n === q) a.push(x); else if (n.indexOf(q) === 0) b.push(x); else if (n.indexOf(q) >= 0 || norm(x[2]).indexOf(q) === 0) c.push(x);
    });
    return z.concat(a, b, c).slice(0, 6);
  }
  function showSugg() {
    var q = $('q'), ul = $('sugg'), typed = q.value.trim(), al = aliasOf(norm(typed));
    if (!typed) { ul.hidden = true; ul.innerHTML = ''; return; }
    var l = search(typed);
    ul.hidden = false;
    ul.innerHTML = l.length ? l.map(function (x) {
      var bits = [];
      if (al && norm(x[1]) === al) bits.push(typed);
      if (x[2]) bits.push(x[2] + ' 품종');
      var on = cfg.items.indexOf(x[0]) >= 0;
      return '<li><button type="button" data-pick="' + esc(x[0]) + '"' + (on ? ' disabled' : '') + '><b>' + esc(x[1]) + '</b><span>' + esc(on ? '고름' : bits.join(' · ')) + '</span></button></li>';
    }).join('') : '<li class="nohit">"' + esc(typed) + '" 품목을 못 찾았어요. 다른 이름이나 앞 두 글자로 찾아 주세요.</li>';
  }
  $('q').addEventListener('input', showSugg);
  $('q').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); var l = search($('q').value).filter(function (x) { return cfg.items.indexOf(x[0]) < 0; }); if (l.length) { add(l[0][0]); $('q').value = ''; showSugg(); } else showSugg(); }
    if (e.key === 'Escape') { $('q').value = ''; showSugg(); }
  });

  // ---------- ② 받을 시간 ----------
  $('times').innerHTML = M.TIMES.map(function (t) {
    return '<button type="button" role="radio" data-time="' + t.id + '" aria-checked="false"><span class="tx"><b>' + esc(t.label) + '</b><span>' + esc(t.sub) + '</span></span><i class="hn-sw" aria-hidden="true"></i></button>';
  }).join('');
  function drawTime() {
    Array.prototype.forEach.call($('times').querySelectorAll('[data-time]'), function (b) {
      var on = b.getAttribute('data-time') === cfg.time;
      b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1;
    });
    hnBubble();
  }
  $('times').addEventListener('click', function (e) {
    var b = e.target.closest('[data-time]'); if (!b) return;
    cfg.time = b.getAttribute('data-time'); drawTime(); store('받을 시간을 골라 두었어요: ' + M.timeOf(cfg.time).label + '. 그 시간에 저절로 보내 주는 건 아직 준비 중이에요.'); stale();   // 12/16 점검: 실제로 가지 않으니 '받기로 저장'이라 하지 않음 (QA: stale()이 주석에 들어갔던 것 꺼냄)
  });
  $('times').addEventListener('keydown', function (e) {
    if (['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft'].indexOf(e.key) < 0) return;
    e.preventDefault();
    var ids = M.TIMES.map(function (t) { return t.id; }), i = ids.indexOf(cfg.time);
    i = (i + (e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : ids.length - 1)) % ids.length;
    cfg.time = ids[i]; drawTime(); store(); stale();
    $('times').querySelector('[data-time="' + cfg.time + '"]').focus();
  });

  // 고른 것이 바뀌면 이미 만든 그림은 옛것이라 숨긴다
  function stale() { if (!$('pv').hidden) { $('pv').hidden = true; $('make').textContent = '바꾼 대로 다시 미리 보기'; } }

  // ---------- ③ 표 그림 (그리기는 js/sise-pic.js: '오늘 시세 표 그림'과 같은 모양) ----------
  var P = window.SisePic;
  // all: MyItems.latest 결과 목록 → 줄 목록 (품목마다 물량 많은 2줄)
  function lines(all) {
    var out = [];
    all.forEach(function (res, gi) {
      if (!res.rows.length) { out.push({ g: gi, name: res.name, unit: res.failed ? 'aT에서 잠시 못 가져옴' : M.MK + ' 경매 기록 없음', price: null, m: { cls: 'none', big: res.failed ? '못 가져옴' : '기록 없음', small: '' } }); return; }
      res.rows.slice(0, 2).forEach(function (r) {
        var past = res.date && res.today && res.date !== res.today ? ' · ' + M.label(res.date) : '';
        out.push({ g: gi, name: r.name, unit: r.unit + past, price: r.price, m: M.move(r) });
      });
    });
    return out;
  }
  function draw(all) {
    var dates = all.map(function (r) { return r.date; }).filter(Boolean).sort();
    var day = dates.length ? dates[dates.length - 1] : '', t = M.timeOf(cfg.time);
    return P.draw({ tag: t.short + ' 알림', title: '내 품목 시세 ' + (day ? M.label(day) : ''), sub: (M.MK === '가락' ? '서울 가락' : '대전 오정') + ' 새벽 경매 평균 낙찰가 · 전날과 비교',
      sections: [{ col: '오늘 평균', items: lines(all), notes: [] }],
      foot: ['한 상자 경매값이에요 (판매가 아님) · ▲ 빨강 오름 ▼ 파랑 내림', '출처: aT 공공 경매 기록 · ojeong-merchant-tools.vercel.app'] });
  }
  function fontsReady() { return P.fontsReady(); }
  $('make').addEventListener('click', function () {
    if (busy || !cfg.items.length) return;
    busy = true; store();
    var btn = $('make'); btn.disabled = true; btn.textContent = '시세를 가져와 그림을 만드는 중… (10초쯤)';
    $('say').textContent = '';
    Promise.all([M.loadAll(cfg.items), fontsReady()]).then(function (r) {
      var all = r[0], cv = draw(all), t = M.timeOf(cfg.time);
      var day = all.map(function (x) { return x.date; }).filter(Boolean).sort().pop() || '';
      fileName = M.MK + '시세_' + (day ? day.slice(5).replace('-', '') : '') + '.png';
      var bad = all.filter(function (x) { return x.failed; }).map(function (x) { return x.name; });
      $('pvh').innerHTML = '이런 그림이에요 · 고른 시간 <b>' + esc(t.label) + '</b> (자동으로 보내기는 준비 중, 지금은 직접 올려요)' + (bad.length ? '<br><span class="warn">' + esc(bad.join('·')) + ' 값은 aT에서 잠시 못 가져왔어요. 잠시 뒤 다시 눌러 주세요.</span>' : '');
      return new Promise(function (ok) { cv.toBlob(function (b) { ok({ b: b, cv: cv }); }, 'image/png'); });
    }).then(function (o) {
      blob = o.b;
      var img = $('pvImg');
      if (img.src && img.src.indexOf('blob:') === 0) URL.revokeObjectURL(img.src);
      img.src = blob ? URL.createObjectURL(blob) : o.cv.toDataURL('image/png');
      img.alt = '내 품목 시세 표 그림: ' + cfg.items.map(nameOf).join(', ');
      $('pv').hidden = false;
      $('pv').scrollIntoView({ block: 'start', behavior: 'smooth' });
    }).catch(function () {
      $('saved').textContent = '그림을 만들지 못했어요. 잠시 뒤 다시 눌러 주세요.';
    }).then(function () { busy = false; btn.disabled = !cfg.items.length; btn.textContent = '다시 미리 보기'; });
  });

  function download() {
    var a = document.createElement('a');
    a.href = $('pvImg').src; a.download = fileName || (M.MK + '시세.png');
    document.body.appendChild(a); a.click(); a.remove();
  }
  $('save').addEventListener('click', function () {
    if (!blob) return;
    download();
    $('say').textContent = '그림을 저장했어요. 안 보이면 그림을 길게 눌러 "사진에 저장"을 눌러 주세요.';
  });
  $('share').addEventListener('click', function () {
    if (!blob) return;
    var file = null;
    try { file = new File([blob], fileName || (M.MK + '시세.png'), { type: 'image/png' }); } catch (e) { /* 옛 브라우저 */ }
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file], title: '내 품목 시세' }).then(function () {
        $('say').textContent = '공유 창에서 카톡을 고르면 방에 그림이 올라가요.';
      }, function (e) {
        if (e && e.name === 'AbortError') return;
        download(); $('say').textContent = '공유 창을 열지 못해 그림을 저장했어요. 카톡에서 사진으로 올려 주세요.';
      });
    } else {
      download();
      $('say').textContent = '이 기기는 바로 올리기가 안 돼서 그림을 저장했어요. 카톡방에서 사진으로 올려 주세요.';
    }
  });

  drawPicked(); drawTime();
  if (cfg.items.length) $('saved').textContent = '저장해 둔 품목과 시간이에요. 바꾸면 바로 다시 저장돼요.';
})();
