# 유저플로우 3장을 문서용 위젯(JSX, 색 토큰)과 발표용 SVG(고정 색)로 같이 만든다.
# 실행: python3 flows.py  → ../flows/*.svg, ../flows/*.jsx.txt
import os, json, re

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'flows')
os.makedirs(OUT, exist_ok=True)

TOK = {  # 위젯용
    'ink': 'var(--cds-text-primary)', 'quiet': 'var(--cds-text-secondary)',
    'edge': 'var(--cds-chart-axis)', 'grid': 'var(--cds-chart-grid)',
    'tint': 'var(--cds-chart-reference-tint)', 'accent': 'var(--cds-chart-categorical-1)',
    'warn': 'var(--cds-chart-status-warning)', 'bg': 'none',
}
HEX = {  # 발표용
    'ink': '#1f1e1c', 'quiet': '#6b6862', 'edge': '#8a867f', 'grid': '#dcd8d0',
    'tint': '#f1efea', 'accent': '#0F4C36', 'warn': '#b7791f', 'bg': '#ffffff',
}
CAMEL = {'strokeWidth': 'stroke-width', 'strokeDasharray': 'stroke-dasharray', 'fillOpacity': 'fill-opacity',
         'textAnchor': 'text-anchor', 'fontSize': 'font-size', 'fontWeight': 'font-weight', 'markerEnd': 'marker-end'}

ROW0, ROWH = 140, 112
BW = 136   # 상자 너비
DW = 124   # 마름모 너비


def rowy(r):
    return ROW0 + (r - 1) * ROWH


def box_h(n):
    return 40 if n == 0 else 40 + 16 * n


