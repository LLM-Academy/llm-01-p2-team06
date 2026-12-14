/* 정산 파일 읽기 (브라우저 안에서만. 파일을 어디로도 보내지 않는다.)
 * 엑셀(xlsx·xls), CSV, 글자가 들어 있는 PDF → 붙여넣기 칸과 같은 '탭으로 나눈 표 글'로 바꾼다.
 * 그다음은 지금 붙여넣기와 똑같이 settle-core.js 의 readTable·settle 이 계산한다.
 * - 엑셀: SheetJS(vendor/xlsx.full.min.js, Apache-2.0)를 파일을 고를 때만 불러온다.
 * - PDF: pdf.js(vendor/pdfjs, Apache-2.0)로 글자와 위치를 꺼내 줄·칸을 다시 맞춘다. 사진으로 찍은 PDF는 글자가 없어 읽지 못한다.
 * - CSV·글 파일: UTF-8이 아니면 EUC-KR(한국 사이트에서 흔함)로 읽는다.
 */
(function (root) {
  'use strict';
  var S = root.Settle;

  // ---------- 바이트 → 글 ----------
  function sniff(b) {
    if (b.length >= 4 && b[0] === 0x50 && b[1] === 0x4B && b[2] === 0x03 && b[3] === 0x04) return 'zip';      // xlsx
    if (b.length >= 4 && b[0] === 0xD0 && b[1] === 0xCF && b[2] === 0x11 && b[3] === 0xE0) return 'ole';      // 옛 xls
    if (b.length >= 4 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return 'pdf';      // %PDF
    var head = latin(b.subarray(0, 2048)).replace(/^﻿|^ï»¿/, '').trim().toLowerCase();
    if (/^<(!doctype|html|table|meta|\?xml)/.test(head) || head.indexOf('<table') >= 0) return 'html';      // 'xls'라고 내려 주는 웹 표
    return 'text';
  }
  function latin(b) { var s = ''; for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return s; }

  function decodeText(b, hint) {
    if (b.length >= 3 && b[0] === 0xEF && b[1] === 0xBB && b[2] === 0xBF) return new TextDecoder('utf-8').decode(b.subarray(3));
    if (b.length >= 2 && b[0] === 0xFF && b[1] === 0xFE) return new TextDecoder('utf-16le').decode(b.subarray(2));
    if (b.length >= 2 && b[0] === 0xFE && b[1] === 0xFF) return new TextDecoder('utf-16be').decode(b.subarray(2));
    if (hint === 'euc-kr') return new TextDecoder('euc-kr').decode(b);
    try { return new TextDecoder('utf-8', { fatal: true }).decode(b); }
    catch (e) { return new TextDecoder('euc-kr').decode(b); }
  }

  // ---------- CSV·탭 글 ----------
  function parseDelimited(text) {
    text = String(text || '').replace(/^﻿/, '');
    var sample = text.split(/\r\n?|\n/).filter(function (l) { return l.trim(); }).slice(0, 10).join('\n');
    var count = function (ch) { var n = 0, q = false; for (var i = 0; i < sample.length; i++) { var c = sample[i]; if (c === '"') q = !q; else if (!q && c === ch) n++; } return n; };
    var d = [['\t', count('\t')], [',', count(',')], [';', count(';')]].sort(function (a, b) { return b[1] - a[1]; })[0];
    var sep = d[1] ? d[0] : ',';
    var rows = [], row = [], cell = '', q = false;
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else cell += c;
      } else if (c === '"' && cell === '') q = true;
      else if (c === sep) { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }

  // ---------- 엑셀 ----------
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function cellText(v) {
    if (v == null) return '';
    if (v instanceof Date) return isNaN(v) ? '' : v.getFullYear() + '-' + pad2(v.getMonth() + 1) + '-' + pad2(v.getDate());
    if (typeof v === 'number') return isFinite(v) ? String(Math.round(v * 1e6) / 1e6) : '';
    if (typeof v === 'boolean') return v ? '예' : '아니오';
    return String(v);
  }
  function workbookSheets(XLSX, wb) {
    return wb.SheetNames.map(function (name) {
      var rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: '', blankrows: false });
      return { name: name, rows: rows.map(function (r) { return r.map(cellText); }) };
    });
  }

  // ---------- PDF: 글자 조각(위치 포함) → 줄·칸 ----------
  // pages: [[{ str, x, y, w, h }]]  (y는 아래에서 위로 커짐, PDF 좌표)
  function pdfLines(pages) {
    var lines = [];
    pages.forEach(function (items, p) {
      // 일부 PDF는 띄어쓰기를 제어 문자(\x01 등)로 적는다 → 빈칸으로
      var its = items.map(function (it) { return { str: String(it.str == null ? '' : it.str).replace(/[\x00-\x1F\u00A0]/g, ' '), x: it.x, y: it.y, w: it.w, h: it.h }; })
        .filter(function (it) { return it.str.trim(); }).slice().sort(function (a, b) { return b.y - a.y || a.x - b.x; });
      var cur = null;
      its.forEach(function (it) {
        var h = it.h || 10;
        if (cur && Math.abs(cur.y - it.y) <= Math.max(2, h * 0.5)) cur.items.push(it);
        else { cur = { page: p, y: it.y, items: [it] }; lines.push(cur); }
      });
    });
    lines.forEach(function (l) {
      l.items.sort(function (a, b) { return a.x - b.x; });
      var cells = [];
      l.items.forEach(function (it) {
        var h = it.h || 10, last = cells[cells.length - 1], x1 = it.x + (it.w || 0);
        var gap = last ? it.x - last.x1 : Infinity;
        if (last && gap < h * 0.8) { last.text += (gap > h * 0.15 ? ' ' : '') + String(it.str).trim(); last.x1 = Math.max(last.x1, x1); }
        else cells.push({ text: String(it.str).trim(), x0: it.x, x1: x1 });
      });
      l.cells = cells;
    });
    return lines;
  }

  function pdfRows(pages) {
    var lines = pdfLines(pages);
    var score = function (l) { var seen = {}, n = 0; l.cells.forEach(function (c) { var r = S.roleOf(c.text); if (r && !seen[r]) { seen[r] = 1; n++; } }); return n; };
    var hi = -1, best = 0;
    lines.forEach(function (l, i) { var n = score(l); if (n > best) { best = n; hi = i; } });
    if (best < 3) return lines.map(function (l) { return l.cells.map(function (c) { return c.text; }); });
    var head = lines[hi].cells, sig = head.map(function (c) { return c.text; }).join('|');
    var bounds = [];   // 칸 사이 경계: 이웃 머리칸 사이 빈 곳의 가운데
    for (var k = 0; k < head.length - 1; k++) bounds.push((head[k].x1 + head[k + 1].x0) / 2);
    var colOf = function (c) { var mid = (c.x0 + c.x1) / 2, j = 0; while (j < bounds.length && mid > bounds[j]) j++; return j; };
    var rows = [head.map(function (c) { return c.text; })];
    var pageStart = {};   // 다음 쪽에 머리줄이 또 있으면 그 위(쪽 제목)는 버린다
    lines.forEach(function (l, i) { if (i > hi && l.cells.map(function (c) { return c.text; }).join('|') === sig) pageStart[l.page] = i; });
    lines.forEach(function (l, i) {
      if (i <= hi) return;
      if (pageStart[l.page] != null && i <= pageStart[l.page]) return;
      var row = head.map(function () { return ''; });
      l.cells.forEach(function (c) { var j = colOf(c); row[j] = row[j] ? row[j] + ' ' + c.text : c.text; });
      rows.push(row);
    });
    return rows;
  }

  // ---------- 표 → 붙여넣기 글 ----------
  function rowsToText(rows) {
    return rows.map(function (r) {
      var cells = r.map(function (c) { return String(c == null ? '' : c).replace(/[\t\r\n]+/g, ' ').trim(); });
      while (cells.length && cells[cells.length - 1] === '') cells.pop();
      return cells;
    }).filter(function (c) { return c.length && c.some(function (x) { return x !== ''; }); })
      .map(function (c) { return c.join('\t'); }).join('\n');
  }

  // 표 한 장 살펴보기: 알아본 열 이름 수, 거래처 열이 있으면 판매 장부
  function judge(rows) {
    var h = S.findHeader(rows);
    if (h < 0) return { score: 0, kind: 'buy', headerFound: false, dataRows: rows.length };
    var roles = {}, n = 0;
    rows[h].forEach(function (c) { var r = S.roleOf(c); if (r && !roles[r]) { roles[r] = 1; n++; } });
    // 2차 E4(B4-2): '낙찰·경락' 이름의 수량·단가·금액 열이 있고 '판매·출고·매출' 열이 없으면,
    //   '상호' 같은 거래처 열이 있어도 낙찰 내역으로 본다 (낙찰가와 판매가를 함께 적은 판매 장부는 그대로 판매)
    var money = function (c, re) { var r = S.roleOf(c); return (r === 'qty' || r === 'price' || r === 'amount') && re.test(String(c)); };
    var bid = rows[h].some(function (c) { return money(c, /낙찰|경락/); });
    var sold = rows[h].some(function (c) { return money(c, /판매|출고|매출/); });
    return { score: n, kind: roles.customer && (!bid || sold) ? 'sale' : 'buy', headerFound: true, dataRows: rows.length - h - 1 };
  }

  function sheetInfo(name, rows) {
    var j = judge(rows);
    return { name: name, rows: rows, text: rowsToText(rows), score: j.score, kind: j.kind, headerFound: j.headerFound, dataRows: j.dataRows };
  }
  function bestSheet(sheets) {
    var b = 0;
    sheets.forEach(function (s, i) { var x = sheets[b]; if (s.score > x.score || (s.score === x.score && s.dataRows > x.dataRows)) b = i; });
    return b;
  }

  // ---------- 불러오기 (화면에서만 씀. 시험에서는 setLoaders 로 바꿔 넣는다) ----------
  var loaded = {};
  var loaders = {
    xlsx: function () {
      if (root.XLSX) return Promise.resolve(root.XLSX);
      return loaded.xlsx || (loaded.xlsx = new Promise(function (ok, no) {
        var s = document.createElement('script');
        s.src = 'vendor/xlsx.full.min.js';
        s.onload = function () { root.XLSX ? ok(root.XLSX) : no(new Error('엑셀 읽기 도구를 못 불러왔어요')); };
        s.onerror = function () { loaded.xlsx = null; no(new Error('엑셀 읽기 도구를 못 불러왔어요. 인터넷을 확인해 주세요')); };
        document.head.appendChild(s);
      }));
    },
    pdf: function () {
      return loaded.pdf || (loaded.pdf = import(new URL('vendor/pdfjs/pdf.min.mjs', document.baseURI).href).then(function (m) {
        m.GlobalWorkerOptions.workerSrc = new URL('vendor/pdfjs/pdf.worker.min.mjs', document.baseURI).href;
        return m;
      }, function (e) { loaded.pdf = null; throw new Error('PDF 읽기 도구를 못 불러왔어요. 인터넷을 확인해 주세요'); }));
    },
    cmapUrl: function () { return new URL('vendor/pdfjs/cmaps/', document.baseURI).href; }
  };

  function pdfPages(pdfjs, bytes) {
    var task = pdfjs.getDocument({ data: bytes, cMapUrl: loaders.cmapUrl(), cMapPacked: true, isEvalSupported: false, disableFontFace: true, useSystemFonts: false, stopAtErrors: false });
    return task.promise.then(function (doc) {
      var n = Math.min(doc.numPages, 50), out = [], chain = Promise.resolve();
      for (var p = 1; p <= n; p++) (function (p) {
        chain = chain.then(function () { return doc.getPage(p); }).then(function (page) { return page.getTextContent(); }).then(function (tc) {
          out.push(tc.items.filter(function (it) { return it.str != null && it.transform && Math.abs(it.transform[1]) < 0.01 && Math.abs(it.transform[2]) < 0.01; })
            .map(function (it) { var t = it.transform; return { str: it.str, x: t[4], y: t[5], w: it.width, h: Math.abs(t[3]) || it.height }; }));
        });
      })(p);
      return chain.then(function () { var total = doc.numPages; (doc.cleanup ? Promise.resolve(doc.cleanup()) : Promise.resolve()).then(function () { return task.destroy(); }).catch(function () {}); return { pages: out, total: total }; });
    });
  }

  // file: { name, bytes(Uint8Array) }  →  { name, how, sheets:[...], pick, kind, warn }
  function readFile(file) {
    var b = file.bytes, kind = sniff(b), name = file.name || '파일';
    var done = function (how, sheets, warn) {
      if (!sheets.length || !sheets.some(function (s) { return s.rows.length; })) throw new Error(how === 'PDF' ? '이 PDF에서 글자를 못 찾았어요. 사진으로 찍어 만든 PDF는 못 읽어요. 엑셀·CSV로 받아 주세요' : '파일에 표가 없어요');
      var pick = bestSheet(sheets);
      return { name: name, how: how, sheets: sheets, pick: pick, kind: sheets[pick].kind, warn: warn || '' };
    };
    if (kind === 'pdf') {
      return loaders.pdf().then(function (pdfjs) { return pdfPages(pdfjs, b); }).then(function (res) {
        var rows = pdfRows(res.pages);
        return done('PDF', rows.length ? [sheetInfo('PDF', rows)] : [], res.total > 50 ? '앞의 50쪽만 읽었어요' : '');
      }, function (e) {
        if (root.SETTLE_FILE_DEBUG) root.console.log(e);
        if (e && /password/i.test(e.name || e.message)) throw new Error('암호가 걸린 PDF는 못 읽어요');
        throw e && /도구/.test(e.message) ? e : new Error('PDF를 열지 못했어요. 엑셀·CSV로 받아 주세요');
      });
    }
    if (kind === 'zip' || kind === 'ole') {
      return loaders.xlsx().then(function (XLSX) {
        var wb;
        try { wb = XLSX.read(b, { type: 'array', cellDates: true, dense: true }); }
        // 12/13 통합(D3 A3-16): 암호 걸린 엑셀은 zip이 아니라 OLE 통이라, zip으로 시작하는 깨진 파일엔 '암호' 안내를 내지 않는다
        catch (e) { throw new Error(kind === 'ole' && /password|encrypt/i.test(e && e.message) ? '암호가 걸린 엑셀은 못 읽어요. 암호를 풀고 저장해 주세요' : '엑셀 파일을 열지 못했어요'); }
        return done('엑셀', workbookSheets(XLSX, wb).map(function (s) { return sheetInfo(s.name, s.rows); }));
      });
    }
    if (kind === 'html') {
      var raw = latin(b.subarray(0, 4096));
      var cs = /charset\s*=\s*["']?\s*(euc-kr|ks_c_5601-1987|cp949|ms949)/i.test(raw) ? 'euc-kr' : null;
      var html = decodeText(b, cs);
      return loaders.xlsx().then(function (XLSX) {
        var wb;
        try { wb = XLSX.read(html, { type: 'string', cellDates: true, dense: true }); }
        catch (e) { throw new Error('파일 속 표를 읽지 못했어요'); }
        return done('웹 표', workbookSheets(XLSX, wb).map(function (s) { return sheetInfo(s.name, s.rows); }));
      });
    }
    return Promise.resolve().then(function () {
      return done(/\.tsv$|\.txt$/i.test(name) ? '글 파일' : 'CSV', [sheetInfo(name, parseDelimited(decodeText(b)))]);
    });
  }

  root.SettleFile = {
    sniff: sniff, decodeText: decodeText, parseDelimited: parseDelimited, cellText: cellText,
    pdfLines: pdfLines, pdfRows: pdfRows, rowsToText: rowsToText, judge: judge, readFile: readFile,
    setLoaders: function (o) { Object.keys(o).forEach(function (k) { loaders[k] = o[k]; }); },
    ACCEPT: '.xlsx,.xls,.csv,.tsv,.txt,.pdf,application/pdf,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  };
})(typeof window !== 'undefined' ? window : globalThis);
