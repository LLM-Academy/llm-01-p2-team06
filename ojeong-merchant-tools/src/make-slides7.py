# 12/14 멘토·강사님 피드백을 26장(src/slides6.html)에 반영해 src/slides7.html(28장)을 만든다.
# 근거: reports/멘토링피드백_1214_분석.md 2-D·3장, 12/15 사이트(알림 맞추기 · 카톡·사진 정산)
# - 1부: 경매 운영 흐름 1장 더함 (하루 앞)
# - 3부: 하루 서비스 한 바퀴 1장 더함 (표지 뒤), 시세 · 정산 장을 지금 사이트대로, 정산은 '지금 / 앞으로 끝그림'
# - '공격' → 'AI 사용자 테스트 · AI 검토', '하지 않는 것' → 'AI가 만들고, 사람이 확인하고 보낸다'
# - 기능 39개의 출처(src/spec.py), 자료 종류(실제 aT · 만든 예시 · 상인 1명 시트) 표시
# - 24장 현장 결과 빈칸은 그대로 (지어내지 않음)
# 실행: python3 src/make-slides7.py && python3 src/make-dawn.py && python3 src/make-share.py
import re, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
src = (ROOT / 'src/slides6.html').read_text(encoding='utf-8')
OUT = ROOT / 'src/slides7.html'

head, body_all = src.split('<body>', 1)
body, tail = body_all.rsplit('</body>', 1)
secs = re.findall(r'<section\b.*?</section>', body, re.S)
assert len(secs) == 26, len(secs)
S = {i: s for i, s in enumerate(secs, 1)}


def rep(i, old, new, count=1):
    assert old in S[i], (i, old)
    S[i] = S[i].replace(old, new, count)


IMG = '../captures/발표교체_1215/'

# ── 새 장 ① 경매 운영 흐름 (1부, 하루 앞) ──
AUCTION = '''<section class="s" style="gap:34px">
  <span class="part"><b>1</b>이야기</span><span class="tag">오늘 오정 · AX 6조</span>
  <div class="head">
    <p class="kicker">도매시장 경매는 이렇게 돈다</p>
    <h2 class="title">농가 물건이 새벽 경매를 거쳐<br>중도매인 손으로, 거기서 식당 · 과일 가게로</h2>
  </div>
  <div class="legend"><span style="--c:var(--c-data)">출하 · 경매 (도매시장법인)</span><span style="--c:var(--c-me)">중도매인 (저희가 돕는 사람)</span><span style="--c:var(--c-site)">거래처</span></div>
  <div class="flow">
    <div class="step data"><p class="who">농가 · 산지</p><p class="n">1</p><p class="what">출하</p><p class="how">송품장을 붙여 도매시장으로 보낸다</p></div><div class="arr">→</div>
    <div class="step data"><p class="who">도매시장법인</p><p class="n">2</p><p class="what">새벽 경매</p><p class="how">경매사가 품목 · 규격별로 부른다</p></div><div class="arr">→</div>
    <div class="step data"><p class="who">경매 기록</p><p class="n">3</p><p class="what">낙찰</p><p class="how">가장 높은 값을 부른 중도매인에게. 값은 aT 공공 기록으로 나온다</p></div><div class="arr">→</div>
    <div class="step me"><p class="who">중도매인</p><p class="n">4</p><p class="what">사 온 것을 나눠 판다</p><p class="how">낙찰 대금은 법인에 내고, 상자를 나눠 출고</p></div><div class="arr">→</div>
    <div class="step site"><p class="who">거래처</p><p class="n">5</p><p class="what">식당 · 과일 가게</p><p class="how">카톡으로 주문하고 물건을 받는다</p></div>
  </div>
  <div class="row" style="gap:24px;margin-top:auto">
    <div class="card grow" style="padding:24px 30px"><p class="ev">중도매인이 매일 하는 셈</p><p class="mid">오늘 얼마에 사서, 누구에게 얼마에 팔았나</p></div>
    <div class="card grow" style="padding:24px 30px"><p class="ev">공공 자료로 볼 수 있는 것</p><p class="mid">시장 · 품목별 낙찰값 (aT). 내가 산 내역은 안 나온다</p></div>
  </div>
  <p class="src">출처: 농수산물 유통 및 가격안정에 관한 법률 시행규칙 제37조의2·3 (송품장 · 판매원표), aT 경매 공공데이터 설명 (data.go.kr 15141808) · 정리: research_notes/도매시장 정산 시스템 레퍼런스/05 (12/14 확인)</p>
  <span class="pg">0</span>
</section>'''

