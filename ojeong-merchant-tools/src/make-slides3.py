# slides2.html의 스타일과 영수증 두 장(10·11)을 slides3-body.html과 합쳐 slides3.html을 만든다.
import re, pathlib
src = pathlib.Path(__file__).parent
s2 = (src / 'slides2.html').read_text(encoding='utf-8')
body = (src / 'slides3-body.html').read_text(encoding='utf-8')
head = s2[:s2.index('<body>') + len('<body>')].replace('발표 (사이트 디자인판)', '발표 v3 (12/12 정식 주소 기준)')
def part(start, end):
    i = s2.index(start); j = s2.index(end, i)
    return s2[i:j].rstrip()
r10 = part('<!-- 10 ·', '<!-- 11 ·')
r11 = part('<!-- 11 ·', '<!-- 12 ·')
r10 = r10.replace('<span class="no">④</span>', '<span class="no">③</span>')
r11 = r11.replace('<span class="no">④</span>', '<span class="no">③</span>')
head = head.replace('.shot{display:block;border-radius:18px;box-shadow:inset 0 0 0 1.5px var(--line),0 24px 48px -28px rgba(42,31,61,.45)}', '.shot{display:block;border-radius:18px}')
out = head + '\n' + body.replace('{{R10}}', r10).replace('{{R11}}', r11) + '\n</body>\n</html>\n'
import re
n = [0]
def num(m):
    n[0] += 1
    return m.group(1) + str(n[0]) + '</span></div>\n</section>'
out = re.sub(r'(<div class="foot">(?:(?!</section>).)*?<span>)\d+</span></div>\n</section>', num, out, flags=re.S)
out = out.replace('</style>', '.blank{display:inline-block;width:90px;border-bottom:3px dashed var(--line-strong);height:1.1em;vertical-align:-4px}.blank.sm{width:56px}\n</style>', 1)
(src / 'slides3.html').write_text(out, encoding='utf-8')
print('slides3.html', out.count('<section class="s'), '장')
