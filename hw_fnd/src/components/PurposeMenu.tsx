import { useCallback, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import type { Purpose } from '../api/client'
import { choosePurpose, usePurpose } from '../store/purposeStore'
import { MENUS, PURPOSES, PURPOSE_ORDER, otherMenusOf } from '../utils/purpose'
import { useDismiss } from '../utils/useDismiss'
import { NavIcon } from './NavIcon'

/** 머리줄의 목적 고르개 — 목적을 바꾸고, 지금 메뉴에 없는 화면도 여기서 연다 */
export function PurposeMenu() {
  const purpose = usePurpose()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  const close = useCallback(() => setOpen(false), [])
  useDismiss(open, ref, close)

  const pick = async (next: Purpose) => {
    setError(null)
    const result = await choosePurpose(next)
    if (!result.ok) {
      setError(result.error)
      return
    }
    setOpen(false)
    navigate(PURPOSES[next].home)
  }

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm font-medium whitespace-nowrap text-slate-700 hover:border-slate-300 dark:border-neutral-700 dark:text-neutral-200 dark:hover:border-neutral-500"
      >
        <span className="max-w-24 truncate sm:max-w-none">{purpose ? PURPOSES[purpose].label : '목적 고르기'}</span>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden>
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {open && (
        <div className="absolute left-0 z-50 mt-1 max-h-[calc(100dvh-5rem)] w-60 overflow-y-auto rounded-lg border border-neutral-200 bg-white py-1 shadow-lg dark:border-neutral-700 dark:bg-neutral-800">
          <p className="px-3 py-1.5 text-xs font-semibold text-neutral-500 dark:text-neutral-400">쓰는 목적</p>
          {PURPOSE_ORDER.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => pick(p)}
              aria-current={p === purpose ? 'true' : undefined}
              className={`flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-left text-sm hover:bg-neutral-50 dark:hover:bg-neutral-700/60 ${p === purpose ? 'font-semibold text-orange-600 dark:text-orange-400' : 'text-neutral-700 dark:text-neutral-200'}`}
            >
              <NavIcon name={PURPOSES[p].icon} size={16} />
              {PURPOSES[p].label}
            </button>
          ))}
          {error && <p className="px-3 py-1.5 text-xs text-red-600 dark:text-red-400">{error}</p>}
          <p className="mt-1 border-t border-neutral-100 px-3 pt-2 pb-1.5 text-xs font-semibold text-neutral-500 dark:border-neutral-700 dark:text-neutral-400">다른 메뉴</p>
          {otherMenusOf(purpose).map((k) => (
            <Link key={k} to={MENUS[k].to} onClick={close} className="flex items-center gap-2 px-3 py-2 text-sm text-neutral-700 hover:bg-neutral-50 dark:text-neutral-200 dark:hover:bg-neutral-700/60">
              <NavIcon name={k} size={16} />
              {MENUS[k].label}
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
