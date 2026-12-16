/* 정산 계산 (브라우저 안에서만 돈다. 어디에도 저장하거나 보내지 않는다.)
 * - 붙여 넣은 표에서 머리줄 이름으로 열을 찾는다. 농협 화면의 실제 열 순서는 [미확인]이라 순서에 기대지 않는다.
 * - 품종·규격별 원가·판매, 순이익·이익률, 거래처별 합계, 카톡 영수증 글을 만든다.
 * 순이익 = 판 금액 − 판 것의 매입 원가(평균 매입 단가 × 판 수량) − 기타 비용. 이익률 = 순이익 ÷ 판 금액.
 */
(function (root) {
  'use strict';

  // 열 이름 → 역할. 이름은 공백·괄호를 빼고 비교한다 ("낙찰 단가(원)" → "낙찰단가")
  var ROLES = {
    date: ['경매일', '낙찰일', '거래일', '정산일', '출고일', '판매일', '일자', '날짜', '경락일'],
    item: ['품목', '품목명'],
    variety: ['품종', '품종명', '품명', '상품명', '상품'],
    spec: ['규격', '단위', '포장', '중량', '포장단위', '규격단위', '단량'],
    shipper: ['출하자', '출하주', '생산자', '출하지', '산지', '원산지', '출하업체'],
    // 12/13 통합(D3 A3-7): '상호' 머리줄 판매 장부도 거래처로 ('업체명'은 '출하업체명'과 헷갈려 뺌)
    customer: ['거래처', '거래처명', '판매처', '매출처', '고객', '고객명', '받는곳', '납품처', '상호', '상호명', '거래업체'],
    qty: ['수량', '낙찰수량', '판매수량', '출고수량', '경락수량', '물량', '개수', '상자', '상자수', '박스'],
    price: ['단가', '낙찰단가', '낙찰가', '경락가', '경락단가', '판매단가', '판매가', '출고단가'],
    amount: ['금액', '낙찰금액', '경락금액', '판매금액', '출고금액', '합계금액', '총금액', '총액', '대금', '매입금액']
  };
  var ROLE_NAMES = {
    date: '날짜', item: '품목', variety: '품종', spec: '규격', shipper: '출하자', customer: '거래처',
    qty: '수량', price: '단가', amount: '금액', ignore: '안 씀'
  };
  var TOTAL_WORDS = /^(합계|소계|총계|계|총합|누계|합|총합계|전체합계)$/;   // 12/13 통합(D3 A3-8): 총합계·전체합계 ('총 합계'는 띄어쓰기를 빼고 비교)

  function normHead(s) {
    return String(s || '').replace(/\[[^\]]*\]|\([^)]*\)|（[^）]*）/g, '').replace(/[\s·:：]/g, '');
  }

  function roleOf(head) { var x = roleInfo(head); return x ? x.role : null; }
  function roleInfo(head) {
    var h = normHead(head);
    if (!h) return null;
    var best = null, bestLen = 0;
    Object.keys(ROLES).forEach(function (role) {
      ROLES[role].forEach(function (w) {
        if (h === w && w.length + 100 > bestLen) { best = role; bestLen = w.length + 100; }
        else if (h.indexOf(w) >= 0 && w.length > bestLen && bestLen < 100) { best = role; bestLen = w.length; }
      });
    });
    return best ? { role: best, exact: bestLen >= 100 } : null;
  }

  // 12/16 점검: '1만5천' '1.6만' '만육천' '4만'(돈), '5박스' '20상자'(수량)도 읽는다. 애매한 것('1만5')은 못 읽음(NaN)으로 둬 경고가 뜨게
  var KDIG = { '영': 0, '공': 0, '일': 1, '이': 2, '삼': 3, '사': 4, '오': 5, '육': 6, '륙': 6, '칠': 7, '팔': 8, '구': 9 };
  function parseNum(s) {
    var t = String(s == null ? '' : s).replace(/[,\s원₩]/g, '').replace(/^\((.*)\)$/, '-$1');
    if (/^-?\d+(\.\d+)?$/.test(t)) return Number(t);
    var u = t.match(/^(-?\d+(?:\.\d+)?)(?:박스|상자|개|짝|팩|봉|망|단|통|송이)$/);
    if (u) return Number(u[1]);
    if (!/[만천백]/.test(t)) return NaN;
    t = t.replace(/[영공일이삼사오육륙칠팔구]/g, function (c) { return KDIG[c]; });
    var m = t.match(/^(-)?(?:(\d+(?:\.\d+)?)?(만))?(?:(\d+(?:\.\d+)?)?(천))?(?:(\d+)?(백))?(\d+)?$/);
    if (!m || !(m[3] || m[5] || m[7])) return NaN;
    var last = m[7] ? 2 : m[5] ? 3 : 4;   // 끝 단위 뒤에 붙은 숫자는 자리 수가 맞아야 함 (1만5000 O, 1만5 X)
    if (m[8] && m[8].length !== last) return NaN;
    var one = function (x, on) { return on ? (x == null || x === '' ? 1 : Number(x)) : 0; };
    var v = one(m[2], m[3]) * 10000 + one(m[4], m[5]) * 1000 + one(m[6], m[7]) * 100 + (m[8] ? Number(m[8]) : 0);
    v = Math.round(v * 100) / 100;
    return m[1] ? -v : v;
  }

  function cleanCell(s) { return String(s == null ? '' : s).replace(/ /g, ' ').replace(/\s+/g, ' ').trim(); }

  // 붙여 넣은 글 → 칸 나누기. 웹 표를 복사하면 보통 탭으로 나뉜다. 안 되면 2칸 이상 공백, 그다음 '한 줄에 한 칸'.
  function splitTable(text) {
    var lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
    while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
    if (lines.some(function (l) { return l.indexOf('\t') >= 0; })) {
      return { how: '탭', rows: lines.map(function (l) { return l.split('\t').map(cleanCell); }) };
    }
    if (lines.some(function (l) { return /\S\s{2,}\S/.test(l); })) {
      return { how: '띄어쓰기 여러 칸', rows: lines.map(function (l) { return l.trim().split(/\s{2,}/).map(cleanCell); }) };
    }
    // 휴대폰에서 표를 복사하면 한 칸이 한 줄씩 올 때가 있다: 머리줄 이름이 연달아 나오는 곳을 찾아 그 개수만큼 묶는다
    var t = lines.map(cleanCell);
    for (var i = 0; i < t.length; i++) {
      var k = 0;
      while (i + k < t.length && roleOf(t[i + k])) k++;
      if (k >= 3) {
        var rows = [t.slice(i, i + k)];
        var rest = t.slice(i + k).filter(function (x) { return x !== ''; });
        for (var j = 0; j < rest.length; j += k) rows.push(rest.slice(j, j + k));
        return { how: '한 줄에 한 칸', rows: rows };
      }
    }
    return { how: '한 칸', rows: t.map(function (x) { return [x]; }) };
  }

  // 머리줄 찾기: 알아본 열 이름이 가장 많은 줄 (3개 이상)
  function findHeader(rows) {
    var best = -1, bestN = 0;
    for (var i = 0; i < Math.min(rows.length, 40); i++) {
      var n = 0, seen = {};
      rows[i].forEach(function (c) { var r = roleOf(c); if (r && !seen[r]) { seen[r] = 1; n++; } });
      if (n > bestN) { bestN = n; best = i; }
    }
    return bestN >= 3 ? best : -1;
  }

  // 머리줄 → 열마다 역할. 같은 역할을 두 열이 다투면 이름이 더 꼭 맞는 열(똑같은 이름 > 들어 있는 이름)이,
  // 같으면 앞의 열이 가져간다 (12/13 통합·D3 A3-14: '공제금액'·'품목코드'가 앞에 와도 '낙찰금액'·'품목'을 고름)
  function guessMapping(header) {
    var used = {}, win = {};
    header.forEach(function (h, i) {
      var x = roleInfo(h);
      if (!x) return;
      var sc = x.exact ? 2 : 1;
      if (!win[x.role] || sc > win[x.role].sc) win[x.role] = { i: i, sc: sc };
    });
    var map = header.map(function (h, i) {
      var x = roleInfo(h);
      if (x && win[x.role].i === i) { used[x.role] = 1; return x.role; }
      return 'ignore';
    });
    // 품종 열이 없고 품목 열만 있으면 품목을 품종처럼 쓴다
    if (!used.variety && used.item) map = map.map(function (r) { return r === 'item' ? 'variety' : r; });
    return map;
  }

  function needs(kind) {
    return kind === 'sale' ? ['customer', 'variety', 'qty'] : ['variety', 'qty'];
  }

  function missingRoles(mapping, kind) {
    var miss = needs(kind).filter(function (r) { return mapping.indexOf(r) < 0; });
    if (mapping.indexOf('amount') < 0 && mapping.indexOf('price') < 0) miss.push('amount');
    return miss;
  }

  // 12/14 대전공판장 외상판매내역서: '크기'(39개)·'품질'(M·2L·1등) 열이 따로 있다. 값이 다르면 원가도 달라서
  //   (감귤 M 9,000원 / 2L 4,500원) 규격 뒤에 붙여 따로 묶는다. 사람이 '안 씀'으로 둔 열만 쓴다. '없음'·'무등'은 뺀다.
  var EXTRA_SPEC = /^(크기|크기등급|품질|등급|계급|과수|사이즈)$/;
  var EMPTY_SPEC = /^(없음|무|무등|-|—|－)$/;
  function specText(header, map, col, cells) {
    var parts = [];
    if (col.spec != null) {
      var sv = cleanCell(cells[col.spec]);
      // '중량(kg)' 열의 숫자만 적힌 칸은 10.0 → 10kg
      if (/^\d+(\.\d+)?$/.test(sv) && /kg/i.test(header[col.spec] || '') ) sv = String(Number(sv)) + 'kg';
      if (sv && !EMPTY_SPEC.test(sv)) parts.push(sv);
    }
    header.forEach(function (hd, i) {
      if (map[i] !== 'ignore' || !EXTRA_SPEC.test(normHead(hd))) return;
      var x = cleanCell(cells[i]);
      if (x && !EMPTY_SPEC.test(x)) parts.push(x);
    });
    return parts.join(' ');
  }

  // 표 읽기. kind: 'buy'(낙찰 내역) | 'sale'(판 것). mapping 을 주면 그대로 쓴다(사람이 고른 것).
  function readTable(text, kind, mapping) {
    var sp = splitTable(text);
    var rows = sp.rows;
    var h = findHeader(rows);
    var header = h >= 0 ? rows[h] : null;
    var width = rows.reduce(function (a, r) { return Math.max(a, r.length); }, 0);
    if (!header) { header = []; for (var c = 0; c < width; c++) header.push('열' + (c + 1)); }
    var map = mapping && mapping.length === header.length ? mapping.slice() : (h >= 0 ? guessMapping(header) : header.map(function () { return 'ignore'; }));
    var out = { how: sp.how, headerFound: h >= 0, header: header, mapping: map, rows: [], skipped: [], totals: [], warnings: [], blank: 0 };
    out.missing = missingRoles(map, kind);
    var col = {};
    map.forEach(function (r, i) { if (r !== 'ignore' && col[r] == null) col[r] = i; });
    var body = rows.slice(h + 1);
    body.forEach(function (cells, n) {
      var raw = cells.join(' | ');
      if (!cells.some(function (x) { return x !== ''; })) return;
      var get = function (r) { return col[r] == null ? '' : cleanCell(cells[col[r]]); };
      var first = cleanCell(cells[0]);
      var v = get('variety');
      // '[합계]'처럼 괄호로 싼 합계 줄도 (normHead는 괄호 속을 지워서 따로 본다)
      var unwrap = function (x) { return String(x).replace(/[\[\]()（）<>〈〉【】\s]/g, ''); };
      if (TOTAL_WORDS.test(normHead(v)) || TOTAL_WORDS.test(normHead(first)) || TOTAL_WORDS.test(normHead(get('item'))) || TOTAL_WORDS.test(unwrap(first))) {
        var ta = parseNum(get('amount'));
        out.totals.push({ line: raw, amount: ta, qty: parseNum(get('qty')) });
        return;
      }
      if (out.missing.length) { out.skipped.push({ line: raw, why: '열을 다 고르지 않음' }); return; }
      var qty = parseNum(get('qty')), price = parseNum(get('price')), amount = parseNum(get('amount'));
      // 시트의 빈 양식 줄(품종 없고 수량·금액이 비었거나 0)은 못 읽은 줄로 세지 않고 조용히 넘긴다
      if (!v && !(qty > 0) && !(price > 0) && !(amount > 0)) { out.blank++; return; }
      if (!v) { out.skipped.push({ line: raw, why: '품종이 비었음' }); return; }
      if (!isFinite(qty)) { out.skipped.push({ line: raw, why: '수량을 숫자로 못 읽음' }); return; }
      var flag = null;
      if (!isFinite(amount)) {
        if (!isFinite(price)) { out.skipped.push({ line: raw, why: '금액·단가가 없음' }); return; }
        amount = qty * price;
      } else if (isFinite(price) && Math.abs(qty * price - amount) > 1) {
        flag = '수량×단가(' + fmt(qty * price) + ')와 금액(' + fmt(amount) + ')이 달라요. 금액을 씁니다';
      }
      if (!isFinite(price)) price = qty ? amount / qty : NaN;
      if (qty === 0 && !flag) flag = '수량이 0이에요';   // 12/13 통합(D3 A3-10)
      out.rows.push({ n: n + 1, line: raw, date: get('date'), item: get('item'), variety: v, spec: specText(header, map, col, cells),
        shipper: get('shipper'), customer: get('customer'), qty: qty, price: price, amount: amount, flag: flag, _cells: cells });
    });
    // 낙찰(매입) 표에 거래처 이름 열(예: 도마·송촌)이 있고 그 칸에 나간 상자 수가 적혀 있으면, 거래처별 나간 수량으로 읽는다
    out.split = kind === 'buy' && !out.missing.length ? findSplitCols(header, map, out.rows) : [];
    out.rows.forEach(function (r) {
      if (out.split.length) {
        r.out = {};
        out.split.forEach(function (sc) { var q = parseNum(cleanCell(r._cells[sc.col])); if (q > 0) r.out[sc.name] = q; });
      }
      delete r._cells;
    });
    out.sum = out.rows.reduce(function (a, r) { return a + r.amount; }, 0);
    out.qtySum = out.rows.reduce(function (a, r) { return a + r.qty; }, 0);
    return out;
  }

  // 거래처 수량 열 찾기: 이름이 있고, 다른 뜻(품종·수량 등)이 아니며, 칸이 모두 비었거나 0 이상 그 줄 수량 이하의 정수, 하나는 0보다 큼
  // 남은·재고·합계·단가·금액 같은 열 이름은 빼고, 이름 없는 열(시트의 남은 수량·나간 합계 칸)도 뺀다
  var SPLIT_BAN = /(남은|재고|잔량|잔고|합계|소계|총|누계|비고|메모|수수료|운임|하차|금액|단가|가격|등급|과수|번호|순번|^no$|^계$)/i;
  function findSplitCols(header, map, rows) {
    var found = [];
    header.forEach(function (hd, i) {
      var name = cleanCell(hd);
      if (!name || map[i] !== 'ignore' || roleOf(name) || SPLIT_BAN.test(normHead(name)) || /^열\d+$/.test(name)) return;
      var any = false, ok = rows.length > 0;
      rows.forEach(function (r) {
        if (!ok) return;
        var t = cleanCell(r._cells[i]);
        if (t === '') return;
        var q = parseNum(t);
        if (!isFinite(q) || q < 0 || Math.round(q) !== q || q > r.qty + 1e-9) { ok = false; return; }
        if (q > 0) any = true;
      });
      if (ok && any) found.push({ col: i, name: name });
    });
    return found;
  }

  // 거래처 수량 열 → 판 것 줄 (거래처·품종·규격이 같으면 수량을 합침. 단가는 상인이 넣는다)
  function splitSales(buyTable) {
    var out = [], idx = {};
    if (!buyTable || !buyTable.split || !buyTable.split.length) return out;
    buyTable.split.forEach(function (sc) {
      buyTable.rows.forEach(function (r) {
        var q = r.out && r.out[sc.name];
        if (!q) return;
        var k = sc.name + '|' + keyOf(r.variety, r.spec);
        if (idx[k] == null) { idx[k] = out.length; out.push({ customer: sc.name, key: keyOf(r.variety, r.spec), variety: r.variety, spec: r.spec, qty: 0 }); }
        out[idx[k]].qty += q;
      });
    });
    return out;
  }

  // 품종·규격 맞춰 보기용 열쇠: 공백 빼고, '.5kg' → '0.5kg', 'KG' → 'kg'
  function normSpec(s) { return String(s || '').toLowerCase().replace(/\s+/g, '').replace(/(^|[^0-9])\.(\d)/g, '$10.$2'); }
  function normVar(s) { return String(s || '').toLowerCase().replace(/\s+/g, ''); }
  function keyOf(v, s) { return normVar(v) + '|' + normSpec(s); }

  // 낙찰 내역 → 품종·규격 묶음
  function groupBuys(buyRows) {
    var groups = [], idx = {};
    buyRows.forEach(function (r) {
      var k = keyOf(r.variety, r.spec);
      if (idx[k] == null) { idx[k] = groups.length; groups.push({ key: k, variety: r.variety, spec: r.spec, item: r.item, boughtQty: 0, boughtAmt: 0, lines: 0, soldQty: 0, soldAmt: 0 }); }
      var g = groups[idx[k]];
      g.boughtQty += r.qty; g.boughtAmt += r.amount; g.lines++;
    });
    return { groups: groups, idx: idx };
  }

  // 판 것의 품종·규격이 낙찰 내역에 없을 때 비슷한 후보 (한쪽 이름이 다른 쪽을 품고, 규격이 같으면 위로)
  function candidates(sale, groups) {
    var v = normVar(sale.variety), s = normSpec(sale.spec);
    return groups.map(function (g) {
      var gv = normVar(g.variety), score = 0;
      if (gv === v) score += 4; else if (gv && v && (gv.indexOf(v) >= 0 || v.indexOf(gv) >= 0)) score += 3;
      if (normSpec(g.spec) === s) score += 2;
      return { key: g.key, score: score, label: g.variety + (g.spec ? ' ' + g.spec : '') };
    }).filter(function (c) { return c.score >= 3; }).sort(function (a, b) { return b.score - a.score; });
  }

  // 전체 계산. sales: [{customer, variety, spec, qty, price, amount}], aliases: {판매열쇠: 낙찰묶음열쇠} (사람이 고른 것)
  function settle(buyRows, sales, otherCost, aliases, pending) {
    aliases = aliases || {};
    var G = groupBuys(buyRows);
    // 판 것 한 줄이 낙찰 내역의 어느 품종·규격인지 (못 찾으면 null)
    function findGroup(s) {
      var sk = keyOf(s.variety, s.spec);
      var gk = G.idx[sk] != null ? sk : (aliases[sk] && G.idx[aliases[sk]] != null ? aliases[sk] : null);
      if (gk == null && !s.spec) {
        var same = G.groups.filter(function (g) { return normVar(g.variety) === normVar(s.variety); });
        if (same.length === 1) gk = same[0].key;
      }
      return gk;
    }
    var unmatched = [], matchedAmt = 0, soldCost = 0, allSaleAmt = 0, customers = [], cidx = {};
    sales.forEach(function (s, i) {
      allSaleAmt += s.amount;
      var ck = s.customer || '(거래처 없음)';
      if (cidx[ck] == null) { cidx[ck] = customers.length; customers.push({ name: ck, lines: [], total: 0, matchedAmt: 0, cost: 0, unmatchedAmt: 0, _keys: [] }); }
      var c = customers[cidx[ck]];
      c.lines.push(s); c.total += s.amount;
      c._keys.push(null);
      var sk = keyOf(s.variety, s.spec);
      // 판 것에 규격을 안 적었고 낙찰 내역에 그 품종이 한 규격뿐이면 그것으로 (findGroup)
      var gk = findGroup(s);
      if (gk == null) { unmatched.push({ i: i, sale: s, key: sk, candidates: candidates(s, G.groups) }); c.unmatchedAmt += s.amount; return; }
      c._keys[c._keys.length - 1] = gk;
      var g = G.groups[G.idx[gk]];
      g.soldQty += s.qty; g.soldAmt += s.amount;
      matchedAmt += s.amount;
    });
    // 12/16 점검: 단가를 아직 안 넣은 주문도 나간 물건이라 남은 수량에서 뺀다 (돈 계산에는 안 들어감)
    (pending || []).forEach(function (p) {
      if (!(p.qty > 0)) return;
      var gk = findGroup(p); if (gk == null) return;
      var g = G.groups[G.idx[gk]]; g.pendQty = (g.pendQty || 0) + p.qty;
    });
    var boughtAmt = 0, over = [];
    G.groups.forEach(function (g) {
      g.avgCost = g.boughtQty ? g.boughtAmt / g.boughtQty : 0;
      g.soldCost = g.soldQty * g.avgCost;
      g.pendQty = g.pendQty || 0;
      g.remainQty = g.boughtQty - g.soldQty - g.pendQty;
      g.margin = g.soldAmt - g.soldCost;
      boughtAmt += g.boughtAmt;
      soldCost += g.soldCost;
      if (g.remainQty < 0) over.push(g);
    });
    // 거래처마다 판 것의 매입 원가 (품종·규격 평균 낙찰 단가 × 판 수량). 글자가 달라 못 맞춘 줄은 빼고 셈
    customers.forEach(function (c) {
      c.lines.forEach(function (s, j) {
        var gk = c._keys[j];
        if (gk == null) return;
        c.matchedAmt += s.amount; c.cost += s.qty * G.groups[G.idx[gk]].avgCost;
      });
      c.margin = c.matchedAmt - c.cost;
      c.rate = c.matchedAmt ? c.margin / c.matchedAmt : 0;
      delete c._keys;
    });
    var other = isFinite(otherCost) ? otherCost : 0;
    var profit = matchedAmt - soldCost - other;
    return {
      groups: G.groups, customers: customers, unmatched: unmatched, over: over,
      boughtAmt: boughtAmt, buyLineSum: buyRows.reduce(function (a, r) { return a + r.amount; }, 0),
      soldAmt: matchedAmt, allSaleAmt: allSaleAmt, unmatchedAmt: allSaleAmt - matchedAmt,
      soldCost: soldCost, other: other, profit: profit, rate: matchedAmt ? profit / matchedAmt : 0
    };
  }

  function fmt(n) { return Math.round(n).toLocaleString('ko-KR'); }
  function fmtQty(n) { return (Math.round(n * 100) / 100).toLocaleString('ko-KR'); }

  function receipt(customer, dateLabel, pending) {
    var L = ['[영수증] ' + dateLabel + ' ' + customer.name];
    pending = pending || [];
    customer.lines.forEach(function (s) {
      // 12/13 통합(D3 A3-10): 단가를 셀 수 없으면(수량 0) 'NaN원' 대신 수량·금액만
      L.push('- ' + s.variety + (s.spec ? ' ' + s.spec : '') + ' ' + (isFinite(s.price) && s.qty ? fmtQty(s.qty) + ' × ' + fmt(s.price) + '원 = ' : '수량 ' + fmtQty(s.qty) + ' · 금액 ') + fmt(s.amount) + '원');
    });
    // 12/16 점검: 단가를 아직 안 넣은 줄도 빠뜨리지 않고 '단가 미정'으로 적는다
    pending.forEach(function (p) { L.push('- ' + p.variety + (p.spec ? ' ' + p.spec : '') + ' ' + fmtQty(p.qty) + '상자 · 단가 미정'); });
    L.push('합계 ' + fmt(customer.total) + '원' + (pending.length ? ' (단가 미정 ' + pending.length + '줄은 빼고)' : ''));
    return L.join('\n');
  }

  // AI 설명에 보낼 '그날 숫자'. 모든 숫자는 위 settle() 결과에서만 가져온다 (AI는 이 숫자를 설명만 한다).
  // extra: { day: 'YYYY-MM-DD', buy: readTable 결과, sale: readTable 결과(붙여 넣은 판매 표, 없으면 null) }
  var LIMIT = { groups: 60, customers: 60, checks: 30 };
  function r0(n) { return Math.round(n || 0); }
  function r2(n) { return Math.round((n || 0) * 100) / 100; }
  function pct(n) { return Math.round((n || 0) * 1000) / 10; }
  function cut(s, n) { s = String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; }
  function aiFacts(r, extra) {
    extra = extra || {};
    var groups = r.groups.slice(0, LIMIT.groups).map(function (g, i) {
      return { id: 'P' + (i + 1), name: cut(g.variety + (g.spec ? ' ' + g.spec : ''), 40),
        boughtQty: r2(g.boughtQty), boughtAmt: r0(g.boughtAmt), avgCost: r0(g.avgCost),
        soldQty: r2(g.soldQty), soldAmt: r0(g.soldAmt), soldCost: r0(g.soldCost), margin: r0(g.margin),
        rate: g.soldAmt ? pct(g.margin / g.soldAmt) : 0, remainQty: r2(g.remainQty) };
    });
    var customers = r.customers.slice(0, LIMIT.customers).map(function (c, i) {
      return { id: 'C' + (i + 1), name: cut(c.name, 40), lines: c.lines.length, soldAmt: r0(c.total),
        matchedAmt: r0(c.matchedAmt), cost: r0(c.cost), margin: r0(c.margin), rate: pct(c.rate), unmatchedAmt: r0(c.unmatchedAmt) };
    });
    var checks = [];
    var add = function (what, text) { if (checks.length < LIMIT.checks) checks.push({ id: 'X' + (checks.length + 1), what: what, text: cut(text, 120) }); };
    r.unmatched.forEach(function (u) {
      add('글자 다름', '판 것 「' + u.sale.variety + (u.sale.spec ? ' ' + u.sale.spec : '') + '」(' + u.sale.customer + ', ' + fmt(u.sale.amount) + '원)이 낙찰 내역 품종·규격과 글자가 달라 순이익에서 뺐어요');
    });
    if (extra.noPrice && extra.noPrice.lines) add('단가 없음', '2번에 단가를 아직 안 넣은 판 것 ' + extra.noPrice.lines + '줄(나간 수량 ' + fmtQty(extra.noPrice.qty) + ')은 판 금액·원가·순이익에 안 들어갔어요');
    r.over.forEach(function (g) {
      add('수량 안 맞음', g.variety + (g.spec ? ' ' + g.spec : '') + ': 산 ' + fmtQty(g.boughtQty) + ', 판 ' + fmtQty(g.soldQty) + ' (산 것보다 많이 팖)');
    });
    [['낙찰 내역', extra.buy], ['판매 표', extra.sale]].forEach(function (pair) {
      var t = pair[1];
      if (!t || t.missing && t.missing.length) return;
      t.rows.forEach(function (row) { if (row.flag) add('금액 다름', pair[0] + ' ' + row.variety + (row.spec ? ' ' + row.spec : '') + ': ' + row.flag); });
      (t.totals || []).forEach(function (tt) {
        if (isFinite(tt.amount) && r0(tt.amount) !== r0(t.sum)) add('합계 다름', pair[0] + ' 합계 줄 ' + fmt(tt.amount) + '원과 읽은 줄의 합 ' + fmt(t.sum) + '원이 달라요');
      });
      if (t.skipped && t.skipped.length) add('못 읽은 줄', pair[0] + '에서 못 읽어서 뺀 줄 ' + t.skipped.length + '개');
    });
    return {
      day: /^\d{4}-\d{2}-\d{2}$/.test(extra.day || '') ? extra.day : '',
      sum: { soldAmt: r0(r.soldAmt), soldCost: r0(r.soldCost), profit: r0(r.profit), rate: pct(r.rate), boughtAmt: r0(r.boughtAmt),
        other: r0(r.other), unmatchedAmt: r0(r.unmatchedAmt), groups: r.groups.length, customers: r.customers.length },
      groups: groups, customers: customers, checks: checks,
      cut: { groups: r.groups.length > LIMIT.groups, customers: r.customers.length > LIMIT.customers }
    };
  }

  // 12/14: 공판장 외상판매내역서 아래쪽 '미수금 현황' (전일잔액·판매금액·회수금액·이자금액·금일잔액).
  //   rows: 표 칸 배열. 없으면 null. 숫자끼리 맞는지(전일 + 판매 + 이자 − 회수 = 금일)도 본다.
  function ledger(rows) {
    for (var i = 0; i < rows.length - 1; i++) {
      var hd = rows[i].map(function (c) { return normHead(c); });
      var at = function (w) { return hd.indexOf(w); };
      if (at('전일잔액') < 0 || at('금일잔액') < 0) continue;
      var v = function (w) { var k = at(w); return k < 0 ? NaN : parseNum(cleanCell(rows[i + 1][k])); };
      var L = { prev: v('전일잔액'), sold: v('판매금액'), paid: v('회수금액'), interest: v('이자금액'), now: v('금일잔액'), limit: v('한도금액') };
      if (!isFinite(L.prev) || !isFinite(L.now)) return null;
      L.calc = L.prev + (isFinite(L.sold) ? L.sold : 0) + (isFinite(L.interest) ? L.interest : 0) - (isFinite(L.paid) ? L.paid : 0);
      L.ok = Math.abs(L.calc - L.now) < 1;
      return L;
    }
    return null;
  }

  // 12/14: 오정 경매 평균과 비교. 상인 숫자는 보내지 않고, 품목 이름표(js/live-items.js)에서 키만 찾는다.
  // 규격의 무게: '10kg 39개' → 10, '0.5kg 상자' → 0.5, '500g' → 0.5. 없으면 NaN (비교하지 않음)
  function kgOf(s) {
    var t = String(s || '').replace(/,/g, '');
    var m = /(\d+(?:\.\d+)?|\.\d+)\s*(kg|㎏|키로|킬로)/i.exec(t);
    if (m) return parseFloat(m[1]);
    m = /(\d+(?:\.\d+)?)\s*(g|그램)(?![a-z])/i.exec(t);
    return m ? parseFloat(m[1]) / 1000 : NaN;
  }
  // 품종(또는 품목) 이름 → 이름표 [키, 이름, 상위 품목]. alias: 시장 말 → 이름표 이름 (js/item-alias.js)
  // 같은 이름이 여럿이면 상위 품목이 item 과 같은 것, 그래도 여럿이면 고르지 않는다 (짐작하지 않음).
  function siseKey(variety, item, list, alias) {
    alias = alias || {};
    var pick = function (name, parentOnly) {
      var n = normVar(alias[name] || alias[normVar(name)] || name);
      if (!n) return null;
      var hit = (list || []).filter(function (e) { return normVar(e[1]) === n && (!parentOnly || !e[2]); });
      if (hit.length > 1 && item) { var same = hit.filter(function (e) { return normVar(e[2]) === normVar(item); }); if (same.length) hit = same; }
      var keys = {}; hit.forEach(function (e) { keys[e[0]] = 1; });
      return Object.keys(keys).length === 1 ? { key: hit[0][0], name: hit[0][1], parent: hit[0][2] || '' } : null;
    };
    return pick(variety) || (item ? pick(item, true) : null);
  }
  // 낙찰 묶음 하나와 오정 기록 줄들 [{variety, unit, avg, qty}] 맞추기. 무게(kg)가 같은 줄만, 품목 전체 키면 품종 이름도 같은 줄만.
  //   → { ok, avg(물량 가중 평균), qty, units, diff, pct } 또는 { ok:false, why }
  function siseMatch(g, hit, rows) {
    if (!hit) return { ok: false, why: '시세 이름표에 없는 품목이에요' };
    var kg = kgOf(g.spec);
    if (!isFinite(kg)) return { ok: false, why: '규격에 무게(kg)가 없어 같은 상자인지 몰라요' };
    if (!rows || !rows.length) return { ok: false, why: '그날 오정 경매 기록이 없어요' };
    var whole = !hit.parent;   // 품목 전체(예: 사과) 키
    var same = rows.filter(function (r) {
      if (kgOf(r.unit) !== kg || !(r.qty > 0) || !isFinite(r.avg)) return false;
      return !whole || normVar(g.variety) === normVar(hit.name) || normVar(r.variety) === normVar(g.variety);
    });
    if (!same.length) return { ok: false, why: '그날 오정에 같은 무게(' + fmtQty(kg) + 'kg) 기록이 없어요' };
    var q = 0, sum = 0, units = {};
    same.forEach(function (r) { q += r.qty; sum += r.avg * r.qty; units[r.unit] = 1; });
    var avg = sum / q, diff = g.avgCost - avg;
    return { ok: true, avg: avg, qty: q, units: Object.keys(units), diff: diff, pct: avg ? diff / avg : 0 };
  }

  root.Settle = {
    ROLES: ROLES, ROLE_NAMES: ROLE_NAMES, roleOf: roleOf, parseNum: parseNum, splitTable: splitTable,
    readTable: readTable, missingRoles: missingRoles, settle: settle, receipt: receipt, keyOf: keyOf,
    fmt: fmt, fmtQty: fmtQty, findHeader: findHeader, aiFacts: aiFacts, splitSales: splitSales, ledger: ledger,
    kgOf: kgOf, siseKey: siseKey, siseMatch: siseMatch
  };
})(typeof window !== 'undefined' ? window : globalThis);
