// 오늘 오정 · 정산 시트 자동 채우기 (구글 시트 Apps Script) — 12/15
// 의도: docs/intent/ojeong-sheet-auto-fill.md
//
// 무엇을 하나
//   날짜 탭(예: 12.15)에 출고 수량만 적고 메뉴 '오늘 오정 → 이 날짜 탭 → 거래처 탭 채우기'를 누르면
//   ① 수량이 있는 거래처 탭 끝에 그날 덩어리(날짜 줄 · 품목 줄 · 합계 · 미수 · 총합계)가 생기고
//   ② 과일정산 탭의 그날 · 그 거래처 칸에 새 합계 줄을 가리키는 수식이 들어간다.
//   덩어리 모양은 그 거래처 탭의 '바로 앞 덩어리'를 그대로 본뜬다 (탭마다 칸 모양이 달라서).
//
// 지키는 것
//   - 쓰기 전에 무엇을 만들지 보여 주고 '예'를 눌러야 쓴다.
//   - 같은 날짜 덩어리가 이미 있으면 그 거래처는 건너뛴다 (두 번 눌러도 두 번 안 생김).
//   - 과일정산 칸에 이미 무엇이 있으면 덮어쓰지 않는다.
//   - 판매 단가는 정하지 않는다: 같은 거래처 · 같은 품종 · 규격의 지난 단가를 노랗게 넣고, 없으면 빨갛게 비워 둔다.
//   - 계산은 시트 수식이 한다 (금액 = 수량 × 단가 등 앞 덩어리 수식을 그대로 씀).
//
// 아래 '계산 부분'은 시트를 만지지 않는 순수 함수라, 컴퓨터에서 node 로 시험한다 (tests/sheet-auto-test.mjs).

var SETTINGS_SHEET = '자동설정';
var SETTLE_SHEET = '과일정산';
var LABELS = ['합계', '미수', '총합계'];
// 12/12 사본 기록을 맞대어 본 짝 [확인: 줄마다 수량이 같음] / 짐작 — 사장님 확인 필요
var DEFAULT_MAP = [
  ['관저', '자명문', '', '12/12 기록으로 확인'],
  ['관저추가', '자명문', '', '12/12 기록으로 확인 (관저와 같은 줄은 합침)'],
  ['도마', '백구', '', '12/12 기록으로 확인'],
  ['송촌', '정직한(송촌점)', '', '12/12 기록으로 확인'],
  ['송촌추가', '정직한(송촌점)', '', '짐작 — 사장님 확인'],
  ['먹도', '먹거리도마', '', '12/12 기록으로 확인'],
  ['대청188번', '대청188번', '', '12/12 기록으로 확인'],
  ['대청188', '대청188번', '', '짐작 — 사장님 확인'],
  ['대청137번', '대청137번', '대전137번', '짐작 — 사장님 확인'],
  ['구룡', '구룡상회', '', '짐작 — 사장님 확인'],
  ['아빠', '', '', '어느 탭인지 모름 — 비워 두면 건너뜀'],
  ['293번(정완)', '', '', '어느 탭인지 모름'],
  ['농협290번', '', '', '어느 탭인지 모름'],
  ['농협78번', '', '', '어느 탭인지 모름'],
  ['먹도로스', '', '', '로스는 손으로 (건너뜀)']
];
// 날짜 탭은 상자, 거래처 탭은 개로 적는 품종 (12/12: 아보카도 18과 10상자 → 거래처 탭 180개) [확인]
var DEFAULT_COUNT_ITEMS = ['아보카도'];

// ======================= 계산 부분 (시트를 만지지 않음) =======================

function norm(s) { return String(s == null ? '' : s).replace(/\s+/g, ''); }
function num(x) {
  if (typeof x === 'number') return isFinite(x) ? x : 0;
  var t = String(x == null ? '' : x).replace(/[₩,\s원]/g, '');
  if (!t || !/^-?\d+(\.\d+)?$/.test(t)) return 0;
  return Number(t);
}
function pad(n) { return (n < 10 ? '0' : '') + n; }
function isDateObj(v) { return Object.prototype.toString.call(v) === '[object Date]' && !isNaN(v.getTime()); }