class Fig:
    def __init__(self, key, title, aria, lanes, rows):
        self.key, self.title, self.aria, self.lanes, self.rows = key, title, aria, lanes, rows
        self.nodes, self.edges, self.notes = {}, [], []
        self.H = rowy(rows) + 80

    def node(self, nid, cx, r, kind, title, body=(), w=None):
        if w is None:
            w = 124 if cx < 150 else BW
        self.nodes[nid] = dict(cx=cx, cy=rowy(r), kind=kind, title=title, body=list(body), w=w)

    def port(self, nid, side):
        n = self.nodes[nid]
        if n['kind'] == 'dec':
            hw, hh = DW / 2, 36
        else:
            hw, hh = n['w'] / 2, box_h(len(n['body'])) / 2
        return {'t': (n['cx'], n['cy'] - hh), 'b': (n['cx'], n['cy'] + hh),
                'l': (n['cx'] - hw, n['cy']), 'r': (n['cx'] + hw, n['cy'])}[side]

    def edge(self, a, ap, b, bp, label=None, lpos=None, style='solid', path=None):
        x1, y1 = self.port(a, ap)
        x2, y2 = self.port(b, bp)
        if path is None:
            if ap in 'tb' and bp in 'tb':
                if x1 == x2:
                    path = f'M{x1} {y1}V{y2}'
                else:
                    m = (y1 + y2) / 2
                    path = f'M{x1} {y1}V{m}H{x2}V{y2}'
            elif ap in 'lr' and bp in 'lr':
                if y1 == y2:
                    path = f'M{x1} {y1}H{x2}'
                else:
                    m = (x1 + x2) / 2
                    path = f'M{x1} {y1}H{m}V{y2}H{x2}'
            elif ap in 'tb':  # 세로 → 가로
                path = f'M{x1} {y1}V{y2}H{x2}'
            else:  # 가로 → 세로
                path = f'M{x1} {y1}H{x2}V{y2}'
        else:
            path = path.format(x1=x1, y1=y1, x2=x2, y2=y2, y2m=y2 - 20, y2p=y2 + 20)
        if label and lpos is None:
            m = re.match(r'M([\d.]+) ([\d.]+)([HV])([\d.]+)', path)
            x0, y0, c, v = float(m[1]), float(m[2]), m[3], float(m[4])
            if c == 'H':
                lpos = ((x0 + v) / 2, y0 - 7, 'middle')
            else:
                lpos = (x0 + 7, (y0 + v) / 2 + 4, 'start')
        self.edges.append(dict(path=path, label=label, lpos=lpos, style=style, a=a, b=b))

    # ---------- 그리기 ----------
    def build(self, C, jsx):
        k = self.key
        out = []
        A = lambda **kw: ' '.join(f"{(kw_k if jsx else CAMEL.get(kw_k, kw_k))}='{v}'" for kw_k, v in kw.items())

        def text(tid, x, y, words, size, weight=None, fill='ink', anchor='middle'):
            attrs = dict(x=x, y=y, fontSize=size, fill=C[fill], textAnchor=anchor)
            if weight:
                attrs['fontWeight'] = weight
            idattr = f"data-claude-text-id='{tid}' " if jsx else ''
            return f"<text {idattr}{A(**attrs)}>{words}</text>"

        def g(anchor, inner):
            return (f"<g data-claude-anchor='{anchor}'>" if jsx else '<g>') + inner + '</g>'

        W = 760
        mk = lambda mid, col: (f"<marker id='{mid}' viewBox='0 0 10 10' refX='9' refY='5' markerWidth='6' markerHeight='6' "
                               f"orient='auto-start-reverse'><path d='M0 0L10 5L0 10z' fill='{col}'/></marker>")
        out.append('<defs>' + mk(f'{k}-arrow', C['edge']) + mk(f'{k}-warn', C['warn']) + mk(f'{k}-main', C['accent']) + '</defs>')
        if not jsx:
            out.append(f"<rect x='0' y='0' width='{W}' height='{self.H}' fill='#ffffff'/>")
        out.append(text(f'{k}-title', 24, 30, self.title, 15, 600, anchor='start'))
        out.append(text(f'{k}-legend', 24, 50, '실선 = 지금 됨 · 회색 점선 = 다음 단계 · 노란 점선 = 예외 길', 11.5, fill='quiet', anchor='start'))
        # 구간
        lane_svg = ''
        for i, (lid, name, x0, x1) in enumerate(self.lanes):
            fill = C['tint'] if i % 2 == 0 else ('none' if jsx else '#ffffff')
            lane_svg += g(f'lane-{lid}', f"<rect {A(x=x0, y=64, width=x1 - x0, height=self.H - 80, fill=fill, stroke=C['grid'], strokeWidth=1)}/>"
                          + text(f'{k}-lane-{lid}', (x0 + x1) / 2, 86, name, 12.5, 600, fill='quiet'))
        out.append(lane_svg)
        # 연결선
        con = ''
        for e in self.edges:
            col = {'solid': C['edge'], 'next': C['edge'], 'warn': C['warn'], 'main': C['accent']}[e['style']]
            m = {'solid': 'arrow', 'next': 'arrow', 'warn': 'warn', 'main': 'main'}[e['style']]
            extra = {'strokeDasharray': '5 4'} if e['style'] in ('next', 'warn') else {}
            con += f"<path {A(d=e['path'], fill='none', stroke=col, strokeWidth=1.25, markerEnd=f'url(#{k}-{m})', **extra)}/>"
        out.append((f"<g data-claude-anchor='connectors'>" if jsx else '<g>') + con + '</g>')
        for i, e in enumerate(self.edges):
            if e['label']:
                x, y, anc = e['lpos']
                out.append(text(f"{k}-e{i}-{e['a']}-{e['b']}", x, y, e['label'], 11, fill='quiet', anchor=anc))
        # 상자
        for nid, n in self.nodes.items():
            cx, cy, kind = n['cx'], n['cy'], n['kind']
            inner = ''
            if kind == 'dec':
                pts = f"{cx - DW / 2},{cy} {cx},{cy - 36} {cx + DW / 2},{cy} {cx},{cy + 36}"
                inner += f"<polygon {A(points=pts, fill=C['bg'], stroke=C['edge'], strokeWidth=1.25)}/>"
                t1, t2 = n['title']
                inner += text(f'{k}-{nid}-t1', cx, cy - 3, t1, 12, 600)
                inner += text(f'{k}-{nid}-t2', cx, cy + 13, t2, 12, 600)
            else:
                h = box_h(len(n['body']))
                st = dict(fill=C['bg'], stroke=C['edge'], strokeWidth=1.25)
                if kind == 'main':
                    st = dict(fill=C['accent'], fillOpacity=0.12, stroke=C['accent'], strokeWidth=2)
                elif kind == 'warn':
                    st = dict(fill=C['warn'], fillOpacity=0.08, stroke=C['warn'], strokeWidth=1.25, strokeDasharray='5 4')
                elif kind == 'next':
                    st = dict(fill=C['bg'], stroke=C['edge'], strokeWidth=1.25, strokeDasharray='5 4')
                if not jsx and st['fill'] == 'none':
                    st['fill'] = '#ffffff'
                inner += f"<rect {A(x=cx - n['w'] / 2, y=cy - h / 2, width=n['w'], height=h, rx=8, **st)}/>"
                y0 = cy - h / 2
                if not n['body']:
                    inner += text(f'{k}-{nid}-t', cx, cy + 4.5, n['title'], 12.5, 600)
                else:
                    inner += text(f'{k}-{nid}-t', cx, y0 + 24, n['title'], 12.5, 600)
                    for j, line in enumerate(n['body']):
                        inner += text(f'{k}-{nid}-{j + 1}', cx, y0 + 42 + 16 * j, line, 11, fill='quiet')
            out.append(g(f'{k}-{nid}', inner))
        body = ''.join(out)
        if jsx:
            return (f"export default () => <svg viewBox='0 0 {W} {self.H}' role='img' aria-label='{self.aria}' "
                    f"fontFamily='inherit'>{body}</svg>;")
        return (f"<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 {W} {self.H}' width='{W}' height='{self.H}' "
                f"font-family='Pretendard, Apple SD Gothic Neo, sans-serif'>{body}</svg>")


