import { useEffect, useRef, useState } from 'react'
import { RangeSlider } from './RangeSlider'
import { fieldClass } from './RegionMultiPicker'

/**
 * 최저입찰가 범위 — 버튼을 누르면 창이 열리고, 슬라이더 하나의 두 손잡이로 최소·최대를 고른다.
 * 공매 가격은 수백만 원부터 수백억까지라 금액을 그대로 늘어놓으면 싼 쪽이 한 점에 몰린다. 그래서 자주 찾는 금액을
 * 눈금(PRICE_STEPS)으로 두고 손잡이는 눈금 칸을 움직인다. 맨 끝 칸은 "제한 없음"이다.
 * 끌 때마다 검색하지 않도록 창 안에서 고른 값은 "적용"을 눌러야 반영된다.
 */
export const PRICE_STEPS = [
  0, 10_000_000, 30_000_000, 50_000_000, 100_000_000, 200_000_000, 300_000_000, 500_000_000, 700_000_000,
  1_000_000_000, 2_000_000_000, 5_000_000_000,
]
const LAST = PRICE_STEPS.length // 맨 끝 칸 = 제한 없음

/** 1,000만 · 1억 · 1억 5,000만 · 10억 */
function short(won: number) {
  if (won === 0) return '0'
  if (won >= 100_000_000) {
    const eok = Math.floor(won / 100_000_000)
    const man = Math.round((won % 100_000_000) / 10_000)
    return man ? `${eok}억 ${man.toLocaleString()}만` : `${eok}억`
  }
  return `${(won / 10_000).toLocaleString()}만`
}

const stepOf = (won: string, fallback: number) => {
  if (!won) return fallback
  const i = PRICE_STEPS.indexOf(Number(won))
  return i === -1 ? fallback : i
}

/** 버튼 글자 — "가격 전체", "1억 ~ 5억", "1억 이상", "5억 이하" */
export function priceLabel(min: string, max: string) {
  if (!min && !max) return '전체'
  if (min && max) return `${short(Number(min))} ~ ${short(Number(max))}`
  return min ? `${short(Number(min))} 이상` : `${short(Number(max))} 이하`
}

export function PriceRangePicker({
  min,
  max,
  onChange,
}: {
  /** 원 단위 문자열, 빈 값이면 제한 없음 */
  min: string
  max: string
  onChange: (range: { minPrice: string; maxPrice: string }) => void
}) {
  const [open, setOpen] = useState(false)
  const [lo, setLo] = useState(0)
  const [hi, setHi] = useState(LAST)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onClick = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('mousedown', onClick)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onClick)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  const toggle = () => {
    if (!open) {
      // 열 때마다 지금 걸린 조건에서 시작한다
      setLo(stepOf(min, 0))
      setHi(stepOf(max, LAST))
    }
    setOpen((v) => !v)
  }
  const wonAt = (i: number) => (i >= LAST ? null : PRICE_STEPS[i])
  const apply = () => {
    const minWon = lo > 0 ? wonAt(lo) : null
    const maxWon = wonAt(hi)
    onChange({ minPrice: minWon ? String(minWon) : '', maxPrice: maxWon != null ? String(maxWon) : '' })
    setOpen(false)
  }
  const draftLabel = priceLabel(lo > 0 ? String(wonAt(lo)) : '', hi < LAST ? String(wonAt(hi)) : '')
  const active = Boolean(min || max)

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-haspopup="dialog"
        className={[
          fieldClass,
          'flex w-full min-w-0 items-center justify-between gap-2 text-left',
          active ? 'border-orange-500 dark:border-orange-400' : '',
        ].join(' ')}
      >
        <span className="truncate">
          <span className="mr-1.5 text-neutral-400">가격</span>
          {priceLabel(min, max)}
        </span>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={`shrink-0 text-neutral-400 ${open ? 'rotate-180' : ''}`} aria-hidden>
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="최저입찰가 범위"
          className="absolute left-0 z-40 mt-1 w-[min(420px,calc(100vw-2rem))] rounded-xl border border-neutral-200 bg-white p-4 shadow-xl dark:border-neutral-700 dark:bg-neutral-900"
        >
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-sm font-semibold">최저입찰가</p>
            <p className="text-sm font-bold text-orange-600 dark:text-orange-400">{draftLabel}</p>
          </div>
          <div className="mt-3 px-1">
            <RangeSlider
              accent
              min={0}
              max={LAST}
              step={1}
              valueMin={lo}
              valueMax={hi}
              onChangeMin={setLo}
              onChangeMax={setHi}
              labelMin="최소 가격"
              labelMax="최대 가격"
              formatTick={(v) => {
                const i = Math.round(v)
                return i >= LAST ? '제한 없음' : short(PRICE_STEPS[i])
              }}
            />
          </div>
          <div className="mt-3 flex justify-between text-xs text-neutral-500 dark:text-neutral-400">
            <span>최소 {lo > 0 ? short(PRICE_STEPS[lo]) : '없음'}</span>
            <span>최대 {hi < LAST ? short(PRICE_STEPS[hi]) : '없음'}</span>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => (setLo(0), setHi(LAST))}
              className="cursor-pointer rounded-md px-3 py-1 text-xs text-neutral-500 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-800"
            >
              초기화
            </button>
            <button type="button" onClick={apply} className="btn-accent cursor-pointer rounded-md px-3 py-1 text-xs font-semibold">
              적용
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
