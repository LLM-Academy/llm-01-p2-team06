// 오늘 오정 · 정산 양식 (빈 구글 시트용 Apps Script) — 12/15
// 의도: docs/intent/ojeong-sheet-template.md
//
// 누구나 사본을 만들어 쓰는 양식. 적을 곳(노란 칸)만 채우고 '다 적었어요'를 체크하면 저절로:
//   ① 거래처 탭마다 그날 줄 · 합계 · 미수 · 총합계
//   ② '정산' 탭(날짜 × 거래처)에 그날 합계를 가리키는 수식
//   ③ 오늘 적은 내용은 날짜 탭(예: 12.16)으로 남기고, '오늘 적기'는 비우고 체크를 푼다
// '거래처' 탭에 이름을 적으면 그 거래처 탭과 '오늘 적기'의 칸이 저절로 생긴다.
//
// 지키는 것
//   - 판매 단가는 정하지 않는다: 같은 거래처 · 품종 · 규격의 지난 단가를 노랗게, 없으면 빨갛게 비워 둔다.
//   - 같은 날짜는 두 번 넘기지 않는다.
//   - 계산은 시트 수식이 한다 (금액 = 수량 × 단가, 합계 = SUM 등).
//   - 체크로 도는 것은 단순 onEdit 트리거라 따로 허락 창이 없다(이 시트 안만 읽고 씀).
//
// 아래 '계산 부분'은 시트를 만지지 않는 순수 함수라 컴퓨터에서 node 로 시험한다 (tests/sheet-template-test.mjs).

var T = {
  TODAY: '오늘 적기', CUSTOMERS: '거래처', SETTLE: '정산', HELP: '사용법',
  FIRST_ROW: 5, ROWS: 60,          // '오늘 적기' 입력 줄 (5줄부터 60줄)
  ITEM_COLS: 5,                    // 출하자 · 품종 · 규격 · 수량 · 매입단가 (A~E)
  LEFT_COL: 6,                     // F = 남은 수량(수식)
  CUST_COL: 7,                     // G부터 거래처 칸
  DATE_CELL: 'B2', DONE_CELL: 'E2', SAY_CELL: 'G2',
  YELLOW: '#FFF2B3', RED: '#F8C9C4', HEAD: '#1F2A44', HEAD_INK: '#FFFFFF', SOFT: '#EEF1F6'
};
var LABELS_T = ['합계', '미수', '총합계'];

// ======================= 계산 부분 (시트를 만지지 않음) =======================

function tNorm(s) { return String(s == null ? '' : s).replace(/\s+/g, ''); }
function tNum(x) {
  if (typeof x === 'number') return isFinite(x) ? x : 0;
  var t = String(x == null ? '' : x).replace(/[₩,\s원]/g, '');
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : 0;
}
function tPad(n) { return (n < 10 ? '0' : '') + n; }
function tKey(v) {
  if (Object.prototype.toString.call(v) === '[object Date]' && !isNaN(v.getTime())) return v.getFullYear() + '-' + tPad(v.getMonth() + 1) + '-' + tPad(v.getDate());
  if (typeof v === 'number' && v > 30000 && v < 80000) {
    var d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 864e5);
    return d.getUTCFullYear() + '-' + tPad(d.getUTCMonth() + 1) + '-' + tPad(d.getUTCDate());
  }
  var m = String(v == null ? '' : v).trim().match(/^(\d{4})\s*[.\-\/]\s*(\d{1,2})\s*[.\-\/]\s*(\d{1,2})\.?$/);
  return m ? m[1] + '-' + tPad(+m[2]) + '-' + tPad(+m[3]) : '';
}
function tWon(n) { return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '원'; }

// '거래처' 탭 값 → 이름 목록 (빈칸 · 겹침 · 탭 이름으로 못 쓰는 글자 빼고)
function customerList(values) {
  var out = [], seen = {};
  for (var r = 1; r < values.length; r++) {
    var n = String(values[r][0] == null ? '' : values[r][0]).trim();
    if (!n || /[\[\]\*\?\/\\:]/.test(n) || seen[n]) continue;
    if ([T.TODAY, T.CUSTOMERS, T.SETTLE, T.HELP].indexOf(n) >= 0) continue;
    seen[n] = true; out.push(n);
  }
  return out;
}

