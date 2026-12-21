/** 시세 그래프에서 비교할 때 평형마다 선 색 — 첫 선은 사이트 강조색 (components/ComplexPriceChart) */
/** 비교 선 색 — 한 번에 견줄 수 있는 평형 수도 이 개수(10개)까지 */
export const SERIES_COLORS = ['#f97316', '#2563eb', '#16a34a', '#9333ea', '#db2777', '#0891b2', '#ca8a04', '#dc2626', '#4f46e5', '#65a30d']

/** 만원 → "8억 365" · "8억" · "9,500만" (그래프 말풍선·목록은 짧게, '만원' 빼고) */
export function eok(manwon: number): string {
  const e = Math.floor(manwon / 10000)
  const rest = Math.round(manwon % 10000)
  if (e > 0 && rest > 0) return `${e}억 ${rest.toLocaleString()}`
  if (e > 0) return `${e}억`
  return `${rest.toLocaleString()}만`
}
