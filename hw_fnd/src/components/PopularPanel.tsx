import { type ReactNode, useEffect, useRef, useState } from 'react'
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
  /** 오른쪽 숫자 (입찰 3명 · 거래 12건 · 관심 4) — 주간 랭킹(TopTenCell)에는 보이지 않는다 */
  metric?: ReactNode
  /** 상세 화면 — 새 탭으로 */
  href?: string | null
  /** href 대신 이 화면에서 고르기 (아파트 시세: 지도에서 그 단지) */
  onClick?: () => void
  active?: boolean
  /** 직전 순위 - 지금 순위 (오르면 +). null = 새로 듦, undefined = 견주지 않음 */
  change?: number | null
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
        <PeriodTabs value={period} onChange={setPeriod} />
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

function PeriodTabs({ value, onChange }: { value: PopularPeriod; onChange: (p: PopularPeriod) => void }) {
  return (
    <div role="tablist" aria-label="인기 기간" className="ml-auto flex rounded-lg bg-neutral-100 p-0.5 dark:bg-neutral-800">
      {PERIODS.map((p) => (
        <button
          key={p.value}
          type="button"
          role="tab"
          aria-selected={value === p.value}
          onClick={() => onChange(p.value)}
          className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
            value === p.value
              ? 'bg-white text-orange-600 shadow-sm dark:bg-neutral-700 dark:text-orange-400'
              : 'text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-100'
          }`}
        >
          {p.label}
        </button>
      ))}
    </div>
  )
}

/** 순위 변동 — 그대로 "-", 오르면 ▲n, 내리면 ▼n, 새로 들면 NEW */
export function RankChange({ change }: { change: number | null | undefined }) {
  if (change === undefined) return null
  if (change === null) return <span className="text-[10px] font-bold text-orange-600 dark:text-orange-400">NEW</span>
  if (change === 0) return <span className="text-neutral-400" aria-label="순위 그대로">-</span>
  return change > 0 ? (
    <span className="text-red-500" aria-label={`${change}계단 오름`}>
      ▲{change}
    </span>
  ) : (
    <span className="text-blue-500" aria-label={`${-change}계단 내림`}>
      ▼{-change}
    </span>
  )
}

const TICK_MS = 3000

/**
 * 요약 칸 하나를 차지하는 TOP 10 — 닫혀 있을 때는 1위부터 한 줄씩 돌려 보이고(마우스를 올리면 멈춤),
 * 누르면 아래로 1–10위 목록이 열린다. 목록의 닫기(×)·바깥을 누르거나 Esc 면 닫힌다.
 * 목록이 칸 밖으로 나와야 하므로 이 칸을 감싼 쪽은 overflow-hidden 이 아니어야 한다.
 */
export function TopTenCell<T>({
  loadKey,
  load,
  toRows,
  empty,
  size = 'md',
  className = '',
  defaultPeriod = 'week',
  onPeriod,
  popupAlign = 'right',
  period: periodProp,
}: {
  /**
   * 기간을 밖에서 쥘 때 (아파트 시세 목록 창은 정렬 자리의 고르개로 바꾼다) — 주면 칸 안의 기간 글자는 빼고 이 값을 쓴다.
   * 펼친 목록의 일간·주간·월간 탭은 그대로 두고 onPeriod 로 알린다
   */
  period?: PopularPeriod
  /** 펼친 목록을 칸의 어느 쪽 끝에 맞출지 — 칸이 좁고 왼쪽에 붙어 있으면(아파트 시세 목록 창) left */
  popupAlign?: 'left' | 'right'
  /** 처음 보일 기간 — 아파트 시세 목록 창은 일간 */
  defaultPeriod?: PopularPeriod
  /** 기간을 바꿀 때 — 화면이 인기순 정렬에 같은 기간을 쓴다 */
  onPeriod?: (period: PopularPeriod) => void
  /** 기간 말고도 바뀌면 다시 받을 것 (아파트 시세의 시군구) */
  loadKey?: string
  load: (period: PopularPeriod, signal: AbortSignal) => Promise<T>
  toRows: (data: T) => { range: string | null; rows: PopularRow[] }
  empty: string
  /** sm — 검색칸 아래 얇은 한 줄 (아파트 시세) */
  size?: 'md' | 'sm'
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const [periodState, setPeriodState] = useState<PopularPeriod>(defaultPeriod)
  const period = periodProp ?? periodState
  const setPeriod = (p: PopularPeriod) => {
    setPeriodState(p)
    onPeriod?.(p)
  }
  const { data, error, loading } = useLoad(`${loadKey ?? ''}|${period}`, (signal) => load(period, signal))
  const sm = size === 'sm'
  const line = sm ? 'h-6' : 'h-7'
  const lineRem = sm ? 1.5 : 1.75
  const view = data === undefined ? null : toRows(data)
  const rows = view?.rows ?? []
  const count = rows.length

  // 한 줄씩 돌리기 — 열려 있거나 마우스가 올라가 있으면 멈춘다
  const [tick, setTick] = useState(0)
  const [hold, setHold] = useState(false)
  useEffect(() => {
    if (open || hold || count < 2) return
    const t = window.setInterval(() => setTick((n) => n + 1), TICK_MS)
    return () => window.clearInterval(t)
  }, [open, hold, count])
  const shown = count ? tick % count : 0

  const boxRef = useRef<HTMLDivElement>(null)
  const toggleRef = useRef<HTMLButtonElement>(null)
  /** 펼친 목록의 가장 큰 높이 — 칸 아래에서 화면 끝까지 (휴대폰의 아래 반 목록 창에서도 10위까지 끌어 볼 수 있게) */
  const [room, setRoom] = useState(520)
  /** 닫기(×) — 키보드로 쓰던 자리를 잃지 않게 여는 줄로 돌려놓는다 */
  const close = () => {
    setOpen(false)
    toggleRef.current?.focus({ preventScroll: true })
  }
  useEffect(() => {
    if (!open) return
    const down = (e: MouseEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', down)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('mousedown', down)
      document.removeEventListener('keydown', key)
    }
  }, [open])

  const periodLabel = PERIODS.find((p) => p.value === period)?.label

  return (
    // min-w-0 — 좁은 화면의 한 줄 그리드에서 긴 제목이 칸을 넓혀 상자 밖으로 나가지 않고 … 로 잘리게
    <div ref={boxRef} className={`relative min-w-0 ${className}`} onMouseEnter={() => setHold(true)} onMouseLeave={() => setHold(false)}>
      <button
        ref={toggleRef}
        type="button"
        onClick={() => {
          setRoom(Math.max(240, window.innerHeight - (boxRef.current?.getBoundingClientRect().bottom ?? 0) - 18))
          setOpen((v) => !v)
        }}
        aria-expanded={open}
        aria-label={`TOP 10 ${periodLabel} 목록 ${open ? '닫기' : '열기'}`}
        className={`flex w-full cursor-pointer items-center text-left ${sm ? 'gap-2 px-2.5 py-1 text-xs' : 'gap-3 px-4 py-3'}`}
      >
        <span
          className={`shrink-0 rounded-full border font-semibold ${sm ? 'px-1.5 text-[10px]' : 'px-2 py-0.5 text-xs'} ${
            open
              ? 'border-orange-500 bg-orange-50 text-orange-700 dark:border-orange-500/60 dark:bg-orange-500/10 dark:text-orange-300'
              : 'border-neutral-300 text-neutral-600 dark:border-neutral-600 dark:text-neutral-300'
          }`}
        >
          TOP 10
        </span>
        <span className={`relative min-w-0 flex-1 overflow-hidden ${line}`} aria-live="off">
          {count === 0 ? (
            <span className={`flex items-center text-neutral-400 ${line}`}>{error != null ? '불러오지 못했어요' : view ? empty : '불러오는 중…'}</span>
          ) : (
            <span className="block transition-transform duration-500 ease-out motion-reduce:transition-none" style={{ transform: `translateY(-${shown * lineRem}rem)` }}>
              {rows.map((r) => (
                <span key={r.key} className={`flex items-center gap-2 ${line}`}>
                  <span className={`shrink-0 font-bold tabular-nums ${r.rank <= 3 ? 'text-orange-600 dark:text-orange-400' : 'text-neutral-500'}`}>{r.rank}.</span>
                  <span className="min-w-0 truncate font-semibold text-neutral-900 dark:text-neutral-50">{r.title}</span>
                  <span className="shrink-0 text-xs font-semibold">
                    <RankChange change={r.change} />
                  </span>
                </span>
              ))}
            </span>
          )}
        </span>
        {periodProp === undefined && <span className="shrink-0 text-xs text-neutral-400">{periodLabel}</span>}
        <svg viewBox="0 0 24 24" className={`size-4 shrink-0 text-neutral-500 transition-transform ${open ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open && (
        <div style={{ maxHeight: room }} className={`absolute top-full ${popupAlign === 'left' ? 'left-0' : 'right-0'} z-50 mt-1.5 flex w-full flex-col min-w-72 rounded-xl border border-neutral-200 bg-white/90 p-3 text-sm shadow-xl backdrop-blur-sm dark:border-neutral-700 dark:bg-neutral-900/90`}>
          <div className="flex items-center gap-2">
            <h3 className="font-semibold whitespace-nowrap text-neutral-900 dark:text-neutral-50">TOP 10</h3>
            <PeriodTabs value={period} onChange={setPeriod} />
            <button
              type="button"
              onClick={close}
              aria-label="TOP 10 닫기"
              title="닫기"
              className="-mr-1 flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-neutral-500 transition-colors hover:bg-neutral-500/15 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-50"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          </div>
          {view?.range && <p className="mt-1 text-xs text-neutral-400">{view.range}</p>}
          {error != null ? (
            <div className="mt-2">
              <ApiProblem error={error} />
            </div>
          ) : !view ? (
            <p className="py-6 text-center text-xs text-neutral-400">불러오는 중…</p>
          ) : count === 0 ? (
            <p className="py-6 text-center text-xs text-neutral-400">{empty}</p>
          ) : (
            <ol className={`mt-2 min-h-0 overflow-y-auto overscroll-contain [scrollbar-width:thin] ${loading ? 'opacity-60 transition-opacity' : 'transition-opacity'}`}>
              {rows.map((r) => (
                <li key={r.key}>
                  <TopTenRow row={r} onPick={() => setOpen(false)} />
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </div>
  )
}

/** 1. 이름 ………  ▲2 (점수는 보이지 않는다) */
function TopTenRow({ row: r, onPick }: { row: PopularRow; onPick: () => void }) {
  const body = (
    <>
      <span className={`w-6 shrink-0 text-right font-bold tabular-nums ${r.rank <= 3 ? 'text-orange-600 dark:text-orange-400' : 'text-neutral-500'}`}>{r.rank}.</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium text-neutral-900 dark:text-neutral-50">{r.title}</span>
        {r.sub && <span className="block truncate text-xs text-neutral-500 dark:text-neutral-400">{r.sub}</span>}
      </span>
      <span className="w-9 shrink-0 text-right text-xs font-semibold">
        <RankChange change={r.change} />
      </span>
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
  // 이 화면에서 고르기 (아파트 시세: 지도에서 그 단지) — 고르면 목록을 닫아 지도가 보이게
  if (r.onClick) {
    const pick = r.onClick
    return (
      <button type="button" onClick={() => (pick(), onPick())} className={`${cls} cursor-pointer`}>
        {body}
      </button>
    )
  }
  return <div className={cls}>{body}</div>
}