// '오늘 적기' 입력 줄 → 거래처별 줄. head = 4줄(머리줄) 값, rows = 5줄부터 값
function groupToday(head, rows) {
  var cust = [];
  for (var c = T.CUST_COL - 1; c < head.length; c++) { var n = String(head[c] == null ? '' : head[c]).trim(); if (n) cust.push({ col: c, name: n }); }
  var by = {}, order = [], bad = [];
  rows.forEach(function (row, i) {
    var variety = String(row[1] == null ? '' : row[1]).trim();
    var any = cust.some(function (cu) { return tNum(row[cu.col]) > 0; });
    if (!variety && !any) return;
    if (!variety) { bad.push((T.FIRST_ROW + i) + '줄: 품종이 비었어요'); return; }
    var total = 0;
    cust.forEach(function (cu) {
      var q = tNum(row[cu.col]);
      if (!(q > 0)) return;
      total += q;
      if (!by[cu.name]) { by[cu.name] = []; order.push(cu.name); }
      by[cu.name].push({ shipper: String(row[0] == null ? '' : row[0]).trim(), variety: variety, spec: String(row[2] == null ? '' : row[2]).trim(), qty: q, cost: tNum(row[4]) });
    });
    var have = tNum(row[3]);
    if (have > 0 && total > have) bad.push((T.FIRST_ROW + i) + '줄: 거래처 칸 합(' + total + ')이 수량(' + have + ')보다 많아요');
  });
  return { by: by, order: order, bad: bad };
}

// 거래처 탭 값 → 날짜 덩어리들 (줄 번호 1부터). 머리줄: A=날짜, C=거래처 이름 / 꼬리: E=합계 · 미수 · 총합계
function tBlocks(values) {
  var blocks = [], cur = null;
  for (var r = 1; r <= values.length; r++) {
    var row = values[r - 1] || [];
    if (tKey(row[0]) && tNorm(row[2])) { cur = { header: r, key: tKey(row[0]), items: [], tail: {} }; blocks.push(cur); continue; }
    if (!cur) continue;
    var lab = tNorm(row[4]);
    if (LABELS_T.indexOf(lab) >= 0) { cur.tail[lab] = r; continue; }
    if (cur.tail['합계']) continue;
    if (tNorm(row[1])) cur.items.push(r);
  }
  return blocks;
}

// 지난 판매 단가: 최근 덩어리부터 같은 품종 · 규격 (같은 출하자 먼저). 원가보다 낮으면 쓰지 않음
function tLastPrice(values, blocks, it) {
  var v = tNorm(it.variety), s = tNorm(it.spec), sh = tNorm(it.shipper), any = null;
  for (var b = blocks.length - 1; b >= 0; b--) {
    for (var i = blocks[b].items.length - 1; i >= 0; i--) {
      var row = values[blocks[b].items[i] - 1];
      if (tNorm(row[1]) !== v || tNorm(row[2]) !== s) continue;
      var p = tNum(row[4]);
      if (!(p > 0)) continue;
      var hit = { price: p, key: blocks[b].key };
      if (tNorm(row[0]) === sh) return hit;
      if (!any) any = hit;
    }
  }
  return any;
}

