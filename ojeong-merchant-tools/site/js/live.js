// 실시간 경매 시세 화면: /api/live 를 불러 그리고, 경매 중이면 3분마다 다시 부른다 (화면을 안 볼 때는 쉼)
// 12/15 알림 설정: 맨 위 '내 품목' 칸, 품목 차례도 내 품목 먼저 (js/my-items.js)
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var won = function (v) { return v == null ? '-' : Math.round(v).toLocaleString('ko-KR') + '원'; };
  // 12/14 디자인 검토 1-3: 가격 숫자는 크게, '원'은 작게
  var wonP = function (v) { return v == null ? '-' : Math.round(v).toLocaleString('ko-KR') + '<small>원</small>'; };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var data = null, pick = 'garak', timer = null, busyFetch = false;   // 12/16 사용자: 모든 시세는 가락이 먼저 (전: 12/14 디자인 검토 8 오정 먼저)
  var view = 'now', size = null, sizeBusy = false;   // 크기·등급별 값 (가락 aT 정산 기록)
  var EVERY = 180000, RETRY = 60000, RETRY_MAX = 5, WAIT_MS = 32000, STALE_MS = 10 * 60 * 1000;
  var lastAt = 0, retries = 0, stale = '';   // stale: 받아 둔 기록을 두고 새로 못 받았을 때 그 시각 (2차 E4 B4-1)
  var limited = false;   // 12/17: 서버가 'aT에 잠시 몰림(429)'이라고 답함 → 첫 두 번은 25·50초 뒤 다시 (보통 실패는 1·2·4분…)
  // 12/13 통합(D3 A3-19): 기술 용어 대신 쉬운 말
  function plain(why) {
    why = String(why || '');
    if (/429|LIMIT|한도|Too Many/i.test(why)) return 'aT에 요청이 잠시 몰려 시세를 못 가져왔어요.';   // 12/17: 하루 한도가 아니라 잠깐 몰림 [확인: Vercel 로그]
    if (/aT/.test(why) && /Error|API|가져오지 못했어요/.test(why)) return 'aT 시세 자료를 지금 못 받았어요.';
    return why.replace(/:\s*\w*Error.*$/, '') || '가져오지 못했어요';
  }
  // 12/13 통합(D3 A3-12): 답이 없으면 끊는다. 2차 E4(B4-6): 서버 한도 30초보다 길게 32초. cache:'no-store'는 뺐다 (D3 A3-4·D4 A4-1)
  function getJson(url) {
    // 12/16 앱 설치(PWA): 인터넷이 없으면 서버를 부르지 않고 바로 알린다 (지난 시세는 저장해 두지 않음)
    if (navigator.onLine === false) return Promise.reject(new Error('인터넷이 필요해요. 연결되면 다시 열어 주세요.'));
    var ctl = window.AbortController ? new AbortController() : null;
    var t = setTimeout(function () { if (ctl) ctl.abort(); }, WAIT_MS);
    // 12/17: 기본 답(/api/live)은 '내 품목'(js/my-items.js)과 한 번만 받아 나눠 쓴다 (같은 화면에서 aT를 두 번 부르지 않게)
    var M = window.MyItems, share = M && M.isMain && M.isMain(url);
    return (share ? M.fetchShared(url, WAIT_MS) : fetch(url, ctl ? { signal: ctl.signal } : {})).then(function (r) {
      // 2차 E4(B4-8): JSON이 아닌 오류 답(429·500·504 글)은 서버 쪽 문제로 알린다
      if (!r.ok && !/json/.test(r.headers.get('content-type') || '')) { var e0 = new Error(r.status === 429 ? '시세 서버에 접속이 몰려 잠시 못 받았어요.' : '시세 서버에 문제가 생겨 잠시 못 받았어요.'); e0.keep = true; throw e0; }
      return r.json();
    }).then(function (j) { clearTimeout(t); return j; }, function (e) {
        clearTimeout(t);
        throw new Error(e && e.keep ? e.message : e && e.name === 'AbortError' ? '30초를 기다려도 답이 없어요.' : '인터넷 연결이나 서버가 잠시 안 돼요.');
      });
  }
  function failedOf(m) { return (m && m.missing || []).filter(function (x) { return /가져오지 못함/.test(x); }).map(function (x) { return String(x).replace(/\s*\(.*\)\s*$/, ''); }); }

  function hhmm(t) { return t ? String(t).slice(11, 16) : ''; }
  // 2차 E3(B3-12): 카톡 글(서버 judge)과 같은 반올림(짝수 쪽). 화면 9% · 글 8%처럼 갈리지 않게
  function roundEven(x) { var f = Math.floor(x), d = x - f; return Math.abs(d - 0.5) < 1e-9 ? (f % 2 === 0 ? f : f + 1) : Math.round(x); }
  // 12/15 멘토링 개편: % 대신 "▲ 1,200원 올라"를 크게 (오르내린 원 = 보이는 오늘 값 − 보이는 전날 값, %는 작게 곁에)
  function mark(r, compact) {
    var d = r.prevAvg != null && r.avg != null ? Math.round(r.avg) - Math.round(r.prevAvg) : null;
    var pc = r.pct != null ? Math.abs(roundEven(r.pct)) + '%' : '';
    if ((r.kind === 'up' || r.kind === 'down') && d) {
      var up = r.kind === 'up';
      var direction = up ? '올랐어요' : '내렸어요';
      return '<span class="c ' + (up ? 'up' : 'down') + '"><b><span aria-hidden="true">' + (up ? '▲ ' : '▼ ') + '</span>' + Math.abs(d).toLocaleString('ko-KR') + '원</b> ' +
        (compact ? '<span class="sr">' + direction + '</span>' : direction) + (pc ? ' · ' + pc : '') + '</span>';
    }
    if (r.kind === 'flat' || r.kind === 'up' || r.kind === 'down') return '<span class="c flat"><b>━ 비슷</b>' + (compact ? '' : ' 전날과 거의 같아요') + '</span>';
    return '<span class="c none">비교 못 함</span>';   // 2차 E3(B3-14): 첫 화면과 같은 말
  }
  // 2차 E3(B3-10): 물량은 '상자'를 붙이지 않고(봉지·트레이도 있음) 맨 앞에 '오늘 물량'으로. '전날 ○원' 뒤에 붙어 전날 물량으로 읽히지 않게
  // 2차 E3(B3-5): 이 줄의 전날이 화면 위 '전날 = ○/○'과 다른 날이면 '전날(12/8)'처럼 날짜를 적는다
  function detail(r, prevDate, now) {
    var bits = [];
    bits.push((now ? '오늘 물량 ' : '물량 ') + Math.round(r.qty).toLocaleString('ko-KR') + (r.qtyNote ? '(전날의 ' + r.qtyNote.replace('물량 ', '') + ')' : ''));
    var pd = r.prevDate && prevDate && r.prevDate !== prevDate ? '(' + md(r.prevDate) + ')' : '';
    if (r.prevAvg) bits.push('전날' + pd + ' ' + won(r.prevAvg));
    else bits.push('전날 기록 없음');
    if (r.kind === 'none' && r.prevAvg) bits.push(/너무 커서/.test(r.change) ? '차이가 커서 비교 못 함' : '물량이 적어 비교 못 함');
    return bits.join(' · ');
  }

  function md(d) { return d ? Number(d.slice(5, 7)) + '/' + Number(d.slice(8, 10)) : ''; }
  function dayOf(d) { var t = new Date(d + 'T00:00:00Z'); return md(d) + '(' + '일월화수목금토'[t.getUTCDay()] + ')'; }   // 2차 E2
  function addDays(d, n) { var t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); }
  // 2차 E6(B6-5): 정산 날짜 앞에 '어제'를 붙인다 (오늘 시세 날짜 바로 전날일 때만). 계산 없음, 글만.
  function dayWord(d) {
    var t = data && data.date;
    if (t && d) { var a = new Date(t + 'T00:00:00Z'), b = new Date(d + 'T00:00:00Z'); if ((a - b) === 864e5) return '어제(' + md(d) + ')'; }
    return md(d);
  }
  function drawSize() {
    var out = $('out');
    if (pick === 'ojeong') {
      out.innerHTML = '<div class="empty">오정은 aT 기록에 크기·등급이 없어요. 정산 기록의 크기·등급 칸이 모두 비어(\'.\') 있어서 크기별 값을 보여 드릴 수 없어요. 가락 값을 참고해 주세요.</div>';
      $('info').textContent = '오정 · 크기·등급 기록 없음';
      return;
    }
    if (!size || !size.ok) {
      $('info').textContent = '가락 · 크기·등급별 정산 기록';
      out.innerHTML = !size ? '<div class="empty">가락 크기별 값을 가져오는 중…</div>' : '<div class="err">' + esc(plain(size.why)) + '</div>';
      return;
    }
    if (!size.date) {
      out.innerHTML = '<div class="empty">최근 ' + size.tried.length + '일 동안 가락 정산 기록(크기·등급)이 아직 없어요.</div>';
      $('info').textContent = '가락 · 크기·등급 기록 없음';
      return;
    }
    var today = data && data.date;
    var html = '<p class="sizenote"><b>' + md(size.date) + ' 가락 정산 기록</b>이에요. 크기·등급은 실시간 기록엔 없고, 경매 뒤 한참 있다 올라오는 정산 기록에만 있어요.' +
      (today && size.date < today ? ' <b>오늘(' + md(today) + ') 것은 아직 안 올라왔어요.</b>' : '') + '</p><div class="grid">';
    size.items.forEach(function (it) {
      html += '<section class="item" aria-label="' + esc(it.kw) + ' 크기별"><h2><span class="ih">' + (window.ItemPic ? ItemPic.html(it.kw) : '') + esc(it.kw) + '</span>' + (it.more ? '<small>물량 많은 ' + it.rows.length + '줄 · ' + it.more + '줄 더 있음</small>' : '') + '</h2><ul>';
      if (!it.rows.length) html += '<li class="none-row">크기·등급 기록 없음</li>';
      it.rows.forEach(function (r) {
        html += '<li><span class="n">' + esc(r.name) + '<small>' + esc(r.unit) + '</small><br><span class="sz">' + esc(r.size) + '</span></span><span class="p">' + wonP(r.avg) + '</span>' +
          '<span class="d">' + esc(detail(r)) + '</span>' + mark(r) + '</li>';
      });
      html += '</ul></section>';
    });
    out.innerHTML = html + '</div>';
    $('info').textContent = '가락 ' + md(size.date) + ' 정산 기록 · 크기·등급별' + (size.prevDate ? ' · 전날 = ' + md(size.prevDate) : '');
  }
  function loadSize() {
    if ((size && size.ok) || sizeBusy) return;   // 2차 E4(B4-7): 못 받았으면 다음에 다시 부른다
    sizeBusy = true;
    getJson('api/live?view=size').then(function (j) { size = j; })
      .catch(function (e) { size = { ok: false, why: e.message }; })
      .then(function () { sizeBusy = false; draw(); });
  }
  function setView(v) {
    view = v;
    $('v-now').setAttribute('aria-pressed', v === 'now'); $('v-size').setAttribute('aria-pressed', v === 'size');
    if (v === 'size') loadSize();
    draw();
  }
  $('v-now').addEventListener('click', function () { setView('now'); });
  $('v-size').addEventListener('click', function () { setView('size'); });

  // 실시간 줄 아래에 같은 품종·규격의 크기별 값(가장 최근 정산 기록)을 붙인다. 가락만.
  function sizeLine(kw, r, src) {
    var sz = src || size;
    if (pick !== 'garak' || !sz || !sz.ok || !sz.date) return '';
    var it = null;
    sz.items.forEach(function (x) { if (x.kw === kw) it = x; });
    var list = it && it.bySpec && it.bySpec[r.name + '|' + r.unit];
    // 2차 E6(B6-5): 크기 기록이 없는 줄은 아무것도 붙이지 않고(맨 아래 안내가 말함), 붙일 때는 그 줄에서 '다른 날 정산 기록'임을 바로 알게 한다.
    //   (2차 통합: E3 B3-7 '지난 기록 · 크기별'과 같은 목적이라 E6 글 하나로)
    if (!list || !list.length) return '';
    return '<span class="szl"><em>' + dayWord(sz.date) + ' 정산 · 크기별</em>' + list.map(function (x) {
      return '<span class="sz">' + esc(x.size) + '</span> ' + won(x.avg);
    }).join('<i> · </i>') + '</span>';
  }
  var FIRST = 4, open = {};
  // 12/15 한눈: 맨 위 '오른 것 · 내린 것 · 비슷' 칸을 누르면 그 줄만, 정렬 칩 (시안/한눈_전체/live.html)
  var kindPick = null, sortPick = 'base', rowPick = null;
  function moveOf(r) {
    var d = r.prevAvg != null && r.avg != null ? Math.round(r.avg) - Math.round(r.prevAvg) : null;
    if ((r.kind === 'up' || r.kind === 'down') && d) return r.kind;
    if (r.kind === 'flat' || r.kind === 'up' || r.kind === 'down') return 'flat';
    return 'none';
  }
  function bestPct(it, k) {   // 품목 안에서 가장 많이 오른(내린) 줄의 %
    var b = 0;
    it.rows.forEach(function (r) { if (moveOf(r) === k && r.pct != null) b = Math.max(b, Math.abs(r.pct)); });
    return b;
  }
  function drawSum() {
    var box = $('hnSum'); if (!box) return;
    var ok = view === 'now' && data && data.ok && data.markets[pick].items.some(function (it) { return it.rows.length; });
    box.hidden = !ok; if (!ok) return;
    var n = { up: 0, down: 0, flat: 0 };
    data.markets[pick].items.forEach(function (it) { it.rows.forEach(function (r) { var k = moveOf(r); if (n[k] != null) n[k]++; }); });
    $('hnTiles').innerHTML = [['up', 'u', '오른 것'], ['down', 'd', '내린 것'], ['flat', 's', '비슷']].map(function (x) {
      return '<button type="button" class="' + x[1] + '" data-kind="' + x[0] + '" aria-pressed="' + (kindPick === x[0]) + '"><b class="num">' + n[x[0]] + '</b><span>' + x[2] + '</span></button>';
    }).join('');
    $('hnSumT').textContent = (pick === 'garak' ? '가락' : '오정') + ' 한눈 요약';
    Array.prototype.forEach.call(document.querySelectorAll('#hnSort [data-sort]'), function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-sort') === sortPick); });
    $('hnSumSay').textContent = kindPick ? '아래는 ' + { up: '오른', down: '내린', flat: '비슷한' }[kindPick] + ' 줄만 보여요. 한 번 더 누르면 모두.' : '칸을 누르면 그 줄만 봐요.';
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-kind],[data-sort]');
    if (!b || !b.closest('#hnSum')) return;
    if (b.hasAttribute('data-kind')) { var k = b.getAttribute('data-kind'); kindPick = kindPick === k ? null : k; }
    else sortPick = b.getAttribute('data-sort');
    draw();
  });
  var MARKET = { ojeong: '오정', garak: '가락' };

  function otherMarket() { return pick === 'ojeong' ? 'garak' : 'ojeong'; }

  function comparable(row) {
    return row.avg != null && row.qty >= 30 && !(row.kind === 'none' && row.pct != null && Math.abs(row.pct) > 60);
  }

  function matchingPrice(row, otherItem) {
    if (!otherItem || !comparable(row)) return null;
    var matches = otherItem.rows.filter(function (candidate) {
      return candidate.variety === row.variety && candidate.name === row.name && candidate.unit === row.unit;
    });
    // API에 같은 이름·포장 규격이 여러 줄이면 임의의 한 가격을 짝짓지 않는다.
    return matches.length === 1 && comparable(matches[0]) ? matches[0] : null;
  }

  function marketPrice(market, row, missing) {
    var label = '<span class="market-name">' + MARKET[market] + '</span>';
    var cls = 'market-price' + (market === pick ? ' market-primary' : '');
    if (!row) return '<div class="' + cls + '">' + label + '<span class="market-empty">' + missing + '</span></div>';
    var basis = row.prevAvg == null ? '직전 경매 기록 없음' :
      (row.prevDate ? md(row.prevDate) + ' 대비' : '직전 경매 대비');
    return '<div class="' + cls + '">' + label + '<span class="p">' + wonP(row.avg) + '</span>' +
      '<span class="market-basis">' + esc(basis) + (row.prevAvg == null ? '' : ' · ' + won(row.prevAvg)) + '</span>' + mark(row, true) + '</div>';
  }

  // 2차 통합 6장 2: 지난 장날 기록(past)이면 '오늘 물량'이 아니라 '물량'
  function itemHtml(it, key, other, src, label, fail, past) {
    var all = rowPick ? it.rows.filter(function (r) { return moveOf(r) === rowPick; }) : it.rows, n = open[key] ? all.length : Math.min(FIRST, all.length);
    var h = '<section class="item" aria-label="' + esc(label || it.kw) + '"><h2><span class="ih">' + (window.ItemPic ? ItemPic.html(it.kw) : '') + esc(label || it.kw) + '</span>' +
      '</h2><ul>';   // 2차 E6(B6-5): '규격 N가지'는 아래 'N줄 더 보기'와 같은 말이라 뺌
    if (!all.length) h += '<li class="none-row">' + (fail ? 'aT에서 가져오지 못함 (기록이 없는 게 아님) · 위 "지금 다시 가져오기"를 눌러 주세요' : '오늘 기록 없음') + '</li>';
    var peer = other.items.find(function (item) { return item.kw === it.kw; });
    var peerMissing = failedOf(other).indexOf(it.kw) >= 0 ? '자료를 못 받았어요' : '비교값 없음';
    var comparisons = all.map(function (r) {
      // 같은 화면 규격으로 변환된 행이 기준 시장 쪽에서도 중복이면 짝을 붙이지 않는다.
      var repeated = all.some(function (s) { return s !== r && s.variety === r.variety && s.name === r.name && s.unit === r.unit; });
      return { row: r, pair: repeated ? null : matchingPrice(r, peer) };
    });
    var firstPair = comparisons.findIndex(function (entry) { return entry.pair; });
    if (firstPair > 0) comparisons.unshift(comparisons.splice(firstPair, 1)[0]);
    comparisons.slice(0, n).forEach(function (entry) {
      var r = entry.row;
      // 12/16: 어느 탭이든 가락(서울) 칸이 왼쪽, 오정(대전) 칸이 오른쪽
      var primary = marketPrice(pick, r), secondary = marketPrice(otherMarket(), entry.pair, peerMissing);
      var volume = (past ? '물량 ' : '오늘 물량 ') + Math.round(r.qty).toLocaleString('ko-KR') +
        (r.qtyNote ? ' · 직전 경매 물량의 ' + r.qtyNote.replace('물량 ', '') : '');
      var reason = r.kind === 'none' && r.prevAvg != null ?
        (/너무 커서/.test(r.change) ? ' · 차이가 커서 등락 비교 못 함' : ' · 물량이 적어 등락 비교 못 함') : '';
      h += '<li class="market-row"><span class="n">' + esc(r.name) + '<small>' + esc(r.unit) + '</small></span>' +
        '<div class="market-prices">' + (pick === 'garak' ? primary + secondary : secondary + primary) + '</div>' +
        '<span class="d">' + esc(MARKET[pick] + ' ' + volume + reason) + '</span>' + sizeLine(it.kw, r, src) + '</li>';
    });
    if (all.length > n) h += '<li class="morebtn"><button type="button" data-open="' + esc(key) + '">' + (all.length - n) + '줄 더 보기 ▾</button></li>';
    else if (open[key] && all.length > FIRST) {
      if (it.more) h += '<li class="none-row">물량 적은 ' + it.more + '줄은 줄였어요</li>';
      h += '<li class="morebtn"><button type="button" data-open="' + esc(key) + '">접기 ▴</button></li>';
    }
    return h + '</ul></section>';
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-open]');
    if (!b) return;
    var k = b.getAttribute('data-open'); open[k] = !open[k];
    draw(); drawFound();
  });

  function draw() {
    // 12/17 기록(또는 실패 답)이 오면 받는 동안 자리(회색 판)를 치우고 맨 아래 '표 그림 만들기'·출처 글을 보인다 (live.html .lv-wait)
    if (data) { var w = document.querySelector('main.lv-wait'); if (w) { w.classList.remove('lv-wait'); var sk = $('lvSkelSum'); if (sk) sk.remove(); } }
    $('moveBasis').hidden = view === 'size' || !data || !data.ok ||
      !data.markets[pick].items.some(function (item) { return item.rows.length; });
    if (view === 'size') { drawSum(); return drawSize(); }
    var out = $('out');
    if (!data) return;
    if (!data.ok) { drawSum(); out.innerHTML = '<div class="err">' + esc(plain(data.why)) + '<br>' + (retries < RETRY_MAX ? '잠시 뒤 저절로 다시 가져와요. 바로 보려면 "지금 다시 가져오기"를 눌러 주세요.' : '잠시 뒤 "지금 다시 가져오기"를 눌러 주세요.') + '</div>'; return; }
    var m = data.markets[pick];
    var peer = data.markets[otherMarket()];
    var html = '', fails = failedOf(m);
    var any = m.items.some(function (it) { return it.rows.length; });
    if (!any && fails.length) {
      html = '<div class="err">' + (pick === 'garak' ? '가락' : '오정') + ' 시세를 aT에서 이번에 못 가져왔어요 (' + esc(fails.join('·')) + '). 경매 기록이 없는 게 아니에요. 위 "지금 다시 가져오기"를 눌러 주세요.</div>';
    } else if (!any) {
      // 2차 E2(B2-4·B2-13)·E3(B3-1·B3-6): 경매 시간이 아니거나 일요일이면 '보통 몇 시'라고 기다리게 하지 않고, 지난 장날 값이 있는 첫 화면을 알려 준다.
      //   가락은 9시 넘어서도 기록이 올라온 날이 있어(12/12) 끝나는 시각은 말하지 않는다
      var other = data.markets[pick === 'garak' ? 'ojeong' : 'garak'].items.some(function (it) { return it.rows.length; });
      var hr = +String(data.madeAt || '').slice(11, 13);   // 서버 한국 시각
      var sunday = new Date(data.date + 'T00:00:00Z').getUTCDay() === 0;
      var wait = !sunday && hr < (pick === 'garak' ? 5 : 9);   // 일요일이 아니고 보통 경매가 끝나기 전
      html = '<div class="empty">' + (sunday && pick === 'ojeong' ? '오늘(' + esc(dayOf(data.date)) + ')은 일요일이라 오정 경매 기록이 없어요.'
        : (wait ? '아직 ' : '') + '오늘(' + esc(dayOf(data.date)) + ') ' + (pick === 'garak' ? '가락' : '오정') + ' 경매 기록이 없어요. ' +
          (wait ? (pick === 'garak' ? '가락 기록은 보통 새벽 1시쯤부터 올라와요.' : '오정 경매는 보통 새벽 4시 반부터예요.') : '쉬는 날일 수 있어요.')) +
        (other ? ' ' + (pick === 'garak' ? '오정' : '가락') + ' 탭에는 오늘 값이 있어요.' : ' <a href="index.html">지난 장날 값은 첫 화면에서 보기 →</a>') + '</div>';
    } else {
      // 12/13 통합(D2 A2-9): 값이 있는 품목을 먼저, 크기별 안내 상자는 값 아래로 (첫 가격이 덜 밀리게)
      var items = m.items.filter(function (it) { return it.rows.length; }).concat(m.items.filter(function (it) { return !it.rows.length; }));
      // 12/15 알림 설정: 저장한 '내 품목'과 이름이 같은 품목을 먼저 (나머지 차례는 그대로)
      var mineNames = myNames();
      if (mineNames.length) items = items.filter(function (it) { return mineNames.indexOf(it.kw) >= 0; }).concat(items.filter(function (it) { return mineNames.indexOf(it.kw) < 0; }));
      if (kindPick) items = items.filter(function (it) { return it.rows.some(function (r) { return moveOf(r) === kindPick; }); });
      if (sortPick === 'up' || sortPick === 'down') items = items.slice().sort(function (a, b) { return bestPct(b, sortPick) - bestPct(a, sortPick); });
      else if (sortPick === 'name') items = items.slice().sort(function (a, b) { return a.kw.localeCompare(b.kw, 'ko'); });
      html += '<div class="grid">';
      rowPick = kindPick;
      items.forEach(function (it) { html += itemHtml(it, pick + '|' + it.kw, peer, null, null, fails.indexOf(it.kw) >= 0); });
      rowPick = null;
      if (!items.length) html += '<div class="empty">이 조건에 맞는 줄이 없어요.</div>';
      html += '</div>';
      if (pick === 'ojeong') html += '<p class="sizenote after">오정은 aT 기록에 크기·등급이 없어서 크기별 값은 못 보여 드려요. 가락 탭에서 크기별 값을 볼 수 있어요.</p>';
      else if (size && size.ok && size.date) html += '<p class="sizenote after">줄마다 붙은 <b>크기별 값은 ' + md(size.date) + ' 가락 정산 기록</b>이에요. 실시간 기록엔 크기가 없어서, 가장 최근에 올라온 정산 기록을 붙였어요.</p>';
      else if (!size) html += '<p class="sizenote after">크기별 값을 가져오는 중…</p>';
      if (m.recent.length) {
        html += '<section class="recent" aria-label="최근 낙찰"><h2>최근 낙찰 ' + m.recent.length + '건</h2><ol>';
        m.recent.forEach(function (x) {
          html += '<li><time>' + esc(hhmm(x.time)) + '</time><span>' + esc(x.kw === x.variety || String(x.variety).indexOf(x.kw) >= 0 ? x.variety : x.kw + ' ' + x.variety) + ' ' + esc(x.unit) + ' · 물량 ' + Math.round(x.qty).toLocaleString('ko-KR') + '</span><b>' + won(x.price) + '</b></li>';
        });
        html += '</ol></section>';
      }
    }
    out.innerHTML = html;
    drawSum();
    var cutoffs = ['garak', 'ojeong'].filter(function (market) { return data.markets[market].asOf; })
      .map(function (market) { return MARKET[market] + ' ' + hhmm(data.markets[market].asOf) + '까지'; });
    $('info').textContent = dayOf(data.date) + ' 경매 기록' + (cutoffs.length ? ' · ' + cutoffs.join(' · ') : '');
  }

  function setState(txt, on) {
    $('state').innerHTML = '<span class="dot ' + (on ? 'on' : 'off') + '" aria-hidden="true"></span>' + esc(txt);
  }

  function load(user) {
    if (busyFetch) return;
    busyFetch = true; $('again').disabled = true;
    if (user) setState('가져오는 중…', false);
    if (user) retries = 0;
    getJson('api/live').then(function (j) {
      limited = !!(j && !j.ok && (j.limited || /429/.test(j.why || '')));
      if (!j.ok && data && data.ok) { keep(plain(j.why)); return; }   // 2차 E4(B4-1): 받아 둔 기록은 그대로
      var same = user && data && data.ok && j.ok && data.madeAt === j.madeAt && data.date === j.date;   // 2차 E2(B2-14)
      data = j; lastAt = Date.now(); stale = ''; if (j.ok) retries = 0; autoTab(); draw();
      // 12/13 통합(D2 A2-12): 24시간 시각
      var now = new Date(), t = ('0' + now.getHours()).slice(-2) + ':' + ('0' + now.getMinutes()).slice(-2);
      var part = j.ok && (failedOf(j.markets.garak).length || failedOf(j.markets.ojeong).length) ? ' · 일부 품목 못 가져옴' : '';
      setState(j.ok ? (j.busy ? t + '에 확인 · 3분마다 새로' : t + '에 확인 · 경매 시간 아님') + part : '가져오지 못했어요', j.ok && j.busy);
      $('say').textContent = j.ok ? (same ? '방금과 같은 기록이에요. 1~3분 뒤 다시 눌러 주세요.' : '시세를 새로 가져왔어요.') : '시세를 가져오지 못했어요.';
      schedule();
    }).catch(function (e) {
      limited = false;
      if (data && data.ok) { keep(e.message); return; }
      data = { ok: false, why: e.message }; lastAt = Date.now(); draw(); setState('가져오지 못했어요', false); schedule();
    }).then(function () { busyFetch = false; $('again').disabled = false; });
  }
  // 2차 E4(B4-1): 다시 가져오기가 실패해도 화면의 기록은 그대로 두고, 위 상태 줄에만 적는다
  function keep(why) {
    if (!stale) { var t = new Date(lastAt); stale = ('0' + t.getHours()).slice(-2) + ':' + ('0' + t.getMinutes()).slice(-2); }
    setState(stale + '에 받은 기록 그대로 · 새로 못 받음 (' + String(why || '').replace(/[.。]\s*$/, '') + ')', false);
    schedule();
  }
  function schedule() {
    clearTimeout(timer);
    if (document.visibilityState !== 'visible') return;
    if (data && data.ok && data.busy && !stale) timer = setTimeout(function () { load(); loadFound(); }, EVERY);
    // 12/13 통합(D3 A3-19): 오류 뒤에는 다시 (5번까지). 2차 E4(B4-15): 간격을 1·2·4·8·16분으로 늘려 aT 한도 날 호출을 줄인다
    else if (((data && !data.ok) || stale) && retries < RETRY_MAX) timer = setTimeout(function () { retries++; load(); }, limited && retries < 2 ? 25000 * (retries + 1) : RETRY * Math.pow(2, retries));
  }
  // 12/13 통합(D3 A3-11): 돌아왔을 때 실패 상태이거나 10분 넘게 지났으면 경매 시간 밖이어도 다시
  function back2() {
    if (document.visibilityState !== 'visible') { clearTimeout(timer); return; }
    if ((data && data.ok && data.busy) || (data && !data.ok) || stale || (lastAt && Date.now() - lastAt > STALE_MS)) { load(); loadFound(); }
    if (size && !size.ok) loadSize();
  }
  document.addEventListener('visibilitychange', back2);
  window.addEventListener('pageshow', function (e) { if (e.persisted) back2(); });
  window.addEventListener('online', function () { if ((data && !data.ok) || stale) load(true); if (size && !size.ok) loadSize(); });
  $('again').addEventListener('click', function () { load(true); if (size && !size.ok) { size = null; draw(); loadSize(); } if (found) { found.data = null; drawFound(); loadFound(); } });

  // ── 품목 찾기: 이름표(js/live-items.js)에서 고르면 /api/live?item=키 로 그 품목만 가져온다
  var LIST = window.LIVE_ITEMS || [], found = null, RKEY = 'ojeong-live-recent';
  function norm(t) { return String(t || '').replace(/[\s()·]/g, '').toLowerCase(); }
  function nameOf(x) { return x[2] ? x[1] + ' · ' + x[2] : x[1]; }
  function byKey(k) { for (var i = 0; i < LIST.length; i++) if (LIST[i][0] === k) return LIST[i]; return null; }
  // 2차 E1(B1-3): 상인이 부르는 이름은 js/item-alias.js 로 aT 이름에 잇는다 (첫 화면 찾기와 같은 규칙)
  var ALIAS = window.ITEM_ALIAS || {};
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
    return z.concat(a, b, c).slice(0, 8);
  }
  function showSugg() {
    var list = search($('q').value), ul = $('sugg'), al = aliasOf(norm($('q').value)), typed = $('q').value.trim();
    if (!$('q').value.trim()) { ul.hidden = true; ul.innerHTML = ''; return; }
    ul.hidden = false;
    ul.innerHTML = list.length ? list.map(function (x) {
      // 이어 찾은 줄은 상인이 친 말을 같이 (E1), 분류 이름은 빼고 품종일 때만 '○○ 품종' (E3 B3-15)
      var bits = [];
      if (al && norm(x[1]) === al) bits.push(typed);
      if (x[2]) bits.push(x[2] + ' 품종');
      return '<li><button type="button" data-key="' + esc(x[0]) + '"><b>' + esc(x[1]) + '</b>' + (bits.length ? '<span>' + esc(bits.join(' · ')) + '</span>' : '') + '</button></li>';
    }).join('') : '<li class="nohit">"' + esc($('q').value.trim()) + '" 품목을 못 찾았어요. 다른 이름이나 앞 두 글자로 찾아 주세요.</li>';
  }
  function recent() { try { return JSON.parse(localStorage.getItem(RKEY) || '[]').filter(byKey); } catch (e) { return []; } }
  function drawChips() {
    var r = recent();
    $('chips').innerHTML = r.length ? '<span>최근 찾은 품목</span>' + r.map(function (k) {
      return '<button type="button" data-key="' + esc(k) + '">' + esc(byKey(k)[1]) + '</button>';
    }).join('') : '';
  }
  function pickItem(k) {
    var x = byKey(k); if (!x) return;
    try { localStorage.setItem(RKEY, JSON.stringify([k].concat(recent().filter(function (y) { return y !== k; })).slice(0, 6))); } catch (e) { /* 저장 못 해도 됨 */ }
    $('q').value = ''; showSugg(); drawChips();
    found = { key: k, x: x, data: null };
    drawFound(); loadFound();
    $('found').scrollIntoView({ block: 'start', behavior: 'smooth' });
  }
  // 2차 E2(B2-4): 오늘 두 시장 모두 이 품목 기록이 없으면(일요일·자정 뒤·연휴) 첫 화면처럼 지난 장날로 6일까지 거슬러 본다 (첫 화면과 같은 길이)
  var ITEM_BACK = 6;
  function emptyItem(j) {
    return j && j.ok && ['garak', 'ojeong'].every(function (k) {
      var m = j.markets[k]; return !(m.items[0] && m.items[0].rows.length) && !failedOf(m).length && !(m.errors && m.errors.length);
    });
  }
  function loadFound() {
    if (!found) return;
    var f = found, url = 'api/live?item=' + encodeURIComponent(f.key), first = null, back = 0;
    function step(j) {
      if (found !== f) return;
      if (!first) first = j;
      if (emptyItem(j) && back < ITEM_BACK) {
        back++;
        f.looking = first.date; drawFound();
        return getJson(url + '&date=' + addDays(first.date, -back)).then(step, function () { return step(first); });
      }
      if (emptyItem(j)) j = first;   // 끝까지 없으면 오늘 답 그대로
      f.looking = null;
      if (!j.ok && f.data && f.data.ok) { drawFound(); return; }   // 2차 E4(B4-1): 받아 둔 품목 기록은 그대로
      f.today = first.ok ? first.date : null; f.data = j; drawFound();
    }
    getJson(url).catch(function (e) { return { ok: false, why: e.message }; }).then(step);
  }
  function drawFound() {
    var box = $('found');
    if (!found) { box.innerHTML = ''; return; }
    var x = found.x, d = found.data, close = '<button type="button" class="fclose" id="fclose" aria-label="찾은 품목 닫기">✕</button>';
    // 2차 E1(B1-2): 어느 시장 값인지 '가락(서울)'·'오정(대전)'으로 (탭 버튼은 찾은 품목으로 내려오면 화면 밖)
    var head = '<p class="ftitle"><b>찾은 품목</b> ' + esc(nameOf(x)) + ' · ' + (pick === 'garak' ? '가락(서울)' : '오정(대전)') + close + '</p>';
    // 첫 화면에서 고르고 왔으면 가락 값부터(12/16). 오늘 가락에 이 품목 기록이 없을 때만 오정으로 넘기고 그렇다고 적는다
    if (d && d.ok && found.auto) {
      found.auto = false;
      var oj0 = d.markets.ojeong, ga0 = d.markets.garak;
      var ojHas = oj0.items.some(function (it) { return it.rows.length; }), gaHas = ga0.items.some(function (it) { return it.rows.length; });
      var gaFail = failedOf(ga0).length || (ga0.errors && ga0.errors.length);
      if (!gaHas && !gaFail && ojHas && pick === 'garak') { found.fell = true; select($('t-ojeong')); return; }
    }
    if (found.fell && pick === 'ojeong') head += '<p class="fnote fwarn">' + (found.today && d && d.date !== found.today ? '' : '오늘 ') + '가락(서울)엔 이 품목 기록이 없어 오정(대전) 값을 보여 드려요.</p>';
    if (!d) { box.innerHTML = head + '<div class="empty">' + (found.looking ? '오늘(' + esc(dayOf(found.looking)) + ') 기록이 없어 지난 장날 ' : '') + esc(x[1]) + ' 기록을 aT에서 가져오는 중… (10초쯤 걸려요)</div>'; return; }
    if (!d.ok) { box.innerHTML = head + '<div class="err">' + esc(plain(d.why)) + '</div>'; return; }
    var m = d.markets[pick], it = m.items[0] || { kw: x[1], rows: [] };
    var sz = d.size && d.size.date ? d.size : null;
    var past = found.today && d.date !== found.today ? '<p class="fnote"><b>오늘(' + esc(dayOf(found.today)) + ') 기록이 아직 없어 ' + esc(dayOf(d.date)) + ' 기록이에요.</b></p>' : '';
    var other = d.markets[pick === 'garak' ? 'ojeong' : 'garak'], otherHas = other && other.items[0] && other.items[0].rows.length;
    var note = past + (pick === 'ojeong' ? '' : (sz ? '<p class="fnote">크기별 값은 ' + md(sz.date) + ' 가락 정산 기록이에요.</p>' : '<p class="fnote">최근 가락 정산 기록에 이 품목의 크기 기록이 없어요.</p>'));
    var fail = failedOf(m).length || (m.errors && m.errors.length);
    var empty = !it.rows.length ? (fail
      ? '<div class="err">aT 시세 자료를 잠시 못 받아 ' + esc(x[1]) + ' 기록을 가져오지 못했어요. 경매 기록이 없는 게 아니에요. 위 "지금 다시 가져오기"를 눌러 주세요.</div>'
      : '<div class="empty">' + esc(dayOf(d.date)) + ' ' + (pick === 'garak' ? '가락' : '오정') + '에 ' + esc(x[1]) + ' 경매 기록이 ' + (past ? '' : '아직 ') + '없어요.' +
        (otherHas ? ' ' + (pick === 'garak' ? '오정' : '가락') + ' 탭에는 값이 있어요.' : '') + '</div>') : '';
    box.innerHTML = head + note + (empty || '<div class="grid">' + itemHtml(it, 'f|' + pick + '|' + found.key, other, sz ? { ok: true, date: sz.date, items: sz.items } : null, x[2] ? x[1] + ' (' + x[2] + ')' : x[1], false, !!past) + '</div>');
  }
  $('q').addEventListener('input', showSugg);
  $('q').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); var l = search($('q').value); if (l.length) pickItem(l[0][0]); else showSugg(); }
    if (e.key === 'Escape') { $('q').value = ''; showSugg(); }
  });
  $('qgo').addEventListener('click', function () { var l = search($('q').value); if (l.length) pickItem(l[0][0]); else showSugg(); });
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-key]');
    if (b) { pickItem(b.getAttribute('data-key')); return; }
    if (e.target.closest && e.target.closest('#fclose')) { found = null; drawFound(); }
  });
  drawChips();

  // 시장 탭 (12/16: 가락 탭이 왼쪽이고 처음 골라진 탭도 가락. 첫 화면 품목(#item=)·#ojeong 으로 오면 오정)
  var tabs = [$('t-garak'), $('t-ojeong')], chose = /^#(ojeong|garak|item=)/.test(location.hash), autoDone = false;
  // 2차 E2(B2-13)·12/16: 처음 열 때 가락에 오늘 값이 없고 오정에만 있으면 오정 탭을 먼저 (한 번만, 사장님이 고른 탭은 안 바꿈)
  function autoTab() {
    if (autoDone || chose || !data || !data.ok) return;
    autoDone = true;
    var has = function (k) { return data.markets[k].items.some(function (it) { return it.rows.length; }); };
    if (pick === 'garak' && !has('garak') && has('ojeong')) select($('t-ojeong'));
  }
  function select(t, focus) {
    tabs.forEach(function (b) { var on = b === t; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; });
    $('out').setAttribute('aria-labelledby', t.id);
    pick = t.getAttribute('data-m'); draw(); drawFound(); if (mineOn) drawMine(); if (focus) t.focus();
  }
  tabs.forEach(function (t, i) {
    t.addEventListener('click', function () { chose = true; select(t); });
    t.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); select(tabs[(i + 1) % 2], true); }
    });
  });
  // 첫 화면 '품목 찾기'에서 고르고 오면 (live.html#item=키) 그 품목을 바로 찾아 보여 준다
  // 12/16: 첫 화면도 가락이 주인공이라, 고르고 온 품목도 가락 탭으로 연다 (가락 기록이 없으면 drawFound가 오정으로)
  var fromHome = /^#item=(.+)$/.exec(location.hash);
  if (location.hash === '#ojeong') select($('t-ojeong'));
  if (location.hash === '#garak' || fromHome || /size/.test(location.hash)) select($('t-garak'));
  if (fromHome) { try { pickItem(decodeURIComponent(fromHome[1])); if (found) found.auto = true; } catch (e) { /* 잘못된 주소 */ } }
  if (/size/.test(location.hash)) setView('size');
  // 12/15 알림 설정: 맨 위 '내 품목' 칸 (js/my-items.js). 누르면 아래 '찾은 품목'으로 그 품목 자세히 (위 data-key 처리)
  //   값은 3분 안에는 다시 부르지 않는다 (첫 화면과 같은 저장분을 씀)
  function myNames() {
    var c = window.MyItems && window.MyItems.get();
    return c ? c.items.map(function (k) { var x = byKey(k); return x ? x[1] : ''; }).filter(Boolean) : [];
  }
  // 12/16: 내 품목 칸은 고른 탭(가락·오정)을 따라간다
  var mineOn = false, mineFor = null;
  function drawMine(force) {
    if (!window.MyItems || (!force && mineFor === pick)) return;
    mineFor = pick; mineOn = true;
    $('mine-t').textContent = '내 품목 · ' + (pick === 'garak' ? '가락' : '오정');
    window.MyItems.render($('mine'), null, pick);
  }
  window.addEventListener('pageshow', function (e) { if (e.persisted) { drawMine(true); draw(); } });
  drawMine();

  loadSize();   // 처음 화면에서도 줄마다 크기별 값을 붙이려고 바로 가져온다
  load(false);
})();