# ── 새 장 ② 하루 서비스 한 바퀴 (3부 표지 뒤) ──
CYCLE = f'''<section class="s" style="gap:30px">
  <span class="part"><b>3</b>도구 세 개</span><span class="tag">오늘 오정 · AX 6조</span>
  <div class="row" style="gap:64px;flex:1;align-items:stretch">
    <div class="col grow" style="gap:30px">
      <div class="head">
        <p class="kicker">하루 서비스 한 바퀴</p>
        <h2 class="title">한 번 맞추면, 새벽부터 정산까지<br>휴대폰 링크 하나로</h2>
      </div>
      <div class="track" style="margin-top:20px">
        <div class="stop hot t1"><p class="time">한 번</p><p class="mid">알림 맞추기</p><p class="sm">처음에만. 내 품목 5개까지 · 받을 시간</p></div>
        <div class="stop hot t1"><p class="time">6~7시</p><p class="mid">알림 받기</p><p class="sm">내 품목 시세 표 그림</p></div>
        <div class="stop"><p class="time">오전</p><p class="mid">장사</p><p class="sm">거래처에 시세 그림 · 출고</p></div>
        <div class="stop hot t3"><p class="time">입고</p><p class="mid">릴스 올리기</p><p class="sm">사진 1~4장 → 15초 안내</p></div>
        <div class="stop hot t2"><p class="time">11시</p><p class="mid">정산</p><p class="sm">카톡 글 · 영수증 사진 → 순이익</p></div>
      </div>
      <div class="row" style="gap:22px;margin-top:auto">
        <div class="card grow" style="padding:22px 28px"><p class="ev">지금 되는 것</p><p class="mid">품목 · 시간 고르기, 표 그림 바로 보기 · 저장 · 카톡방에 올리기</p></div>
        <div class="card grow" style="padding:22px 28px"><p class="ev">다음 단계</p><p class="mid">정한 시간에 표 그림을 저절로 보내기 <span class="mark m-un">아직 없음</span></p></div>
      </div>
    </div>
    <figure class="cyc"><img src="{IMG}8_시세알림_표그림_1215.png" alt="내 품목 시세 표 그림 예시"><figcaption>알림으로 받는 표 그림 · 실제 aT 오정 경매 기록 (12/15 아침)</figcaption></figure>
  </div>
  <p class="src">출처: 사이트 alert.html (12/15). 오른쪽 표 그림은 12/15 아침 aT 공공 경매 기록으로 사이트가 만든 그대로</p>
  <span class="pg">0</span>
</section>'''

# ── 3부 ① 아침 시세: 지금 사이트대로 ──
SISE = f'''<section class="s t1" style="gap:30px">
  <span class="part"><b>3</b>도구 세 개</span><span class="tag">오늘 오정 · AX 6조</span>
  <div class="row" style="gap:56px;flex:1;align-items:stretch">
    <div class="col grow" style="gap:28px;min-width:0">
      <div class="head">
        <p class="kicker">① 아침 시세 · 실제 aT 공공 자료</p>
        <h2 class="title">내 품목만 골라 두면, 표 그림으로</h2>
      </div>
      <div class="legend"><span style="--c:var(--c-me)">상인</span><span style="--c:var(--c-site)">사이트</span><span style="--c:var(--c-data)">aT 공공 경매 기록</span></div>
      <div class="flow" style="--mh:250px">
        <div class="step me"><p class="who">상인 · 한 번</p><p class="n">1</p><p class="what">품목 · 시간 고르기</p><p class="how">과일 밖 채소도 찾기로</p></div><div class="arr">→</div>
        <div class="step data"><p class="who">aT</p><p class="n">2</p><p class="what">오정 새벽 경매 기록</p><p class="how">경매 중엔 3분마다 새로</p></div><div class="arr">→</div>
        <div class="step site"><p class="who">사이트</p><p class="n">3</p><p class="what">표 그림 만들기</p><p class="how">규격별 평균, 전날과 ▲▼</p></div><div class="arr">→</div>
        <div class="step me"><p class="who">상인</p><p class="n">4</p><p class="what">카톡방에 올리기</p><p class="how">저장 · 보낼 곳은 직접</p></div>
      </div>
      <div class="exc" style="margin-top:auto">
        <div class="ex"><p class="if">다시 열면</p><p class="then">첫 화면 · 시세 화면 맨 위에 내 품목 먼저</p></div>
        <div class="ex"><p class="if">그날 기록이 아직 없으면</p><p class="then">“오늘 오정 기록 없음”. 어제 값을 오늘처럼 보이지 않게</p></div>
        <div class="ex"><p class="if">가락까지 보고 싶으면</p><p class="then">시세 화면에서 가락 · 오정을 표 그림 한 장으로</p></div>
      </div>
    </div>
    <figure class="pfig"><img class="phone" src="{IMG}9_알림설정_화면.jpg" alt="시세 알림 맞추기 화면"><figcaption>시세 알림 맞추기 화면 (휴대폰)</figcaption></figure>
  </div>
  <span class="pg">0</span>
</section>'''