// 거래처 탭 끝에 붙일 덩어리. values = 탭 전체, start = 붙일 첫 줄. 같은 날짜가 있으면 skip
//   칸: A 출하자 · B 품종 · C 규격 · D 수량 · E 판매단가 · F 금액(=E*D) · G 매입단가 · H 차익(=(E-G)*D)
function makeBlock(values, name, key, items, start) {
  var blocks = tBlocks(values);
  for (var i = 0; i < blocks.length; i++) if (blocks[i].key === key) return { skip: '이 날짜는 이미 넘겼어요' };
  var last = blocks.length ? blocks[blocks.length - 1] : null;
  if (last && last.key > key) return { skip: '더 뒤 날짜(' + last.key + ')가 이미 있어요' };
  var rows = [], marks = [], p = key.split('-');
  rows.push([{ date: [+p[0], +p[1], +p[2]] }, '', name, '', '', '', '', '']);
  var first = start + 1, lastItem = start + items.length, total = 0, empty = 0;
  items.forEach(function (it, k) {
    var r = first + k, lp = tLastPrice(values, blocks, it), price = '';
    if (lp && !(it.cost > 0 && lp.price < it.cost)) { price = lp.price; marks.push({ row: r, col: 5, color: T.YELLOW, note: '지난 단가(' + lp.key.slice(5).replace('-', '/') + ') — 확인해 주세요' }); }
    else { empty++; marks.push({ row: r, col: 5, color: T.RED, note: lp ? '지난 단가 ' + tWon(lp.price) + '가 오늘 원가보다 낮아 비워 뒀어요 — 판매 단가를 넣어 주세요' : '판매 단가를 넣어 주세요' }); }
    if (price !== '') total += price * it.qty;
    rows.push([it.shipper, it.variety, it.spec, it.qty, price, '=E' + r + '*D' + r, it.cost || '', '=IF(E' + r + '="","",(E' + r + '-G' + r + ')*D' + r + ')']);
  });
  var sum = lastItem + 1, misu = lastItem + 2, tot = lastItem + 3;
  var prevTot = last && last.tail['총합계'] ? last.tail['총합계'] : 0;
  rows.push(['', '', '', '', '합계', '=SUM(F' + first + ':F' + lastItem + ')', '차익', '=SUM(H' + first + ':H' + lastItem + ')']);
  rows.push(['', '', '', '', '미수', prevTot ? '=F' + prevTot : 0, '', '']);
  rows.push(['', '', '', '', '총합계', '=F' + sum + '+F' + misu, '', '']);
  rows.push(['', '', '', '', '', '', '', '']);
  return { rows: rows, marks: marks, header: start, sumRow: sum, totalRow: tot, count: items.length, empty: empty, total: total };
}

