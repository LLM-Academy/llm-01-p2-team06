# 본 발표를 줄인 29장(src/slides7.html: make-slides6.py가 slides5에서 26장 → make-slides7.py가 12/14 피드백 반영)을 '새벽 경매장' 디자인의 움직이는 HTML로 만든다.
# 결과: slides/오정시장_상인도구_발표_새벽.html
# - 내용은 slides7.html 그대로. 색·글자·모양만 새로 입힌다 (어두운 새벽 + 등불 호박색, 낙찰 모니터, 플립 전광판 숫자).
# - 부 표지는 청과 상자 골판지, 시연은 하역장 경고 줄무늬.
# - 모든 장 넘김은 가게 철문 셔터. 부가 바뀔 때는 빨간 간판, 나머지는 파란 번호판.
# 실행: python3 src/make-dawn.py
import re, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
src = (ROOT / 'src/slides7.html').read_text(encoding='utf-8')
OUT = ROOT / 'slides/오정시장_상인도구_발표_새벽.html'

base_css = re.search(r'<style>(.*?)</style>', src, re.S).group(1)
body = re.search(r'<body>(.*)</body>', src, re.S).group(1)

secs = re.findall(r'<section\b.*?</section>', body, re.S)
N = len(secs)
assert N == 29, N

PARTS = {1: '이야기', 2: '기획 · PRD', 3: '도구 세 개', 4: '만든 과정', 5: '시연 · 결과'}

def crate(sec):
    no = re.search(r'<p class="no">(\d)</p>', sec).group(1)
    name = re.search(r'<h2 class="title"[^>]*>(.*?)</h2>', sec, re.S).group(1)
    line = re.search(r'<p class="big"[^>]*>(.*?)</p>', sec, re.S).group(1)
    pg = re.search(r'<span class="pg">(\d+)</span>', sec).group(1)
    return f'''<section class="s crate" data-part="{no}">
  <div class="frame"></div>
  <span class="part"><b>{no}</b>부</span><span class="tag">오늘 오정 · AX 6조</span>
  <div class="row" style="align-items:center;gap:80px">
    <div class="stamp">{no}</div>
    <div class="col" style="gap:30px">
      <h2 class="name">{name}</h2>
      <p class="line2">{line}</p>
    </div>
  </div>
  <span class="pg">{pg}</span>
</section>'''

BOARD = ('<div class="board"><p>' + ('대전 오정농수산물도매시장 · 오늘 새벽 경매 시세 · 아침 시세 · 정산 · 홍보 영상 · '
         '휴대폰 링크 하나 · 앱 설치 없음 · ') * 2 + '</p></div>')

out, part = [], 1
for i, sec in enumerate(secs, 1):
    m = re.search(r'<span class="part"><b>(\d)</b>', sec)
    if 'class="s sec dawn"' in sec:
        sec = crate(sec)
        part = int(re.search(r'data-part="(\d)"', sec).group(1))
    elif 'class="s amber"' in sec:
        part = 5
        sec = sec.replace('class="s amber"', 'class="s amber dock"', 1)
    elif m:
        part = int(m.group(1))
    if i in (1, N):
        sec = re.sub(r'(<section[^>]*>)', r'\1\n  ' + BOARD, sec, count=1)
        sec = sec.replace('class="s dawn"', 'class="s dawn cover"', 1)
    # 시장 안 장면: 하늘(장이 넘어갈수록 동이 튼다) + 경매동 실루엣 + 새벽 안개
    if 'class="s crate"' not in sec and 'dock' not in sec.split('>')[0]:
        p = (i - 1) / (N - 1)
        sec = re.sub(r'(<section[^>]*>)', r'\1<div class="sky" style="--p:%.3f"></div><div class="scene"></div><div class="haze"></div>' % p, sec, count=1)
    # 셔터는 부(주제)가 바뀔 때만: 장마다 부 번호와 이름을 적어 두고, 넘길 때 앞뒤 장의 부가 다르면 셔터를 내린다
    pn = 0 if i == 1 else part
    sec = re.sub(r'<section ', f'<section data-part="{pn}" data-pname="{PARTS.get(pn, "표지")}" ', sec, count=1)
    # 전광판 숫자로 바꿀 곳
    sec = sec.replace('class="num"', 'class="num flap"')
    sec = sec.replace('class="time"', 'class="time flap"')
    sec = sec.replace('<div style="display:grid;grid-template-columns:1fr 1fr;gap:44px 64px;flex:1">', '<div class="voices" style="display:grid;grid-template-columns:1fr 1fr;gap:44px 64px;flex:1">')
    sec = re.sub(r'(<p class="v">.*?)<b>(.*?)</b>', r'\1<b class="flap">\2</b>', sec)
    out.append((sec, part))

theme_css = (ROOT / 'src/dawn-theme.css').read_text(encoding='utf-8')
player_js = (ROOT / 'src/dawn-player.js').read_text(encoding='utf-8')

html = f'''<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>오늘 오정 · 최종 발표 (새벽 경매장)</title>
<!-- src/make-dawn.py 가 src/slides7.html + src/dawn-theme.css + src/dawn-player.js 로 만든 파일. 직접 고치지 말고 그쪽을 고친 뒤 다시 만든다. -->
<style>{base_css}
/* ================= 새벽 경매장 디자인 ================= */
{theme_css}</style>
</head>
<body>
<div class="deck">
{chr(10).join(s for s, _ in out)}
</div>
<div class="hud"><i></i></div>
<button class="fs" type="button" aria-label="전체화면"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg><span>전체화면</span></button>
<div class="fsmsg" role="status"></div>
<div class="help">→ · 스페이스 · 클릭: 다음 &nbsp; ←: 이전 &nbsp; F·왼쪽 아래 버튼: 전체화면 &nbsp; R: 이 장 다시</div>
<script>
{player_js}
</script>
</body>
</html>
'''
OUT.write_text(html, encoding='utf-8')
print('ok', OUT.name, len(out), '장')