# ── 3부 ② 정산: 지금(당일 빠른 정산) + 앞으로(끝그림) ──
SETTLE = f'''<section class="s t2" style="gap:26px">
  <span class="part"><b>3</b>도구 세 개</span><span class="tag">오늘 오정 · AX 6조</span>
  <div class="row" style="gap:56px;flex:1;align-items:stretch">
    <div class="col grow" style="gap:24px;min-width:0">
      <div class="head">
        <p class="kicker">② 정산 · 장사가 끝나는 11시</p>
        <h2 class="title">카톡 글과 영수증 사진으로 오늘 순이익</h2>
      </div>
      <div class="legend"><span style="--c:var(--c-me)">상인</span><span style="--c:var(--c-ai)">AI (Claude, 글자 옮기기만)</span><span style="--c:var(--c-site)">휴대폰 안에서 계산</span></div>
      <div class="flow" style="--mh:236px">
        <div class="step me"><p class="who">상인</p><p class="n">1</p><p class="what">판 것 · 산 것 넣기</p><p class="how">주문 카톡 붙여 넣기 + 낙찰 영수증 사진</p></div><div class="arr">→</div>
        <div class="step ai"><p class="who">AI</p><p class="n">2</p><p class="what">글자 옮기기</p><p class="how">품종 · 수량 · 값만. 계산은 안 함</p></div><div class="arr">→</div>
        <div class="step site"><p class="who">휴대폰</p><p class="n">3</p><p class="what">원가 · 순이익 계산</p><p class="how">합계를 영수증과 맞춰 봄</p></div><div class="arr">→</div>
        <div class="step me"><p class="who">상인</p><p class="n">4</p><p class="what">확인하고 보내기</p><p class="how">거래처 영수증 카톡 · 엑셀</p></div>
      </div>
      <div class="row" style="gap:22px;margin-top:auto">
        <div class="card grow hot" style="padding:22px 28px;gap:8px"><p class="ev">지금 · 당일 빠른 정산</p><p class="mid">그날 하루치를 그 자리에서 <span class="mark m-un">걸린 시간 미측정</span></p><p class="sm">저장하지 않음 · 오정 경매 평균과 비교 · 처음엔 “예시로 해 보기”</p></div>
        <div class="card grow" style="padding:22px 28px;gap:8px"><p class="ev">앞으로 · 끝그림</p><p class="mid">날마다 모아 주 · 월 정산, 거래처별 받을 돈</p><p class="sm">농협 낙찰 원본 그대로 읽기 <span class="mark m-un">다음 단계</span></p></div>
      </div>
    </div>
    <figure class="pfig"><img class="phone" src="{IMG}10_정산_카톡사진_결과.jpg" alt="정산 결과 화면"><figcaption>“예시로 해 보기” 결과 · 만든 예시 카톡 · 영수증</figcaption></figure>
  </div>
  <span class="pg">0</span>
</section>'''

