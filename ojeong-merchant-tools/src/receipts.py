# 발표 시연용 '예시' 영수증·거래명세서 그림 만들기 (실제 거래가 아님. 가게 이름은 모두 '예시 ~')
#   python3 src/receipts.py   → 시연사진/영수증/*.jpg, 정답.json
import json, os, subprocess, html
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, '시연사진', '영수증'); SRC = os.path.join(OUT, 'src')
CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
os.makedirs(SRC, exist_ok=True)
w = lambda n: f'{n:,}'

def slip(title, shop, info, rows, total, date, foot=''):
    """좁은 감열지 영수증"""
    trs = ''.join(f'<tr><td>{html.escape(a)}</td><td class=r>{html.escape(b)}</td></tr>' for a, b in rows)
    return f'''<div class="slip"><h1>{title}</h1><p class=c><b>{shop}</b><br>{info}</p><p>일시: {date}</p><hr>
<table>{trs}</table><hr><table><tr><td><b>합계</b></td><td class=r><b>{w(total)}원</b></td></tr></table><p class=c>{foot}</p>
<p class="ex">※ 발표용 예시 영수증 (실제 거래 아님)</p></div>'''

def sheet(title, seller, buyer, rows, date):
    """넓은 거래명세서 (품목·규격·수량·단가·금액)"""
    trs = ''.join(f'<tr><td>{html.escape(a)}</td><td>{html.escape(b)}</td><td class=r>{q}</td><td class=r>{w(p)}</td><td class=r>{w(q*p)}</td></tr>' for a, b, q, p in rows)
    tot = sum(q * p for _, _, q, p in rows)
    return f'''<div class="sheet"><h1>{title}</h1><table class=hd><tr><td>공급자: <b>{seller}</b></td><td>받는 분: {buyer}</td></tr><tr><td>작성일: {date}</td><td></td></tr></table>
<table class=it><tr><th>품목</th><th>규격</th><th>수량</th><th>단가</th><th>금액</th></tr>{trs}
<tr class=tot><td colspan=4>합계 금액</td><td class=r>{w(tot)}</td></tr></table><p class="ex">※ 발표용 예시 명세서 (실제 거래 아님)</p></div>'''

CSS = '''<style>body{margin:0;background:#d9d6cf;font-family:"Apple SD Gothic Neo","Malgun Gothic",sans-serif;color:#222}
.slip{width:330px;margin:30px auto;background:#fffdf8;padding:22px 20px;font-size:15px;line-height:1.5;box-shadow:0 2px 8px rgba(0,0,0,.25);transform:rotate(-1.2deg)}
.slip h1{font-size:20px;text-align:center;margin:0 0 6px}.c{text-align:center}hr{border:0;border-top:1px dashed #555}
table{width:100%;border-collapse:collapse}.r{text-align:right}.ex{font-size:11px;color:#777;text-align:center;margin-top:14px}
.sheet{width:760px;margin:30px auto;background:#fff;padding:26px 28px;font-size:15px;box-shadow:0 2px 8px rgba(0,0,0,.25);transform:rotate(.6deg)}
.sheet h1{text-align:center;letter-spacing:.5em;font-size:24px;margin:0 0 14px}.hd td{padding:4px 0}
.it{margin-top:12px}.it th,.it td{border:1px solid #444;padding:7px 9px}.it th{background:#eee}.tot td{font-weight:700}
.hand{font-family:"Nanum Pen Script","AppleMyungjo",serif;font-size:19px}</style>'''

R = [
 ('01_박스_명세서', 'sheet', sheet('거 래 명 세 서', '예시 포장 상사', '예시 과일 상회', [('과일박스 5kg', '골판지', 100, 1100)], '2026-12-11'),
  [('포장재', 110000)]),
 ('02_용달_영수증', 'slip', slip('영 수 증', '예시 용달', '대전 대덕구 (예시)', [('운임 (오정시장→세종)', '45,000'), ('하차비', '5,000')], 50000, '2026-12-11 06:40', '이용해 주셔서 감사합니다'),
  [('운송비', 50000)]),
 ('03_낙찰_계산서', 'sheet', sheet('낙 찰 계 산 서', '예시청과㈜ (도매법인)', '중도매인 예시 과일 상회', [('딸기 설향', '0.5kg 상자', 20, 4800), ('대추방울', '5kg 상자', 10, 10500)], '2026-12-11'),
  [('물건값', 201000)]),
 ('04_인부_일당', 'slip', slip('영 수 증', '하차 인부 (개인)', '오정시장 하역 (예시)', [('인부 일당 2명', '260,000')], 260000, '2026-12-11', '위 금액을 일당으로 받았습니다'),
  [('인건비', 260000)]),
 ('05_위탁_수수료', 'slip', slip('수수료 영수증', '예시 도매법인', '위탁 판매 정산 (예시)', [('판매 금액', '500,000'), ('위탁 수수료 7%', '35,000')], 35000, '2026-12-11', '수수료만 청구합니다'),
  [('수수료', 35000)]),
 ('06_식당_카드', 'slip', slip('카드 영수증', '예시 식당', '대전 대덕구 오정동 (예시)', [('김치찌개 x2', '18,000'), ('공기밥 x1', '1,000')], 19000, '2026-12-11 12:20', '승인번호 0000 (예시)'),
  [('기타', 19000)]),
 ('07_스티로폼_배송_섞임', 'sheet', sheet('거 래 명 세 서', '예시 포장 상사', '예시 과일 상회', [('스티로폼 상자', '중', 50, 800), ('배송비', '오정시장', 1, 10000)], '2026-12-11'),
  [('포장재', 40000), ('운송비', 10000)]),
 ('08_퀵서비스', 'slip', slip('영 수 증', '예시 퀵서비스', '오토바이 퀵 (예시)', [('퀵 요금 (오정→둔산)', '15,000')], 15000, '2026-12-11 09:05'),
  [('운송비', 15000)]),
 ('09_테이프_랩', 'slip', slip('영 수 증', '예시 철물·포장', '오정시장 앞 (예시)', [('OPP 테이프 x10', '15,000'), ('업소용 랩 x2', '16,000')], 31000, '2026-12-11 05:50'),
  [('포장재', 31000)]),
]
answers = {}
for name, kind, body, expect in R:
    src = os.path.join(SRC, name + '.html')
    open(src, 'w', encoding='utf-8').write('<!doctype html><meta charset=utf-8>' + CSS + body)
    size = '900,560' if kind == 'sheet' else '520,640'
    png = os.path.join(OUT, name + '.png')
    subprocess.run([CHROME, '--headless=new', '--hide-scrollbars', '--force-device-scale-factor=2', f'--window-size={size}',
                    f'--screenshot={png}', 'file://' + src], check=True, capture_output=True)
    jpg = os.path.join(OUT, name + '.jpg')
    subprocess.run(['sips', '-s', 'format', 'jpeg', '-s', 'formatOptions', '85', png, '--out', jpg], check=True, capture_output=True)
    os.remove(png)
    answers[name + '.jpg'] = [{'category': c, 'amount': a} for c, a in expect]
json.dump(answers, open(os.path.join(OUT, '정답.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(len(answers), '장 →', OUT)