# ---------------- ① 릴스 ----------------
LANES_R = [('op', '조원·운영자', 12, 144), ('mer', '상인', 144, 468), ('prog', '프로그램', 468, 608), ('cus', '손님', 608, 748)]
r = Fig('reels', '릴스는 사진에서 읽은 것만 쓰고, 올리기는 상인이 직접 한다', '릴스 만들기 흐름: 조원, 상인, 프로그램, 손님', LANES_R, 5)
r.node('a1', 78, 1, 'step', '가게 정보 등록', ['가격·시세 표시 끔', '경매 표시 켬'])
r.node('m1', 222, 1, 'step', '사진·영상 찍기', ['폴더에 넣고 실행', '다음: 휴대폰 링크'])
r.node('p1', 538, 2, 'dec', ('품목·산지', '읽었나?'))
r.node('e1', 222, 2, 'warn', '못 읽은 건 빠짐', ['확인표에 적힘', '메모로 채워 다시'])
r.node('p2', 538, 3, 'main', '릴스·문구 만들기', ['15초 세로·게시 문구', '장면 확인표', '한 편 1분 안팎'])
r.node('m2', 222, 4, 'step', '확인하고 직접 올림', ['가격 안 나갔나', '산지가 맞나', '인스타그램 게시'])
r.node('c1', 678, 5, 'step', '보고 전화·방문', ['소매 가게·식당', '매장서 물건 확인'])
r.node('a2', 78, 5, 'next', '12/15 사용 기록', ['누른 횟수', '걸린 시간'])
r.edge('a1', 'r', 'm1', 'l')
r.edge('m1', 'r', 'p1', 't', '실행')
r.edge('p1', 'l', 'e1', 'r', '아니오', style='warn')
r.edge('e1', 't', 'm1', 'b', '다시 실행', style='warn')
r.edge('p1', 'b', 'p2', 't', '예')
r.edge('p2', 'b', 'm2', 'r', '결과물 4개')
r.edge('m2', 'b', 'c1', 'l', '게시')
r.edge('m2', 'l', 'a2', 't', '시범', style='next')

# ---------------- ② 시세 ----------------
LANES_S = [('op', '조원·운영자', 12, 144), ('prog', '프로그램', 144, 468), ('mer', '상인', 468, 608), ('auc', '경매장', 608, 748)]
s = Fig('sise', '시세는 aT 기록만 쓰고, 비교 못 한 것은 따로 보여 준다', '아침 시세 흐름: 조원, 프로그램, 상인, 경매장', LANES_S, 5)
s.node('a1', 78, 1, 'step', '볼 품목 등록', ['딸기·감귤 등', '가락 함께 보기'])
s.node('p1', 222, 1, 'step', 'aT 기록 가져오기', ['가락 110001', '오정 250001'])
s.node('n1', 390, 1, 'next', '다음: 새벽 자동', ['경매 전에 준비', '실패 땐 이유 한 줄'])
s.node('p2', 222, 2, 'dec', ('그날 기록', '있나?'))
s.node('e1', 390, 2, 'warn', '기록 없음 표시', ['어제 것을 오늘로', '보이지 않음'])
s.node('p3', 222, 3, 'dec', ('전날과', '비교 되나?'))
s.node('e2', 390, 3, 'warn', '비교 못 한 것', ['따로 모아 적음', '차이 큼·전날 없음'])
s.node('p4', 222, 4, 'main', '카톡 글·카드', ['가락 위·오정 아래', '전날 대비 %·물량', '손으로 3~4분'])
s.node('m1', 538, 4, 'step', '카톡에 붙여 넣기', ['나와의 채팅', '지금: 조원이 실행'])
s.node('k1', 678, 5, 'step', '경매 때 참고', ['가락 따라가는지', '[가설] 10경매일'])
s.edge('a1', 'r', 'p1', 'l')
s.edge('n1', 'l', 'p1', 'r', style='next')
s.edge('p1', 'b', 'p2', 't')
s.edge('p2', 'r', 'e1', 'l', '아니오', style='warn')
s.edge('p2', 'b', 'p3', 't', '예')
s.edge('p3', 'r', 'e2', 'l', '아니오', style='warn')
s.edge('p3', 'b', 'p4', 't', '예')
s.edge('e2', 'b', 'p4', 'r', '함께 실음', style='warn', path='M{x1} {y1}V{y2m}H{x2}')
s.edge('p4', 'r', 'm1', 'l', path='M{x1} {y2p}H{x2}')
s.edge('m1', 'b', 'k1', 'l', '출근길에 봄')

