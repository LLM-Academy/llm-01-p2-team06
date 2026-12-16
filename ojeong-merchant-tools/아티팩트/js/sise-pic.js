// 시세 표 그림 (12/15): 줄글 대신 표 모양 그림(canvas → PNG). 강사님 피드백 "카톡 시세 글을 표 이미지로".
//   알림 맞추기 화면(js/alert.js)과 '오늘 시세 표 그림'(첫 화면 js/home.js · 시세 화면 js/live-text.js)이 같이 쓴다.
//   그림 안 숫자는 서버가 준 값 그대로 (글과 같은 자료: /api/live?view=text 의 table). 여기서는 모양만 그린다.
//   저장·공유는 상인이 누를 때만. 보낼 방은 카톡 공유 창에서 상인이 고른다.
(function () {
  'use strict';
  var W = 1080, PAD = 56, ROW = 132, ROW2 = 168, LAB = 64, PR = 640;   // PR: 값 오른쪽 끝
  var INK = '#F2EFE6', INK2 = '#CCD0DA', AMBER = '#FFC24A', UP = '#FF6E5E', DOWN = '#6DB3FF';
  var F = 'Pretendard, sans-serif', NUM = 'Paperlogy, Pretendard, sans-serif';
  var WEEK = '일월화수목금토';

  function won(n) { return n == null ? '—' : Math.round(n).toLocaleString('ko-KR'); }
  function label(iso) { if (!iso) return ''; var d = new Date(iso + 'T00:00:00Z'); return (d.getUTCMonth() + 1) + '/' + d.getUTCDate() + '(' + WEEK[d.getUTCDay()] + ')'; }
  function short(iso) { return iso ? Number(iso.slice(5, 7)) + '/' + Number(iso.slice(8, 10)) : ''; }
  function fit(ctx, text, max, size, min, weight) {
    var s = size;
    ctx.font = weight + ' ' + s + 'px ' + F;
    while (ctx.measureText(text).width > max && s > min) { s -= 2; ctx.font = weight + ' ' + s + 'px ' + F; }
    if (ctx.measureText(text).width <= max) return text;
    var t = text; while (t.length > 1 && ctx.measureText(t + '…').width > max) t = t.slice(0, -1);
    return t + '…';
  }
  function wrap(ctx, text, max) {
    var out = [], cur = '';
    String(text).split(' ').forEach(function (w) {
      var t = cur ? cur + ' ' + w : w;
      if (cur && ctx.measureText(t).width > max) { out.push(cur); cur = w; } else cur = t;
    });
    if (cur) out.push(cur);
    return out;
  }
  function rr(ctx, x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  // 오르내림 칸: 첫 화면 · 알림 그림과 같은 규칙 (오르내린 원 = 보이는 오늘 값 − 보이는 전날 값, %는 서버와 같은 짝수 쪽 반올림)
  function roundEven(x) { var f = Math.floor(x), d = x - f; return Math.abs(d - 0.5) < 1e-9 ? (f % 2 === 0 ? f : f + 1) : Math.round(x); }
  function move(r) {
    var d = r.prev != null && r.price != null ? Math.round(r.price) - Math.round(r.prev) : null;
    var pct = r.pct == null ? null : Math.abs(roundEven(r.pct));
    if ((r.kind === 'up' || r.kind === 'down') && d) {
      var up = r.kind === 'up';
      return { cls: up ? 'up' : 'down', big: (up ? '▲ ' : '▼ ') + won(Math.abs(d)) + '원', small: (up ? '올랐어요' : '내렸어요') + (pct != null ? ' · ' + pct + '%' : '') };
    }
    if (r.kind === 'flat' || r.kind === 'up' || r.kind === 'down') return { cls: 'same', big: '━ 비슷', small: '전날과 거의 같아요' };
    if (r.price == null) return { cls: 'none', big: '기록 없음', small: '' };
    if (!r.prev) return { cls: 'none', big: '전날 없음', small: '전날 기록이 없어요' };
    if (r.wild) return { cls: 'none', big: '비교 안 함', small: '차이가 커서 · 규격 확인' };
    return { cls: 'none', big: '비교 안 함', small: '물량이 적어요' };
  }

  // spec = { brand: true, tag, title, sub, sections: [{ head, time, col, items: [{label} | {name, unit, extra, price, m, g, mine}], notes: [] }], foot: [] }
  function layout(ctx, spec) {
    var h = 250, max = W - 2 * PAD;
    ctx.font = '500 30px ' + F;
    var subLines = spec.sub ? wrap(ctx, spec.sub, max) : [];
    h += Math.max(0, subLines.length - 1) * 40;
    spec.sections.forEach(function (s) {
      if (s.head) h += 82;
      h += 52;
      s.items.forEach(function (it) { h += it.label ? LAB : it.extra ? ROW2 : ROW; });
      ctx.font = '500 27px ' + F;
      s._notes = []; (s.notes || []).forEach(function (n) { s._notes = s._notes.concat(wrap(ctx, n, max)); });
      h += s._notes.length ? 18 + s._notes.length * 40 : 0;
      h += 28;
    });
    ctx.font = '500 27px ' + F;
    var foot = []; (spec.foot || []).forEach(function (n) { foot = foot.concat(wrap(ctx, n, max)); });
    h += 30 + foot.length * 40 + 40;
    return { h: Math.ceil(h), subLines: subLines, foot: foot };
  }

  function draw(spec) {
    var probe = document.createElement('canvas').getContext('2d');
    var L = layout(probe, spec), H = L.h;
    var cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    var ctx = cv.getContext('2d');
    var bg = ctx.createLinearGradient(0, 0, 0, H);   // 사이트와 같은 새벽 하늘
    bg.addColorStop(0, '#0A1024'); bg.addColorStop(.55, '#141838'); bg.addColorStop(1, '#221E3C');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
    // 머리: 오늘 오정 · 꼬리표 · 제목 · 부제
    ctx.fillStyle = INK; ctx.font = '700 40px ' + F; ctx.fillText('오늘 ', PAD, 96);
    ctx.fillStyle = AMBER; ctx.fillText('오정', PAD + ctx.measureText('오늘 ').width, 96);
    if (spec.tag) {
      ctx.font = '700 28px ' + F;
      var tw = ctx.measureText(spec.tag).width + 40;
      rr(ctx, W - PAD - tw, 58, tw, 52, 26); ctx.fillStyle = 'rgba(255,194,74,.16)'; ctx.fill();
      ctx.fillStyle = AMBER; ctx.textAlign = 'center'; ctx.fillText(spec.tag, W - PAD - tw / 2, 94); ctx.textAlign = 'left';
    }
    ctx.fillStyle = INK; ctx.fillText(fit(ctx, spec.title, W - 2 * PAD, 54, 40, 700), PAD, 178);
    ctx.fillStyle = INK2; ctx.font = '500 30px ' + F;
    L.subLines.forEach(function (s, i) { ctx.fillText(s, PAD, 226 + i * 40); });
    var y = 262 + Math.max(0, L.subLines.length - 1) * 40;

    spec.sections.forEach(function (s) {
      if (s.head) {   // 시장 이름 띠
        y += 24;
        ctx.fillStyle = AMBER; ctx.font = '800 36px ' + F; ctx.fillText(s.head, PAD, y + 38);
        if (s.time) { ctx.fillStyle = INK2; ctx.font = '600 27px ' + F; ctx.textAlign = 'right'; ctx.fillText(s.time, W - PAD, y + 38); ctx.textAlign = 'left'; }
        y += 58;
      }
      ctx.fillStyle = 'rgba(255,255,255,.07)'; rr(ctx, PAD - 16, y, W - 2 * PAD + 32, 52, 12); ctx.fill();
      ctx.fillStyle = INK2; ctx.font = '700 26px ' + F;
      ctx.fillText('품목 · 규격', PAD, y + 35);
      ctx.textAlign = 'right'; ctx.fillText(s.col || '오늘 평균', PR, y + 35); ctx.fillText('전날보다', W - PAD, y + 35); ctx.textAlign = 'left';
      y += 52;
      var prev = null;
      s.items.forEach(function (r) {
        if (r.label) {   // 묶음 이름 (내 품목 / 그 밖의 품목)
          ctx.fillStyle = r.mine ? AMBER : INK2; ctx.font = '700 28px ' + F; ctx.fillText(r.label, PAD, y + 44);
          y += LAB; prev = null; return;
        }
        var h = r.extra ? ROW2 : ROW, top = y;
        if (prev && r.g !== prev.g) { ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.fillRect(PAD - 16, top, W - 2 * PAD + 32, 2); }
        else if (prev) { ctx.fillStyle = 'rgba(255,255,255,.07)'; ctx.fillRect(PAD, top, W - 2 * PAD, 1); }
        if (r.mine) { ctx.fillStyle = AMBER; ctx.fillRect(PAD - 30, top + 22, 6, h - 44); }
        var base = top + 84;
        // 값: 숫자는 크게, '원'은 작게
        ctx.textAlign = 'right';
        var price = r.price == null ? '—' : won(r.price), ww = 0;
        if (r.price != null) { ctx.font = '500 28px ' + F; ww = ctx.measureText('원').width + 4; ctx.fillStyle = AMBER; ctx.fillText('원', PR, base); }
        ctx.font = '800 54px ' + NUM; ctx.fillStyle = r.price == null ? INK2 : AMBER;
        var pw = ctx.measureText(price).width + ww;
        ctx.fillText(price, PR - ww, base);
        // 이름 · 규격 · 덧붙임
        ctx.textAlign = 'left'; ctx.fillStyle = INK;
        var nmax = PR - pw - 28 - PAD;
        ctx.fillText(fit(ctx, r.name, nmax, 42, 28, 700), PAD, top + 60);
        ctx.fillStyle = INK2; ctx.fillText(fit(ctx, r.unit, nmax, 30, 22, 500), PAD, top + 104);
        if (r.extra) { ctx.fillStyle = '#AEB4C4'; ctx.fillText(fit(ctx, r.extra, W - 2 * PAD, 27, 21, 600), PAD, top + 146); }
        // 오르내림 칸
        var bx = PR + 32, bw = W - PAD - bx, bh = ROW - 36, by = top + 18;
        var col = r.m.cls === 'up' ? UP : r.m.cls === 'down' ? DOWN : INK2;
        ctx.fillStyle = r.m.cls === 'up' ? 'rgba(255,110,94,.16)' : r.m.cls === 'down' ? 'rgba(109,179,255,.16)' : 'rgba(255,255,255,.07)';
        rr(ctx, bx, by, bw, bh, 16); ctx.fill();
        ctx.textAlign = 'right'; ctx.fillStyle = col;
        if (r.m.small) {
          ctx.fillText(fit(ctx, r.m.big, bw - 36, 38, 26, 700), bx + bw - 18, by + 46);
          ctx.fillText(fit(ctx, r.m.small, bw - 36, 28, 20, 700), bx + bw - 18, by + 82);
        } else ctx.fillText(fit(ctx, r.m.big, bw - 36, 34, 24, 700), bx + bw - 18, by + bh / 2 + 12);
        ctx.textAlign = 'left';
        y += h; prev = r;
      });
      if (s._notes.length) {
        y += 18; ctx.fillStyle = INK2; ctx.font = '500 27px ' + F;
        s._notes.forEach(function (n, i) { ctx.fillText(n, PAD, y + 30 + i * 40); });
        y += s._notes.length * 40;
      }
      y += 28;
    });
    // 발
    ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.fillRect(PAD - 16, y, W - 2 * PAD + 32, 2);
    ctx.fillStyle = INK2; ctx.font = '500 27px ' + F;
    L.foot.forEach(function (n, i) { ctx.fillText(n, PAD, y + 52 + i * 40); });
    return cv;
  }

  function fontsReady() {
    if (!document.fonts || !document.fonts.load) return Promise.resolve();
    return Promise.all([document.fonts.load('800 54px Paperlogy'), document.fonts.load('700 40px Pretendard'), document.fonts.load('500 28px Pretendard')])
      .catch(function () { /* 글꼴이 없으면 기본 글꼴로 */ });
  }
  function toBlob(cv) { return new Promise(function (ok) { if (cv.toBlob) cv.toBlob(function (b) { ok(b); }, 'image/png'); else ok(null); }); }
  function save(src, name) {
    var a = document.createElement('a'); a.href = src; a.download = name || '오정시세.png';
    document.body.appendChild(a); a.click(); a.remove();
  }
  // 공유 창(카톡 고르기). 안 되는 기기는 저장으로. 답: 'shared' | 'saved' | 'abort'
  function share(blob, src, name, title) {
    var file = null;
    try { file = new File([blob], name || '오정시세.png', { type: 'image/png' }); } catch (e) { /* 옛 브라우저 */ }
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
      return navigator.share({ files: [file], title: title || '오늘 시세' }).then(function () { return 'shared'; }, function (e) {
        if (e && e.name === 'AbortError') return 'abort';
        save(src, name); return 'saved';
      });
    }
    save(src, name); return Promise.resolve('saved');
  }

  // ---------- '오늘 시세 표 그림': 서버 table(글과 같은 줄·같은 순서) → 그림 spec ----------
  // 내 품목(알림 맞추기에서 고른 것, js/my-items.js)이 있으면 시장마다 그 줄을 맨 위로
  function myNames() {
    var M = window.MyItems, c = M && M.get && M.get();
    if (!c || !c.items.length) return [];
    return c.items.map(function (k) { var x = M.byKey(k); return x ? x[1] : null; }).filter(Boolean);
  }
  function isMine(r, names) {
    for (var i = 0; i < names.length; i++) { var n = names[i]; if (n === r.kw || n === r.variety || (r.name && r.name.split(' ').indexOf(n) >= 0)) return true; }
    return false;
  }
  function rowOf(r, sec) {
    var bits = [r.unit, r.gradeTxt].filter(Boolean);
    if (r.otherPrev) bits.push(short(r.otherPrev) + '과 비교');
    if (r.qtyNote) bits.push(r.qtyNote);
    return { name: r.name, unit: bits.join(' · '), extra: sec.market === 'ojeong' && r.garak ? '같은 규격 ' + r.garak : '', price: r.avg, g: r.kw,
      m: move({ price: r.avg, prev: r.prevAvg, kind: r.kind, pct: r.pct, wild: /차이가 너무 커서/.test(r.change || '') }) };
  }
  function fromTable(t, opts) {
    opts = opts || {};
    var names = myNames(), anyMine = false;
    // 12/16 사용자: 모든 시세는 가락이 먼저 → 그림도 글처럼 가락을 위에, 오정은 아래에
    var secs = t.sections.slice().sort(function (a, b) { return (a.market === 'garak' ? 0 : 1) - (b.market === 'garak' ? 0 : 1); });
    var cut = '';
    var sections = secs.map(function (s) {
      var mine = [], rest = [];
      var rows = s.market === 'garak' ? garakRows(s.rows, names) : s.rows;
      if (rows.length < s.rows.length) cut = rows.some(function (r) { return isMine(r, names); }) && names.length ? 'mine' : 'one';
      rows.forEach(function (r) { (names.length && isMine(r, names) ? mine : rest).push(r); });
      var items = [];
      if (mine.length) {
        anyMine = true;
        items.push({ label: '★ 내 품목', mine: true });
        mine.forEach(function (r) { var x = rowOf(r, s); x.mine = true; items.push(x); });
        if (rest.length) items.push({ label: '그 밖의 품목' });
      }
      rest.forEach(function (r) { items.push(rowOf(r, s)); });
      var notes = [];
      if (!s.rows.length) notes.push('이 시장 기록이 아직 없어요.');
      if (s.wait && s.wait.length) notes.push('아직 기록 없음: ' + s.wait.join(', '));
      if (s.miss && s.miss.length) notes.push('기록 없음: ' + s.miss.join(', '));
      var nm = s.market === 'ojeong' ? '오정시장 (대전)' : '가락시장 (서울)';
      return { head: nm, time: s.time ? s.time + '까지 기록' : '', col: '평균 낙찰가', items: items, notes: notes };
    });
    var foot = ['한 상자 경매값이에요 (판매가 아님) · ▲ 빨강 오름 ▼ 파랑 내림'];
    if (cut) foot.push(cut === 'mine' ? '가락은 내 품목만, 품목마다 물량 많은 1줄 · 전체는 "글로 복사"' : '가락은 품목마다 물량 많은 1줄 · 전체는 "글로 복사"');
    var noGrade = t.sections.some(function (s) { return s.rows.some(function (r) { return !r.gradeTxt; }); });
    if (noGrade && !opts.sample) foot.push('규격 옆에 등급이 없는 줄 = aT에 등급 기록이 없는 줄');
    if (t.garakNote) foot.push('오정 줄 아래 가락 값 = ' + t.garakNote);
    if (t.prevDate) foot.push('전날 = 직전 경매일 ' + label(t.prevDate));
    foot.push('출처: aT 공공 경매 기록 · ojeong-merchant-tools.vercel.app');
    return { tag: opts.tag || (anyMine ? '내 품목 먼저' : ''), title: (opts.past ? '' : '오늘 ') + '경매 시세 ' + label(t.date),
      sub: 'aT 경매 기록 평균 낙찰가 · 경매가는 판매가가 아니에요', sections: sections, foot: foot, anyMine: anyMine };
  }
  // 12/15: 가락 칸이 길어 카톡에서 눌러야 다 보이는 문제 → 품목마다 물량 많은 1줄만, 내 품목이 있으면 내 품목만
  //   (오정 줄 아래에 같은 규격 가락 값이 이미 있어서 가락 칸은 짧게. 줄글에는 전부 남아 있음)
  function garakRows(rows, names) {
    var pool = rows;
    if (names.length) { var m = rows.filter(function (r) { return isMine(r, names); }); if (m.length) pool = m; }
    var best = {};
    pool.forEach(function (r) { var b = best[r.kw]; if (!b || (r.qty || 0) > (b.qty || 0)) best[r.kw] = r; });
    return pool.filter(function (r) { return best[r.kw] === r; });
  }
  function fileName(date) { return '오정시세_' + (date ? date.slice(5).replace('-', '') : '') + '.png'; }

  window.SisePic = { W: W, draw: draw, move: move, fontsReady: fontsReady, toBlob: toBlob, save: save, share: share, fromTable: fromTable, fileName: fileName, label: label };
})();
