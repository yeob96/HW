import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react'
import { type DismissReason, useDismiss } from '../utils/useDismiss'
import { RangeSlider } from './RangeSlider'
import { fieldClass } from './RegionMultiPicker'

/** 창 너비 (px) — 화면이 좁으면 화면 폭에 맞춘다 */
const PANEL_PX = 380

/**
 * 범위 고르기 — 버튼을 누르면 창이 열리고, 슬라이더 하나의 두 손잡이로 최소·최대 칸을 고른다 (공매 목록의 가격·건물 연식·유찰).
 * 칸은 0 ~ last 의 정수. 0 은 "최소 없음", last 는 "최대 없음(그 이상 포함)"으로 본다.
 * 끌 때마다 검색하지 않도록 창 안에서 고른 값은 "적용"을 눌러야 반영된다. 창이 화면 오른쪽 밖으로 나가면 버튼 오른쪽에 맞춰 연다.
 * 창은 살짝 비친다(뒤가 아주 조금 보이게). 바깥을 누르거나 Esc·마우스 휠·스크롤이면 닫힌다 (useDismiss) —
 * 휠·스크롤·바깥 누르기로 닫힐 때는 고르던 값을 적용하고 닫는다 (Esc 만 고르던 값을 버린다).
 */
export function StepRangePicker({
  title,
  prefix,
  lo: appliedLo,
  hi: appliedHi,
  last,
  ticks,
  formatTick,
  rangeLabel,
  minText,
  maxText,
  labelMin,
  labelMax,
  onApply,
  className,
}: {
  /** 창 머리 (최저입찰가 · 건물 연식 · 유찰 횟수) */
  title: string
  /** 버튼 안 회색 머리말 (가격) — 없으면 값만 */
  prefix?: string
  /** 지금 걸린 조건의 칸 (최소 없음 0, 최대 없음 last) */
  lo: number
  hi: number
  last: number
  ticks: number[]
  formatTick: (i: number) => string
  /** 버튼·창 머리의 범위 글자 — "전체", "5년 이내" … */
  rangeLabel: (lo: number, hi: number) => string
  /** 창 아래 왼쪽·오른쪽 글자 — "최소 없음" · "최대 30년 넘어도" … */
  minText: (lo: number) => string
  maxText: (hi: number) => string
  labelMin: string
  labelMax: string
  /** 적용 — 최소 없음이면 lo 0, 최대 없음이면 hi last */
  onApply: (lo: number, hi: number) => void
  /** 버튼 크기 등 덧붙일 클래스 */
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const [lo, setLo] = useState(0)
  const [hi, setHi] = useState(last)
  const [alignRight, setAlignRight] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  // 휠·스크롤·바깥 누르기로 닫힐 때 적용할 값 — 닫기 함수는 한 번만 만들므로 최신 값은 ref 로 읽는다
  const latest = useRef({ lo, hi, appliedLo, appliedHi, onApply })
  useEffect(() => {
    latest.current = { lo, hi, appliedLo, appliedHi, onApply }
  })
  const close = useCallback((reason: DismissReason) => {
    const d = latest.current
    // 휠과 스크롤이 한꺼번에 와도 한 번만 적용한다 (적용한 값을 기억해 같은 값이면 건너뛴다)
    if (reason !== 'escape' && (d.lo !== d.appliedLo || d.hi !== d.appliedHi)) {
      d.onApply(d.lo, d.hi)
      d.appliedLo = d.lo
      d.appliedHi = d.hi
    }
    setOpen(false)
  }, [])
  useDismiss(open, ref, close)

  const toggle = () => {
    // 열린 채 버튼을 다시 누르면 바깥을 누른 것처럼 — 고르던 값을 적용하고 닫는다
    if (open) return close('outside')
    // 열 때마다 지금 걸린 조건에서 시작한다
    setLo(appliedLo)
    setHi(appliedHi)
    const box = ref.current?.getBoundingClientRect()
    setAlignRight(box != null && box.left + Math.min(PANEL_PX, window.innerWidth - 32) > window.innerWidth - 16)
    setOpen(true)
  }
  const apply = () => {
    onApply(lo, hi)
    setOpen(false)
  }
  const active = appliedLo > 0 || appliedHi < last

  return (
    <div ref={ref} className="relative min-w-0">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-haspopup="dialog"
        className={[
          fieldClass,
          'flex w-full min-w-0 items-center justify-between gap-2 text-left',
          active ? 'border-orange-500 dark:border-orange-400' : '',
          className ?? '',
        ].join(' ')}
      >
        <span className="truncate">
          {prefix && <span className="mr-1.5 text-neutral-400">{prefix}</span>}
          {rangeLabel(appliedLo, appliedHi)}
        </span>
        <ChevronIcon open={open} />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={title}
          style={{ width: `min(${PANEL_PX}px, calc(100vw - 2rem))` }}
          className={`absolute z-40 mt-1 rounded-xl border border-neutral-200 bg-white/90 p-4 shadow-xl backdrop-blur-sm dark:border-neutral-700 dark:bg-neutral-900/90 ${
            alignRight ? 'right-0' : 'left-0'
          }`}
        >
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-sm font-semibold">{title}</p>
            <p className="text-sm font-bold text-orange-600 dark:text-orange-400">{rangeLabel(lo, hi)}</p>
          </div>
          <div className="mt-3 px-1">
            <RangeSlider
              accent
              min={0}
              max={last}
              step={1}
              valueMin={lo}
              valueMax={hi}
              onChangeMin={setLo}
              onChangeMax={setHi}
              labelMin={labelMin}
              labelMax={labelMax}
              ticks={ticks}
              formatTick={(v) => formatTick(Math.round(v))}
            />
          </div>
          <div className="mt-3 flex justify-between text-xs text-neutral-500 dark:text-neutral-400">
            <span>{minText(lo)}</span>
            <span>{maxText(hi)}</span>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => (setLo(0), setHi(last))}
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

function ChevronIcon({ open }: { open: boolean }): ReactNode {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={`shrink-0 text-neutral-400 ${open ? 'rotate-180' : ''}`} aria-hidden>
      <path d="m6 9 6 6 6-6" />
    </svg>
  )
}
