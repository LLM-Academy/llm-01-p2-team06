// 15초 세로 '오늘 입고' 안내 영상(도매상 → 거래처)을 휴대폰 브라우저에서 그리고 녹화한다 (서버·ffmpeg 없음).
// 장면·움직임 규칙은 맥 영상 엔진(produce-reels/engine/render.py)을 옮긴 것:
//   hook 0~3.15 / store 2.85~6.15 / info 5.85~10.65 / end 10.35~15 (장면 사이 0.3초 겹쳐 넘김, 전환은 박자 위)
//   사진은 아주 느리게 다가가거나 옆으로(확대 1.1배 안), 튕김·흔들림·박자 줌 없음.
//   글자는 스티커 상자: 상자가 왼쪽부터 열리고 글자가 아래에서 스며 올라옴, 다음 전환 한 박 전에 위로 빠짐.
//   배경음은 그 자리에서 합성 (120BPM, G장조 I–V–vi–IV). 음원 파일·외부 서비스 없음.
//   사진 자리에 짧은 동영상도 됨: 그 장면 동안 동영상이 소리 없이 움직이고, 마지막 장면·멈춘 화면은 시작 지점 한 장면을 씀.
(function () {
  'use strict';
  var W = 1080, H = 1920, XF = 0.3, BEAT = 0.5, DUR = 15.0;
  var X0 = 84, MAXW = 860, BOTTOM = 1440, STEP = 22, ROW_GAP = 16;
  var CREAM = '#F7F3EA', YELLOW = '#F2C230', INK = '#1A1816', WHITE = '#FAF8F2';
  var FAM = '"ReelSans","Pretendard","Apple SD Gothic Neo","Malgun Gothic",sans-serif';
  var ORDER = ['hook', 'store', 'info', 'end'];
  var CIN = { hook: 0, store: 3.0, info: 6.0, end: 10.5 };
  var COUT = { hook: 3.0, store: 6.0, info: 10.5, end: null };
  var DRIFT = { hook: 11, store: 11, info: 9, end: 7 };

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function easeOut(p) { p = clamp(p, 0, 1); return 1 - Math.pow(1 - p, 3); }
  function easeInOut(p) { p = clamp(p, 0, 1); return 0.5 - 0.5 * Math.cos(Math.PI * p); }
  function josa(word, pair) {
    var c = word.charCodeAt(word.length - 1);
    if (!(c >= 0xAC00 && c <= 0xD7A3)) return pair[1];
    return (c - 0xAC00) % 28 ? pair[0] : pair[1];
  }

  // ---------- 글꼴 (Pretendard, SIL OFL, jsDelivr) ----------
  var fontsReady = null;
  function loadFonts() {
    if (fontsReady) return fontsReady;
    // 12/18 최종 심사: 전체 글꼴 2개가 약 1.5MB라 느린 LTE에서 그림 글자가 늦었음 → 같은 글꼴의 흔한 글자판(KS X 1001 한글 2,350자 + 영문·숫자, 2개 약 540KB).
    //   드문 글자(예: 똠)는 그 글자만 휴대폰 기본 글꼴로 그려진다.
    var base = 'https://cdn.jsdelivr.net/npm/pretendard@1.3.9/dist/web/static/woff2-subset/';
    var list = [['Pretendard-ExtraBold.subset.woff2', '800'], ['Pretendard-Bold.subset.woff2', '700']];
    fontsReady = Promise.all(list.map(function (f) {
      if (!window.FontFace) return null;
      var face = new FontFace('ReelSans', 'url(' + base + f[0] + ')', { weight: f[1] });
      return face.load().then(function (x) { document.fonts.add(x); return true; }).catch(function () { return false; });
    })).then(function (r) { return r.every(Boolean); });
    return fontsReady;
  }

  function rr(ctx, x, y, w, h, r) {
    r = Math.min(r, h / 2, w / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.arcTo(x + w, y, x + w, y + r, r);
    ctx.lineTo(x + w, y + h - r); ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
    ctx.lineTo(x + r, y + h); ctx.arcTo(x, y + h, x, y + h - r, r);
    ctx.lineTo(x, y + r); ctx.arcTo(x, y, x + r, y, r); ctx.closePath();
  }

  // ---------- 스티커 상자 한 줄 ({…} 안 글자는 노랑) ----------
  function Sticker(ctx, text, maxSize, fg, bg, opt) {
    opt = opt || {};
    this.chars = []; var on = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (ch === '{' || ch === '}') { on = ch === '{'; continue; }
      this.chars.push({ c: ch, acc: on });
    }
    this.fg = fg; this.bg = bg; this.weight = opt.weight || 800;
    this.track = opt.track == null ? -0.01 : opt.track;
    var size = maxSize, minSize = opt.minSize || 34;
    var maxW = (opt.maxW || MAXW) - 80;
    for (;;) {
      this.measure(ctx, size);
      if (this.tw <= maxW || size <= minSize) break;
      size -= 2;
    }
    this.px = Math.round(size * (opt.px || 0.34)); this.py = Math.round(size * (opt.py || 0.22));
    this.w = this.tw + this.px * 2; this.h = Math.round(size * 1.08) + this.py * 2;
    this.r = opt.r || 7;
  }
  Sticker.prototype.measure = function (ctx, size) {
    this.size = size;
    ctx.font = this.weight + ' ' + size + 'px ' + FAM;
    var x = 0, tr = this.track * size;
    for (var i = 0; i < this.chars.length; i++) {
      var w = ctx.measureText(this.chars[i].c).width;
      this.chars[i].x = x; this.chars[i].w = w; x += w + (i < this.chars.length - 1 ? tr : 0);
    }
    this.tw = Math.ceil(x);
  };
  // a = {t0, dur, stagger, tOut}
  Sticker.prototype.draw = function (ctx, x, y, t, a) {
    var p = easeOut((t - a.t0) / a.dur);
    if (p <= 0) return;
    var alpha = 1, oy = 0;
    if (a.tOut != null && t > a.tOut) {
      var q = easeInOut((t - a.tOut) / 0.3); alpha = 1 - q; oy = -46 * q;
      if (alpha <= 0) return;
    }
    y += oy;
    ctx.save();
    ctx.globalAlpha = alpha;
    var bw = Math.max(this.h * 0.6, this.w * p);
    if (this.bg) {
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.42)'; ctx.shadowBlur = Math.max(10, this.size * 0.45); ctx.shadowOffsetY = Math.max(3, this.size / 12);
      ctx.fillStyle = this.bg; rr(ctx, x, y, bw, this.h, this.r); ctx.fill();
      ctx.restore();
    }
    ctx.save();
    ctx.beginPath(); ctx.rect(x, y, bw, this.h); ctx.clip();
    ctx.font = this.weight + ' ' + this.size + 'px ' + FAM;
    ctx.textBaseline = 'middle';
    if (!this.bg) { ctx.shadowColor = 'rgba(0,0,0,0.7)'; ctx.shadowBlur = Math.max(6, this.size * 0.25); ctx.shadowOffsetY = 2; }
    var cy = y + this.h / 2 + this.size * 0.05;
    for (var i = 0; i < this.chars.length; i++) {
      var c = this.chars[i];
      var pi = easeOut((t - a.t0 - 0.06 - i * (a.stagger || 0.02)) / a.dur);
      if (pi <= 0) continue;
      ctx.globalAlpha = alpha * Math.min(1, pi * 1.6);
      ctx.fillStyle = c.acc ? YELLOW : this.fg;
      ctx.fillText(c.c, x + this.px + c.x, cy + (1 - pi) * this.size * 0.7);
    }
    ctx.restore();
    ctx.restore();
  };

  // ---------- 장면별 글자 ----------
  function stackBottom(rows, bottom) {
    var ys = [], y = bottom || BOTTOM;
    for (var i = rows.length - 1; i >= 0; i--) { y -= rows[i][0].h; ys[i] = y; y -= rows[i][1]; }
    return ys;
  }

  // s = {item, origin, looks, infoLines[], day('오늘'|'어제'|''), auction, comment}
  // store = {name, room, phone, notes}
  function buildTexts(ctx, s, store) {
    var anims = { hook: [], store: [], info: [], end: [] }, events = [];
    function outs(name, k) { return COUT[name] == null ? null : COUT[name] - BEAT + 0.02 * k; }
    function kBox(t) { return new Sticker(ctx, t, 46, CREAM, INK); }
    function bigBox(t, mx, fg, bg) { return new Sticker(ctx, t, mx, fg || INK, bg || WHITE, { px: 0.2, py: 0.15, r: 9, minSize: 60 }); }
    function lineBox(t, bg, size) { return new Sticker(ctx, t, size || 50, INK, bg); }
    function small(t) { return new Sticker(ctx, t, 34, CREAM, null, { weight: 700, px: 0.02, py: 0.1, track: 0.02, minSize: 24 }); }
    function place(name, rows, xs, starts) {
      var ys = stackBottom(rows);
      rows.forEach(function (r, k) {
        var st = starts[k];
        anims[name].push({ el: r[0], x: xs[k], y: ys[k], t0: st[0], dur: st[1], stagger: st[2], tOut: outs(name, k) });
      });
    }
    var item = (s.item || '').trim(), title = item || '새로 들어왔어요';
    var day = s.day || '';
    var origin = (s.origin || '').trim().replace(/^(.{2,})산$/, '$1');   // 12/16 QA: '나주산'→'나주', '논산'·'부산'은 그대로
    var market = '오정농수산물도매시장';
    var shopName = (store.name || '').trim(), room = (store.room || '').trim();

    // 1) hook [{오늘} 경매에서 골라 온] / [품목](흰, 크게) / [나주에서 올라왔어요](노랑)
    var kick, tag;
    if (s.auction) { kick = (day ? '{' + day + '} ' : '') + '경매에서 골라 온'; tag = origin ? origin + '에서 올라왔어요' : s.looks; }
    else if (origin) { kick = '{' + origin + '}에서 ' + (day ? '막 ' : '') + '올라온'; tag = day ? day + ' 들어왔어요' : s.looks; }
    else { kick = day ? '{' + day + '} 막 들어온' : '새로 들어온'; tag = s.looks; }
    if (!item) tag = '';
    var rows = [[kBox(kick), 0], [bigBox(title, 200), ROW_GAP]], xs = [X0, X0 + STEP];
    var starts = [[-1.0, 0.3, 0.02], [-0.9, 0.3, 0.03]];   // 0초 첫 화면에 머리 문구·품목이 이미 떠 있게 (엔진 검수 3차)
    if (tag) { rows.push([lineBox(tag, YELLOW, 46), ROW_GAP]); xs.push(X0); starts.push([1.0, 0.35, 0.025]); events.push([1.0, 'swipe']); }
    place('hook', rows, xs, starts);
    events.push([0.05, 'thud']);

    // 2) store [품목은 여기서] / [가게 이름](흰, 크게) / [오정농수산물도매시장 {00호}](크림)
    var c = CIN.store;
    var sKick = item ? item + josa(item, ['은', '는']) + ' 여기서' : '주문은 여기로';
    var big = shopName || market;
    var placeTxt = [shopName ? market : '', room ? '{' + room + '}' : ''].filter(Boolean).join(' ');
    rows = [[kBox(sKick), 0], [bigBox(big, 180), ROW_GAP]]; xs = [X0, X0 + STEP];
    starts = [[c + 0.05, 0.35, 0.03], [c + 0.2, 0.45, 0.05]];
    if (placeTxt) { rows.push([lineBox(placeTxt, CREAM, 44), ROW_GAP]); xs.push(X0); starts.push([c + 0.55, 0.35, 0.02]); events.push([c + 0.55, 'swipe']); }
    place('store', rows, xs, starts);
    events.push([c + 0.05, 'swipe'], [c + 0.2, 'whoosh']);

    // 3) info [오늘 물건은요] / 사진에서 본 사실·상인 한마디·가게 안내 (노랑·크림 번갈아)
    c = CIN.info;
    var notes = (store.notes || '').split('/').map(function (x) { return x.trim(); }).filter(Boolean);
    var lines = (s.infoLines || []).map(function (x) { return String(x).trim(); }).filter(Boolean);
    var comment = (s.comment || '').trim();
    var kickTxt = '오늘 물건은요';
    if (comment) { kickTxt = '사장님 한마디'; lines.unshift('“' + comment + '”'); }
    var endNotes = notes;
    if (!lines.length) { lines = notes.slice(); endNotes = []; }
    lines = lines.slice(0, 3);
    if (!lines.length) lines = ['주문 문의 환영'];
    rows = [[kBox(kickTxt), 0]]; starts = [[c + 0.05, 0.35, 0.03]];
    lines.forEach(function (l, k) {   // 첫 줄은 흰 상자로 크게, 나머지는 노랑·크림 번갈아 (엔진: 금액이 없을 때)
      rows.push([k === 0 ? bigBox(l, 110) : lineBox(l, k % 2 === 1 ? YELLOW : CREAM, 52), ROW_GAP]);
      starts.push([c + 0.35 + 0.5 * k, 0.35, 0.02]);
      events.push([c + 0.35 + 0.5 * k, 'tick']);
    });
    xs = rows.map(function (_, k) { return X0 + (k % 2 ? STEP : 0); });
    place('info', rows, xs, starts);
    events.push([c + 0.05, 'swipe']);

    // 4) end [주문·문의 전화 주세요] / [전화번호](노랑, 크게) / [가게 이름 호수](크림) / 작은 안내
    c = CIN.end;
    var phone = (store.phone || '').trim();
    rows = [[kBox('주문·문의 전화 주세요'), 0]]; starts = [[c + 0.05, 0.35, 0.03]]; xs = [X0];
    if (phone) { rows.push([bigBox(phone, 120, INK, YELLOW), ROW_GAP]); starts.push([c + 0.25, 0.45, 0.04]); xs.push(X0 + STEP); events.push([c + 0.25, 'sparkle']); }
    var shopLine = [shopName, room].filter(Boolean).join(' ') || market;
    rows.push([lineBox(shopLine, CREAM, 46), ROW_GAP]); starts.push([c + 0.6, 0.35, 0.02]); xs.push(X0);
    if (endNotes.length) { rows.push([small(endNotes.slice(0, 3).join(' · '), 34), 14]); starts.push([c + 0.95, 0.45, 0.01]); xs.push(X0 + 6); }
    place('end', rows, xs, starts);
    return { anims: anims, events: events };
  }

  // ---------- 사진 ----------
  function blurOf(img) {
    var a = document.createElement('canvas'); a.width = 54; a.height = 96;
    var b = document.createElement('canvas'); b.width = 216; b.height = 384;
    var ca = a.getContext('2d'), cb = b.getContext('2d');
    cover(ca, img, 54, 96, { x: 0.5, y: 0.5 }, 1, 0);
    cb.imageSmoothingQuality = 'high'; cb.drawImage(a, 0, 0, 216, 384);
    return b;
  }
  function cover(ctx, img, w, h, f, scale, dx) {
    var iw = img.videoWidth || img.width, ih = img.videoHeight || img.height;
    var s = Math.max(w / iw, h / ih) * scale, dw = iw * s, dh = ih * s;
    var x = w / 2 - f.x * dw + dx, y = h / 2 - f.y * dh;
    x = clamp(x, w - dw, 0); y = clamp(y, h - dh, 0);
    ctx.drawImage(img, x, y, dw, dh);
  }

  // ---------- 그리는 기계 ----------
  // 동영상이 쓰이는 때: 첫 장면·가게·안내 중 처음 나오는 때부터 마지막으로 나오는 때까지 (마지막 장면은 흐린 멈춘 화면)
  function clipSpan(sc, i) {
    var a = null, b = null;
    ['hook', 'store', 'info'].forEach(function (k) {
      if (sc[k] !== i) return;
      var s0 = k === 'hook' ? 0 : CIN[k] - XF / 2, e0 = COUT[k] + XF / 2;
      if (a === null) a = s0; b = e0;
    });
    return a === null ? null : { at: a, need: b - a };
  }
  // photos: [HTMLCanvasElement | {canvas, video, start}], s: 대본, store: 가게
  function Reel(canvas, photos, s, store) {
    this.canvas = canvas; canvas.width = W; canvas.height = H;
    this.ctx = canvas.getContext('2d');
    this.src = photos.map(function (p) { return p && p.canvas ? p : { canvas: p }; });
    photos = this.src.map(function (p) { return p.canvas; });
    this.photos = photos; this.s = s; this.store = store; this.live = false;
    this.blur = photos.map(blurOf);
    var sc = s.scenes || {}, n = photos.length;
    var pick = function (k, d) { var v = sc[k]; return Number.isInteger(v) && v >= 0 && v < n ? v : d; };
    this.pic = { hook: pick('hook', 0), store: pick('store', Math.min(1, n - 1)), info: pick('info', Math.min(2, n - 1)), end: pick('end', 0) };
    this.focus = photos.map(function (_, i) { return (s.focus && s.focus[i]) || { x: 0.5, y: 0.5 }; });
    var built = buildTexts(this.ctx, s, store);
    this.anims = built.anims; this.events = built.events;
    var g = this.ctx.createLinearGradient(0, 820, 0, H);
    g.addColorStop(0, 'rgba(14,12,10,0)'); g.addColorStop(0.45, 'rgba(14,12,10,0.45)'); g.addColorStop(1, 'rgba(14,12,10,0.8)');
    this.grad = g;
    var g2 = this.ctx.createLinearGradient(0, 0, 0, 300);
    g2.addColorStop(0, 'rgba(14,12,10,0.3)'); g2.addColorStop(1, 'rgba(14,12,10,0)');
    this.grad2 = g2;
  }
  Reel.prototype.scene = function (name, t) {
    var ctx = this.ctx, i = this.pic[name], img = this.photos[i], f = this.focus[i], v = this.src[i].video;
    if (v && this.live && this.src[i].running && v.readyState >= 2) img = v;
    var start = CIN[name] - (name === 'hook' ? 0 : XF / 2), end = COUT[name] == null ? DUR : COUT[name] + XF / 2;
    var p = clamp((t - start) / (end - start), 0, 1);
    if (name === 'hook') {
      cover(ctx, img, W, H, f, 1.0 + 0.05 * easeInOut(p), 0);
      var fp = clamp(t / 0.7, 0, 1);   // 초점이 맞아 들어옴
      if (fp < 1) { ctx.globalAlpha = 1 - easeOut(fp); cover(ctx, this.blur[i], W, H, f, 1.0, 0); ctx.globalAlpha = 1; }
    } else if (name === 'store') {
      cover(ctx, img, W, H, f, 1.09, 40 - 80 * easeInOut(p));
    } else if (name === 'info') {
      cover(ctx, img, W, H, f, 1.07 - 0.06 * easeInOut(p), 0);
    } else {
      cover(ctx, this.blur[i], W, H, f, 1.1, 0);
      ctx.fillStyle = 'rgba(14,12,10,0.32)'; ctx.fillRect(0, 0, W, H);
    }
  };
  Reel.prototype.draw = function (t) {
    var ctx = this.ctx, self = this;
    ctx.globalAlpha = 1; ctx.fillStyle = '#0E0C0A'; ctx.fillRect(0, 0, W, H);
    ORDER.forEach(function (name) {
      var a = name === 'hook' ? 1 : clamp((t - (CIN[name] - XF / 2)) / XF, 0, 1);
      var gone = COUT[name] != null && t > COUT[name] + XF / 2;
      if (a <= 0 || gone) return;
      ctx.save(); ctx.globalAlpha = a; self.scene(name, t); ctx.restore();
    });
    ctx.fillStyle = this.grad; ctx.fillRect(0, 820, W, H - 820);
    ctx.fillStyle = this.grad2; ctx.fillRect(0, 0, W, 300);
    ORDER.forEach(function (name) {
      var lift = DRIFT[name] * Math.max(0, t - CIN[name]);
      self.anims[name].forEach(function (an) { an.el.draw(ctx, an.x, an.y - lift, t, an); });
    });
  };

  // ---------- 배경음 (합성) ----------
  function noiseBuf(ac, len) {
    var b = ac.createBuffer(1, Math.floor(ac.sampleRate * len), ac.sampleRate), d = b.getChannelData(0), seed = 7;
    for (var i = 0; i < d.length; i++) { seed = (seed * 16807) % 2147483647; d[i] = seed / 1073741823.5 - 1; }
    return b;
  }
  function music(ac, out, T0, events) {
    var noise = noiseBuf(ac, 2.5);
    var verb = ac.createConvolver(), ir = ac.createBuffer(2, ac.sampleRate * 1.4, ac.sampleRate);
    for (var ch = 0; ch < 2; ch++) {
      var d = ir.getChannelData(ch), seed = 11 + ch;
      for (var i = 0; i < d.length; i++) { seed = (seed * 16807) % 2147483647; d[i] = (seed / 1073741823.5 - 1) * Math.pow(1 - i / d.length, 3.2); }
    }
    verb.buffer = ir;
    var wet = ac.createGain(); wet.gain.value = 0.22; verb.connect(wet); wet.connect(out);
    function env(g, t, a, peak, dec) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); }
    function tone(type, f, t, a, peak, dec, send) {
      var o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f, t);
      env(g, t, a, peak, dec); o.connect(g); g.connect(out); if (send) g.connect(verb);
      o.start(t); o.stop(t + a + dec + 0.05); return o;
    }
    function nz(t, dur, peak, type, freq, q, send) {
      var s = ac.createBufferSource(); s.buffer = noise;
      var f = ac.createBiquadFilter(); f.type = type; f.frequency.value = freq; if (q) f.Q.value = q;
      var g = ac.createGain(); env(g, t, 0.003, peak, dur);
      s.connect(f); f.connect(g); g.connect(out); if (send) g.connect(verb);
      s.start(t, Math.random() * 1.5, dur + 0.1); return f;
    }
    var mtof = function (m) { return 440 * Math.pow(2, (m - 69) / 12); };
    var chords = [[55, 59, 62], [50, 54, 57], [52, 55, 59], [48, 52, 55]];   // G D Em C
    var mel = [79, 74, 76, 79, 81, 79, 76, 74];                              // 마림바 줄
    var cuts = [CIN.store, CIN.info, CIN.end];
    var nearCut = function (b) { return cuts.some(function (c) { return b >= c - BEAT - 1e-6 && b < c - 1e-6; }); };
    for (var b = 0; b < DUR - 0.01; b += BEAT) {
      var t = T0 + b, bi = Math.round(b / BEAT), chord = chords[Math.floor(bi / 4) % 4];
      var last = b >= 14.0;
      if (bi % 4 === 0 && !last) {   // 깔림 화음 + 베이스
        chord.forEach(function (m) { tone('triangle', mtof(m), t, 0.25, 0.035, 1.9, true); });
        tone('sine', mtof(chord[0] - 24), t, 0.01, 0.22, 0.9);
      }
      if (bi % 4 === 2 && !last) tone('sine', mtof(chord[0] - 24), t, 0.01, 0.16, 0.6);
      if (!last && !nearCut(b)) {
        var k = ac.createOscillator(), kg = ac.createGain();   // 킥
        k.frequency.setValueAtTime(130, t); k.frequency.exponentialRampToValueAtTime(45, t + 0.12);
        env(kg, t, 0.002, 0.55, 0.26); k.connect(kg); kg.connect(out); k.start(t); k.stop(t + 0.32);
        nz(t + BEAT / 2, 0.05, 0.07, 'highpass', 7000);       // 셰이커
        if (b >= CIN.store && bi % 2 === 1) nz(t, 0.14, 0.13, 'bandpass', 1600, 0.8, true);   // 손뼉
      }
      if (!last && b >= 0.5 && bi % 2 === 0) {   // 마림바 (8분음 두 개)
        tone('sine', mtof(mel[bi % 8]), t, 0.004, 0.1, 0.45, true);
        tone('sine', mtof(mel[bi % 8]) * 4, t, 0.002, 0.012, 0.12);
        if (b >= CIN.store) tone('sine', mtof(mel[(bi + 3) % 8]), t + BEAT / 2, 0.004, 0.07, 0.4, true);
      }
    }
    cuts.forEach(function (c) {   // 전환: 바람이 차오르다 심벌 + 낮은 울림
      var s = ac.createBufferSource(); s.buffer = noise; var bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.1;
      bp.frequency.setValueAtTime(500, T0 + c - BEAT); bp.frequency.exponentialRampToValueAtTime(5000, T0 + c);
      var g = ac.createGain(); g.gain.setValueAtTime(0.0001, T0 + c - BEAT); g.gain.exponentialRampToValueAtTime(0.09, T0 + c - 0.02); g.gain.linearRampToValueAtTime(0.0001, T0 + c + 0.02);
      s.connect(bp); bp.connect(g); g.connect(out); s.start(T0 + c - BEAT, 0.3, BEAT + 0.1);
      nz(T0 + c, 1.3, 0.07, 'highpass', 5200, 0, true);
      tone('sine', 58, T0 + c, 0.005, 0.28, 0.7);
    });
    var fin = T0 + 14.0;   // 끝: 화음 한 번 치고 멈춤
    [55, 59, 62, 67].forEach(function (m) { tone('triangle', mtof(m), fin, 0.01, 0.05, 1.0, true); tone('sine', mtof(m + 12), fin, 0.004, 0.05, 0.8, true); });
    tone('sine', mtof(43), fin, 0.01, 0.25, 0.9);
    events.forEach(function (e) {   // 효과음 (음악보다 작게)
      var t = T0 + e[0];
      if (t < T0) return;
      if (e[1] === 'thud') tone('sine', 70, t, 0.003, 0.3, 0.35);
      else if (e[1] === 'whoosh') { var f2 = nz(t, 0.35, 0.05, 'bandpass', 900, 1); f2.frequency.exponentialRampToValueAtTime(3500, t + 0.3); }
      else if (e[1] === 'swipe') nz(t, 0.09, 0.035, 'highpass', 3000);
      else if (e[1] === 'tick') tone('sine', 1760, t, 0.002, 0.03, 0.08);
      else if (e[1] === 'sparkle') [2637, 3136, 3951].forEach(function (f, j) { tone('sine', f, t + j * 0.06, 0.002, 0.025, 0.25, true); });
    });
  }

  // ---------- 틀기·녹화 ----------
  function pickMime() {
    if (!window.MediaRecorder) return '';
    var list = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4',
      'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
    for (var i = 0; i < list.length; i++) if (MediaRecorder.isTypeSupported(list[i])) return list[i];
    return '';
  }
  // opts: {record:bool, onTime(t)}; 반환 Promise<{blob, mime}|null>
  Reel.prototype.play = function (opts) {
    opts = opts || {};
    var self = this, AC = window.AudioContext || window.webkitAudioContext;
    var ac = new AC(), master = ac.createGain(), comp = ac.createDynamicsCompressor();
    master.gain.value = 0.9; master.connect(comp);
    comp.threshold.value = -14; comp.ratio.value = 3;
    comp.connect(ac.destination);
    var rec = null, chunks = [], mime = '';
    if (opts.record) {
      mime = pickMime();
      if (!mime || !this.canvas.captureStream) { ac.close(); return Promise.reject(new Error('이 브라우저는 영상 녹화를 못 해요')); }
      var dest = ac.createMediaStreamDestination(); comp.connect(dest);
      var stream = this.canvas.captureStream(30);
      dest.stream.getAudioTracks().forEach(function (tr) { stream.addTrack(tr); });
      rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8000000, audioBitsPerSecond: 160000 });
      rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
    }
    this.stopped = false;
    var clips = [];
    this.src.forEach(function (p, i) {
      if (!p.video) return;
      var sp = clipSpan(self.pic, i);
      p.running = false;
      if (sp) clips.push({ p: p, at: sp.at });
    });
    function endClips() { clips.forEach(function (c) { c.p.running = false; try { c.p.video.pause(); } catch (e) { /* 무시 */ } }); self.live = false; }
    return Promise.all(clips.map(function (c) { c.p.video.pause(); return seekTo(c.p.video, c.p.start || 0); })).then(function () {
      return ac.resume();
    }).then(function () {
      var T0 = ac.currentTime + 0.15;
      self.live = true;
      music(ac, master, T0, self.events);
      self.draw(0);
      if (rec) rec.start(250);
      return new Promise(function (done) {
        function frame() {
          var t = ac.currentTime - T0;
          clips.forEach(function (c) {   // 장면이 시작될 때 동영상을 틀어 줌 (소리 없음)
            if (c.p.running || t < c.at - 0.04) return;
            c.p.running = true;
            var late = t - c.at;
            if (late > 0.15) c.p.video.currentTime = (c.p.start || 0) + late;
            var pr = c.p.video.play(); if (pr && pr.catch) pr.catch(function () {});
          });
          if (self.stopped || t >= DUR + 0.1) {
            self.draw(Math.min(t, DUR));
            endClips();
            if (rec && rec.state !== 'inactive') {
              rec.onstop = function () { ac.close(); done(self.stopped ? null : { blob: new Blob(chunks, { type: mime.split(';')[0] }), mime: mime }); };
              setTimeout(function () { rec.stop(); }, 120);
            } else { ac.close(); done(null); }
            return;
          }
          self.draw(Math.max(0, t));
          if (opts.onTime) opts.onTime(Math.max(0, t));
          requestAnimationFrame(frame);
        }
        requestAnimationFrame(frame);
      });
    });
  };
  Reel.prototype.stop = function () { this.stopped = true; };

  // 동영상을 정해진 시점으로 옮기고 그 화면이 준비될 때까지 기다림 (오래 걸리면 그냥 넘어감)
  function seekTo(v, t) {
    return new Promise(function (ok) {
      var done = false, fin = function () { if (done) return; done = true; v.removeEventListener('seeked', fin); clearTimeout(tm); ok(); };
      var tm = setTimeout(fin, 2500);
      v.addEventListener('seeked', fin);
      try { v.currentTime = Math.max(0, t); } catch (e) { fin(); }
    }).then(function () {
      if (v.readyState >= 2) return;
      // 일부 아이폰은 한 번 틀어야 화면을 읽어 옴
      var pr = v.play(); return (pr && pr.then ? pr : Promise.resolve()).then(function () { v.pause(); return seekTo2(v, t); }, function () {});
    });
  }
  function seekTo2(v, t) { return new Promise(function (ok) { var h = function () { v.removeEventListener('seeked', h); ok(); }; v.addEventListener('seeked', h); v.currentTime = t; setTimeout(h, 1500); }); }

  window.ReelRender = { Reel: Reel, loadFonts: loadFonts, pickMime: pickMime, DUR: DUR, W: W, H: H, clipSpan: clipSpan, seekTo: seekTo };
})();
