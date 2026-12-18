# 팀원 공유용 묶음: 새벽 발표 HTML이 쓰는 글꼴·그림을 한 폴더(slides/공유용_새벽)에 모으고 경로를 바꾼다.
# 사용: python3 src/make-dawn.py && python3 src/make-share.py
import os, re, shutil
H = os.path.dirname(os.path.abspath(__file__)) + '/..'
src = H + '/slides/오정시장_상인도구_발표_새벽.html'
out = H + '/slides/공유용_새벽'
shutil.rmtree(out, ignore_errors=True); os.makedirs(out + '/fonts'); os.makedirs(out + '/img')
s = open(src, encoding='utf-8').read()
refs = sorted(set(re.findall(r'\.\./[^"\')\s]+', s)))
n = 0
for r in refs:
    p = os.path.normpath(os.path.join(H, 'slides', r))
    if '/fonts/' in r:
        new = 'fonts/' + os.path.basename(r)
    else:
        n += 1; new = 'img/%02d%s' % (n, os.path.splitext(r)[1])
    shutil.copy(p, out + '/' + new)
    s = s.replace(r, new)
shutil.copy(H + '/slides/새벽시장_장면.svg', out + '/scene.svg')
s = s.replace('새벽시장_장면.svg', 'scene.svg')
s = re.sub(r'(<title>[^<]*</title>)', r'\1\n<meta name="claude:search" content="대전 오정 농수산물도매시장 청과 중도매인을 위한 휴대폰 도구(아침 시세, 정산, 홍보 영상)를 소개하는 29장 발표 화면. 새벽 경매동 장면 위에 반투명 판으로 내용이 놓이고, 주제가 바뀔 때 가게 철문 셔터가 내려온다. 방향키나 클릭으로 넘긴다. 슬라이드 덱, 프레젠테이션.">', s, count=1)
assert '../' not in s, re.findall(r'\.\./\S{0,40}', s)
open(out + '/index.html', 'w', encoding='utf-8').write(s)
print('ok', len(refs), 'files'); 
