// 실시간 시세 화면의 '오늘 시세 표 그림' (12/15, 강사님 피드백: 카톡 시세 글을 줄글 대신 표 모양 그림으로)
//   /api/live?view=text 로 글과 표 자료(table, 글과 같은 줄·같은 순서)를 받아 표 그림을 그린다 (js/sise-pic.js).
//   카톡방에 올리기(공유 창) · 휴대폰에 저장. 줄글은 지우지 않고 작은 '글로 복사'로 남김.
//   서버는 아무 데도 보내지 않는다. 보낼 방은 사장님이 카톡 공유 창에서 고른다.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var make = $('txMake'), box = $('txBox'), pre = $('txText'), when = $('txWhen'), img = $('txImg'), say = $('txSay');
  var P = window.SisePic;
  var text = '', pic = null;
  if (!make || !P) return;

  function hm(s) { return s ? s.slice(11, 16) : ''; }
  // 12/13 통합(D4 A4-8): 글 끝에 사이트 주소 두 줄 (받은 사람도 바로 열어 볼 수 있게)
  var SITE = 'https://ojeong-merchant-tools.vercel.app/';
  function withLink(t) { return String(t).replace(/\s+$/, '') + '\n\n경매 시세 바로 보기 · 오정시장 상인 도구\n' + SITE; }   // 2차 E3(B3-1)
  function missOf(t) { var out = [], re = /([^\s:,·]+)\s*\(가져오지 못함\)/g, m; while ((m = re.exec(t))) if (out.indexOf(m[1]) < 0) out.push(m[1]); return out; }
  function kst() { return new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10); }

  make.addEventListener('click', function () {
    make.disabled = true; say.textContent = '오늘 기록을 가져와 표 그림을 만드는 중이에요…';
    // 12/13 통합(D3 A3-12): 답이 없으면 끊는다. 2차 E4(B4-6): 서버 한도 30초보다 길게 32초
    var ctl = window.AbortController ? new AbortController() : null, tm = setTimeout(function () { if (ctl) ctl.abort(); }, 32000);
    var got = null;
    Promise.all([fetch('/api/live?view=text', ctl ? { signal: ctl.signal } : {}).then(function (r) { return r.json(); }), P.fontsReady()]).then(function (all) {
      var b = all[0]; got = b;
      clearTimeout(tm);
      if (!b.ok) { box.hidden = true; say.textContent = /429|LIMIT|Error/.test(b.why || '') ? 'aT 시세 자료를 지금 못 받아 그림을 만들지 못했어요. 잠시 뒤 다시 눌러 주세요.' : (b.why || '그림을 만들지 못했어요.'); return null; }
      text = withLink(b.text);
      pre.textContent = text;
      var parts = [];
      if (b.garakAsOf) parts.push('가락 ' + hm(b.garakAsOf) + '까지');
      if (b.ojeongAsOf) parts.push('오정 ' + hm(b.ojeongAsOf) + '까지');
      when.textContent = '오늘 기록 ' + (parts.join(' · ') || '') + ' · 경매가 이어지는 중이면 나중에 다시 만들면 늘어나요';
      if (!b.table) return null;   // 표 자료가 없는 옛 서버 답이면 글만 (아래 '글로 복사')
      var spec = P.fromTable(b.table, { past: b.table.date !== kst() });
      var cv = P.draw(spec);
      return P.toBlob(cv).then(function (bl) { return { b: bl, cv: cv, spec: spec, date: b.table.date }; });
    }).then(function (o) {
      if (!got || !got.ok) return;
      if (pic && pic.url) URL.revokeObjectURL(pic.url);
      pic = null; img.hidden = true;
      if (o) {
        var url = o.b ? URL.createObjectURL(o.b) : o.cv.toDataURL('image/png');
        pic = { blob: o.b, url: o.b ? url : null, src: url, name: P.fileName(o.date) };
        img.src = url; img.hidden = false;
        img.alt = '오늘 경매 시세 표 그림' + (o.spec.anyMine ? ' (내 품목 먼저)' : '');
      }
      box.hidden = false;
      var miss = missOf(got.text);   // 12/13 통합(D4 A4-3): 빠진 품목을 보내기 전에 알린다
      // 2차 E3(B3-4): 빠진 품목이 없으면 보내기 전에 한 줄
      say.textContent = miss.length ? 'aT 자료를 잠시 못 받아 빠진 품목: ' + miss.join('·') + '. 10분쯤 뒤 다시 만들면 채워질 수 있어요.'
        : pic ? '낙찰가가 그대로 적힌 그림이에요. 보낼 방을 확인해 주세요.' : '표 그림을 만들지 못했어요. "글로 복사"로 글을 보내 주세요.';
      make.textContent = '다시 만들기';
    }).catch(function (e) {
      clearTimeout(tm);
      say.textContent = e && e.name === 'AbortError' ? '30초를 기다려도 답이 없어요. 잠시 뒤 다시 눌러 주세요.' : '인터넷 연결을 확인하고 다시 눌러 주세요.';
    }).then(function () { make.disabled = false; });
  });

  $('txShare').addEventListener('click', function () {
    if (!pic || !pic.blob) return;
    P.share(pic.blob, pic.src, pic.name, '오늘 경매 시세').then(function (r) {
      if (r === 'shared') say.textContent = '공유 창에서 카톡을 고르면 방에 그림이 올라가요.';
      else if (r === 'saved') say.textContent = '이 기기는 바로 올리기가 안 돼서 그림을 저장했어요. 카톡방에서 사진으로 올려 주세요.';
    });
  });
  $('txSave').addEventListener('click', function () {
    if (!pic) return;
    P.save(pic.src, pic.name);
    say.textContent = '그림을 저장했어요. 안 보이면 그림을 길게 눌러 "사진에 저장"을 눌러 주세요.';
  });

  function selectPre() {
    var r = document.createRange(); r.selectNodeContents(pre);
    var s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
  }
  $('txCopy').addEventListener('click', function () {
    if (!text) return;
    var done = function () { say.textContent = '글을 복사했어요. 카톡 단톡방에 붙여 넣으세요.'; };
    var fallback = function () {
      selectPre();
      var okCopy = false; try { okCopy = document.execCommand('copy'); } catch (e) {}
      say.textContent = okCopy ? '글을 복사했어요. 카톡 단톡방에 붙여 넣으세요.' : '이 기기는 복사가 안 돼요. 표 그림을 저장해 올려 주세요.';
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fallback);
    else fallback();
  });
})();