# ── 3부 ② 정산 (이어서): 구글 시트로 장부 쓰는 상인 — 12/15 사장님 시트 사본에서 실제 실행 (시트자동/정산자동.gs) ──
SHEET = '''<section class="s t2" style="gap:24px">
  <span class="part"><b>3</b>도구 세 개</span><span class="tag">오늘 오정 · AX 6조</span>
  <div class="head">
    <p class="kicker">② 정산 · 구글 시트로 장부를 쓰는 상인에게</p>
    <h2 class="title">날짜 탭에 수량만 적으면, 거래처 탭과 과일정산이 저절로</h2>
  </div>
  <div class="row" style="gap:48px;flex:1;align-items:stretch">
    <div class="col grow" style="gap:22px;min-width:0">
      <div class="legend"><span style="--c:var(--c-me)">상인</span><span style="--c:var(--c-site)">시트 안 버튼 (계산은 시트 수식)</span></div>
      <div class="flow" style="--mh:180px">
        <div class="step me"><p class="who">상인</p><p class="n">1</p><p class="what">날짜 탭에 수량</p><p class="how">거래처 칸에 상자 수만</p></div><div class="arr">→</div>
        <div class="step site"><p class="who">시트</p><p class="n">2</p><p class="what">미리 보기</p><p class="how">시트 메뉴 · 휴대폰 사이트에서, '예'를 눌러야 씀</p></div><div class="arr">→</div>
        <div class="step site"><p class="who">시트</p><p class="n">3</p><p class="what">거래처 탭 · 과일정산</p><p class="how">그날 줄 · 합계 · 미수 · 수식</p></div><div class="arr">→</div>
        <div class="step me"><p class="who">상인</p><p class="n">4</p><p class="what">단가 확인</p><p class="how">노랑 = 지난 단가 · 빨강 = 넣기</p></div>
      </div>
      <div class="row" style="gap:22px;margin-top:auto">
        <div class="card grow" style="padding:20px 26px;gap:8px"><p class="ev">지금 · 손으로</p><p class="mid">거래처 탭마다 다시 옮겨 치기</p><p class="sm">과일정산은 줄 번호를 손으로 짚음 → 12/14 칸 <b>#REF!</b> <span class="mark m-ok">시트 확인</span></p></div>
        <div class="card grow hot" style="padding:20px 26px;gap:8px"><p class="ev">바꾼 뒤 · 12/15 사본 실행</p><p class="mid">버튼 한 번에 거래처 4곳 50줄</p><p class="sm">과일정산 4칸도 자동 · 휴대폰 사이트에서도 · 다음: 구글 로그인으로 설치 없이 <span class="mark m-un">사장님 확인 전</span></p></div>
      </div>
    </div>
    <figure class="sheetfig">
      <table class="t">
        <tr><th>출하자</th><th>품종</th><th>규격</th><th>수량</th><th>단가</th><th>금액</th></tr>
        <tr><td colspan="6" class="dt">2026. 12. 15 · 거래처 가</td></tr>
        <tr><td>A</td><td>부사</td><td>10kg 44개</td><td>11</td><td class="y">42,000</td><td>=E×D</td></tr>
        <tr><td>B</td><td>신고</td><td>15kg 28개</td><td>5</td><td class="y">22,000</td><td>=E×D</td></tr>
        <tr><td>C</td><td>황금향</td><td>9kg 54개</td><td>22</td><td class="r"></td><td>=E×D</td></tr>
        <tr class="tl"><td colspan="4"></td><td>합계</td><td>=SUM</td></tr>
        <tr class="tl"><td colspan="4"></td><td>미수</td><td>=앞 총합</td></tr>
        <tr class="tl"><td colspan="4"></td><td>총합계</td><td>=SUM</td></tr>
      </table>
      <figcaption>거래처 탭에 생긴 덩어리 (일부) · 12/15 사본 · 출하자 · 거래처 이름은 가림</figcaption>
    </figure>
  </div>
  <span class="pg">0</span>
</section>'''

# ── 기존 장 고치기 ──
# 12/15 오후: 표지(1) · 마무리(마지막) 휴대폰 그림을 지금 배포된 첫 화면으로 (버튼 '오늘 시세 표 그림 만들기', 새 소개 디자인)
OLD_HOME = '../captures/발표교체_1214/1_첫화면_휴대폰_화면비.png'
rep(1, OLD_HOME, IMG + '13_첫화면_휴대폰_1215.png')
rep(26, OLD_HOME, IMG + '13_첫화면_휴대폰_1215.png')
# 9 한 줄 정의: 시세 표 그림, '하지 않는 것' → 사람이 확인하고 보낸다
rep(7, '<td class="ok">가락 · 오정을 한 장의 카톡 글로</td>', '<td class="ok">가락 · 오정을 표 그림 한 장으로</td>')  # 12/15 강사님 피드백 3: 시세는 줄글 대신 표 그림
rep(9, '<span class="hl t1">가락 · 오정 시세 카톡 글</span>', '<span class="hl t1">내 품목 먼저인 시세 표 그림</span>')
rep(9, '<div class="card"><p class="ev">하지 않는 것</p><p class="mid">자동 게시 · 자동 발송</p><p class="sm">농협 로그인 연동, 판매가 · 매출 추정도 하지 않음</p></div>',
       '<div class="card hot"><p class="ev">핵심 원칙</p><p class="mid">AI가 만들고, 사람이 확인하고 보낸다</p><p class="sm">보내기 · 올리기는 상인이 직접. 숫자는 aT 기록과 휴대폰 계산에서만</p></div>')
