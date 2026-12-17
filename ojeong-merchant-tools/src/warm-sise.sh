#!/bin/bash
# 발표 전 '데우기' (12/17): 정식 주소의 시세 답을 한 번씩 미리 불러 Vercel CDN에 받아 두게 한다.
#   그 뒤 여러 사람이 QR로 한꺼번에 열어도 같은 답이 나가서 aT를 다시 부르지 않는다 (429 막힘 줄이기).
#   받아 두는 시간: 기본 시세 3분(한국 0:30~11:00 경매 시간) / 10분(그 밖) · 카톡 글 10분 · 크기별 30분 (api/live.js).
#   지난 숫자를 저장해 두는 것이 아니라, 지금 aT에서 받은 오늘 숫자를 CDN이 잠깐 같이 쓰는 것뿐이다.
#
# 쓰는 법: 발표 3~5분 전에  bash src/warm-sise.sh
#   한 주소씩 차례로 부른다 (한꺼번에 부르면 그것 때문에 429가 날 수 있음).
#   주의: 이 뒤에 배포하면 CDN이 비워진다. 배포했다면 1분쯤 뒤 다시 실행한다.
SITE="${1:-https://ojeong-merchant-tools.vercel.app}"
ok_all=1
tmp=$(mktemp)
for path in "/api/live" "/api/live?view=text" "/api/live?view=size"; do
  for try in 1 2 3; do
    out=$(curl -s -m 40 -o "$tmp" -w '%{http_code} %{time_total} %header{x-vercel-cache}' "$SITE$path")
    body=$(head -c 400 "$tmp")
    if echo "$body" | grep -q '"ok":true'; then
      made=$(echo "$body" | grep -o '"madeAt":"[^"]*"' | head -1 | cut -d'"' -f4)
      echo "됨    $path  ($out${made:+ · $made 기록})"
      break
    fi
    why=$(echo "$body" | grep -o '"why":"[^"]*"' | head -1 | cut -d'"' -f4)
    if [ "$try" = 3 ]; then echo "못 됨 $path  ($out · ${why:-답 없음})"; ok_all=0; break; fi
    echo "다시  $path  (${why:-$out}) → 25초 뒤 한 번 더"
    sleep 25
  done
done
rm -f "$tmp"
[ "$ok_all" = 1 ] && echo "다 데웠어요. 지금부터 몇 분 동안은 여러 사람이 열어도 aT를 다시 부르지 않아요." || echo "일부를 못 데웠어요. 1분 뒤 다시 실행해 주세요."
