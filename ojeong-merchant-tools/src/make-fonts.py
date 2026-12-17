# 12/17 사이트 글꼴(줄인 글꼴) 다시 만들기
# 까닭: 12/11에 만든 site/fonts/*.woff2 는 그때 쓰던 한글 346자만 담아서,
#       그 뒤 새로 쓴 글자(시작 화면 '끝났어요'의 '났' 등)는 다른 글꼴로 그려져 모양이 깨져 보였다.
# 하는 일: site/·아티팩트/ 의 화면·스크립트·스타일에 쓰인 글자를 모두 모아
#          지금 글꼴에 있던 글자 + 새로 쓰인 글자로 원본 글꼴에서 다시 줄인다.
# 원본: slides/공유용_새벽/fonts/ (Pretendard Medium·Bold, Paperlogy 8 ExtraBold)
# 쓰는 법: pip install fonttools brotli  →  python3 src/make-fonts.py
#          화면 글을 새로 쓴 뒤에는 다시 돌린다 (안 돌리면 새 글자는 휴대폰 기본 글꼴로 나옴).
import os
from fontTools.ttLib import TTFont
from fontTools import subset

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'slides', '공유용_새벽', 'fonts')
FONTS = [  # (원본, 만들 파일, 같이 넣을 곳)
    ('Pretendard-Medium.otf', 'pretendard-500.woff2', []),
    ('Pretendard-Bold.otf', 'pretendard-700.woff2', []),
    ('Paperlogy-8ExtraBold.ttf', 'paperlogy-8.woff2', ['아티팩트/fonts']),
]
SCAN = ['site', '아티팩트']
SKIP = ('vendor', 'node_modules', '.vercel', 'fonts', 'assets')
EXT = ('.html', '.js', '.mjs', '.css', '.json', '.txt', '.webmanifest')

used = set()
for top in SCAN:
    for d, dirs, files in os.walk(os.path.join(ROOT, top)):
        dirs[:] = [x for x in dirs if x not in SKIP]
        for f in files:
            if not f.endswith(EXT):
                continue
            try:
                s = open(os.path.join(d, f), encoding='utf-8').read()
            except (UnicodeDecodeError, OSError):
                continue
            used |= {ord(c) for c in s if ord(c) >= 0x20}

for src, name, copies in FONTS:
    out = os.path.join(ROOT, 'site', 'fonts', name)
    full = TTFont(os.path.join(SRC, src))
    have = set(full.getBestCmap())
    keep = set(TTFont(out).getBestCmap()) if os.path.exists(out) else set()   # 예전 글꼴에 있던 글자는 그대로 둔다
    want = sorted((keep | used) & have)
    opt = subset.Options()
    opt.flavor = 'woff2'
    opt.layout_features = ['*']
    opt.name_IDs = ['*']
    opt.notdef_outline = True
    sub = subset.Subsetter(opt)
    sub.populate(unicodes=want)
    sub.subset(full)
    full.flavor = 'woff2'
    full.save(out)
    hangul = sum(1 for u in want if 0xAC00 <= u <= 0xD7A3)
    print(f'{name}: 글자 {len(want)}개 (한글 {hangul}) · {os.path.getsize(out) // 1024}KB')
    for c in copies:
        dst = os.path.join(ROOT, c, name)
        with open(out, 'rb') as a, open(dst, 'wb') as b:
            b.write(a.read())
        print('  같이 넣음:', os.path.relpath(dst, ROOT))