# ---------------- ③ 정산 ----------------
LANES_P = [('op', '조원·운영자', 12, 144), ('mer', '상인', 144, 468), ('sheet', '구글 시트', 468, 608), ('cli', '거래처', 608, 748)]
p = Fig('settle', '정산은 붙여 넣기 한 번, 이름이 다르면 그 줄만 고친다', '정산 흐름: 조원, 상인, 구글 시트, 거래처', LANES_P, 5)
p.node('a1', 78, 1, 'step', '시트 사본 주기', ['정산·낙찰·출고 탭'])
p.node('m1', 222, 1, 'step', '농협 사이트 접속', ['상인이 직접 로그인', '낙찰 내역 복사'])
p.node('m2', 222, 2, 'step', '붙여 넣고 출고 적기', ['낙찰내역 탭에 붙임', '출고 탭에 거래처별'])
p.node('s1', 538, 3, 'dec', ('품종 이름', '같나?'))
p.node('e1', 222, 3, 'warn', '그 줄이 0으로', ['글자 맞춰 고치기', '다음: 알려 주기'])
p.node('a2', 78, 4, 'next', '열 순서 맞추기', ['원본 한 번 받아', '[미확인]'])
p.node('s2', 538, 4, 'main', '순이익 계산', ['품종별 판매·원가', '지금 4줄까지', '다음: 줄 제한 없이'])
p.node('m3', 222, 5, 'step', '오늘 순이익 확인', ['예시 169,500원', '이익률 9.5%'])
p.node('c1', 678, 5, 'next', '카톡 영수증', ['지금: 시트 복사', '다음: 자동 글'])
p.edge('a1', 'r', 'm1', 'l')
p.edge('m1', 'b', 'm2', 't')
p.edge('m2', 'r', 's1', 't', '정리')
p.edge('s1', 'l', 'e1', 'r', '아니오', style='warn')
p.edge('e1', 't', 'm2', 'b', '고쳐서 다시', style='warn')
p.edge('s1', 'b', 's2', 't', '예')
p.edge('a2', 'r', 's2', 'l', '열 순서', style='next')
p.edge('s2', 'b', 'm3', 'r')
p.edge('s2', 'r', 'c1', 't', '거래처별 합계', style='next')

for f in (r, s, p):
    with open(os.path.join(OUT, f'{f.key}.svg'), 'w') as fh:
        fh.write(f.build(HEX, False))
    with open(os.path.join(OUT, f'{f.key}.jsx.txt'), 'w') as fh:
        fh.write(f.build(TOK, True))
print('ok', [f.H for f in (r, s, p)])