rep(9, '<span class="chip ghost">정산: 낙찰 파일 넣기 1번</span>', '<span class="chip ghost">정산: 카톡 글 · 사진 넣고 1번</span>')
rep(9, '<span class="chip ghost">시세: 3시 반 전에 준비</span>', '<span class="chip ghost">시세: 내 품목 1분 안에 맞추기</span>')

# 10 문제와 해결: 지금 사이트대로
rep(10, '<span class="tx t2">② 정산</span> 낙찰 파일 하나로 품종별 손익 · 순이익 · 거래처 영수증',
        '<span class="tx t2">② 정산</span> 카톡 글 · 영수증 사진으로 순이익 · 거래처 영수증')
rep(10, '<span class="tx t1">① 아침 시세</span> 가락 · 오정을 한 장의 카톡 글로',
        '<span class="tx t1">① 아침 시세</span> 가락 · 오정을 표 그림 한 장으로, 내 품목이 맨 위')

# 11 목표와 재는 법
rep(11, '<th style="width:28%">지금 (12/14)</th>', '<th style="width:28%">지금 (12/15)</th>')
rep(11, '<td class="k">정산: 낙찰 파일 넣기 한 번으로 순이익</td><td>지금은 손으로 정리 <span class="mark m-ok">6</span></td><td>예시 파일로 계산 · 검산 확인</td><td>실제 낙찰 내역으로 걸린 시간 <span class="mark m-un">미측정</span></td>',
        '<td class="k">정산: 카톡 글 · 영수증 사진 넣고 한 번에 순이익</td><td>지금은 손으로 정리 <span class="mark m-ok">6</span></td><td>만든 예시로 계산 · 합계 맞춰 봄</td><td>상인의 실제 카톡 · 영수증으로 걸린 시간 <span class="mark m-un">미측정</span></td>')
rep(11, '<td class="k">시세: 3시 반 일 시작 전에 준비</td><td>3시 반 시작 <span class="mark m-ok">10</span></td><td>화면에서 누르면 그 자리에서 글</td><td>상인 반응 · 쓰는 시각</td>',
        '<td class="k">시세: 내 품목 · 시간을 1분 안에 맞추기</td><td>3시 반 시작 <span class="mark m-ok">10</span></td><td>실제 aT 값으로 처음부터 22초, 누르고 1.5초에 표 그림 <span class="mark m-ok">화면 자동 시험</span></td><td>상인이 직접 맞춘 시간 · 반응</td>')

# 12 기능 개수: 출처 · 기준 분명히
rep(12, '<p class="kicker">기능명세 · 수용 기준을 적은 39개</p>', '<p class="kicker">기능명세 · 수용 기준을 적은 39개 (12/12에 다시 셈)</p>')
rep(12, '<div class="rule" style="padding-top:18px"><p class="mid">3. 새벽에 시세 글 저절로 준비</p></div>',
        '<div class="rule" style="padding-top:18px"><p class="mid">3. 정한 시간에 시세 표 그림 저절로 보내기</p></div>')
rep(12, '<p class="src">출처: 기능명세 시트 (12/12 다시 셈), 사이트 발표 자료 화면</p>',
        '<p class="src">출처: 기능명세 원본 src/spec.py 39줄 (12/12 다시 셈, 사이트 about 화면과 같은 숫자). 12/15에 만든 알림 맞추기 화면은 아직 세지 않음</p>')

# 13 3부 표지
rep(13, '3:30 ① 아침 시세 → 오전 ③ 입고 영상 → 11시 ② 정산. 누가 어느 순서로, 어떤 원칙으로',
        '알림 → 새벽 시세 → 입고 영상 → 11시 정산, 하루 한 바퀴')

