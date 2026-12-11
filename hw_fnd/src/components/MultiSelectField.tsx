import { useEffect, useId, useRef, useState } from 'react'
import { fieldClass } from './RegionMultiPicker'

/**
 * 여러 개를 고르는 선택 칸 — 생김새는 검색 칸의 select(fieldClass)와 같고, 펼치면 체크 목록.
 * 맨 위 "전체"를 누르면 모두 풀린다 (임대 공급 유형 칩과 같은 규칙: 아무것도 안 고르면 전체).
 * 칸에는 고른 것 하나면 그 이름, 여럿이면 "첫 이름 외 n".
 */
export function MultiSelectField<T extends string>({
  label,
  allLabel,
  options,
  value,
  onChange,
  className = '',
}: {
  /** 화면 읽기용 이름 (예: 청약 상태) */
  label: string
  /** 아무것도 안 골랐을 때 칸 글자 (예: 청약 상태 전체) */
  allLabel: string
  options: readonly { value: T; label: string }[]
  value: readonly T[]
  onChange: (next: T[]) => void
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const boxRef = useRef<HTMLDivElement>(null)
  const listId = useId()

  // 밖을 누르거나 Esc 면 닫는다
  useEffect(() => {
    if (!open) return
    const down = (e: PointerEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', down)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('pointerdown', down)
      document.removeEventListener('keydown', key)
    }
  }, [open])

  const chosen = options.filter((o) => value.includes(o.value))
  const text = chosen.length === 0 ? allLabel : chosen.length === 1 ? chosen[0].label : `${chosen[0].label} 외 ${chosen.length - 1}`
  // 보기 순서대로 — 고른 순서와 상관없이 칸 글자가 늘 같게
  const toggle = (v: T) =>
    onChange(options.map((o) => o.value).filter((x) => (x === v ? !value.includes(v) : value.includes(x))))

  const row = 'flex w-full cursor-pointer items-center gap-2.5 px-3 py-2 text-left text-sm hover:bg-neutral-100 dark:hover:bg-neutral-800'
  return (
    <div ref={boxRef} className={`relative min-w-0 ${className}`}>
      <button
        type="button"
        aria-label={`${label}: ${text}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((v) => !v)}
        className={`${fieldClass} flex w-full min-w-0 cursor-pointer items-center justify-between gap-2 text-left ${chosen.length > 0 ? 'border-orange-500 dark:border-orange-400' : ''}`}
      >
        <span className="min-w-0 truncate">{text}</span>
        <svg viewBox="0 0 24 24" className={`size-4 shrink-0 text-neutral-500 transition-transform ${open ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {open && (
        <div
          id={listId}
          role="listbox"
          aria-multiselectable="true"
          aria-label={label}
          className="absolute left-0 z-40 mt-1 w-full min-w-44 overflow-hidden rounded-lg border border-neutral-200 bg-white py-1 shadow-xl dark:border-neutral-700 dark:bg-neutral-900"
        >
          <button
            type="button"
            role="option"
            aria-selected={chosen.length === 0}
            onClick={() => onChange([])}
            className={`${row} ${chosen.length === 0 ? 'font-semibold text-orange-600 dark:text-orange-400' : 'text-neutral-800 dark:text-neutral-100'}`}
          >
            <Check on={chosen.length === 0} />
            {allLabel}
          </button>
          {options.map((o) => {
            const on = value.includes(o.value)
            return (
              <button
                key={o.value}
                type="button"
                role="option"
                aria-selected={on}
                onClick={() => toggle(o.value)}
                className={`${row} ${on ? 'font-semibold text-orange-600 dark:text-orange-400' : 'text-neutral-800 dark:text-neutral-100'}`}
              >
                <Check on={on} />
                {o.label}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

function Check({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden
      className={`flex size-4 shrink-0 items-center justify-center rounded border ${
        on ? 'border-orange-500 bg-orange-500 text-white' : 'border-neutral-300 dark:border-neutral-600'
      }`}
    >
      {on && (
        <svg viewBox="0 0 24 24" className="size-3" fill="none" stroke="currentColor" strokeWidth="3.5" aria-hidden>
          <path d="m5 12 5 5 9-10" />
        </svg>
      )}
    </span>
  )
}
