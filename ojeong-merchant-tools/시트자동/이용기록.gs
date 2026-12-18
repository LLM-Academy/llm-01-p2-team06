// 오늘 오정 — 이용 데이터 받는 시트 (12/17, docs/intent/ojeong-usage-data-sheet.md)
//   운영자 구글 계정의 새 시트에 붙여 넣는 Apps Script. 설치 순서는 시트자동/이용기록_설치안내.md
//   사이트 서버(/api/usage)가 거른 묶음을 POST 로 보내면 탭 4개에 한 줄씩 쌓는다:
//     쓴 기록   : 시각 | 화면 | 누른 것 | 휴대폰 종류 | 익명 번호 | 카카오 닉네임
//     관심 흐름 : 시각 | 화면 | 한 일 | 품목 | 익명 번호 | 카카오 닉네임
//     거래 흐름 : 정산 날짜 | 품목 | 규격 | 산 수량 | 산 값(평균 단가) | 판 수량 | 판 값(평균 단가) | 이익(쓴 돈 빼기 전) | 보낸 시각 | 익명 번호 | 카카오 닉네임
//     로그인    : 시각 | 카카오 닉네임 | 들어온 방법 | 기기   (12/18, docs/intent/ojeong-login-visible.md)
//       사이트 서버가 로그인에 성공한 순간(카카오·시범 코드)에만 req.login 을 붙여 보낸다. 회원번호는 오지 않는다.
//       들어온 방법은 '카카오'·'시범 코드' 둘, 기기는 '아이폰'·'안드로이드'·'컴퓨터' 셋 말고는 빈칸.
//       이 탭은 첫 로그인 기록 때 저절로 생긴다 (이미 있는 세 탭은 그대로).
//   카카오 닉네임 (12/17, docs/intent/ojeong-usage-nickname.md): 사이트 서버가 로그인 표(서명된 쿠키)에서만 꺼내 붙인다.
//     로그인 안 함·시범 코드는 빈칸. 칸은 맨 끝에 붙였다 (운영 중인 시트의 열 순서를 바꾸지 않으려고).
//     이미 있는 탭은 첫 기록 때 머리줄 끝에 '카카오 닉네임'을 채워 넣는다 (그 전 줄은 그대로, 닉네임 칸만 비어 있음).
//   여기서도 한 번 더 거른다: 정해 둔 칸만 쓰고, 글 칸의 전화번호·계좌처럼 보이는 숫자·메일·주소는 지운다.
//   연결 코드는 이 시트의 스크립트 속성에만 저장한다 (시트 칸에 안 남김). 사이트 서버의 Vercel 환경변수 USAGE_SHEET_CODE 와 같아야 쓴다.

var TABS = {
  use: { name: '쓴 기록', head: ['시각', '화면', '누른 것', '휴대폰 종류', '익명 번호', '카카오 닉네임'] },
  interest: { name: '관심 흐름', head: ['시각', '화면', '한 일', '품목', '익명 번호', '카카오 닉네임'] },
  trade: { name: '거래 흐름', head: ['정산 날짜', '품목', '규격', '산 수량', '산 값(평균 단가)', '판 수량', '판 값(평균 단가)', '이익(쓴 돈 빼기 전)', '보낸 시각', '익명 번호', '카카오 닉네임'] },
  login: { name: '로그인', head: ['시각', '카카오 닉네임', '들어온 방법', '기기'] }
};
var HOW = ['카카오', '시범 코드'], DEVICES = ['아이폰', '안드로이드', '컴퓨터'];
var MAX_EVENTS = 60;