# ---------- 문서 위젯용 짧은 코드 (같은 그림) ----------
def compact(f):
    HD = "fontSize='12.5' fontWeight='600' fill={ink} textAnchor='middle'"
    k = f.key
    n = lambda v: ('%g' % v)
    P = []
    pre = ("export default () => { const ink = 'var(--cds-text-primary)', quiet = 'var(--cds-text-secondary)', edge = 'var(--cds-chart-axis)', "
           "grid = 'var(--cds-chart-grid)', tint = 'var(--cds-chart-reference-tint)', accent = 'var(--cds-chart-categorical-1)', warn = 'var(--cds-chart-status-warning)'; "
                      "const bx = (cx, cy, w, h, kind) => <rect x={cx - w / 2} y={cy - h / 2} width={w} height={h} rx='8' fill={kind === 'main' ? accent : kind === 'warn' ? warn : 'none'} fillOpacity={kind === 'main' ? 0.12 : kind === 'warn' ? 0.08 : 1} stroke={kind === 'main' ? accent : kind === 'warn' ? warn : edge} strokeWidth={kind === 'main' ? 2 : 1.25} strokeDasharray={kind === 'warn' || kind === 'next' ? '5 4' : 'none'}/>; "
           "const dm = (cx, cy) => <polygon points={`${cx - 62},${cy} ${cx},${cy - 36} ${cx + 62},${cy} ${cx},${cy + 36}`} fill='none' stroke={edge} strokeWidth='1.25'/>; "
           f"const ar = (d, kind) => <path d={{d}} fill='none' stroke={{kind === 'warn' ? warn : edge}} strokeWidth='1.25' strokeDasharray={{kind === 'solid' ? 'none' : '5 4'}} markerEnd={{kind === 'warn' ? 'url(#{k}-warn)' : 'url(#{k}-arrow)'}}/>; "
           "const lane = (x0, x1, i) => <rect x={x0} y='64' width={x1 - x0} height={" + str(f.H - 80) + "} fill={i % 2 === 0 ? tint : 'none'} stroke={grid} strokeWidth='1'/>; "
           f"return <svg viewBox='0 0 760 {f.H}' role='img' aria-label='{f.aria}'>")
    P.append(pre)
    P.append(f"<defs><marker id='{k}-arrow' viewBox='0 0 10 10' refX='9' refY='5' markerWidth='6' markerHeight='6' orient='auto-start-reverse'><path d='M0 0L10 5L0 10z' fill={{edge}}/></marker>"
             f"<marker id='{k}-warn' viewBox='0 0 10 10' refX='9' refY='5' markerWidth='6' markerHeight='6' orient='auto-start-reverse'><path d='M0 0L10 5L0 10z' fill={{warn}}/></marker></defs>")
    P.append(f"<text data-claude-text-id='{k}-title' x='24' y='30' fontSize='15' fontWeight='600' fill={{ink}}>{f.title}</text>")
    P.append(f"<text data-claude-text-id='{k}-legend' x='24' y='50' fontSize='11' fill={{quiet}}>실선 = 지금 됨 · 회색 점선 = 다음 단계 · 노란 점선 = 예외 길</text>")
    for i, (lid, name, x0, x1) in enumerate(f.lanes):
        P.append(f"<g data-claude-anchor='lane-{lid}'>{{lane({x0}, {x1}, {i})}}<text data-claude-text-id='{k}-lane-{lid}' x='{n((x0 + x1) / 2)}' y='86' fontSize='12.5' fontWeight='600' fill={{quiet}} textAnchor='middle'>{name}</text></g>")
    P.append("<g data-claude-anchor='connectors'>" + ''.join(
        f"{{ar('{e['path']}', '{e['style'] if e['style'] != 'main' else 'solid'}')}}" for e in f.edges) + "</g>")
    for i, e in enumerate(f.edges):
        if e['label']:
            x, y, a = e['lpos']
            P.append(f"<text data-claude-text-id='{k}-e{i}-{e['a']}-{e['b']}' x='{n(x)}' y='{n(y)}' fontSize='11' fill={{quiet}} textAnchor='{a}'>{e['label']}</text>")
    for nid, nd in f.nodes.items():
        cx, cy = nd['cx'], nd['cy']
        if nd['kind'] == 'dec':
            t1, t2 = nd['title']
            P.append(f"<g data-claude-anchor='{k}-{nid}'>{{dm({cx}, {cy})}}<text data-claude-text-id='{k}-{nid}-t1' x='{cx}' y='{cy - 3}' {HD}>{t1}</text><text data-claude-text-id='{k}-{nid}-t2' x='{cx}' y='{cy + 13}' {HD}>{t2}</text></g>")
            continue
        h = box_h(len(nd['body']))
        y0 = cy - h / 2
        s = f"<g data-claude-anchor='{k}-{nid}'>{{bx({cx}, {cy}, {nd['w']}, {h}, '{nd['kind']}')}}"
        if not nd['body']:
            s += f"<text data-claude-text-id='{k}-{nid}-t' x='{cx}' y='{n(cy + 4.5)}' {HD}>{nd['title']}</text>"
        else:
            s += f"<text data-claude-text-id='{k}-{nid}-t' x='{cx}' y='{n(y0 + 24)}' {HD}>{nd['title']}</text>"
            for j, line in enumerate(nd['body']):
                s += f"<text data-claude-text-id='{k}-{nid}-{j + 1}' x='{cx}' y='{n(y0 + 42 + 16 * j)}' fontSize='11' fill={{quiet}} textAnchor='middle'>{line}</text>"
        P.append(s + '</g>')
    P.append('</svg>; };')
    return ''.join(P)


for f in (r, s, p):
    with open(os.path.join(OUT, f'{f.key}.widget.txt'), 'w') as fh:
        fh.write(compact(f))
