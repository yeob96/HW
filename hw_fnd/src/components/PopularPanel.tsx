import { type ReactNode, useState } from 'react'
import { Link } from 'react-router-dom'
import type { PopularPeriod } from '../api/client'
import { useLoad } from '../utils/useLoad'
import { ApiProblem } from './ApiProblem'

const PERIODS: { value: PopularPeriod; label: string }[] = [
  { value: 'day', label: '일간' },
  { value: 'week', label: '주간' },
  { value: 'month', label: '월간' },
]

/** 순위 한 줄 */
export interface PopularRow {
  key: string
  rank: number
  title: string
  sub?: string | null
  /** 오른쪽 숫자 (입찰 3명 · 거래 12건 · 관심 4) */
  metric: ReactNode
  /** 상세 화면 — 새 탭으로 */
  href?: string | null
  /** href 대신 이 화면에서 고르기 (아파트 시세: 지도에서 그 단지) */
  onClick?: () => void
  active?: boolean
}

/**
 * 인기 TOP 10 — 일간·주간·월간을 골라 순위를 본다. 탭마다 무엇으로 셀지는 부모가 정한다
 * (공매: 유효 입찰자 수, 아파트 시세: 거래 건수, 임대·분양: 관심에 담긴 수).
 * 받은 자료를 줄로 바꾸는 toRows 는 그릴 때마다 부른다 — 단지 이름처럼 나중에 오는 자료를 붙일 수 있게.
 */
export function PopularPanel<T>({
  title,
  basis,
  loadKey,
  load,
  toRows,
  empty,
  columns = 2,
  className = '',
}: {
  title: ReactNode
  /** 무엇으로 센 순위인지 (유효 입찰자 많은 순 …) */
  basis: string
  /** 기간 말고도 바뀌면 다시 받을 것 (아파트 시세의 시군구) */
  loadKey?: string
  load: (period: PopularPeriod, signal: AbortSignal) => Promise<T>
  toRows: (data: T) => { range: string | null; rows: PopularRow[] }
  /** 순위가 비었을 때 */
  empty: string
  /** 넓은 화면에서 두 줄로 (1–5 · 6–10) */
  columns?: 1 | 2
  className?: string
}) {
  const [period, setPeriod] = useState<PopularPeriod>('week')
  const { data, error, loading } = useLoad(`${loadKey ?? ''}|${period}`, (signal) => load(period, signal))
  const view = data === undefined ? null : toRows(data)

  return (
    <section className={`rounded-xl border border-neutral-200 bg-white p-3 text-sm dark:border-neutral-800 dark:bg-neutral-900 ${className}`}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
        <h3 className="font-semibold text-neutral-900 dark:text-neutral-50">{title}</h3>
        <span className="text-xs text-neutral-400">{basis}</span>
        <div role="tablist" aria-label="인기 기간" className="ml-auto flex rounded-lg bg-neutral-100 p-0.5 dark:bg-neutral-800">
          {PERIODS.map((p) => (
            <button
              key={p.value}
              type="button"
              role="tab"
              aria-selected={period === p.value}
              onClick={() => setPeriod(p.value)}
              className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                period === p.value
                  ? 'bg-white text-orange-600 shadow-sm dark:bg-neutral-700 dark:text-orange-400'
                  : 'text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-100'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>
      {view?.range && <p className="mt-1 text-xs text-neutral-400">{view.range}</p>}

      {error != null ? (
        <div className="mt-2">
          <ApiProblem error={error} />
        </div>
      ) : !view ? (
        <p className="py-6 text-center text-xs text-neutral-400">불러오는 중…</p>
      ) : view.rows.length === 0 ? (
        <p className="py-6 text-center text-xs text-neutral-400">{empty}</p>
      ) : (
        <ol
          className={`mt-2 grid gap-x-4 ${columns === 2 ? 'lg:grid-flow-col lg:grid-cols-2 lg:grid-rows-5' : ''} ${loading ? 'opacity-60 transition-opacity' : 'transition-opacity'}`}
        >
          {view.rows.map((r) => (
            <li key={r.key}>
              <RowBody row={r} />
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

function RowBody({ row: r }: { row: PopularRow }) {
  const body = (
    <>
      <span
        className={`flex size-5 shrink-0 items-center justify-center rounded text-[11px] font-bold tabular-nums ${
          r.rank <= 3 ? 'bg-orange-600 text-white dark:bg-orange-500' : 'bg-neutral-100 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400'
        }`}
      >
        {r.rank}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium text-neutral-900 dark:text-neutral-50">{r.title}</span>
        {r.sub && <span className="block truncate text-xs text-neutral-500 dark:text-neutral-400">{r.sub}</span>}
      </span>
      <span className="shrink-0 text-right text-xs font-semibold whitespace-nowrap text-orange-600 dark:text-orange-400">{r.metric}</span>
    </>
  )
  const cls = `flex w-full items-center gap-2 rounded-lg px-1.5 py-1.5 text-left transition-colors ${
    r.active ? 'bg-orange-50 dark:bg-orange-500/10' : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/60'
  }`
  if (r.href) {
    return (
      <Link to={r.href} target="_blank" rel="noopener" className={cls}>
        {body}
      </Link>
    )
  }
  if (r.onClick) {
    return (
      <button type="button" onClick={r.onClick} className={`${cls} cursor-pointer`}>
        {body}
      </button>
    )
  }
  return <div className={cls}>{body}</div>
}

/** 요약 칸 오른쪽 "인기 TOP 10" 열고 닫기 */
export function PopularToggle({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      className={`ml-auto flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors ${
        open
          ? 'border-orange-500 bg-orange-50 text-orange-700 dark:border-orange-500/60 dark:bg-orange-500/10 dark:text-orange-300'
          : 'border-neutral-300 text-neutral-600 hover:border-orange-400 hover:text-orange-600 dark:border-neutral-600 dark:text-neutral-300'
      }`}
    >
      인기 TOP 10
      <svg viewBox="0 0 24 24" className={`size-3.5 transition-transform ${open ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
        <path d="m6 9 6 6 6-6" />
      </svg>
    </button>
  )
}