// ---------- 거르기 (사이트 js/usage-clean.js 와 같은 규칙) ----------
var CUT = [
  /https?:\/\/\S+|www\.\S+/gi,
  /[^\s@]+@[^\s@]+\.[^\s@]+/g,
  /\d[\d,]{5,}\d/g,
  /\d{2,6}(?:[-\s]\d{2,8}){2,}/g,
  /\+?82[-.\s]?\d{1,2}[-.\s)]*\d{3,4}[-.\s]*\d{4}/g,
  /0\d{1,2}[-.\s)]*\d{3,4}[-.\s]*\d{4}/g
];
function cleanText(s, max) {
  s = String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, ' ');
  CUT.forEach(function (re) { s = s.replace(re, ' '); });
  s = s.replace(/[<>"'`=]/g, ' ').replace(/\s+/g, ' ').trim();
  if (s.length > max) s = s.slice(0, max).trim();
  return s;
}
function cleanNum(n, digits) {
  if (n === '' || n == null) return '';
  n = Number(n);
  if (!isFinite(n) || Math.abs(n) > 1e10) return '';
  var k = Math.pow(10, digits || 0);
  return Math.round(n * k) / k;
}
// 휴대폰 시계가 틀려도 시트 시각이 엉뚱하지 않게: 받은 때와 이틀 넘게 차이 나면 받은 때로
function cleanTime(t, now) {
  var d = typeof t === 'string' && /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(t) ? new Date(t) : null;
  if (!d || isNaN(d.getTime()) || Math.abs(d.getTime() - now.getTime()) > 2 * 86400000) return now;
  return d;
}
function cleanAnon(a) { return typeof a === 'string' && /^[a-z0-9]{8,16}$/.test(a) ? a : ''; }
function cleanDate(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) ? String(s) : ''; }

// 받은 묶음 → 탭별 줄 (node 시험에서도 부름)
function toRows(req, now) {
  now = now || new Date();
  var anon = cleanAnon(req.anon), device = cleanText(req.device, 40), nick = cleanText(req.nick, 30);
  var out = { use: [], interest: [], trade: [], login: [] };
  if (req.login && typeof req.login === 'object') {
    var how = HOW.indexOf(req.login.how) >= 0 ? req.login.how : '';
    var dev = DEVICES.indexOf(req.login.device) >= 0 ? req.login.device : '';
    if (how) out.login.push([now, how === '시범 코드' ? '' : nick, how, dev]);
  }
  (Array.isArray(req.events) ? req.events.slice(0, MAX_EVENTS) : []).forEach(function (e) {
    if (!e || typeof e !== 'object') return;
    var t = cleanTime(e.t, now), screen = cleanText(e.screen, 12);
    if (e.tab === 'use') {
      var what = cleanText(e.what, 40);
      if (what) out.use.push([t, screen, what, device, anon, nick]);
    } else if (e.tab === 'interest') {
      var kind = cleanText(e.kind, 12), item = cleanText(e.item, 20);
      if (kind && item) out.interest.push([t, screen, kind, item, anon, nick]);
    } else if (e.tab === 'trade') {
      var date = cleanDate(e.date), name = cleanText(e.item, 20);
      var bq = cleanNum(e.buyQty, 2), sq = cleanNum(e.sellQty, 2);
      if (date && name && (bq !== '' || sq !== '')) out.trade.push([date, name, cleanText(e.spec, 20), bq, cleanNum(e.buyPrice, 0), sq, cleanNum(e.sellPrice, 0), cleanNum(e.profit, 0), t, anon, nick]);
    }
  });
  return out;
}

