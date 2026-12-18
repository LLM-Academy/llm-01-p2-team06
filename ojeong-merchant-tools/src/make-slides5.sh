#!/bin/zsh
# src/slides5.html → slides/오정시장_상인도구_발표_v5.pdf (Chrome으로 인쇄)
cd "$(dirname "$0")/.."
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --disable-gpu --no-pdf-header-footer \
  --virtual-time-budget=8000 --print-to-pdf="slides/오정시장_상인도구_발표_v5.pdf" "file://$PWD/src/slides5.html" 2>/dev/null
ls -la "slides/오정시장_상인도구_발표_v5.pdf"
