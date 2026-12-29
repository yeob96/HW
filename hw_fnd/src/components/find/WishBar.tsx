import { useState } from 'react'
import type { Wish } from '../../api/home'
import { settleOtherWish, useFind } from '../../store/findStore'
import { useSigungu } from '../../utils/useSigungu'
import { wishLine } from '../../utils/wish'
import { smallButton } from '../platform/styles'

/** 추천 카드의 둘째 줄 — 지금 조건 한 줄. 누르면 고친다 */
export function WishBar({ wish, line, onAsk }: { wish: Wish; /** 그 탭에 맞는 한 줄 — 없으면 지역·거래·예산 */ line?: string; onAsk: () => void }) {
  const { nameOf } = useSigungu()
  const text = line ?? wishLine(wish, nameOf)
  return (
    <button
      type="button"
      onClick={onAsk}
      aria-label={`찾는 조건 바꾸기 — ${text}`}
      title="찾는 조건 바꾸기"
      className="flex min-h-8 min-w-0 cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1 text-left text-[13px] font-medium text-neutral-700 transition-colors hover:bg-neutral-500/10 hover:text-neutral-950 dark:text-neutral-200 dark:hover:text-white"
    >
      {/* 잘라 내면 예산이 안 보인다 — 길면 두 줄로 */}
      <span className="min-w-0 flex-1 break-keep">{text}</span>
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-neutral-400" aria-hidden>
        <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
        <circle cx="15" cy="7" r="2" />
        <circle cx="9" cy="17" r="2" />
      </svg>
    </button>
  )
}

/** 로그인하기 전에 답한 조건과 저장해 둔 조건이 다를 때 — 어느 쪽을 쓸지 */
export function OtherWish() {
  const { otherWish } = useFind()
  const { nameOf } = useSigungu()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (!otherWish) return null
  const settle = async (use: boolean) => {
    setBusy(true)
    const done = await settleOtherWish(use)
    setBusy(false)
    if (!done.ok) setError(done.error)
  }
  return (
    <div role="status" className="pointer-events-auto max-w-sm rounded-2xl bg-white/95 p-3.5 text-sm shadow-lg backdrop-blur-md dark:bg-neutral-900/95">
      <p className="font-semibold break-keep">로그인하기 전에 답한 조건이 있어요</p>
      <p className="mt-0.5 text-xs break-keep text-neutral-600 dark:text-neutral-300">{wishLine(otherWish, nameOf)}</p>
      {error && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{error}</p>}
      <div className="mt-2.5 flex gap-1.5">
        <button type="button" disabled={busy} className={smallButton} onClick={() => void settle(true)}>
          이 조건으로 바꾸기
        </button>
        <button type="button" disabled={busy} className={smallButton} onClick={() => void settle(false)}>
          저장해 둔 조건 그대로
        </button>
      </div>
    </div>
  )
}