# 18 4부 표지
rep(18, '듣고, 만들고, 공격받고, 고쳤다', '듣고, 만들고, AI로 시험하고, 고쳤다')

# 19 만든 순서
rep(19, '<p class="mid">공격 · 방어 검토</p><p class="sm">AI 검토팀 1차, 새벽 시장 디자인</p>',
        '<p class="mid">AI 사용자 테스트</p><p class="sm">AI 검토 1차, 새벽 시장 디자인</p>')

# 20 만드는 방식
rep(20, '만드는 방식 · 사람이 정하고 AI가 만들고 AI가 공격한다', '만드는 방식 · 사람이 정하고, AI가 만들고, AI로 시험한다')
rep(20, '듣고, 정하고, 만들고, 공격받고, 다시 잰다', '듣고, 정하고, 만들고, 시험하고, 다시 잰다')
rep(20, '<span style="--c:var(--c-ai)">AI 검토팀</span>', '<span style="--c:var(--c-ai)">AI 사용자 테스트</span>')
rep(20, '<p class="who">AI 검토팀</p><p class="n">4</p><p class="what">공격 · 방어</p><p class="how">서로 모르는 공격팀이 허점을 찾고, 방어팀이 고침</p>',
        '<p class="who">AI 검토</p><p class="n">4</p><p class="what">AI 사용자 테스트</p><p class="how">상인 역할 AI가 써 보며 막히는 곳을 찾고, 다른 AI가 고칠 방법을 냄</p>')
rep(20, '<p class="mid">공격 4 · 방어 4 · 합치기 1, AI 9명</p>', '<p class="mid">찾는 AI 4 · 고칠 방법 AI 4 · 합치기 1</p>')
rep(20, '<p class="mid">공격 6 · 방어 6 · 합치기 1 + 디자인 검토</p>', '<p class="mid">찾는 AI 6 · 고칠 방법 AI 6 · 합치기 1 + 디자인</p>')

# 21 검토로 고친 것 + 자료 종류 나눠 표시
rep(21, '공격받은 곳을 고치고, 다시 쟀다', 'AI 테스트에서 막힌 곳을 고치고, 다시 쟀다')
rep(21, '<div class="bar" style="padding:22px 32px"><p class="mid">가상 상인은 AI가 만든 모형이라 누르고 참는 행동은 <span style="color:#FFB547">가설</span>입니다. 실제 반응은 12/15 시장에서 잽니다.</p></div>',
        '''<div class="kinds">
    <div class="kind"><p class="k">가상 상인 1000명</p><p class="d">AI가 만든 모형. 누르고 참는 행동은 <span class="mark m-hyp">가설</span>, 실제 반응은 12/15 시장에서</p></div>
    <div class="kind"><p class="k">실제 aT 공공 자료</p><p class="d">시세 숫자 전부. 가락 · 오정 경매 기록 그대로</p></div>
    <div class="kind"><p class="k">만든 예시 · 상인 1명 시트</p><p class="d">정산 예시 카톡 · 영수증은 6조가 만든 것, 엑셀 시험은 상인 1명이 준 시트 (이름 가림)</p></div>
  </div>''')

# 22 초판과 최종: 시세 · 정산 최종을 12/15 화면으로
rep(22, '<p class="kicker">도구 세 개 · 12/10 초판과 12/14 최종</p>', '<p class="kicker">도구 세 개 · 12/10 초판과 12/15 최종</p>')
rep(22, '<p class="hd">최종 (12/14)</p>', '<p class="hd">최종 (12/14~15)</p>')
rep(22, '<div class="cell now t1"><img src="../captures/발표교체_1214/5_카톡글_화면.jpg" alt=""><div class="d"><b>열면 시세, 한 번 눌러 카톡 글</b><span>경매 중 3분마다 새로. 글은 복사하거나 바로 보낸다</span></div></div>',
        f'<div class="cell now t1"><img src="{IMG}12_오늘시세_표그림_실제_1215_위.jpg" alt=""><div class="d"><b>내 품목 먼저인 시세 표 그림</b><span>줄글 대신 표 그림 한 장, 카톡방에 바로 올림. 품목 · 시간을 고르면 알림으로도 (그림은 12/15 실제 aT 값)</span></div></div>')
