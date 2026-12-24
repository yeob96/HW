import { PRICE_LAST as LAST, PRICE_STEPS, PRICE_TICKS, priceLabel, priceStepOf, shortWon as short } from '../utils/priceSteps'
import { StepRangePicker } from './StepRangePicker'

/**
 * 최저입찰가 범위 — 버튼을 누르면 창이 열리고, 슬라이더 하나의 두 손잡이로 최소·최대를 고른다 (StepRangePicker).
 * 눈금은 1억 미만 몇 칸 + 1억 단위로 100억까지 (utils/priceSteps). 맨 끝 칸은 "100억 이상 · 제한 없음".
 * 끌 때마다 검색하지 않도록 창 안에서 고른 값은 "적용"을 눌러야 반영된다.
 */
export function PriceRangePicker({
  min,
  max,
  onChange,
  title = '최저입찰가',
  compact = false,
}: {
  /** 원 단위 문자열, 빈 값이면 제한 없음 */
  min: string
  max: string
  onChange: (range: { minPrice: string; maxPrice: string }) => void
  /** 창 머리 — 공매는 최저입찰가, 아파트 시세는 실거래 중앙값 */
  title?: string
  /** 상세검색 칸 — 위에 이름이 따로 있어 '가격' 없이, 다른 칸과 같은 높이로 */
  compact?: boolean
}) {
  const wonAt = (i: number) => (i >= LAST ? null : PRICE_STEPS[i])
  /** 칸 → 원 단위 문자열 (최소 0칸·최대 끝 칸은 제한 없음 '') */
  const minOf = (lo: number) => (lo > 0 ? String(wonAt(lo)) : '')
  const maxOf = (hi: number) => (hi < LAST ? String(wonAt(hi)) : '')
  return (
    <StepRangePicker
      title={title}
      prefix={compact ? undefined : '가격'}
      className={compact ? 'h-9' : undefined}
      lo={priceStepOf(min, 0)}
      hi={priceStepOf(max, LAST)}
      last={LAST}
      ticks={PRICE_TICKS}
      formatTick={(i) => (i >= LAST ? '100억+' : short(PRICE_STEPS[i]))}
      rangeLabel={(lo, hi) => priceLabel(minOf(lo), maxOf(hi))}
      minText={(lo) => `최소 ${lo > 0 ? short(PRICE_STEPS[lo]) : '없음'}`}
      maxText={(hi) => `최대 ${hi < LAST ? short(PRICE_STEPS[hi]) : '100억 이상 (제한 없음)'}`}
      labelMin="최소 가격"
      labelMax="최대 가격"
      onApply={(lo, hi) => onChange({ minPrice: minOf(lo), maxPrice: maxOf(hi) })}
    />
  )
}
