import { useCallback, useRef, useState } from 'react'
import { useDismiss } from '../utils/useDismiss'

export interface MoreItem {
  label: string
  /** 무엇이 달라지는지 한 줄 */
  note?: string
  danger?: boolean
  run: () => void
}

const SHAPE = {
  plain: 'h-8 w-8 text-neutral-500 hover:bg-neutral-500/15 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-100',
  small: 'h-7 w-7 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-neutral-700 dark:hover:text-neutral-100',
  /** 추천 카드 아래 단추 줄 */
  round: 'h-12 w-12 border border-neutral-200 text-neutral-500 hover:border-neutral-400 hover:text-neutral-800 dark:border-neutral-700 dark:text-neutral-400 dark:hover:text-neutral-100',
}

/** ⋯ — 자주 쓰지 않는 일(고치기·안 보기·차단·신고)을 모아 둔 메뉴 */
export function MoreMenu({ label, items, shape = 'plain', up = false, onOpen, className = '' }: { label: string; items: MoreItem[]; shape?: keyof typeof SHAPE; /** 위로 펼친다 — 화면 아래에 있을 때 */ up?: boolean; /** 펼칠 때 — 메뉴가 잘리지 않게 창을 올리는 등 */ onOpen?: () => void; className?: string }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const close = useCallback(() => setOpen(false), [])
  useDismiss(open, ref, close)
  if (items.length === 0) return null
  return (
    <div ref={ref} className={`relative shrink-0 ${className}`}>
      <button
        type="button"
        onClick={() => {
          if (!open) onOpen?.()
          setOpen(!open)
        }}
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        className={`flex cursor-pointer items-center justify-center rounded-full transition-colors ${SHAPE[shape]}`}
      >
        <svg width={shape === 'small' ? 16 : 20} height={shape === 'small' ? 16 : 20} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
          <circle cx="5" cy="12" r="1.8" />
          <circle cx="12" cy="12" r="1.8" />
          <circle cx="19" cy="12" r="1.8" />
        </svg>
      </button>
      {open && (
        <ul
          role="menu"
          className={`absolute right-0 z-20 w-max max-w-[min(17rem,calc(100vw-2rem))] min-w-40 overflow-hidden rounded-xl border border-neutral-200 bg-white py-1 text-left shadow-lg dark:border-neutral-700 dark:bg-neutral-900 ${up ? 'bottom-full mb-1.5' : 'top-full mt-1'}`}
        >
          {items.map((it) => (
            <li key={it.label} role="none">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false)
                  it.run()
                }}
                className={`block w-full cursor-pointer px-3.5 py-2 text-left text-sm hover:bg-neutral-50 dark:hover:bg-neutral-800 ${it.danger ? 'text-red-600 dark:text-red-400' : 'text-neutral-800 dark:text-neutral-100'}`}
              >
                {it.label}
                {it.note && <span className="mt-0.5 block text-xs break-keep text-neutral-500 dark:text-neutral-400">{it.note}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