// 칸 값 → 'YYYY-MM-DD' (날짜가 아니면 '')
function dateKey(v) {
  if (isDateObj(v)) return v.getFullYear() + '-' + pad(v.getMonth() + 1) + '-' + pad(v.getDate());
  if (typeof v === 'number' && v > 30000 && v < 80000) {   // 시트 날짜 숫자 (1899-12-30부터 날 수)
    var d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 864e5);
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  }
  var m = String(v == null ? '' : v).trim().match(/^(\d{4})\s*[.\-\/]\s*(\d{1,2})\s*[.\-\/]\s*(\d{1,2})\.?$/);
  return m ? m[1] + '-' + pad(+m[2]) + '-' + pad(+m[3]) : '';
}

// 날짜 탭 이름 '12.15' → 'YYYY-MM-DD'. 오늘보다 이틀 넘게 뒤면 작년으로 본다
function dateFromTabName(name, today) {
  var m = String(name || '').trim().match(/^(\d{1,2})\s*[.\/]\s*(\d{1,2})$/);
  if (!m) return '';
  var mo = +m[1], d = +m[2];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return '';
  var y = today.getFullYear();
  if (new Date(y, mo - 1, d).getTime() > today.getTime() + 2 * 864e5) y -= 1;
  return y + '-' + pad(mo) + '-' + pad(d);
}

// 날짜 탭 읽기: 머리줄(1줄)에서 칸을 이름으로 찾는다 (탭마다 칸이 끼고 빠져서 글자 위치를 믿지 않음)
function parseDaily(values) {
  var head = (values[0] || []).map(norm);
  var col = function (test) { for (var i = 0; i < head.length; i++) if (test(head[i])) return i; return -1; };
  var c = {
    shipper: col(function (h) { return h.indexOf('출하자') >= 0; }),
    variety: col(function (h) { return h.indexOf('품종') >= 0; }),
    spec: col(function (h) { return h.indexOf('규격') === 0; }),
    qty: col(function (h) { return h === '수량'; }),
    cost: col(function (h) { return h.indexOf('단가') === 0; })
  };
  if (c.variety < 0 || c.qty < 0 || c.cost < 0) return { error: '날짜 탭 머리줄에서 품종 · 수량 · 단가 칸을 못 찾았어요' };
  var customers = [];
  for (var i = c.cost + 1; i < head.length; i++) if (head[i]) customers.push({ col: i, name: String(values[0][i]).trim(), key: head[i] });
  var lots = [];
  for (var r = 1; r < values.length; r++) {
    var row = values[r] || [];
    var variety = String(row[c.variety] == null ? '' : row[c.variety]).trim();
    if (!variety) continue;
    var out = {};
    var any = false;
    customers.forEach(function (cu) { var q = num(row[cu.col]); if (q) { out[cu.key] = q; any = true; } });
    if (!any) continue;
    lots.push({ row: r + 1, shipper: c.shipper >= 0 ? String(row[c.shipper] == null ? '' : row[c.shipper]).trim() : '',
      variety: variety, spec: String(row[c.spec] == null ? '' : row[c.spec]).trim(), cost: num(row[c.cost]), out: out });
  }
  return { cols: c, customers: customers, lots: lots };
}

// 거래처 칸 → 거래처 탭으로 모으기. 같은 입고 줄이 같은 탭의 두 칸(관저 · 관저추가)에 있으면 한 줄로 합친다.
function groupForCustomers(parsed, settings) {
  var map = {};
  (settings.map || []).forEach(function (m) { if (norm(m[0])) map[norm(m[0])] = String(m[1] || '').trim(); });
  var countItems = (settings.countItems || []).map(norm).filter(Boolean);
  var tabs = {}, order = [], skipped = {};
  parsed.lots.forEach(function (lot) {
    var per = {};
    Object.keys(lot.out).forEach(function (k) {
      var tab = map[k];
      if (!tab) {
        var name = (parsed.customers.filter(function (cu) { return cu.key === k; })[0] || { name: k }).name;
        skipped[name] = (skipped[name] || 0) + lot.out[k];
        return;
      }
      per[tab] = (per[tab] || 0) + lot.out[k];
    });
    Object.keys(per).forEach(function (tab) {
      var qty = per[tab], note = '';
      var cnt = countItems.some(function (it) { return norm(lot.variety).indexOf(it) >= 0; }) && String(lot.spec).match(/(\d+)\s*과/);
      if (cnt) { qty = qty * Number(cnt[1]); note = '상자 ' + per[tab] + ' × ' + cnt[1] + '개'; }
      if (!tabs[tab]) { tabs[tab] = []; order.push(tab); }
      tabs[tab].push({ shipper: lot.shipper, variety: lot.variety, spec: lot.spec, qty: qty, cost: lot.cost, lotRow: lot.row, note: note });
    });
  });
  return { tabs: tabs, order: order, skipped: skipped };
}

