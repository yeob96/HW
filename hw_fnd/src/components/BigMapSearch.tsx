import type { ReactNode, RefObject } from 'react'
import { BIG_HANDLE_H } from '../utils/useBigMapLayout'

/**
 * 지도 크게 보기의 검색창 — 위 가운데에 반투명하게 띄우고, 아래 손잡이('검색 ⌄')로 위로 접었다 내린다 (아파트 시세와 같은 모양).
 * 접으면 손잡이만 위 메뉴 줄 바로 아래에 남는다. 빈 자리는 지도를 그대로 누를 수 있게
 */
export function BigMapSearch({
  search,
  overlayRef,
  overlayH,
  folded,
  onToggle,
}: {
  search: ReactNode
  overlayRef: RefObject<HTMLDivElement | null>
  overlayH: number
  folded: boolean
  onToggle: () => void
}) {
  return (
    <div
      ref={overlayRef}
      style={{ transform: folded ? `translateY(-${Math.max(overlayH - BIG_HANDLE_H, 0)}px)` : undefined }}
      className="pointer-events-none absolute inset-x-0 top-0 z-[60] flex flex-col gap-2 p-3 pr-14 pb-0 transition-transform duration-500 ease-out sm:p-4 sm:pr-16 sm:pb-0"
    >
      <div className={`pointer-events-auto mx-auto w-full max-w-4xl transition-opacity duration-500 ${folded ? 'pointer-events-none! opacity-0' : ''}`} inert={folded}>
        {search}
      </div>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={!folded}
        aria-label={folded ? '검색창 펼치기' : '검색창 접기'}
        title={folded ? '검색창 펼치기' : '검색창 접기'}
        style={{ height: BIG_HANDLE_H }}
        className="pointer-events-auto mx-auto -mt-2 flex cursor-pointer items-center gap-1 rounded-b-xl border border-t-0 border-white/50 bg-white/70 px-4 text-xs font-medium text-neutral-600 shadow-md backdrop-blur-md transition-colors hover:bg-white/90 hover:text-neutral-900 dark:border-neutral-700/50 dark:bg-neutral-900/70 dark:text-neutral-300 dark:hover:bg-neutral-900/90 dark:hover:text-neutral-50"
      >
        {folded && <span>검색</span>}
        <svg viewBox="0 0 24 24" className={`size-4 transition-transform duration-300 ${folded ? '' : 'rotate-180'}`} fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
    </div>
  )
}
