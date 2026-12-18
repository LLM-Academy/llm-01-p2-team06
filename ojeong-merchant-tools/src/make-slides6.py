# 새벽 발표용으로 36장(src/slides5.html)을 26장(src/slides6.html)으로 줄인다. slides5.html(밝은 PDF 원본)은 건드리지 않는다.
# 12/14 사용자 "그렇게 줄여": 같은 이야기를 두 번 하는 장을 빼고 합친다.
#  - 3부 워크플로우 + 4부 제품 → 3부 '도구 세 개' (흐름 3장 + 만든 원칙). 16 전체 흐름·20 표지·21 화면 구조·22~24 기능 화면 뺌 (최종 화면은 31장에 있음)
#  - 11 역할 → 9 한 줄 정의 아래 한 줄, 13 차별점 뺌, 26 정확성 → 25 원칙 둘째 칸, 32 첫 화면 → 31 아래 한 줄
#  - 5부 만든 과정 → 4부, 6부 시연 · 결과 → 5부
# 실행: python3 src/make-slides6.py && python3 src/make-dawn.py
import re, pathlib
ROOT = pathlib.Path(__file__).resolve().parent.parent
src = (ROOT / 'src/slides5.html').read_text(encoding='utf-8')
head, rest = src.split('<body>', 1)
body, tail = rest.split('</body>', 1)
secs = re.findall(r'<section\b.*?</section>', body, re.S)
assert len(secs) == 36, len(secs)
S = {i + 1: s for i, s in enumerate(secs)}

def sub(i, a, b):
    assert S[i].count(a) == 1, (i, a[:50])
    S[i] = S[i].replace(a, b)

# 9 한 줄 정의: 11 역할을 한 줄로
sub(9, '  <span class="pg">9</span>', '  <p class="src">거래처(식당 · 과일 가게)는 카톡으로 받기만. 숫자는 aT 공공 경매 기록에서만, AI(Claude)는 사진 읽기 · 영수증 나누기 · 설명만. 운영은 6조(시범 코드 · 12/15 현장 기록)</p>\n  <span class="pg">9</span>')

# 15 표지: 3부 = 도구 세 개 (워크플로우 · 제품)
sub(15, '<h2 class="title" style="font-size:84px">워크플로우</h2>', '<h2 class="title" style="font-size:84px">도구 세 개</h2>')
sub(15, '상인의 하루 위에서, 누가 어느 순서로 무엇을 하나', '3:30 ① 아침 시세 → 오전 ③ 입고 영상 → 11시 ② 정산. 누가 어느 순서로, 어떤 원칙으로')
for i in (17, 18, 19):
    sub(i, '<b>3</b>워크플로우', '<b>3</b>도구 세 개')
sub(25, '<b>4</b>제품', '<b>3</b>도구 세 개')

# 25 원칙 둘째 칸에 26 정확성
a = re.search(r'<div class="card grow"><p class="ev">2 · 틀리지 않게</p>.*?</div>\n', S[25], re.S).group(0)
S[25] = S[25].replace(a, '''<div class="card grow"><p class="ev">2 · 틀리지 않게</p><p class="big">지어낸 숫자 <span class="num">0개</span><br>영상 속 가격 <span class="num">0건</span></p>
      <ul class="ticks" style="font-size:30px;margin-top:10px"><li>숫자는 aT 공공 경매 기록에서만</li><li>같은 규격끼리만, 없으면 “—”</li><li>AI는 숫자를 만들지 않는다</li></ul><p class="sm" style="margin-top:auto">왜: 시세 글은 카톡으로 그대로 퍼진다 · 0개 · 0건은 12/10~14 시험 결과물과 출처를 맞춰 본 값</p></div>
''')

# 31 초판→최종 아래에 32 첫 화면 한 줄
sub(31, '  <span class="pg">31</span>', '  <p class="src">사이트 첫 화면도 12/11 → 12/14 네 번 바꿈: 첫 화면 길이 6,619 → 1,007px, 글자 크기 18 → 4가지, 아래 탭 5개 → 0 (모든 화면에 ← 뒤로)</p>\n  <span class="pg">31</span>')

# 부 번호 당기기: 5 → 4, 6 → 5
for i in range(27, 37):
    S[i] = S[i].replace('<b>5</b>만든 과정', '<b>4</b>만든 과정').replace('<b>6</b>결과', '<b>5</b>결과')
sub(27, '<p class="no">5</p>', '<p class="no">4</p>')

keep = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14, 15, 17, 18, 19, 25, 27, 28, 29, 30, 31, 33, 34, 35, 36]
out = []
for n, i in enumerate(keep, 1):
    out.append(re.sub(r'<span class="pg">\d+</span>', f'<span class="pg">{n}</span>', S[i]))
assert len(out) == 26
(ROOT / 'src/slides6.html').write_text(head + '<body>\n' + '\n\n'.join(out) + '\n</body>' + tail, encoding='utf-8')
print('slides6.html', len(out), '장')