function labelOf(row) { var l = norm(row && row[4]); return LABELS.indexOf(l) >= 0 ? l : ''; }
function isHeaderRow(row) { return !!(row && dateKey(row[0]) && norm(row[2])); }

// 거래처 탭의 날짜 덩어리들 찾기 (줄 번호는 1부터)
function findBlocks(values) {
  var blocks = [], cur = null;
  for (var r = 1; r <= values.length; r++) {
    var row = values[r - 1] || [];
    if (isHeaderRow(row)) { cur = { header: r, key: dateKey(row[0]), items: [], tail: {}, tailRows: [] }; blocks.push(cur); continue; }
    if (!cur) continue;
    var lab = labelOf(row);
    if (lab) { cur.tail[lab] = r; cur.tailRows.push(r); continue; }
    if (cur.tailRows.length) continue;
    if (norm(row[0]) || norm(row[1])) cur.items.push(r);
  }
  blocks.forEach(function (b) {
    b.firstItem = b.items.length ? b.items[0] : b.header + 1;
    b.lastItem = b.items.length ? b.items[b.items.length - 1] : b.header;
    b.end = b.tailRows.length ? b.tailRows[b.tailRows.length - 1] : b.lastItem;
  });
  return blocks;
}

// 본뜰 품목 줄의 칸 역할: G칸부터 수량 복사 · 원가(입력 숫자) · 수식
function analyzeTemplate(vals, fms) {
  var qty = num(vals[3]);
  var roles = [], costCol = -1;
  for (var c = 0; c < Math.max(vals.length, fms.length); c++) {
    var f = fms[c] || '';
    if (c < 6) { roles.push(c === 5 && f ? 'formula' : 'base'); continue; }
    if (f) roles.push('formula');
    else if (typeof vals[c] === 'number' || num(vals[c])) {
      if (num(vals[c]) === qty) roles.push('qty');
      else { roles.push('cost'); if (costCol < 0) costCol = c; }
    } else roles.push('');
  }
  return { roles: roles, costCol: costCol, width: roles.length };
}

