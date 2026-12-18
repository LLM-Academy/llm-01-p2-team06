// 오늘 입고 영상 화면 (도매상 → 거래처): 사진 고르기 → (AI 글 /api/reel 또는 직접 쓰기) → 글 확인 → 이 휴대폰에서 그리고 녹화
// → 거래처 그룹 고르기 → 공유 한 번으로 카톡에 영상 파일 + 글. 그룹은 이 휴대폰(localStorage)에만, 파일로 내보내기·불러오기.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var MAX = 4, KEEP = 'ojeong-reel-store';
  var BANNED = /(맛있|달콤|달달|새콤|당도|아삭|꿀맛|효능|건강|면역|다이어트|최고|최저|제일|1등|무농약|유기농|친환경|100\s*%|보장|할인|세일|싸게|저렴|\d[\d,]*\s*원)/;
  var photos = [];          // {canvas, url, thumb, focus, video?, start, dur} — 이 순서가 곧 영상 장면 순서
  var ai = null;            // AI가 준 대본 (장면 사진 순서·초점·설명 글)
  var reel = null, busy = false, code = '';
  var made = null;           // 다 만든 영상 {file, url, name, mp4}
  var aiFacts = '';         // AI 글을 받았을 때의 품목·산지·가게 정보. 사장님이 고치면 AI 카톡 글 대신 고친 값으로 글을 다시 씀

  function say(id, txt, bad) { var m = $(id); m.textContent = txt || ''; m.className = 'msg' + (bad ? ' bad' : ''); }

  // ---------- 가게 정보 기억 ----------
  var SF = ['sName', 'sRoom', 'sPhone', 'sNotes'];
  try {
    var kept = JSON.parse(localStorage.getItem(KEEP) || 'null');
    if (kept) SF.forEach(function (k) { if (kept[k]) $(k).value = kept[k]; });
    // 12/14: 접어 둔 호수·가게 안내에 기억한 값이 있으면 펼쳐서 보여 줌
    if (kept && (kept.sRoom || kept.sNotes) && $('storeMore')) $('storeMore').open = true;
  } catch (e) { /* 저장소를 못 쓰는 브라우저 */ }

  // 12/17 전화번호에 '-'를 저절로 (010-1234-5678, 02-123-4567, 042-123-4567, 0507-1234-5678, 1588-1234).
  //   숫자·띄어쓰기·'-'·'.'·괄호만 있을 때만 고친다 (글자가 섞이면 사장님이 쓴 그대로).
  function dashPhone(v) {
    if (/[^\d\s.\-()]/.test(v)) return v;
    var d = v.replace(/\D/g, ''), g;
    if (/^02/.test(d)) { d = d.slice(0, 10); g = d.length < 10 ? [2, 3, 4] : [2, 4, 4]; }
    else if (/^050/.test(d)) { d = d.slice(0, 12); g = [4, 4, 4]; }
    else if (/^01/.test(d)) { d = d.slice(0, 11); g = (d.length === 10 && !/^010/.test(d)) ? [3, 3, 4] : [3, 4, 4]; }
    else if (/^0/.test(d)) { d = d.slice(0, 11); g = d.length < 11 ? [3, 3, 4] : [3, 4, 4]; }
    else if (/^1[5-9]/.test(d)) { d = d.slice(0, 8); g = [4, 4]; }
    else { d = d.slice(0, 8); g = d.length < 8 ? [3, 4] : [4, 4]; }
    var out = [], i = 0;
    for (var k = 0; k < g.length && i < d.length; k++) { out.push(d.slice(i, i + g[k])); i += g[k]; }
    return out.join('-');
  }
  (function () {
    var p = $('sPhone'); if (!p) return;
    if (p.value) p.value = dashPhone(p.value);
    // 글자 끝에서 칠 때만 바로 고침 (중간을 고치는 중이면 칸을 떠날 때)
    p.addEventListener('input', function () {
      if (p.selectionStart !== p.value.length) return;
      var v = dashPhone(p.value); if (v !== p.value) p.value = v;
    });
    p.addEventListener('blur', function () { var v = dashPhone(p.value); if (v !== p.value) { p.value = v; p.dispatchEvent(new Event('input')); } });
  })();

  function keepStore() {
    try {
      if ($('remember').checked) { var o = {}; SF.forEach(function (k) { o[k] = $(k).value.trim(); }); localStorage.setItem(KEEP, JSON.stringify(o)); }
      else localStorage.removeItem(KEEP);
    } catch (e) { /* 무시 */ }
  }
  function store() {
    return { name: $('sName').value.trim(), room: $('sRoom').value.trim(), phone: $('sPhone').value.trim(),
      notes: $('sNotes').value.trim(), auction: $('auction').checked };
  }

  // ---------- 사진 ----------
  function loadImg(file) {
    return new Promise(function (ok, no) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () { ok({ img: img, url: url }); };
      img.onerror = function () { URL.revokeObjectURL(url); no(new Error('사진을 열지 못했어요')); };
      img.src = url;
    });
  }
  function scaled(img, long) {
    var s = Math.min(1, long / Math.max(img.naturalWidth, img.naturalHeight));
    var c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
    var x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, c.width, c.height);
    return c;
  }
  // ---------- 동영상 ----------
  var holder = document.createElement('div');   // 아이폰은 화면에 붙어 있는 동영상만 잘 그려서, 안 보이게 붙여 둠
  holder.setAttribute('aria-hidden', 'true');
  holder.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;overflow:hidden;opacity:0.01;pointer-events:none';
  document.body.appendChild(holder);
  function isVideo(f) { return /^video\//.test(f.type) || /\.(mp4|mov|m4v|webm)$/i.test(f.name || ''); }
  function loadVideo(file) {
    return new Promise(function (ok, no) {
      var url = URL.createObjectURL(file), v = document.createElement('video');
      v.muted = true; v.defaultMuted = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.setAttribute('muted', '');
      v.preload = 'auto'; v.crossOrigin = 'anonymous';
      var tm = setTimeout(function () { bad(); }, 15000);
      function bad() { clearTimeout(tm); URL.revokeObjectURL(url); v.remove(); no(new Error('이 동영상은 이 브라우저에서 열 수 없어요. 휴대폰 기본 카메라로 찍은 mp4·mov를 넣어 주세요.')); }
      v.onerror = bad;
      v.onloadedmetadata = function () {
        clearTimeout(tm);
        if (!v.videoWidth || !isFinite(v.duration)) return bad();
        var it = { video: v, url: url, start: 0, dur: v.duration, focus: null };
        poster(it).then(function () { ok(it); }, bad);
      };
      holder.appendChild(v);
      v.src = url;
    });
  }
  // 시작 지점 한 화면을 사진처럼 떠 둠: 미리 보기·AI·마지막 장면·작은 그림에 씀
  function poster(it) {
    return window.ReelRender.seekTo(it.video, it.start + 0.02).then(function () {
      var v = it.video, k = Math.min(1, 1440 / Math.max(v.videoWidth, v.videoHeight));
      var c = it.canvas && it.canvas.width === Math.round(v.videoWidth * k) ? it.canvas : document.createElement('canvas');
      c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k);
      var x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(v, 0, 0, c.width, c.height);
      it.canvas = c;
      var t = document.createElement('canvas'), tk = 240 / c.width; t.width = 240; t.height = Math.round(c.height * tk);
      t.getContext('2d').drawImage(c, 0, 0, t.width, t.height);
      it.thumb = t.toDataURL('image/jpeg', 0.75);
    });
  }
  function srcOf(p) { return p.video ? { canvas: p.canvas, video: p.video, start: p.start } : p.canvas; }
  function sec(x) { return (Math.round(x * 10) / 10).toFixed(1) + '초'; }
  // ---------- 동영상 편집 칸: 쓸 부분(장면 길이만큼)을 띠 위에서 끌어 고르고, 그 부분만 미리 보기 ----------
  var clipSeq = 0;
  function makeStrip(p) {   // 동영상 전체를 8칸 장면 띠로 (따로 연 동영상으로 떠서 본 동영상은 건드리지 않음)
    if (p.stripJob) return p.stripJob;
    var v = document.createElement('video'), c = document.createElement('canvas'), N = 8;
    v.muted = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.preload = 'auto';
    holder.appendChild(v); c.width = 480; c.height = 96;
    var x = c.getContext('2d'), cw = c.width / N;
    p.stripJob = new Promise(function (ok) { v.onloadedmetadata = ok; v.onerror = ok; v.src = p.url; setTimeout(ok, 8000); }).then(function () {
      var k = 0;
      function next() {
        if (k >= N || !v.videoWidth) return Promise.resolve();
        var t = Math.min(p.dur - 0.05, (k + 0.5) / N * p.dur);
        return window.ReelRender.seekTo(v, t).then(function () {
          var iw = v.videoWidth, ih = v.videoHeight, sc = Math.max(cw / iw, c.height / ih);
          x.save(); x.beginPath(); x.rect(k * cw, 0, cw, c.height); x.clip();
          x.drawImage(v, k * cw + (cw - iw * sc) / 2, (c.height - ih * sc) / 2, iw * sc, ih * sc); x.restore();
          k++; return next();
        });
      }
      return next();
    }).then(function () { v.removeAttribute('src'); v.load(); v.remove(); p.strip = c; return c; });
    return p.stripJob;
  }
  function drawClips() {
    var box = $('clips'), n = photos.length, sc = scenesOf(n);
    Array.prototype.forEach.call(box.querySelectorAll('video'), function (v) { v.pause(); v.removeAttribute('src'); v.load(); });
    box.innerHTML = '';
    photos.forEach(function (p, i) {
      if (!p.video) return;
      if (!p.cid) p.cid = 'c' + (++clipSeq);
      var sp = window.ReelRender.clipSpan(sc, i), need = sp ? sp.need : 0;
      var max = Math.max(0, Math.floor((p.dur - need) * 10) / 10);
      if (p.start > max) p.start = max;
      var row = document.createElement('div'); row.className = 'clip';
      var head = '<p class="ch"><b>' + (i + 1) + '번 동영상</b> · 길이 ' + sec(p.dur) + ' 중 ' + (sp ? sec(need) + ' 써요' : '흐린 배경으로만 써요') + '</p>';
      if (!sp) { row.innerHTML = head; box.appendChild(row); return; }
      row.innerHTML = head +
        '<div class="trim"><video class="pv" muted playsinline preload="auto"></video>' +
        '<div class="strip"><canvas width="480" height="96" aria-hidden="true"></canvas>' +
        '<div class="win" role="slider" tabindex="0" aria-label="' + (i + 1) + '번 동영상에서 쓸 부분 시작" aria-valuemin="0" aria-valuemax="' + max + '"></div></div>' +
        '<p class="when"></p>' +
        '<div class="tctl"><button type="button" data-s="-0.5" aria-label="0.5초 앞으로">◀ 0.5초</button><button type="button" class="pl">▶ 이 부분 보기</button><button type="button" data-s="0.5" aria-label="0.5초 뒤로">0.5초 ▶</button></div></div>' +
        (p.dur < need ? '<p class="warn">동영상이 짧아서 마지막 ' + sec(need - p.dur) + '은 멈춘 화면으로 나와요.</p>' : '<p class="tip2">띠 위의 밝은 칸을 끌거나, 띠를 눌러 쓸 부분을 고르세요.</p>');
      box.appendChild(row);
      var pv = row.querySelector('.pv'), strip = row.querySelector('.strip'), win = row.querySelector('.win'), cv = strip.querySelector('canvas');
      var plBtn = row.querySelector('.pl'), when = row.querySelector('.when');
      pv.muted = true; pv.playsInline = true; pv.src = p.url;
      var wfrac = p.dur > 0 ? Math.min(1, need / p.dur) : 1;
      win.style.width = (wfrac * 100) + '%';
      function paintStrip(c) { if (c) cv.getContext('2d').drawImage(c, 0, 0); }
      if (p.strip) paintStrip(p.strip); else makeStrip(p).then(function (c) { if (cv.isConnected) paintStrip(c); });
      var tm = null, playing = false, raf = 0;
      function show() {
        win.style.left = (p.dur > 0 ? p.start / p.dur * 100 : 0) + '%';
        win.setAttribute('aria-valuenow', p.start); win.setAttribute('aria-valuetext', sec(p.start) + '부터 ' + sec(Math.min(p.dur, p.start + need)) + '까지');
        when.textContent = sec(p.start) + ' ~ ' + sec(Math.min(p.dur, p.start + need)) + ' 를 써요';
      }
      function stopPv() { playing = false; cancelAnimationFrame(raf); pv.pause(); plBtn.textContent = '▶ 이 부분 보기'; }
      function setStart(v) {
        v = Math.round(Math.max(0, Math.min(max, v)) * 10) / 10;
        if (v === p.start && pv.readyState) return;
        p.start = v; show(); stopPv();
        try { pv.currentTime = p.start + 0.02; } catch (e) { /* 아직 못 엶 */ }
        clearTimeout(tm);
        tm = setTimeout(function () { poster(p).then(function () { var im = $('thumbs').children[i]; if (im) im.querySelector('img').src = p.thumb; refresh(); }); }, 250);
      }
      pv.addEventListener('loadedmetadata', function () { try { pv.currentTime = p.start + 0.02; } catch (e) { /* 무시 */ } });
      show();
      // 끌어서 고르기 (손가락·마우스 같이): 밝은 칸을 잡으면 잡은 자리 그대로, 띠 다른 곳을 누르면 그 자리가 가운데로
      var grab = null;
      strip.addEventListener('pointerdown', function (e) {
        if (max <= 0) return;
        var r = strip.getBoundingClientRect(), wr = win.getBoundingClientRect();
        grab = e.target === win ? e.clientX - wr.left : wr.width / 2;
        strip.setPointerCapture(e.pointerId); strip.classList.add('on');
        setStart((e.clientX - grab - r.left) / r.width * p.dur);
        e.preventDefault();
      });
      strip.addEventListener('pointermove', function (e) {
        if (grab === null) return;
        var r = strip.getBoundingClientRect();
        setStart((e.clientX - grab - r.left) / r.width * p.dur);
      });
      function release() { grab = null; strip.classList.remove('on'); }
      strip.addEventListener('pointerup', release); strip.addEventListener('pointercancel', release);
      win.addEventListener('keydown', function (e) {
        var d = { ArrowLeft: -0.1, ArrowDown: -0.1, ArrowRight: 0.1, ArrowUp: 0.1, PageDown: -1, PageUp: 1 }[e.key];
        if (e.key === 'Home') d = -p.start; if (e.key === 'End') d = max - p.start;
        if (d == null) return; e.preventDefault(); setStart(p.start + d);
      });
      Array.prototype.forEach.call(row.querySelectorAll('[data-s]'), function (b) {
        b.disabled = max <= 0;
        b.addEventListener('click', function () { setStart(p.start + Number(b.getAttribute('data-s'))); });
      });
      // 고른 부분만 되풀이해서 보여 줌
      plBtn.addEventListener('click', function () {
        if (playing) return stopPv();
        playing = true; plBtn.textContent = '■ 멈추기';
        pv.currentTime = p.start;
        var pr = pv.play(); if (pr && pr.catch) pr.catch(stopPv);
        (function loop() {
          if (!playing) return;
          if (pv.currentTime >= Math.min(p.dur, p.start + need) - 0.03 || pv.ended) { pv.currentTime = p.start; if (pv.paused) pv.play().catch(stopPv); }
          raf = requestAnimationFrame(loop);
        })();
      });
    });
  }
  function dropItem(p) { URL.revokeObjectURL(p.url); if (p.video) { p.video.pause(); p.video.removeAttribute('src'); p.video.load(); p.video.remove(); } }

  // 사진 순서 → 장면: 1 첫 장면, 2 가게, 3 안내, 4 마지막 (3장 이하면 첫 사진으로 끝남)
  var ROLE = ['첫 장면', '가게 소개', '안내', '마지막'];
  function scenesOf(n) { return { hook: 0, store: Math.min(1, n - 1), info: Math.min(2, n - 1), end: n >= 4 ? 3 : 0 }; }
  function roleOf(i, n) {
    var sc = scenesOf(n), r = [];
    if (sc.hook === i) r.push(ROLE[0]);
    if (sc.store === i && i !== 0) r.push(ROLE[1]);
    if (sc.info === i && i !== 0) r.push(ROLE[2]);
    if (sc.end === i) r.push(ROLE[3]);
    return r.join('·');
  }
  function move(from, to) {
    if (from === to || to < 0 || to >= photos.length) return;
    var p = photos.splice(from, 1)[0]; photos.splice(to, 0, p);
    drawThumbs(); refresh();
  }
  var dragFrom = -1;
  function drawThumbs() {
    var box = $('thumbs'), n = photos.length; box.innerHTML = '';
    photos.forEach(function (p, i) {
      var d = document.createElement('div'); d.className = 'thumb'; d.draggable = n > 1;
      d.innerHTML = '<span class="ph"><img alt="' + (p.video ? '동영상 ' : '사진 ') + (i + 1) + '" draggable="false"><b>' + (i + 1) + '</b>' + (p.video ? '<i class="vid">▶ 동영상</i>' : '') + '<button class="x" type="button" aria-label="' + (i + 1) + '번 빼기">✕</button></span>' +
        '<span class="role"></span>' +
        (n > 1 ? '<span class="mv"><button type="button" data-d="-1" aria-label="사진 ' + (i + 1) + ' 앞으로">◀</button><button type="button" data-d="1" aria-label="사진 ' + (i + 1) + ' 뒤로">▶</button></span>' : '');
      d.querySelector('img').src = p.thumb || p.url;
      d.querySelector('.role').textContent = roleOf(i, n);
      d.querySelector('.x').addEventListener('click', function () { dropItem(p); photos.splice(i, 1); ai = null; drawThumbs(); refresh(); });
      Array.prototype.forEach.call(d.querySelectorAll('.mv button'), function (b) {
        var to = i + Number(b.getAttribute('data-d'));
        b.disabled = to < 0 || to >= n;
        b.addEventListener('click', function () { move(i, to); var nb = $('thumbs').children[to]; if (nb) { var f = nb.querySelector('[data-d="' + b.getAttribute('data-d') + '"]'); (f && !f.disabled ? f : nb.querySelector('.x')).focus(); } });
      });
      // 컴퓨터에서는 사진끼리 끌어서 순서 바꾸기
      d.addEventListener('dragstart', function (e) { dragFrom = i; d.classList.add('drag'); e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', String(i)); } catch (x) { /* 무시 */ } });
      d.addEventListener('dragend', function () { dragFrom = -1; d.classList.remove('drag'); });
      d.addEventListener('dragover', function (e) { if (dragFrom < 0) return; e.preventDefault(); d.classList.add('over'); });
      d.addEventListener('dragleave', function () { d.classList.remove('over'); });
      d.addEventListener('drop', function (e) { if (dragFrom < 0) return; e.preventDefault(); e.stopPropagation(); var f = dragFrom; dragFrom = -1; move(f, i); });
      box.appendChild(d);
    });
    drawClips();
    $('orderHint').textContent = n > 1 ? '이 순서대로 영상에 나와요. ' + (matchMedia('(hover:hover)').matches ? '◀ ▶ 를 누르거나 사진을 끌어서' : '◀ ▶ 를 눌러') + ' 순서를 바꿀 수 있어요.' : '';
  }
  function isImg(f) { return /^image\//.test(f.type) || /\.(jpe?g|png|webp|gif|heic|heif|avif)$/i.test(f.name || ''); }
  function addFiles(list) {
    var all = Array.prototype.slice.call(list || []), imgs = all.filter(function (f) { return isImg(f) || isVideo(f); });
    if (!imgs.length) return say('msg0', all.length ? '사진·동영상 파일만 넣을 수 있어요.' : '');
    var room = MAX - photos.length;
    if (room <= 0) return say('msg0', '사진·동영상은 합쳐서 ' + MAX + '개까지예요. 하나를 빼고 넣어 주세요.', true);
    var files = imgs.slice(0, room);
    var note = imgs.length > files.length ? '합쳐서 ' + MAX + '개까지예요. 앞의 ' + files.length + '개만 넣었어요.' : (imgs.length < all.length ? '사진·동영상이 아닌 파일은 뺐어요.' : '');
    if (files.some(isVideo)) say('msg0', '동영상을 읽는 중이에요…');
    var bad = [];
    Promise.all(files.map(function (f) {
      var job = isVideo(f) ? loadVideo(f) : loadImg(f).then(function (r) { return { canvas: scaled(r.img, 1440), url: r.url, focus: null }; });
      return job.catch(function (err) { bad.push(err.message); return null; });
    })).then(function (got) {
      got = got.filter(Boolean);
      if (got.length) { photos = photos.concat(got); ai = null; drawThumbs(); refresh(); }
      say('msg0', bad.length ? bad[0] : note, !!bad.length);
    });
  }
  $('files').addEventListener('change', function (e) { addFiles(e.target.files); e.target.value = ''; });
  // 사진 파일 끌어다 놓기: 사진 칸에 놓으면 넣고, 다른 곳에 떨어뜨려도 브라우저가 사진을 열어 버리지 않게
  function hasFiles(e) { var t = e.dataTransfer && e.dataTransfer.types; return !!t && Array.prototype.indexOf.call(t, 'Files') >= 0; }
  var drop = $('drop'), card = drop.closest('section'), depth = 0;
  window.addEventListener('dragover', function (e) { if (hasFiles(e)) e.preventDefault(); });
  window.addEventListener('drop', function (e) { if (hasFiles(e)) e.preventDefault(); });
  card.addEventListener('dragenter', function (e) { if (!hasFiles(e)) return; depth++; drop.classList.add('drop'); });
  card.addEventListener('dragleave', function (e) { if (!hasFiles(e)) return; if (--depth <= 0) { depth = 0; drop.classList.remove('drop'); } });
  card.addEventListener('dragover', function (e) { if (!hasFiles(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
  card.addEventListener('drop', function (e) { if (!hasFiles(e)) return; e.preventDefault(); depth = 0; drop.classList.remove('drop'); addFiles(e.dataTransfer.files); });

  // ---------- AI 문구 ----------
  function jpeg(c, long) {
    var k = Math.min(1, long / Math.max(c.width, c.height)), s = document.createElement('canvas');
    s.width = Math.round(c.width * k); s.height = Math.round(c.height * k);
    var x = s.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, s.width, s.height);
    return s.toDataURL('image/jpeg', 0.82).split(',')[1];
  }
  function fill(sc) {
    $('item').value = sc.item || ''; $('origin').value = sc.origin || ''; $('looks').value = sc.looks || '';
    $('info1').value = (sc.infoLines || [])[0] || ''; $('info2').value = (sc.infoLines || [])[1] || '';
    var ck = $('checks'); ck.innerHTML = '';
    if (sc.checks && sc.checks.length) {
      ck.innerHTML = '<b>올리기 전에 확인해 주세요</b><ul></ul>';
      sc.checks.forEach(function (c) { var li = document.createElement('li'); li.textContent = c; ck.querySelector('ul').appendChild(li); });
    }
    $('step4').hidden = false; $('step5').hidden = false; $('step6').hidden = false;
    refresh();
    $('step4').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  $('ai').addEventListener('click', function () {
    if (!photos.length) return say('msg', '사진이나 동영상을 먼저 골라 주세요.', true);
    if (!$('codeBox').hidden) code = $('code').value.trim();
    keepStore();
    var btn = $('ai'); btn.disabled = true; say('msg', 'AI가 사진을 보고 있어요… (10~30초)');
    var headers = { 'Content-Type': 'application/json' };
    if (code) headers['x-receipt-code'] = code;
    var body = JSON.stringify({ images: photos.map(function (p) { return { data: jpeg(p.canvas, 1024), type: 'image/jpeg' }; }),
      store: store(), memo: $('memo').value.trim() });
    fetch('api/reel', { method: 'POST', headers: headers, body: body })
      .then(function (r) { return r.json().catch(function () { return { ok: false, why: '서버 답을 읽지 못했어요 (' + r.status + ')' }; }); })
      .then(function (j) {
        if (j.needCode) { $('codeBox').hidden = false; $('codeWhy').textContent = j.why || ''; $('code').focus(); return say('msg', '카카오로 로그인하거나 시범 코드를 넣고 다시 눌러 주세요.', true); }
        if (!j.ok) return say('msg', j.why || 'AI가 글을 쓰지 못했어요.', true);
        if (!j.script.readable) return say('msg', j.script.problem, true);
        ai = j.script; applyAiOrder(ai); say('msg', 'AI가 글을 썼어요. 사진 순서도 AI가 골랐어요. 바꾸려면 위 ◀ ▶ 를 눌러 주세요.');
        fill(ai); aiFacts = factsNow();
      })
      .catch(function () { say('msg', '인터넷 연결이나 서버가 잠시 안 돼요. 다시 눌러 주세요.', true); })
      .then(function () { btn.disabled = false; });
  });
  function applyAiOrder(sc) {
    (sc.focus || []).forEach(function (f, i) { if (photos[i] && f) photos[i].focus = f; });
    var s = sc.scenes || {}, n = photos.length, seq = [];
    ['hook', 'store', 'info', 'end'].forEach(function (k) { var v = s[k]; if (Number.isInteger(v) && v >= 0 && v < n && seq.indexOf(v) < 0) seq.push(v); });
    for (var i = 0; i < n; i++) if (seq.indexOf(i) < 0) seq.push(i);
    photos = seq.map(function (k) { return photos[k]; });
    drawThumbs();
  }
  // ---------- 지난번 글 (보낸 글을 이 휴대폰에 남겨 두고, 다음 날 사진만 바꿔 다시 쓰기) ----------
  var LKEY = 'ojeong-reel-last';
  function rememberLast() {
    var s = script(); if (!s.item) return;
    try { localStorage.setItem(LKEY, JSON.stringify({ v: 1, date: kstDate(), item: s.item, origin: s.origin, looks: s.looks,
      info1: $('info1').value.trim(), info2: $('info2').value.trim(), auction: s.auction })); } catch (e) { /* 무시 */ }
    showLast();
  }
  function readLast() {
    try { var o = JSON.parse(localStorage.getItem(LKEY) || 'null'); return o && typeof o.item === 'string' && o.item ? o : null; } catch (e) { return null; }
  }
  function showLast() {
    var o = readLast(); $('reuse').hidden = !o; if (!o) return;
    var d = /^\d{4}-(\d{2})-(\d{2})$/.exec(o.date || ''), when = d ? (o.date === kstDate() ? '오늘' : Number(d[1]) + '/' + Number(d[2])) : '';
    $('lastWhat').textContent = [when, [o.origin, o.item].filter(Boolean).join(' ')].filter(Boolean).join(' · ');
  }
  $('reuse').addEventListener('click', function () {
    var o = readLast(); if (!o) return;
    if (!photos.length) return say('msg', '오늘 사진이나 동영상을 먼저 골라 주세요. 글만 지난번 것을 써요.', true);
    keepStore(); ai = null;
    var str = function (x) { return typeof x === 'string' ? x.slice(0, 80) : ''; };
    fill({ item: str(o.item), origin: str(o.origin), looks: str(o.looks), infoLines: [str(o.info1), str(o.info2)], checks: [] });
    if (typeof o.auction === 'boolean') $('auction').checked = o.auction;
    say('msg', '지난번 글을 넣었어요. 오늘 물건과 다른 곳(산지·규격 등)은 ③ 글 확인에서 고쳐 주세요.');
  });
  $('manual').addEventListener('click', function () {
    if (!photos.length) return say('msg', '사진이나 동영상을 먼저 골라 주세요.', true);
    keepStore(); ai = null;
    fill({ item: '', origin: '', looks: '', infoLines: [], checks: [] });
    $('item').focus();
  });

  // ---------- 영상 ----------
  function day() { var r = document.querySelector('input[name=day]:checked'); return r ? r.value : ''; }
  function script() {
    var n = photos.length;
    return {
      item: $('item').value.trim(), origin: $('origin').value.trim(), looks: $('looks').value.trim(),
      infoLines: [$('info1').value.trim(), $('info2').value.trim()].filter(Boolean),
      day: day(), auction: $('auction').checked,
      scenes: scenesOf(n),
      focus: photos.map(function (p) { return p.focus; }),
    };
  }
  function factsNow() { var s = script(), st = store(); return JSON.stringify([s.item, s.origin, s.looks, s.infoLines, s.day, s.auction, st.name, st.room, st.phone]); }
  // 모든 그룹 공통 카톡 글 (인사말은 그룹마다 앞에 붙임, 해시태그는 카톡에 안 붙임)
  function caption() {
    var s = script(), st = store();
    if (ai && ai.caption && factsNow() === aiFacts) return ai.caption;
    var lines = [];
    var what = [s.origin ? s.origin.replace(/^(.{2,})산$/, '$1') : '', s.item || '물건'].filter(Boolean).join(' ');
    var last = what.charCodeAt(what.length - 1), batchim = last >= 0xAC00 && last <= 0xD7A3 && (last - 0xAC00) % 28;
    lines.push([s.day ? s.day : '새로', s.auction ? '경매에서 골라 온' : '들어온', what].join(' ') + (batchim ? '이에요.' : '예요.'));
    if (s.looks) lines.push(s.looks);
    s.infoLines.forEach(function (l) { lines.push(l); });
    lines.push('');
    lines.push(st.phone ? '주문·문의 ☎ ' + st.phone : '주문·문의는 전화 주세요');
    lines.push(['오정농수산물도매시장', st.name, st.room].filter(Boolean).join(' '));
    return lines.join('\n');
  }
  var timer = null;
  function refresh() {
    clearTimeout(timer);
    timer = setTimeout(function () {
      var bad = ['item', 'origin', 'looks', 'info1', 'info2'].map(function (k) { var m = $(k).value.match(BANNED); return m && m[0]; }).filter(Boolean);
      $('bad').textContent = bad.length ? '확인할 수 없는 말이 있어요: ' + bad.join(', ') + ' — 빼는 게 안전해요' : '';
      if (!photos.length || $('step5').hidden || busy) return;
      window.ReelRender.loadFonts().then(function () {
        if (busy) return;
        reel = new window.ReelRender.Reel($('cv'), photos.map(srcOf), script(), store());
        reel.draw(2.2);   // 첫 장면 글자가 다 들어온 때
      });
    }, 150);
  }
  ['item', 'origin', 'looks', 'info1', 'info2', 'sName', 'sRoom', 'sPhone', 'sNotes'].forEach(function (k) { $(k).addEventListener('input', refresh); });
  Array.prototype.forEach.call(document.querySelectorAll('input[name=day], #auction'), function (el) { el.addEventListener('change', refresh); });

  function lock(on) { busy = on; $('play').disabled = on; $('rec').disabled = on; }
  function run(record) {
    if (!photos.length) return;
    keepStore(); lock(true); $('prog').style.width = '0';
    say('msg2', record ? '영상을 만드는 중이에요. 15초 동안 화면을 켜 두세요.' : '미리 보는 중이에요.');
    window.ReelRender.loadFonts().then(function () {
      reel = new window.ReelRender.Reel($('cv'), photos.map(srcOf), script(), store());
      return reel.play({ record: record, onTime: function (t) { $('prog').style.width = Math.min(100, t / window.ReelRender.DUR * 100) + '%'; } });
    }).then(function (res) {
      $('prog').style.width = '100%';
      if (!record) return say('msg2', '');
      if (!res) return say('msg2', '만들기를 멈췄어요.', true);
      var mp4 = /mp4/.test(res.mime), ext = mp4 ? 'mp4' : 'webm';
      if (made) URL.revokeObjectURL(made.url);
      var url = URL.createObjectURL(res.blob), v = $('vid');
      v.src = url;
      var name = '입고영상_' + (script().item || '물건').replace(/[\s\/\\:*?"<>|]/g, '') + '_' + kstDate() + '.' + ext;
      var file = null;
      try { file = new File([res.blob], name, { type: res.blob.type || (mp4 ? 'video/mp4' : 'video/webm') }); } catch (e) { /* 오래된 브라우저 */ }
      made = { file: file, url: url, name: name, mp4: mp4 };
      $('save').href = url; $('save').setAttribute('download', name); $('save').removeAttribute('aria-disabled'); $('save').removeAttribute('role');
      $('caption').value = caption();
      $('fmt').textContent = ext + ' · ' + (res.blob.size / 1048576).toFixed(1) + 'MB' +
        (mp4 ? '' : ' · 이 브라우저는 webm으로만 녹화돼요. 카톡에서 바로 재생이 안 될 수 있어요. 아이폰 사파리나 최신 크롬으로 만들어 주세요.');
      $('out').classList.add('on'); say('msg2', '다 만들었어요. 글을 확인하고 아래 ④ 거래처 그룹에 보내기에서 보내 주세요.');
      Groups.ready();
      $('out').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }).catch(function (err) {
      say('msg2', (err && err.message) || '영상을 만들지 못했어요.', true);
    }).then(function () { lock(false); });
  }
  $('play').addEventListener('click', function () { run(false); });
  $('rec').addEventListener('click', function () { run(true); });

  // ---------- 거래처 그룹 (이 휴대폰에만) + 카톡 보내기 ----------
  function kstDate() { return new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10); }
  function isIOS() { return /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); }
  // 글 복사: 공유 창을 띄우기 전에, 누른 그 순간에 함께 함 (카톡이 글을 빼먹어도 붙여 넣을 수 있게)
  function legacyCopy(t) {
    var ta = document.createElement('textarea'); ta.value = t; ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px';
    document.body.appendChild(ta); ta.select(); try { ta.setSelectionRange(0, t.length); } catch (e) { /* 무시 */ }
    var ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(ta); return ok;
  }
  function copyText(t) {
    if (!t) return Promise.resolve(false);
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(t).then(function () { return true; }, function () { return legacyCopy(t); });
    } catch (e) { /* 아래로 */ }
    return Promise.resolve(legacyCopy(t));
  }
  var Groups = (function () {
    var GKEY = 'ojeong-reel-groups', MAXG = 30, MAXM = 60;
    var list = [], pick = '', editing = null, sentAt = {}, lastDay = {}, dirty = false, delArm = false, clrArm = false;
    var HKEY = 'ojeong-reel-sent', MAXH = 60, log = [];
    function md(d) { var m = /^\d{4}-(\d{2})-(\d{2})$/.exec(d || ''); return m ? Number(m[1]) + '/' + Number(m[2]) : ''; }
    function loadLog() {
      try { var o = JSON.parse(localStorage.getItem(HKEY) || 'null'); log = Array.isArray(o) ? o.filter(function (e) { return e && typeof e.d === 'string' && typeof e.t === 'string'; }).slice(-MAXH) : []; }
      catch (e) { log = []; }
      tally();
    }
    function tally() {   // 오늘 보낸 시각, 오늘 전 마지막 날짜를 그룹마다
      var today = kstDate(); sentAt = {}; lastDay = {};
      log.forEach(function (e) { var g = typeof e.g === 'string' ? e.g : ''; if (e.d === today) sentAt[g] = e.t; else if (!lastDay[g] || e.d > lastDay[g]) lastDay[g] = e.d; });
    }
    function drawLog() {
      $('logBox').hidden = !log.length; $('logN').textContent = log.length ? '(' + log.length + '건)' : '';
      var ul = $('logList'); ul.innerHTML = '';
      log.slice(-10).reverse().forEach(function (e) {
        var li = document.createElement('li');
        li.textContent = [(e.d === kstDate() ? '오늘' : md(e.d)) + ' ' + e.t, e.n || '그룹 없이', e.item || ''].filter(Boolean).join(' · ');
        ul.appendChild(li);
      });
      clrArm = false; $('logClear').textContent = '기록 지우기';
    }
    function logSend(g) {
      var today = kstDate(), t = hhmm(), id = g ? g.id : '', last = log[log.length - 1];
      var e = { d: today, t: t, g: id, n: g ? g.name : '', item: $('item').value.trim().slice(0, 30), at: Date.now() };
      if (last && last.g === id && last.d === today && Date.now() - (last.at || 0) < 600000) log[log.length - 1] = e;   // 10분 안에 같은 그룹은 한 번으로
      else log.push(e);
      log = log.slice(-MAXH);
      try { localStorage.setItem(HKEY, JSON.stringify(log)); } catch (x) { /* 무시 */ }
      tally(); draw(); drawLog(); rememberLast();
    }
    function clean(g) {
      if (!g || typeof g !== 'object') return null;
      var name = String(g.name == null ? '' : g.name).replace(/\s+/g, ' ').trim().slice(0, 20);
      if (!name) return null;
      var m = Array.isArray(g.members) ? g.members : String(g.members || '').split(/\n|,/);
      m = m.map(function (x) { return String(x == null ? '' : x).replace(/\s+/g, ' ').trim().slice(0, 30); }).filter(Boolean).slice(0, MAXM);
      return { id: typeof g.id === 'string' && /^[\w-]{1,40}$/.test(g.id) ? g.id : 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        name: name, members: m, greet: String(g.greet == null ? '' : g.greet).trim().slice(0, 200) };
    }
    function load() {
      try {
        var o = JSON.parse(localStorage.getItem(GKEY) || 'null');
        list = (o && Array.isArray(o.groups) ? o.groups : []).map(clean).filter(Boolean).slice(0, MAXG);
        pick = o && list.some(function (g) { return g.id === o.last; }) ? o.last : '';
      } catch (e) { list = []; }
    }
    function save() {
      try { localStorage.setItem(GKEY, JSON.stringify({ v: 1, groups: list, last: pick })); return true; }
      catch (e) { say('msg4', '이 브라우저는 저장이 안 돼요 (사생활 보호 모드인지 봐 주세요).', true); return false; }
    }
    function cur() { for (var i = 0; i < list.length; i++) if (list[i].id === pick) return list[i]; return null; }
    function draw() {
      var box = $('glist'); box.innerHTML = '';
      [{ id: '', name: '그룹 없이', members: null }].concat(list).forEach(function (g) {
        var l = document.createElement('label'), r = document.createElement('input'), b = document.createElement('span');
        r.type = 'radio'; r.name = 'grp'; r.value = g.id; r.checked = g.id === pick;
        r.addEventListener('change', function () {
          pick = g.id; dirty = false; save(); closeEd(); draw(); compose();
          var on = $('glist').querySelector('input:checked'); if (on) on.focus();   // 목록을 다시 그려도 키보드 초점은 고른 칸에
        });
        b.textContent = g.name; l.appendChild(r);
        var av = document.createElement('span'); av.className = 'av'; av.setAttribute('aria-hidden', 'true');   // 12/15 한눈: 동그라미 첫 글자
        av.textContent = g.id ? (g.name.replace(/\s/g, '').charAt(0) || '·') : '—'; l.appendChild(av);
        l.appendChild(b);
        var sm = document.createElement('small');
        sm.textContent = g.members ? '거래처 ' + g.members.length + '곳' : '인사말 없이';
        l.appendChild(sm);
        if (sentAt[g.id]) { var i = document.createElement('i'); i.className = 'sent'; i.textContent = '✓ 오늘 ' + sentAt[g.id] + ' 보냄'; l.appendChild(i); }
        else if (lastDay[g.id]) { var j = document.createElement('i'); j.className = 'lastd'; j.textContent = '마지막 ' + md(lastDay[g.id]); l.appendChild(j); }
        box.appendChild(l);
      });
      $('gEdit').hidden = !cur();
    }
    function compose() {
      if (dirty) return;
      var g = cur(), body = $('caption').value.trim();
      $('sendText').value = [g && g.greet, body].filter(Boolean).join('\n\n');
    }
    function openEd(g) {
      editing = g ? g.id : null; delArm = false;
      $('gName').value = g ? g.name : ''; $('gMembers').value = g ? g.members.join('\n') : ''; $('gGreet').value = g ? g.greet : '';
      $('gDel').hidden = !g; $('gDel').textContent = '이 그룹 지우기';
      $('gEditor').hidden = false; say('msg4', ''); $('gName').focus();
    }
    function closeEd() { $('gEditor').hidden = true; editing = null; }
    $('gAdd').addEventListener('click', function () {
      if (list.length >= MAXG) return say('msg3', '그룹은 ' + MAXG + '개까지예요.', true);
      openEd(null);
    });
    $('gEdit').addEventListener('click', function () { var g = cur(); if (g) openEd(g); });
    $('gCancel').addEventListener('click', function () { closeEd(); $('gAdd').focus(); });
    // 12/13 통합(D3 A3-18): 저장·지우기 직전에 저장소를 다시 읽는다 (다른 탭에서 저장한 그룹이 사라지지 않게)
    function reread() { var p = pick; load(); if (p === '' || list.some(function (x) { return x.id === p; }) || p === editing) pick = p; }
    window.addEventListener('storage', function (e) { if (e.key === GKEY) { reread(); draw(); } });
    $('gSave').addEventListener('click', function () {
      reread();
      var g = clean({ id: editing || undefined, name: $('gName').value, members: $('gMembers').value, greet: $('gGreet').value });
      if (!g) { say('msg4', '그룹 이름을 적어 주세요.', true); return $('gName').focus(); }
      if (list.some(function (x) { return x.name === g.name && x.id !== editing; })) { say('msg4', '같은 이름의 그룹이 있어요. 다른 이름으로 지어 주세요.', true); return $('gName').focus(); }
      var at = -1; list.forEach(function (x, i) { if (x.id === editing) at = i; });
      if (at >= 0) list[at] = g; else list.push(g);
      pick = g.id; dirty = false;
      if (!save()) return;
      closeEd(); draw(); compose(); say('msg3', '"' + g.name + '" 그룹을 이 휴대폰에 저장했어요.');
    });
    $('gDel').addEventListener('click', function () {
      if (!delArm) { delArm = true; $('gDel').textContent = '정말 지울까요? 한 번 더 누르면 지워져요'; return; }
      var name = ($('gName').value || '').trim();
      reread();
      list = list.filter(function (x) { return x.id !== editing; });
      if (pick === editing) pick = '';
      save(); closeEd(); dirty = false; draw(); compose(); say('msg3', '"' + name + '" 그룹을 지웠어요.');
    });
    $('sendText').addEventListener('input', function () { dirty = true; });
    $('caption').addEventListener('input', compose);

    // 파일로 내보내기·불러오기 (휴대폰 바꿀 때, 기록 지우기 전에)
    $('gExport').addEventListener('click', function () {
      if (!list.length) return say('msg3', '내보낼 그룹이 없어요. 먼저 그룹을 만들어 주세요.', true);
      var blob = new Blob([JSON.stringify({ kind: 'ojeong-reel-groups', v: 1, saved: kstDate(), groups: list }, null, 2)], { type: 'application/json' });
      var a = document.createElement('a'), u = URL.createObjectURL(blob);
      a.href = u; a.download = '오정시장_거래처그룹_' + kstDate() + '.json';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(u); }, 60000);   // 아이폰은 '다운로드할까요?'를 물어서 넉넉히
      say('msg3', '그룹 ' + list.length + '개를 파일로 내보냈어요. 새 휴대폰에서 "그룹 파일 불러오기"로 넣으면 돼요.');
    });
    $('gImport').addEventListener('change', function (e) {
      var f = e.target.files && e.target.files[0]; e.target.value = '';
      if (!f) return;
      if (f.size > 200000) return say('msg3', '파일이 너무 커요. 이 화면에서 내보낸 그룹 파일을 골라 주세요.', true);
      var rd = new FileReader();
      rd.onload = function () {
        var o; try { o = JSON.parse(String(rd.result)); } catch (x) { return say('msg3', '그룹 파일을 읽지 못했어요. 이 화면에서 내보낸 .json 파일인지 봐 주세요.', true); }
        var raw = (Array.isArray(o) ? o : (o && o.groups) || []).map(clean).filter(Boolean), byName = {}, got = [];
        raw.forEach(function (g) { if (byName[g.name] != null) got[byName[g.name]] = g; else { byName[g.name] = got.length; got.push(g); } });   // 파일 안에서 같은 이름은 뒤의 것
        if (!got.length) return say('msg3', '파일에 그룹이 없어요.', true);
        var added = 0, changed = 0, full = 0;
        got.forEach(function (g) {
          var at = -1; list.forEach(function (x, i) { if (x.name === g.name) at = i; });
          if (at >= 0) { g.id = list[at].id; list[at] = g; changed++; }
          else if (list.length < MAXG) { if (list.some(function (x) { return x.id === g.id; })) g.id = clean({ name: g.name }).id; list.push(g); added++; }
          else full++;
        });
        if (!save()) return;
        closeEd(); dirty = false; draw(); compose();
        say('msg3', '그룹을 불러왔어요: 새로 ' + added + '개' + (changed ? ', 같은 이름 ' + changed + '개는 파일 내용으로 바꿈' : '') +
          (full ? '. 그룹은 ' + MAXG + '개까지라 ' + full + '개는 못 넣었어요' : '') + '.', !!full);
      };
      rd.onerror = function () { say('msg3', '파일을 열지 못했어요.', true); };
      rd.readAsText(f);
    });

    // 보내기: 공유 한 번 → 카톡 → 단톡방 고르기. 아이폰은 글을 같이 넘기면 영상이 빠지는 앱이 있어 영상만 넘기고 글은 복사해 둠.
    function hhmm() { var d = new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
    $('send').addEventListener('click', function () {
      if (!made) return say('msg3', '영상을 먼저 만들어 주세요 (5번 "영상 만들기").', true);
      var text = $('sendText').value.trim(), g = cur(), where = g ? '"' + g.name + '" 단톡방' : '보낼 단톡방';
      var copied = copyText(text);
      var file = made.file, canFiles = !!(file && navigator.canShare && navigator.canShare({ files: [file] }));
      if (!canFiles) {
        return copied.then(function (ok) {
          say('msg3', '이 휴대폰·브라우저는 바로 보내기가 안 돼요. "영상 저장" 뒤 카톡 ' + where + '에서 ＋ → 앨범으로 영상을 보내고, ' +
            (ok ? '글은 복사해 뒀으니 입력칸에 붙여 넣어 주세요.' : '"글 복사"를 눌러 붙여 넣어 주세요.'), true);
        });
      }
      var data = { files: [file] }, withText = false;
      if (text && !isIOS()) { var t = { files: [file], text: text }; if (navigator.canShare(t)) { data = t; withText = true; } }
      navigator.share(data).then(function () {
        logSend(g);
        return copied.then(function (ok) {
          var paste = ok ? '글은 복사해 뒀어요. 그 방 입력칸을 길게 눌러 붙여 넣어 주세요.' : '"글 복사"를 눌러 그 방에 붙여 넣어 주세요.';
          var nxt = list.filter(function (x) { return !sentAt[x.id]; })[0];
          say('msg3', '카톡에서 ' + where + '을 골라 보냈으면 끝이에요. ' + (withText ? '글이 영상과 같이 안 갔으면, ' : '') + paste +
            (nxt ? ' 다음 그룹: ' + nxt.name : ''));
        });
      }).catch(function (e) {
        if (e && e.name === 'AbortError') return say('msg3', '보내기를 멈췄어요. 다시 누르면 돼요.');
        say('msg3', '공유 창을 열지 못했어요. "영상 저장" 뒤 카톡에서 앨범으로 보내고 "글 복사"로 글을 붙여 넣어 주세요.', true);
      });
    });
    $('save').addEventListener('click', function (e) {
      if (!made) { e.preventDefault(); return say('msg3', '영상을 먼저 만들어 주세요 (5번 "영상 만들기").', true); }
      rememberLast();
      say('msg3', '영상을 저장했어요. 카톡 단톡방에서 ＋ → 앨범으로 보내 주세요.' + (isIOS() ? ' (아이폰은 "파일" 앱 다운로드 폴더에 저장될 수 있어요. 열어서 공유 → "비디오 저장"을 누르면 앨범에 들어가요.)' : ''));
    });
    $('copy').addEventListener('click', function () {
      var t = $('sendText').value.trim();
      if (!t) return say('msg3', '보낼 글이 비어 있어요.', true);
      copyText(t).then(function (ok) {
        if (ok) { if (made) logSend(cur()); say('msg3', '글을 복사했어요. 카톡 단톡방 입력칸을 길게 눌러 붙여 넣어 주세요.'); }
        else { $('sendText').select(); say('msg3', '복사가 안 돼요. 글을 길게 눌러 복사해 주세요.', true); }
      });
    });
    if (/KAKAOTALK/i.test(navigator.userAgent)) $('inKakao').hidden = false;
    if (isIOS()) $('send').textContent = '카톡으로 보내기 (영상, 글은 붙여 넣기)';   // 아이폰은 영상만 넘기고 글은 복사해 둠
    $('logClear').addEventListener('click', function () {
      if (!clrArm) { clrArm = true; $('logClear').textContent = '한 번 더 누르면 보낸 기록이 지워져요'; return; }
      log = []; try { localStorage.removeItem(HKEY); } catch (x) { /* 무시 */ }
      tally(); draw(); drawLog(); say('msg3', '보낸 기록을 지웠어요.');
    });
    load(); loadLog(); draw(); drawLog(); compose();
    return { ready: function () { dirty = false; compose(); } };
  })();
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState !== 'visible' && busy && reel) { reel.stop(); say('msg2', '화면이 꺼져서 멈췄어요. 다시 눌러 주세요.', true); }
  });
  showLast();
  if (!window.ReelRender.pickMime()) say('msg', '이 브라우저는 영상 녹화를 못 해요. 휴대폰 기본 브라우저(사파리·크롬)로 열어 주세요.', true);
})();
