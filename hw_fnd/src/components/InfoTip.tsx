import { type ReactNode, useEffect, useId, useRef, useState } from 'react'

/**
 * 동그란 회색 물음표 — 마우스를 올리거나 키보드로 오면, 휴대폰은 누르면 설명이 뜬다 (다른 곳을 누르면 닫힌다).
 * place 는 설명이 뜨는 자리 — 창 가장자리에서 잘리지 않게 부르는 쪽이 고른다
 */
export function InfoTip({ label, place = 'top-full left-0 mt-1.5', children }: { label: string; place?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const id = useId()

  useEffect(() => {
    if (!open) return
    const close = (e: PointerEvent) => {
      if (!button.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [open])

  return (
    <button
      ref={button}
      type="button"
      aria-label={label}
      aria-describedby={id}
      onClick={() => setOpen(!open)}
      onKeyDown={(e) => {
        // 설명만 닫는다 — Esc 로 단지 창까지 닫히지 않게
        if (e.key !== 'Escape' || !open) return
        e.stopPropagation()
        setOpen(false)
      }}
      // before — 손가락으로 누르기 쉽게 보이는 것보다 넓게 받는다
      className="group/tip relative inline-flex size-3.5 shrink-0 cursor-help items-center justify-center rounded-full border border-neutral-400/70 text-[9px] leading-none font-semibold text-neutral-400 outline-none before:absolute before:-inset-2.5 focus-visible:ring-2 focus-visible:ring-orange-500/60 dark:border-neutral-500"
    >
      ?
      <span
        id={id}
        role="tooltip"
        className={`pointer-events-none absolute z-20 w-max max-w-60 rounded-md bg-neutral-900/95 px-2 py-1.5 text-left text-[11px] leading-4 font-normal break-keep text-white shadow-lg transition-opacity group-hover/tip:opacity-100 group-focus-visible/tip:opacity-100 dark:bg-neutral-100/95 dark:text-neutral-900 ${open ? 'opacity-100' : 'opacity-0'} ${place}`}
      >
        {children}
      </span>
    </button>
  )
}