// 수식 안 줄 번호 옮기기. rangeFix(r1, r2) 가 [n1, n2] 를 주면 범위를 통째로 바꾼다.
function shiftFormula(f, mapRow, rangeFix) {
  if (!f || f.charAt(0) !== '=') return f;
  var out = f;
  // 범위(F30:F47): 앞 덩어리 품목 범위면 새 품목 범위로, 아니면 두 끝을 따로 옮김
  out = out.replace(/(^|[^A-Za-z0-9_'!])(\$?[A-Z]{1,3})(\$?)(\d+):(\$?[A-Z]{1,3})(\$?)(\d+)/g, function (all, pre, c1, a1, r1, c2, a2, r2) {
    var fix = rangeFix ? rangeFix(Number(r1), Number(r2)) : null;
    if (fix) return pre + c1 + a1 + fix[0] + ':' + c2 + a2 + fix[1];
    return pre + c1 + a1 + (a1 ? r1 : mapRow(Number(r1))) + ':' + c2 + a2 + (a2 ? r2 : mapRow(Number(r2)));
  });
  // 앞이 글자 · 숫자 · 따옴표 · ! 가 아닌 곳의 칸 주소만 (시트 이름 · 함수 이름 건드리지 않음). 이미 바꾼 범위는 다시 안 바꿈
  var parts = out.split(/("[^"]*")/);   // 글자 따옴표 안은 그대로
  for (var i = 0; i < parts.length; i += 2) {
    parts[i] = parts[i].replace(/(^|[^A-Za-z0-9_'!:$])(\$?)([A-Z]{1,3})(\$?)(\d+)(?!\d|:|\()/g, function (all, pre, a, col, abs, r) {
      if (abs) return all;
      return pre + a + col + mapRow(Number(r));
    });
  }
  return parts.join('');
}

// 지난 판매 단가: 아래(최근)부터 같은 품종 · 규격. 같은 출하자를 먼저.
function lastPrice(values, blocks, item) {
  var v = norm(item.variety), s = norm(item.spec), sh = norm(item.shipper), any = null;
  for (var b = blocks.length - 1; b >= 0; b--) {
    var bl = blocks[b];
    for (var i = bl.items.length - 1; i >= 0; i--) {
      var row = values[bl.items[i] - 1];
      if (norm(row[0]) === '로스' || norm(row[1]) !== v || norm(row[2]) !== s) continue;
      var p = num(row[4]);
      if (!(p > 0)) continue;
      if (norm(row[0]) === sh) return { price: p, key: bl.key };
      if (!any) any = { price: p, key: bl.key };
    }
  }
  return any;
}

// 거래처 탭 하나에 붙일 덩어리 계획. values/formulas = 탭 전체(1줄부터), startRow = 붙일 첫 줄
function planBlock(values, formulas, items, key, startRow) {
  var blocks = findBlocks(values);
  if (!blocks.length) return { skip: '앞 덩어리가 없어 모양을 몰라요 (손으로 한 번 만든 뒤 다시 눌러 주세요)' };
  for (var i = 0; i < blocks.length; i++) if (blocks[i].key === key) return { skip: '이 날짜 덩어리가 이미 있어요 (건너뜀)' };
  var last = blocks[blocks.length - 1];
  if (last.key > key) return { skip: '더 뒤 날짜(' + last.key + ') 덩어리가 이미 있어 끝에 붙이지 않았어요' };
  if (!items.length) return { skip: '줄이 없어요' };
  var tpl = -1;
  for (var b = blocks.length - 1; b >= 0 && tpl < 0; b--) {
    for (var k = 0; k < blocks[b].items.length; k++) {
      var rr = blocks[b].items[k];
      if (norm(values[rr - 1][0]) !== '로스' && num(values[rr - 1][3])) { tpl = rr; break; }
    }
  }
  if (tpl < 0) return { skip: '본뜰 품목 줄이 없어요' };
  var t = analyzeTemplate(values[tpl - 1], formulas[tpl - 1] || []);
  // 꼬리(합계 · 미수 · 총합계) 본보기: 세 줄이 다 있는 가장 최근 덩어리. 손으로 만든 덩어리가 '총합계'만 있을 때가 있어서 (12/15 사본 백구 12/14)
  var tb = last;
  for (var q = blocks.length - 1; q >= 0; q--) { var bq = blocks[q]; if (bq.tail['합계'] && bq.tail['미수'] && bq.tail['총합계']) { tb = bq; break; } }
  var tailW = 0;
  tb.tailRows.forEach(function (r) { tailW = Math.max(tailW, (values[r - 1] || []).length); });
  var headW = (values[last.header - 1] || []).length;
  var W = Math.max(t.width, 6, tailW, headW);

  var header = startRow, first = startRow + 1, lastItemRow = startRow + items.length;
  var tailMap = {};
  tb.tailRows.forEach(function (r, i) { tailMap[r] = lastItemRow + 1 + i; });
  var rows = [], marks = [];
  var blank = function () { var a = []; for (var c = 0; c < W; c++) a.push(''); return a; };

  // 날짜 줄: 앞 덩어리 날짜 줄 그대로 + 날짜만 바꿈
  var h = blank(), hv = values[last.header - 1] || [], hf = formulas[last.header - 1] || [];
  for (var c = 0; c < W; c++) h[c] = hf[c] ? hf[c] : (hv[c] == null ? '' : hv[c]);
  var p = key.split('-');
  h[0] = { date: [Number(p[0]), Number(p[1]), Number(p[2])] };
  rows.push(h);

  // 품목 줄
  var tv = values[tpl - 1], tf = formulas[tpl - 1] || [];
  var total = 0, priced = 0;
  items.forEach(function (it, i) {
    var r = first + i, row = blank();
    var mapTpl = function (x) { return x === tpl ? r : x; };
    row[0] = it.shipper; row[1] = it.variety; row[2] = it.spec; row[3] = it.qty;
    var price = '';
    if (t.costCol < 0) {                                       // 백구처럼 원가 칸이 없는 탭: 단가 = 매입단가
      if (it.cost > 0) price = it.cost;
      else marks.push({ row: r, col: 5, color: '#F8C9C4', note: '날짜 탭에 매입단가가 없어요 — 단가를 넣어 주세요' });
    } else {
      var lp = lastPrice(values, blocks, it);
      var day = lp ? lp.key.slice(5).replace('-', '/') : '';
      if (lp && !(it.cost > 0 && lp.price < it.cost)) { price = lp.price; marks.push({ row: r, col: 5, color: '#FFF2B3', note: '지난 단가(' + day + ') — 확인해 주세요' }); }
      else if (lp) marks.push({ row: r, col: 5, color: '#F8C9C4', note: '지난 단가 ' + won(lp.price) + '(' + day + ')가 오늘 원가 ' + won(it.cost) + '보다 낮아 비워 뒀어요 — 판매 단가를 넣어 주세요' });
      else marks.push({ row: r, col: 5, color: '#F8C9C4', note: '지난 단가가 없어요 — 판매 단가를 넣어 주세요' });
    }
    row[4] = price;
    if (price !== '') { total += price * it.qty; priced++; }
    for (var c = 5; c < W; c++) {
      var role = t.roles[c] || '';
      if (c === 5) row[c] = tf[5] ? shiftFormula(tf[5], mapTpl) : '=E' + r + '*D' + r;
      else if (role === 'formula') row[c] = shiftFormula(tf[c], mapTpl);
      else if (role === 'qty') row[c] = it.qty;
      else if (role === 'cost') row[c] = it.cost;
    }
    if (it.note) marks.push({ row: r, col: 4, color: '', note: it.note });
    rows.push(row);
  });

  // 합계 · 미수 · 총합계: 앞 덩어리 꼬리를 본떠 줄 번호를 옮김
  var odd = false;
  var mapRow = function (x) {
    if (tailMap[x]) return tailMap[x];
    if (x === tb.header) return header;
    if (x >= tb.firstItem && x <= tb.lastItem) odd = true;      // 꼬리 수식이 품목 줄 하나를 가리킴 → 모양이 특이
    if (x < tb.header || tb !== last) {                          // 그 앞 덩어리의 꼬리 → 바로 앞 덩어리의 같은 꼬리
      var lab = labelOf(values[x - 1]);
      if (lab && last.tail[lab]) return last.tail[lab];
    }
    return x;
  };
  var rangeFix = function (a, b) { return a >= tb.firstItem && b <= tb.lastItem && a <= b ? [first, lastItemRow] : null; };
  tb.tailRows.forEach(function (r, i) {
    var row = blank(), v = values[r - 1] || [], f = formulas[r - 1] || [];
    odd = false;
    for (var c = 0; c < W; c++) row[c] = f[c] ? shiftFormula(f[c], mapRow, rangeFix) : (v[c] == null ? '' : v[c]);
    if (odd) marks.push({ row: lastItemRow + 1 + i, col: 5, color: '', note: '앞 덩어리 모양이 달라 이 줄 수식을 확인해 주세요' });
    rows.push(row);
  });

  return { startRow: startRow, width: W, rows: rows, marks: marks, header: header, firstItem: first, lastItem: lastItemRow,
    sumRow: tailMap[tb.tail['합계']] || tailMap[tb.tail['총합계']] || 0, formatFrom: { header: last.header, item: tpl, tail: tb.tailRows.slice() },
    total: total, priced: priced, count: items.length };
}

// 과일정산 칸 수식 계획: 그 날짜 줄 × 그 거래처 칸이 비어 있을 때만
function planSettleLinks(values, formulas, key, sums, fallbackNames) {
  var head = values[0] || [], width = head.length;
  var dateRow = 0;
  for (var r = 2; r <= values.length; r++) if (dateKey(values[r - 1][0]) === key) { dateRow = r; break; }
  var links = [], notes = [];
  Object.keys(sums).forEach(function (tab) {
    if (!(sums[tab] > 0)) { notes.push(tab + ': 합계 줄을 못 찾아 과일정산은 비워 뒀어요'); return; }
    var col = -1, best = 0;
    var re = new RegExp("^=\\s*'?" + tab.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&') + "'?!");
    for (var c = 1; c < width; c++) {
      var n = 0;
      for (var r2 = 1; r2 < formulas.length; r2++) if (re.test(String((formulas[r2] || [])[c] || ''))) n++;
      if (n > best) { best = n; col = c; }
    }
    if (col < 0) {
      var want = norm(fallbackNames[tab] || tab);
      for (var c2 = 1; c2 < width; c2++) if (norm(head[c2]) === want) { col = c2; break; }
    }
    if (col < 0) { notes.push(tab + ': 과일정산에서 칸을 못 찾았어요 (설정 탭 C칸에 과일정산 이름을 적어 주세요)'); return; }
    if (!dateRow) { notes.push(tab + ': 과일정산에 ' + key + ' 날짜 줄이 없어요'); return; }
    var cell = (values[dateRow - 1] || [])[col], cf = (formulas[dateRow - 1] || [])[col];
    if ((cell !== '' && cell != null) || cf) { notes.push(tab + ': 과일정산 칸에 이미 값이 있어 그대로 뒀어요'); return; }
    links.push({ row: dateRow, col: col + 1, formula: "='" + tab + "'!F" + sums[tab] });
  });
  return { links: links, notes: notes, dateRow: dateRow };
}

function won(n) { return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '원'; }

// ======================= 시트 부분 (Apps Script) =======================

function onOpen() {
  SpreadsheetApp.getUi().createMenu('오늘 오정')
    .addItem('이 날짜 탭 → 거래처 탭 채우기', 'fillCustomerTabs')
    .addItem('설정 탭 열기', 'openSettings')
    .addItem('사이트(휴대폰) 연결 코드 정하기', 'setSiteCode')
    .addToUi();
}

// 12/15 사이트 합치기 (docs/intent/ojeong-sheet-site-merge.md): 휴대폰 사이트에서 이 시트를 부를 때 쓰는 코드.
//   코드는 이 시트의 스크립트 속성에만 저장한다 (시트 칸 · 사이트 서버에 남기지 않음).
function setSiteCode() {
  var ui = SpreadsheetApp.getUi();
  var r = ui.prompt('사이트 연결 코드', '휴대폰 사이트에서 넣을 코드를 정해 주세요 (영문 · 숫자 6자 이상).', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var code = String(r.getResponseText() || '').trim();
  if (!/^[A-Za-z0-9]{6,40}$/.test(code)) { ui.alert('영문 · 숫자로 6자 이상 넣어 주세요.'); return; }
  PropertiesService.getScriptProperties().setProperty('SITE_CODE', code);
  // 주소는 ScriptApp.getService().getUrl() 이 아니라 배포 관리의 웹 앱 URL 을 써야 함 (12/15 사본 시험: getUrl 주소는 열리지 않음)
  ui.alert('저장했어요', '사이트 정산 화면 → 「구글 시트로 장부를 쓰면」에 이 코드와 웹 앱 주소를 넣어 주세요.\n\n' +
    '웹 앱 주소: Apps Script → 배포 → 배포 관리 → 웹 앱 URL (끝이 /exec)', ui.ButtonSet.OK);
}

function openSettings() {
  var ss = SpreadsheetApp.getActive();
  var sh = ss.getSheetByName(SETTINGS_SHEET) || makeSettings(ss);
  ss.setActiveSheet(sh);
}

function makeSettings(ss) {
  var sh = ss.insertSheet(SETTINGS_SHEET);
  sh.getRange(1, 1, 1, 4).setValues([['날짜 탭 칸 이름', '거래처 탭 이름', '과일정산 칸 이름 (비우면 자동)', '메모']]).setFontWeight('bold');
  sh.getRange(2, 1, DEFAULT_MAP.length, 4).setValues(DEFAULT_MAP);
  sh.getRange(1, 6).setValue('상자 → 개로 바꾸는 품종').setFontWeight('bold');
  sh.getRange(2, 6, DEFAULT_COUNT_ITEMS.length, 1).setValues(DEFAULT_COUNT_ITEMS.map(function (x) { return [x]; }));
  sh.setColumnWidths(1, 4, 170);
  sh.setColumnWidth(6, 190);
  return sh;
}

function readSettings(ss) {
  var sh = ss.getSheetByName(SETTINGS_SHEET);
  if (!sh) return null;
  var v = sh.getDataRange().getValues();
  var map = [], fallback = {}, countItems = [];
  for (var r = 1; r < v.length; r++) {
    if (norm(v[r][0]) && norm(v[r][1])) { map.push([v[r][0], v[r][1]]); if (norm(v[r][2])) fallback[String(v[r][1]).trim()] = String(v[r][2]).trim(); }
    if (norm(v[r][5])) countItems.push(String(v[r][5]).trim());
  }
  return { map: map, fallback: fallback, countItems: countItems };
}

// 한 날짜 탭으로 만들 것 계획 (쓰지 않음). 메뉴와 사이트가 같이 씀
function planDay(ss, daily, key, settings) {
  var parsed = parseDaily(daily.getDataRange().getValues());
  if (parsed.error) return { error: parsed.error };
  var g = groupForCustomers(parsed, settings);
  var plans = [], lines = [], skips = [];
  g.order.forEach(function (tab) {
    var sh = ss.getSheetByName(tab);
    if (!sh) { skips.push(tab + ': 이런 이름의 탭이 없어요'); return; }
    var lastRow = sh.getLastRow(), lastCol = Math.max(sh.getLastColumn(), 6);
    var rng = sh.getRange(1, 1, Math.max(lastRow, 1), lastCol);
    var plan = planBlock(rng.getValues(), rng.getFormulas(), g.tabs[tab], key, lastRow + 1);
    if (plan.skip) { skips.push(tab + ': ' + plan.skip); return; }
    plans.push({ tab: tab, sh: sh, plan: plan });
    lines.push({ tab: tab, count: plan.count, empty: plan.count - plan.priced, total: plan.total });
  });
  var skippedCols = Object.keys(g.skipped).map(function (k) { return k + ' ' + g.skipped[k]; });
  return { key: key, tab: daily.getName(), plans: plans, lines: lines, skips: skips, skippedCols: skippedCols };
}

// 계획대로 쓰기 + 과일정산 수식. 남길 말(notes)을 돌려줌
function writeDay(ss, day, settings) {
  var sums = {};
  day.plans.forEach(function (p) { writeBlock(p.sh, p.plan); sums[p.tab] = p.plan.sumRow; });
  SpreadsheetApp.flush();
  var notes = [];
  var settle = ss.getSheetByName(SETTLE_SHEET);
  if (settle) {
    var sr = settle.getDataRange();
    var link = planSettleLinks(sr.getValues(), sr.getFormulas(), day.key, sums, settings.fallback);
    link.links.forEach(function (l) { settle.getRange(l.row, l.col).setFormula(l.formula); });
    notes = link.notes;
    if (link.links.length) notes.unshift('과일정산 ' + link.links.length + '칸에 수식을 넣었어요');
  } else notes.push('「' + SETTLE_SHEET + '」 탭이 없어 과일정산은 건너뛰었어요');
  return notes;
}

function dayMessage(day) {
  var lines = day.lines.map(function (l) { return '· ' + l.tab + ' ' + l.count + '줄' + (l.empty ? ' (단가 빈 줄 ' + l.empty + ')' : '') + ' 어림 ' + won(l.total); });
  return day.key + ' 날짜 탭으로 만들 것\n\n' + (lines.join('\n') || '(만들 덩어리가 없어요)') +
    (day.skips.length ? '\n\n건너뜀\n· ' + day.skips.join('\n· ') : '') +
    (day.skippedCols.length ? '\n\n설정에 없는 칸(손으로 해 주세요): ' + day.skippedCols.join(', ') : '');
}

function fillCustomerTabs() {
  var ss = SpreadsheetApp.getActive(), ui = SpreadsheetApp.getUi();
  var daily = ss.getActiveSheet();
  var key = dateFromTabName(daily.getName(), new Date());
  if (!key) { ui.alert('날짜 탭(예: 12.15)을 연 다음에 눌러 주세요.'); return; }
  var settings = readSettings(ss);
  if (!settings) {
    makeSettings(ss);
    ui.alert('처음이라 「' + SETTINGS_SHEET + '」 탭을 만들었어요.\n날짜 탭 칸 이름과 거래처 탭 이름이 맞는지 확인한 뒤, 날짜 탭으로 돌아와 다시 눌러 주세요.');
    return;
  }
  var lock = LockService.getDocumentLock();
  if (!lock.tryLock(20000)) { ui.alert('다른 사람이 지금 채우는 중이에요. 잠시 뒤에 다시 눌러 주세요.'); return; }
  try {
    var day = planDay(ss, daily, key, settings);
    if (day.error) { ui.alert(day.error); return; }
    var msg = dayMessage(day);
    if (!day.plans.length) { ui.alert(msg); return; }
    if (ui.alert('거래처 탭 채우기', msg + '\n\n노란 칸 = 지난 단가를 넣어 둔 곳, 빨간 칸 = 단가를 넣어야 하는 곳.\n이대로 만들까요?', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
    var notes = writeDay(ss, day, settings);
    ui.alert('끝났어요', day.plans.length + '개 거래처 탭에 덩어리를 만들었어요.\n' + notes.join('\n') +
      '\n\n노란 · 빨간 단가 칸을 확인해 주세요. 잘못 만들었으면 파일 → 버전 기록에서 되돌릴 수 있어요.', ui.ButtonSet.OK);
  } finally {
    lock.releaseLock();
  }
}

// ---------- 사이트(휴대폰)에서 부르는 문: 웹 앱 (배포: 나로 실행, 모든 사용자) ----------
//   POST { code, date: 'YYYY-MM-DD', action: 'preview' | 'write' } → JSON
//   코드가 맞아야만 읽고 쓴다. 쓰기는 미리 보기와 같은 계획을 다시 세워서 쓴다 (그 사이 바뀐 것을 반영).
function doGet() { return json({ ok: true, app: '오늘 오정 시트', need: 'POST' }); }
function doPost(e) {
  var out;
  try {
    var req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var want = PropertiesService.getScriptProperties().getProperty('SITE_CODE') || '';
    if (!want) out = { ok: false, why: '시트에서 「오늘 오정 → 사이트(휴대폰) 연결 코드 정하기」를 먼저 해 주세요' };
    else if (String(req.code || '') !== want) out = { ok: false, needCode: true, why: '연결 코드가 맞지 않아요' };
    else out = siteRun(req);
  } catch (err) {
    out = { ok: false, why: '시트에서 처리하지 못했어요: ' + (err && err.message ? err.message : err) };
  }
  return json(out);
}
function json(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function siteRun(req) {
  var key = /^\d{4}-\d{2}-\d{2}$/.test(String(req.date || '')) ? String(req.date) : '';
  if (!key) return { ok: false, why: '날짜를 골라 주세요' };
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var now = new Date(), daily = null;
  ss.getSheets().forEach(function (sh) { if (!daily && dateFromTabName(sh.getName(), now) === key) daily = sh; });
  if (!daily) return { ok: false, why: '시트에 ' + Number(key.slice(5, 7)) + '.' + Number(key.slice(8)) + ' 날짜 탭이 없어요' };
  var settings = readSettings(ss);
  if (!settings) return { ok: false, why: '시트에서 메뉴를 한 번 눌러 「' + SETTINGS_SHEET + '」 탭부터 만들어 주세요' };
  var lock = LockService.getDocumentLock();
  if (!lock.tryLock(20000)) return { ok: false, why: '다른 사람이 지금 채우는 중이에요. 잠시 뒤에 다시 해 주세요' };
  try {
    var day = planDay(ss, daily, key, settings);
    if (day.error) return { ok: false, why: day.error };
    var res = { ok: true, key: key, tab: day.tab, lines: day.lines, skips: day.skips, skippedCols: day.skippedCols, wrote: false, notes: [] };
    if (req.action === 'write' && day.plans.length) {
      res.notes = writeDay(ss, day, settings);
      res.wrote = true;
    }
    return res;
  } finally {
    lock.releaseLock();
  }
}

function writeBlock(sh, plan) {
  var n = plan.rows.length, W = plan.width, start = plan.startRow;
  var need = start + n - 1 - sh.getMaxRows();
  if (need > 0) sh.insertRowsAfter(sh.getMaxRows(), need);
  if (W > sh.getMaxColumns()) sh.insertColumnsAfter(sh.getMaxColumns(), W - sh.getMaxColumns());
  var fmt = SpreadsheetApp.CopyPasteType.PASTE_FORMAT;
  sh.getRange(plan.formatFrom.header, 1, 1, W).copyTo(sh.getRange(plan.header, 1, 1, W), fmt, false);
  sh.getRange(plan.formatFrom.item, 1, 1, W).copyTo(sh.getRange(plan.firstItem, 1, plan.lastItem - plan.firstItem + 1, W), fmt, false);
  plan.formatFrom.tail.forEach(function (r, i) { sh.getRange(r, 1, 1, W).copyTo(sh.getRange(plan.lastItem + 1 + i, 1, 1, W), fmt, false); });
  var vals = plan.rows.map(function (row) {
    return row.map(function (v) { return v && v.date ? new Date(v.date[0], v.date[1] - 1, v.date[2]) : v; });
  });
  sh.getRange(start, 1, n, W).setValues(vals);
  plan.marks.forEach(function (m) {
    var cell = sh.getRange(m.row, m.col);
    if (m.color) cell.setBackground(m.color);
    if (m.note) cell.setNote(m.note);
  });
}

// node 시험용 (Apps Script 에서는 module 이 없어 건너뜀)
if (typeof module !== 'undefined') module.exports = { norm: norm, num: num, dateKey: dateKey, dateFromTabName: dateFromTabName, parseDaily: parseDaily,
  groupForCustomers: groupForCustomers, findBlocks: findBlocks, analyzeTemplate: analyzeTemplate, shiftFormula: shiftFormula,
  lastPrice: lastPrice, planBlock: planBlock, planSettleLinks: planSettleLinks, DEFAULT_MAP: DEFAULT_MAP, DEFAULT_COUNT_ITEMS: DEFAULT_COUNT_ITEMS };