// '정산' 탭: 날짜 줄 찾기(없으면 새 줄), 거래처 칸 찾기(없으면 새 칸). 칸이 비어 있을 때만 수식
function settlePlan(values, key, sums) {
  var head = values[0] || [], width = Math.max(head.length, 1), row = 0;
  for (var r = 2; r <= values.length; r++) if (tKey((values[r - 1] || [])[0]) === key) { row = r; break; }
  var newRow = !row;
  if (!row) row = Math.max(values.length, 1) + 1;
  var cells = [], newCols = [], notes = [];
  Object.keys(sums).forEach(function (name) {
    var col = -1;
    for (var c = 1; c < width; c++) if (String(head[c] == null ? '' : head[c]).trim() === name) { col = c; break; }
    if (col < 0) { col = width + newCols.length; newCols.push({ col: col + 1, name: name }); }
    var cur = !newRow ? (values[row - 1] || [])[col] : '';
    if (cur !== '' && cur != null) { notes.push(name + ': 정산 칸에 이미 값이 있어 그대로 뒀어요'); return; }
    cells.push({ row: row, col: col + 1, formula: "='" + name.replace(/'/g, "''") + "'!F" + sums[name] });
  });
  return { row: row, newRow: newRow, cells: cells, newCols: newCols, notes: notes };
}

// ======================= 시트 부분 (Apps Script) =======================

function onOpen() {
  SpreadsheetApp.getUi().createMenu('오늘 오정')
    .addItem('양식 처음 만들기 (빈 시트에서 한 번)', 'setupTemplate')
    .addItem('거래처 칸 다시 맞추기', 'syncCustomers')
    .addItem('지금 넘기기 (체크 대신)', 'transferNow')
    .addToUi();
}

// 체크 · 거래처 목록이 바뀌면 저절로 (단순 트리거: 허락 창 없음)
function onEdit(e) {
  if (!e || !e.range) return;
  var sh = e.range.getSheet(), name = sh.getName();
  if (name === T.TODAY && e.range.getA1Notation() === T.DONE_CELL && e.range.getValue() === true) { transfer(sh.getParent(), false); return; }
  if (name === T.CUSTOMERS && e.range.getColumn() === 1) syncCustomers();
}

function transferNow() { transfer(SpreadsheetApp.getActive(), true); }

function say(ss, msg) {
  var today = ss.getSheetByName(T.TODAY);
  if (today) today.getRange(T.SAY_CELL).setValue(msg);
  ss.toast(msg, '오늘 오정', 8);
}

function transfer(ss, fromMenu) {
  var today = ss.getSheetByName(T.TODAY);
  if (!today) return;
  var lock = null;   // 단순 트리거에서 잠금이 안 되면 잠금 없이 (같은 날짜 두 번은 makeBlock 이 막음)
  try { lock = LockService.getDocumentLock(); if (!lock.tryLock(10000)) { say(ss, '다른 사람이 넘기는 중이에요. 잠시 뒤 다시 체크해 주세요.'); today.getRange(T.DONE_CELL).setValue(false); return; } } catch (err) { lock = null; }
  try {
    var key = tKey(today.getRange(T.DATE_CELL).getValue());
    if (!key) { say(ss, '날짜(B2)를 적어 주세요.'); today.getRange(T.DONE_CELL).setValue(false); return; }
    var width = Math.max(today.getLastColumn(), T.CUST_COL);
    var head = today.getRange(4, 1, 1, width).getValues()[0];
    var rows = today.getRange(T.FIRST_ROW, 1, T.ROWS - T.FIRST_ROW + 1, width).getValues();
    var g = groupToday(head, rows);
    if (g.bad.length) { say(ss, '넘기지 않았어요: ' + g.bad.join(' / ')); today.getRange(T.DONE_CELL).setValue(false); return; }
    if (!g.order.length) { say(ss, '거래처 칸에 적은 수량이 없어요.'); today.getRange(T.DONE_CELL).setValue(false); return; }

    var sums = {}, lines = [], skips = [];
    g.order.forEach(function (name) {
      var sh = ss.getSheetByName(name) || makeCustomerTab(ss, name);
      var lastRow = Math.max(sh.getLastRow(), 2);
      var vals = sh.getRange(1, 1, lastRow, 8).getValues();
      var b = makeBlock(vals, name, key, g.by[name], lastRow + 1);
      if (b.skip) { skips.push(name + ': ' + b.skip); return; }
      writeTBlock(sh, b);
      sums[name] = b.sumRow;
      lines.push(name + ' ' + b.count + '줄' + (b.empty ? '(단가 빈 줄 ' + b.empty + ')' : ''));
    });
    var settle = ss.getSheetByName(T.SETTLE);
    if (settle && Object.keys(sums).length) {
      var sv = settle.getDataRange().getValues();
      var plan = settlePlan(sv, key, sums);
      plan.newCols.forEach(function (nc) { settle.getRange(1, nc.col).setValue(nc.name).setFontWeight('bold').setBackground(T.HEAD).setFontColor(T.HEAD_INK); });
      if (plan.newRow) { var p = key.split('-'); settle.getRange(plan.row, 1).setValue(new Date(+p[0], +p[1] - 1, +p[2])).setNumberFormat('yyyy. m. d'); }
      plan.cells.forEach(function (c) { settle.getRange(c.row, c.col).setFormula(c.formula).setNumberFormat('#,##0'); });
      skips = skips.concat(plan.notes);
    }
    if (Object.keys(sums).length) archiveToday(ss, today, key, width);
    var msg = key.slice(5).replace('-', '/') + ' 넘김: ' + (lines.join(', ') || '없음') + (skips.length ? ' · 건너뜀: ' + skips.join(' / ') : '') + ' · 노란 · 빨간 단가를 확인해 주세요';
    say(ss, msg);
  } finally {
    today.getRange(T.DONE_CELL).setValue(false);
    if (lock) lock.releaseLock();
  }
}

function writeTBlock(sh, b) {
  var n = b.rows.length;
  var need = b.header + n - 1 - sh.getMaxRows();
  if (need > 0) sh.insertRowsAfter(sh.getMaxRows(), need);
  var vals = b.rows.map(function (row) { return row.map(function (v) { return v && v.date ? new Date(v.date[0], v.date[1] - 1, v.date[2]) : v; }); });
  sh.getRange(b.header, 1, n, 8).setValues(vals);
  sh.getRange(b.header, 1).setNumberFormat('yyyy. m. d');
  sh.getRange(b.header, 1, 1, 8).setFontWeight('bold').setBackground(T.SOFT);
  sh.getRange(b.header + 1, 4, n - 1, 5).setNumberFormat('#,##0');
  sh.getRange(b.sumRow, 1, 3, 8).setFontWeight('bold');
  b.marks.forEach(function (m) { var c = sh.getRange(m.row, m.col); if (m.color) c.setBackground(m.color); if (m.note) c.setNote(m.note); });
}

// 오늘 적은 것을 날짜 탭(예: 12.16)으로 남기고 '오늘 적기'를 비움
function archiveToday(ss, today, key, width) {
  var base = Number(key.slice(5, 7)) + '.' + Number(key.slice(8)), name = base, k = 2;
  while (ss.getSheetByName(name)) name = base + '-' + (k++);
  var rows = T.ROWS - 3;
  var arch = ss.insertSheet(name, ss.getSheets().length);
  arch.getRange(1, 1, rows, width).setValues(today.getRange(4, 1, rows, width).getValues());
  arch.getRange(1, 1, 1, width).setFontWeight('bold').setBackground(T.HEAD).setFontColor(T.HEAD_INK);
  arch.setFrozenRows(1);
  today.getRange(T.FIRST_ROW, 1, T.ROWS - T.FIRST_ROW + 1, T.ITEM_COLS).clearContent();
  if (width >= T.CUST_COL) today.getRange(T.FIRST_ROW, T.CUST_COL, T.ROWS - T.FIRST_ROW + 1, width - T.CUST_COL + 1).clearContent();
  today.getRange(T.DATE_CELL).setFormula('=TODAY()');   // 날짜는 저절로 오늘 (다른 날로 바꾸려면 덮어 적기)
}

function makeCustomerTab(ss, name) {
  var sh = ss.insertSheet(name, ss.getSheets().length);
  sh.getRange(1, 1, 2, 8).setValues([['거래처: ' + name, '', '', '', '', '', '', ''], ['출하자', '품종', '규격', '수량', '판매단가', '금액', '매입단가', '차익']]);
  sh.getRange(1, 1).setFontWeight('bold').setFontSize(13);
  sh.getRange(2, 1, 1, 8).setFontWeight('bold').setBackground(T.HEAD).setFontColor(T.HEAD_INK);
  sh.setFrozenRows(2);
  sh.setColumnWidths(1, 8, 96);
  return sh;
}

// '거래처' 목록 → 거래처 탭 · '오늘 적기' 칸 · '정산' 머리줄 (이미 있는 칸 순서는 바꾸지 않고 뒤에 더함)
function syncCustomers() {
  var ss = SpreadsheetApp.getActive();
  var cs = ss.getSheetByName(T.CUSTOMERS), today = ss.getSheetByName(T.TODAY);
  if (!cs || !today) return;
  var names = customerList(cs.getDataRange().getValues());
  names.forEach(function (n) { if (!ss.getSheetByName(n)) makeCustomerTab(ss, n); });
  var width = Math.max(today.getLastColumn(), T.CUST_COL - 1);
  var head = today.getRange(4, 1, 1, width).getValues()[0].map(function (x) { return String(x == null ? '' : x).trim(); });
  var col = Math.max(width + 1, T.CUST_COL);
  names.forEach(function (n) {
    if (head.indexOf(n) >= 0) return;
    if (today.getMaxColumns() < col) today.insertColumnsAfter(today.getMaxColumns(), col - today.getMaxColumns());
    today.getRange(4, col).setValue(n).setFontWeight('bold').setBackground(T.HEAD).setFontColor(T.HEAD_INK);
    today.getRange(T.FIRST_ROW, col, T.ROWS - T.FIRST_ROW + 1, 1).setBackground(T.YELLOW).setNumberFormat('#,##0');
    today.setColumnWidth(col, 84);
    col++;
  });
  var last = today.getLastColumn();
  if (last >= T.CUST_COL) {
    var L = columnLetter(T.CUST_COL), R = columnLetter(last);
    for (var r = T.FIRST_ROW; r <= T.ROWS; r++) today.getRange(r, T.LEFT_COL).setFormula('=IF(D' + r + '="","",D' + r + '-SUM(' + L + r + ':' + R + r + '))');
  }
  var settle = ss.getSheetByName(T.SETTLE);
  if (settle) {
    var sh = settle.getRange(1, 1, 1, Math.max(settle.getLastColumn(), 1)).getValues()[0].map(function (x) { return String(x == null ? '' : x).trim(); });
    var sc = sh.length + 1;
    names.forEach(function (n) { if (sh.indexOf(n) >= 0) return; settle.getRange(1, sc).setValue(n).setFontWeight('bold').setBackground(T.HEAD).setFontColor(T.HEAD_INK); sc++; });
  }
}

function columnLetter(n) { var s = ''; while (n > 0) { var m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }

// 빈 시트에서 한 번: 사용법 · 거래처 · 오늘 적기 · 정산 탭과 예시
function setupTemplate() {
  var ss = SpreadsheetApp.getActive();
  if (ss.getSheetByName(T.TODAY)) { SpreadsheetApp.getUi().alert('이미 양식이 있어요.'); return; }
  var first = ss.getSheets()[0];
  var help = ss.insertSheet(T.HELP, 0);
  help.getRange(1, 1, 12, 1).setValues([
    ['오늘 오정 · 정산 양식 사용법'],
    [''],
    ['1. 「거래처」 탭에 거래처 이름을 한 줄에 하나씩 적어요. 거래처 탭과 「오늘 적기」 칸이 저절로 생겨요.'],
    ['2. 「오늘 적기」 탭에서 노란 칸만 채워요: 출하자 · 품종 · 규격 · 수량 · 매입단가, 그리고 거래처별로 나간 상자 수.'],
    ['3. 다 적으면 E2 「다 적었어요」를 체크해요. 거래처 탭마다 오늘 줄 · 합계 · 미수가 생기고, 「정산」 탭에 합계가 들어가요.'],
    ['4. 거래처 탭의 판매단가: 노란 칸 = 지난 단가를 넣어 둔 곳(확인), 빨간 칸 = 넣어야 할 곳.'],
    ['5. 오늘 적은 내용은 날짜 탭(예: 12.16)으로 남고, 「오늘 적기」는 비워져요. 같은 날짜는 두 번 넘기지 않아요.'],
    [''],
    ['· 휴대폰 구글 시트 앱에서도 적고 체크할 수 있어요.'],
    ['· 잘못 넘겼으면 파일 → 버전 기록에서 되돌릴 수 있어요.'],
    ['· 판매 단가는 이 양식이 정하지 않아요. 계산은 시트 수식이 해요.'],
    ['· 예시 줄(「예시」 출하자)은 지우고 쓰세요.']
  ]);
  help.getRange(1, 1).setFontWeight('bold').setFontSize(15);
  help.setColumnWidth(1, 760);

  var cs = ss.insertSheet(T.CUSTOMERS, 1);
  cs.getRange(1, 1, 4, 1).setValues([['거래처 이름 (한 줄에 하나)'], ['예시 가게 A'], ['예시 식당 B'], ['예시 마트 C']]);
  cs.getRange(1, 1).setFontWeight('bold').setBackground(T.HEAD).setFontColor(T.HEAD_INK);
  cs.getRange(2, 1, 40, 1).setBackground(T.YELLOW);
  cs.setColumnWidth(1, 220);

  var today = ss.insertSheet(T.TODAY, 2);
  today.getRange('A1').setValue('오늘 적기 · 노란 칸만 채우고 E2를 체크하세요').setFontWeight('bold').setFontSize(14);
  today.getRange('A2:D2').setValues([['날짜', '', '', '다 적었어요 →']]);
  today.getRange(T.DATE_CELL).setFormula('=TODAY()').setNumberFormat('yyyy. m. d').setBackground(T.YELLOW);
  today.getRange(T.DONE_CELL).insertCheckboxes().setBackground(T.YELLOW);
  today.getRange('A2').setFontWeight('bold'); today.getRange('D2').setFontWeight('bold').setHorizontalAlignment('right');
  today.getRange('A3').setValue('출하자 · 품종 · 규격 · 수량 · 매입단가와, 거래처별로 나간 상자 수를 적어요. F열(남은 수량)은 저절로 계산돼요.').setFontColor('#5B6475');
  today.getRange(4, 1, 1, 6).setValues([['출하자', '품종', '규격', '수량', '매입단가', '남은 수량']]).setFontWeight('bold').setBackground(T.HEAD).setFontColor(T.HEAD_INK);
  today.getRange(T.FIRST_ROW, 1, T.ROWS - T.FIRST_ROW + 1, T.ITEM_COLS).setBackground(T.YELLOW);
  today.getRange(T.FIRST_ROW, 4, T.ROWS - T.FIRST_ROW + 1, 3).setNumberFormat('#,##0');
  today.setFrozenRows(4);
  today.setColumnWidths(1, 6, 100);
  today.getRange(T.FIRST_ROW, 1, 3, 5).setValues([
    ['예시', '설향', '0.5kg 2등', 40, 7800],
    ['예시', '조생귤', '5kg L', 30, 5000],
    ['예시', '골드키위', '3kg 25개', 20, 11000]
  ]);

  var settle = ss.insertSheet(T.SETTLE, 3);
  settle.getRange(1, 1).setValue('날짜').setFontWeight('bold').setBackground(T.HEAD).setFontColor(T.HEAD_INK);
  settle.setFrozenRows(1); settle.setFrozenColumns(1);
  settle.getRange('A2:A400').setNumberFormat('yyyy. m. d');

  if (first && first.getName() !== T.HELP && first.getLastRow() === 0 && ss.getSheets().length > 4) ss.deleteSheet(first);
  syncCustomers();
  // 예시 거래처 칸 수량
  var head = today.getRange(4, 1, 1, today.getLastColumn()).getValues()[0];
  var ca = head.indexOf('예시 가게 A') + 1, cb = head.indexOf('예시 식당 B') + 1, cc = head.indexOf('예시 마트 C') + 1;
  if (ca && cb && cc) {
    today.getRange(T.FIRST_ROW, ca).setValue(20); today.getRange(T.FIRST_ROW, cb).setValue(10);
    today.getRange(T.FIRST_ROW + 1, ca).setValue(15); today.getRange(T.FIRST_ROW + 1, cc).setValue(15);
    today.getRange(T.FIRST_ROW + 2, cb).setValue(8);
  }
  ss.setActiveSheet(today);
  SpreadsheetApp.getUi().alert('양식을 만들었어요. 「오늘 적기」의 예시 숫자로 E2를 체크해 보세요. (예시 줄은 지우고 쓰세요)');
}

// node 시험용
if (typeof module !== 'undefined') module.exports = { T: T, tKey: tKey, customerList: customerList, groupToday: groupToday, tBlocks: tBlocks, tLastPrice: tLastPrice, makeBlock: makeBlock, settlePlan: settlePlan, columnLetter: columnLetter };
