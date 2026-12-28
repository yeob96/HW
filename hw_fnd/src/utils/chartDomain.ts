/**
 * 시세 그래프의 세로 범위(만원). 눈금은 0.1억 단위로 적는데, 값이 거의 같으면(거래가 한두 건)
 * '15.8억' 이 세 번 거듭된다 — 그럴 때만 0.4억 폭으로 벌려 눈금마다 다른 값이 되게 한다.
 * 그 밖에는 그래프가 알아서 정한다.
 */
export function priceDomain(values: number[]): [number, number] | ['auto', 'auto'] {
  const min = Math.min(...values)
  const max = Math.max(...values)
  if (values.length === 0 || max - min >= 4000) return ['auto', 'auto']
  let lo = Math.floor(min / 1000) * 1000
  let hi = Math.ceil(max / 1000) * 1000
  while (hi - lo < 4000) {
    hi += 1000
    if (hi - lo < 4000 && lo >= 1000) lo -= 1000
  }
  return [lo, hi]
}