rep(22, '<div class="cell now t2"><img src="../captures/발표교체_1214/6_정산_결과화면.jpg" alt=""><div class="d"><b>휴대폰에서 파일 두 개</b><span>엑셀 · CSV · PDF를 넣으면 순이익과 거래처 영수증</span></div></div>',
        f'<div class="cell now t2"><img src="{IMG}10_정산_카톡사진_결과.jpg" alt=""><div class="d"><b>카톡 글 + 영수증 사진</b><span>AI는 글자만 옮기고 계산은 휴대폰이. 순이익과 거래처 영수증</span></div></div>')

# 23 시연: 지금 사이트 순서대로
rep(23, '<p class="txt" style="color:rgba(26,20,0,.75)">카톡 글 만들기 → 보내기</p>', '<p class="txt" style="color:rgba(26,20,0,.75)">내 품목 고르기 → 오늘 시세 표 그림</p>')
rep(23, '<p class="txt" style="color:rgba(26,20,0,.75)">예시 파일 → 순이익 · 영수증</p>', '<p class="txt" style="color:rgba(26,20,0,.75)">예시 카톡 · 영수증 사진 → 순이익</p>')

# 24 현장 결과: 빈칸은 그대로, 목표 글만 지금 정산 방식으로
rep(24, '<td>낙찰 파일 넣기 1번</td>', '<td>카톡 글 · 사진 넣고 1번</td>')

# 25 다음 단계
rep(25, '<div class="rule" style="padding:18px 0"><p class="mid">3. 새벽 3시 반 전 시세 글 자동 준비</p></div>',
        '<div class="rule" style="padding:18px 0"><p class="mid">3. 정한 시간에 시세 표 그림 저절로 보내기</p></div>')

# 새 모양 (slides6 스타일에 더함)
EXTRA_CSS = '''
/* 12/15 피드백 반영 (make-slides7.py) */
figure.pfig,figure.cyc{margin:0;display:flex;flex-direction:column;gap:14px;flex:none}
figure.pfig{width:340px}
figure.pfig img.phone{width:340px;height:700px;border-radius:40px;border-width:12px}
figure.cyc{width:420px}
figure.cyc img{width:420px;height:auto;max-height:700px;object-fit:contain;object-position:top;border-radius:20px;display:block}
figure.pfig figcaption,figure.cyc figcaption{font-size:21px;color:var(--ink3);line-height:1.35}
.kinds{display:grid;grid-template-columns:repeat(3,1fr);gap:22px}
.kind{background:var(--soft);border-radius:20px;padding:20px 26px;display:flex;flex-direction:column;gap:6px}
.kind .k{font-size:26px;font-weight:700;color:var(--ink)}
.kind .d{font-size:22px;color:var(--ink2);line-height:1.4}
figure.sheetfig{margin:0;display:flex;flex-direction:column;gap:14px;flex:none;width:560px}
figure.sheetfig table.t{font-size:21px;width:100%}
figure.sheetfig table.t td,figure.sheetfig table.t th{white-space:nowrap;padding:10px 12px}
figure.sheetfig td.dt{font-weight:700;color:var(--ink)}
figure.sheetfig td.y{background:#FFF2B3;color:#1A1400}
figure.sheetfig td.r{background:#F8C9C4}
figure.sheetfig tr.tl td{color:var(--ink2)}
figure.sheetfig figcaption{font-size:21px;color:var(--ink3);line-height:1.35}
'''

order = ([S[i] for i in range(1, 6)] + [AUCTION] + [S[i] for i in range(6, 14)] + [CYCLE, SISE, SETTLE, SHEET]
         + [S[i] for i in range(16, 27)])
assert len(order) == 29, len(order)
out = []
for n, sec in enumerate(order, 1):
    sec = re.sub(r'<span class="pg">\d+</span>', f'<span class="pg">{n}</span>', sec)
    out.append(sec)

head = head.replace('</style>', EXTRA_CSS + '</style>', 1)
body_new = '\n'.join(out)
html = head + '<body>\n' + body_new + '\n</body>' + tail
html = html.replace('make-slides6.py', 'make-slides7.py')
OUT.write_text(html, encoding='utf-8')
left = [m for m in re.findall(r'[^<>]{0,20}공격[^<>]{0,20}', body_new)]
print('ok', len(out), '장 →', OUT.relative_to(ROOT), '| 남은 "공격":', left)