// ---------- 시트 ----------
function onOpen() {
  SpreadsheetApp.getUi().createMenu('오늘 오정 이용 기록')
    .addItem('탭 만들기', 'makeTabs')
    .addItem('연결 코드 정하기', 'setUsageCode')
    .addToUi();
}
// 시트에 붙은 스크립트면 그 시트, 따로 만든 스크립트면 스크립트 속성 SHEET_ID 의 시트 (웹 앱에선 활성 시트가 없을 수 있음)
function book() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (ss) return ss;
  var id = PropertiesService.getScriptProperties().getProperty('SHEET_ID') || '';
  if (!id) throw new Error('스크립트 속성 SHEET_ID 에 시트 ID 를 넣어 주세요');
  return SpreadsheetApp.openById(id);
}
function tabOf(ss, key) {
  var T = TABS[key], sh = ss.getSheetByName(T.name);
  if (!sh) {
    sh = ss.insertSheet(T.name);
    sh.getRange(1, 1, 1, T.head.length).setValues([T.head]).setFontWeight('bold').setBackground('#F3EFE6');
    sh.setFrozenRows(1);
    if (key === 'trade') {
      sh.getRange('A:A').setNumberFormat('yyyy-mm-dd');
      sh.getRange('D:H').setNumberFormat('#,##0.##');
      sh.getRange('I:I').setNumberFormat('yyyy-mm-dd hh:mm:ss');
    } else sh.getRange('A:A').setNumberFormat('yyyy-mm-dd hh:mm:ss');
  } else fillHead(sh, T.head);
  return sh;
}
// 이미 있는 탭: 머리줄이 새 칸보다 짧으면 모자란 칸만 끝에 채운다 (있는 머리줄·기존 줄은 그대로)
function fillHead(sh, head) {
  var have = sh.getLastColumn();
  if (have >= head.length) return;
  sh.getRange(1, have + 1, 1, head.length - have).setValues([head.slice(have)]).setFontWeight('bold').setBackground('#F3EFE6');
}
function makeTabs() {
  var ss = book();
  Object.keys(TABS).forEach(function (k) { tabOf(ss, k); });
  SpreadsheetApp.getUi().alert('「쓴 기록」「관심 흐름」「거래 흐름」「로그인」 탭을 만들었어요. 다음은 메뉴의 「연결 코드 정하기」예요.');
}
function setUsageCode() {
  var ui = SpreadsheetApp.getUi();
  var r = ui.prompt('연결 코드', '사이트 서버(Vercel 환경변수 USAGE_SHEET_CODE)에 넣을 코드를 정해 주세요 (영문 · 숫자 12자 이상).', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var code = String(r.getResponseText() || '').trim();
  if (!/^[A-Za-z0-9]{12,60}$/.test(code)) { ui.alert('영문 · 숫자로 12자 이상 넣어 주세요.'); return; }
  PropertiesService.getScriptProperties().setProperty('USAGE_CODE', code);
  ui.alert('저장했어요', '이 코드를 Vercel 환경변수 USAGE_SHEET_CODE 에,\n웹 앱 주소(배포 → 배포 관리 → 웹 앱 URL, 끝이 /exec)를 USAGE_SHEET_URL 에 넣어 주세요.', ui.ButtonSet.OK);
}

// ---------- 사이트 서버가 부르는 문: 웹 앱 (배포: 나로 실행, 모든 사용자) ----------
function doGet() { return json({ ok: true, app: '오늘 오정 이용 기록', need: 'POST' }); }
function doPost(e) {
  var out;
  try {
    var req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var want = PropertiesService.getScriptProperties().getProperty('USAGE_CODE') || '';
    if (!want) out = { ok: false, why: '시트에서 「오늘 오정 이용 기록 → 연결 코드 정하기」를 먼저 해 주세요' };
    else if (String(req.code || '') !== want) out = { ok: false, why: '연결 코드가 맞지 않아요' };
    else out = writeRows(toRows(req, new Date()));
  } catch (err) {
    out = { ok: false, why: '시트에서 처리하지 못했어요: ' + (err && err.message ? err.message : err) };
  }
  return json(out);
}
function json(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function writeRows(rows) {
  var ss = book();
  // 웹 앱으로 부르면 getDocumentLock() 은 null (12/17 실제 배포에서 확인) → 스크립트 잠금
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { ok: false, why: '시트가 바빠요' };
  try {
    var n = {};
    Object.keys(TABS).forEach(function (k) {
      n[k] = rows[k].length;
      if (!rows[k].length) return;
      var sh = tabOf(ss, k);
      sh.getRange(sh.getLastRow() + 1, 1, rows[k].length, TABS[k].head.length).setValues(rows[k]);
    });
    return { ok: true, wrote: n };
  } finally {
    lock.releaseLock();
  }
}

// node 시험용 (Apps Script 에서는 module 이 없어 건너뜀)
if (typeof module !== 'undefined') module.exports = { TABS: TABS, toRows: toRows, cleanText: cleanText, doPost: doPost, writeRows: writeRows };
