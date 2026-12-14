// 시험 전용(이 맥에서만): aT 실시간 경매현황 화면에서 하루치 기록을 가져온다. get-sise.ps1 Get-Day 와 같은 방식.
const BASE = 'https://at.agromarket.kr';
const cache = new Map();
export async function portalDay(date, market, c) {
  const key = [date, market, c.large, c.mid, c.small].join('|');
  if (cache.has(key)) return cache.get(key);
  const rows = [];
  for (let pg = 1; pg <= 200; pg++) {
    const q = `saledate=${date}&whsalCd=${market}&largeCd=${c.large}&midCd=${c.mid}&smallCd=${c.small}&pageSize=50&pageNo=${pg}`;
    const h = await fetch(`${BASE}/domeinfo/sanRealtime.do?${q}`, { headers: { 'User-Agent': 'Mozilla/5.0 (price-check script)' } }).then((r) => r.text());
    const tb = (h.match(/<tbody>([\s\S]*?)<\/tbody>/) || [, ''])[1];
    let n = 0;
    for (const tr of tb.matchAll(/<tr>([\s\S]*?)<\/tr>/g)) {
      const c2 = [...tr[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => m[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim());
      if (c2.length < 12) continue;
      rows.push({ date: c2[0], time: c2[1], variety: c2[7], unit: c2[9], qty: +c2[10].replace(/,/g, ''), price: +c2[11].replace(/,/g, '') });
      n++;
    }
    if (n < 50) break;
  }
  cache.set(key, rows);
  return rows;
}
