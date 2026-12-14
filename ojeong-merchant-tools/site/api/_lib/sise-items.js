// 매일 새벽 시세를 볼 품목 (morning-sise/관심품목.txt 와 같은 다섯 개).
// 코드는 aT 품목 검색에서 get-sise.ps1 과 같은 규칙으로 찾은 값이다 (2026-12-11 확인):
//   품종 이름이 똑같으면 그 소분류, 아니면 품목(중분류) 이름이 같으면 그 품목 전체.
// 품목을 바꾸려면 이 목록을 고치고 다시 배포한다. 코드는 README의 '품목 더하기'를 본다.
export const ITEMS = [
  { name: '딸기', codes: { large: '08', mid: '04', small: '' } },      // 품목 '딸기' 전체
  { name: '대추방울', codes: { large: '08', mid: '06', small: '03' } }, // 방울토마토 > 대추방울
  { name: '감귤', codes: { large: '06', mid: '14', small: '' } },      // 품목 '감귤' 전체
  { name: '사과', codes: { large: '06', mid: '01', small: '' } },      // 품목 '사과' 전체
  { name: '배', codes: { large: '06', mid: '02', small: '' } },        // 품목 '배' 전체
];
