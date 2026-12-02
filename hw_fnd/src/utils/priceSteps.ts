/**
 * 공매 가격 범위 슬라이더의 눈금 — 1억 미만은 천만 원 몇 칸, 그 위로는 1억 단위로 100억까지.
 * 맨 끝 칸(100억)은 "100억 이상 · 제한 없음" 으로 본다 — 그보다 비싼 물건도 있어서 상한을 두지 않는다.
 */
const UNDER_EOK = [0, 10_000_000, 30_000_000, 50_000_000, 70_000_000]
export const PRICE_STEPS = [...UNDER_EOK, ...Array.from({ length: 100 }, (_, i) => (i + 1) * 100_000_000)]
/** 맨 끝 칸 — 상한 없음 */
export const PRICE_LAST = PRICE_STEPS.length - 1

/** 눈금 숫자를 둘 칸 — 0 · 25억 · 50억 · 75억 · 100억 */
export const PRICE_TICKS = [0, 25, 50, 75, 100].map((eok) => PRICE_STEPS.indexOf(eok * 100_000_000))

/** 1,000만 · 1억 · 1억 5,000만 · 10억 */
export function shortWon(won: number) {
  if (won === 0) return '0'
  if (won >= 100_000_000) {
    const eok = Math.floor(won / 100_000_000)
    const man = Math.round((won % 100_000_000) / 10_000)
    return man ? `${eok}억 ${man.toLocaleString()}만` : `${eok}억`
  }
  return `${(won / 10_000).toLocaleString()}만`
}

/** 원 단위 문자열 → 눈금 칸. 눈금에 없는 값(예전 조건)은 가장 가까운 칸으로 */
export function priceStepOf(won: string, fallback: number) {
  if (!won) return fallback
  const v = Number(won)
  let best = 0
  PRICE_STEPS.forEach((s, i) => {
    if (Math.abs(s - v) < Math.abs(PRICE_STEPS[best] - v)) best = i
  })
  return best
}

/** 버튼 글자 — "전체", "1억 ~ 5억", "1억 이상", "5억 이하" */
export function priceLabel(min: string, max: string) {
  if (!min && !max) return '전체'
  if (min && max) return `${shortWon(Number(min))} ~ ${shortWon(Number(max))}`
  return min ? `${shortWon(Number(min))} 이상` : `${shortWon(Number(max))} 이하`
}
