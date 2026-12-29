import { type ReactNode, useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ApiError } from '../api/client'
import { ApiProblem } from './ApiProblem'

/**
 * 분양·임대 공고 상세 화면의 공통 틀 — 공매 상세(OnbidDetailPage)와 같은 모양.
 * 목록·갤러리에서 새 탭으로 열린다. 받는 중 · 오류(다시 시도) · 없음(내려간 공고) 을 여기서 처리한다.
 */
export function DetailShell<T>({
  backTo,
  backLabel,
  load,
  notFoundText,
  children,
}: {
  backTo: string
  backLabel: string
  /** 받아 오기 — 주소(id)가 바뀌거나 다시 시도하면 다시 부른다 */
  load: (signal: AbortSignal) => Promise<T>
  notFoundText: string
  children: (data: T) => ReactNode
}) {
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<{ attempt: number; data?: T; error?: unknown } | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    load(controller.signal)
      .then((data) => setState({ attempt, data }))
      .catch((error) => !controller.signal.aborted && setState({ attempt, error }))
    return () => controller.abort()
    // load 는 화면마다 주소로 만든 함수 — 주소가 바뀌면 화면이 새로 뜬다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt])

  const current = state?.attempt === attempt ? state : null
  const notFound = current?.error instanceof ApiError && (current.error.status === 404 || current.error.status === 400)

  return (
    <div className="min-h-[calc(100vh-57px)] bg-white text-neutral-900 dark:bg-neutral-900 dark:text-neutral-100">
      <div className="mx-auto max-w-5xl px-4 py-5 sm:px-6 sm:py-6">
        <BackLink to={backTo} label={backLabel} />
        {!current && <p className="py-16 text-center text-sm text-neutral-400">불러오는 중…</p>}
        {current?.error != null &&
          (notFound ? (
            <div className="mt-10 rounded-xl border border-neutral-200 p-8 text-center dark:border-neutral-800">
              <p className="font-semibold">{notFoundText}</p>
              <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">모집이 끝나 목록에서 내려갔을 수 있어요.</p>
            </div>
          ) : (
            <div className="mt-6 space-y-3">
              <ApiProblem error={current.error} />
              <button
                type="button"
                onClick={() => setAttempt((n) => n + 1)}
                className="h-9 cursor-pointer rounded-lg border border-neutral-200 px-4 text-sm text-neutral-600 hover:border-neutral-400 dark:border-neutral-700 dark:text-neutral-300 dark:hover:border-neutral-500"
              >
                다시 시도
              </button>
            </div>
          ))}
        {current && current.error == null && children(current.data as T)}
      </div>
    </div>
  )
}

/** 목록에서 왔으면 뒤로, 새 탭·주소로 바로 들어왔으면 목록으로 */
function BackLink({ to, label }: { to: string; label: string }) {
  const navigate = useNavigate()
  const location = useLocation()
  return (
    <Link
      to={to}
      onClick={(e) => {
        if (location.key !== 'default') {
          e.preventDefault()
          navigate(-1)
        }
      }}
      className="inline-flex items-center gap-1 text-sm text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-100"
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
        <path d="m15 18-6-6 6-6" />
      </svg>
      {label}
    </Link>
  )
}

export function DetailSection({ id, title, aside, children }: { id?: string; title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} aria-label={title} className="scroll-mt-20 rounded-xl border border-neutral-200 bg-white p-4 sm:p-5 dark:border-neutral-800 dark:bg-neutral-800/40">
      <div className="mb-3 flex items-center gap-2">
        <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-50">{title}</h2>
        {aside && <div className="ml-auto text-xs text-neutral-500 dark:text-neutral-400">{aside}</div>}
      </div>
      {children}
    </section>
  )
}

/** 이름 · 값 줄 — 값이 비면 그 줄은 빼고 */
export function InfoList({ rows }: { rows: [string, ReactNode][] }) {
  const shown = rows.filter(([, v]) => v != null && v !== '' && v !== false)
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
      {shown.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-neutral-500 dark:text-neutral-400">{k}</dt>
          <dd className="min-w-0 break-keep text-neutral-900 dark:text-neutral-100">{v}</dd>
        </div>
      ))}
    </dl>
  )
}

export interface ScheduleStep {
  label: string
  /** YYYY-MM-DD */
  from: string | null
  /** 기간이면 끝나는 날 */
  to?: string | null
  /** 날짜 아래 덧붙일 말 (예: 특별공급·1순위·2순위) */
  note?: string
  /** 시간 막대에서 뺀다 — 몇 년 뒤 입주처럼 멀리 있는 일정은 막대를 늘어뜨리므로 칸에만 */
  offAxis?: boolean
  /** 날짜 대신 보일 글 (입주 예정 2028.03 처럼 달까지만 알 때) */
  text?: string
}

const WEEKDAY = ['일', '월', '화', '수', '목', '금', '토']
const DAY_MS = 86_400_000

function dayNum(iso: string): number {
  return Date.parse(`${iso}T00:00:00Z`) / DAY_MS
}

/** 2026-11-25 → 11.25 (수) */
function dayText(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`)
  return `${iso.slice(5, 7)}.${iso.slice(8, 10)} (${WEEKDAY[d.getUTCDay()]})`
}

/**
 * 일정 — 가로로 길게. 위는 시간 막대(접수 기간은 띠, 하루짜리는 점, 오늘 표시), 아래는 단계마다 칸
 * (상태 · 이름 · 요일까지 날짜 · 며칠간 · D-day). 지난 단계는 흐리게, 진행 중인 단계는 주황.
 */
/** 막대 위 날짜 — 10.19 */
function shortDay(d: string): string {
  return `${d.slice(5, 7)}.${d.slice(8, 10)}`
}

/** 짧은 띠 위에 한 번에 — 01.25~29, 달이 다르면 01.31~02.03 */
function rangeDay(from: string, to: string): string {
  return `${shortDay(from)}~${from.slice(0, 7) === to.slice(0, 7) ? to.slice(8, 10) : shortDay(to)}`
}

export function Schedule({ steps, today }: { steps: ScheduleStep[]; today: string }) {
  const shown = steps.filter((s) => s.from || s.text)
  const onAxis = shown.filter((s) => s.from && !s.offAxis)
  const t = dayNum(today)
  const starts = onAxis.map((s) => dayNum(s.from!))
  const ends = onAxis.map((s) => dayNum(s.to ?? s.from!))
  // 막대 양끝 — 일정 전체와 오늘을 담고, 앞뒤로 조금 여유
  const lo0 = Math.min(...starts, t)
  const hi0 = Math.max(...ends, t)
  const pad = Math.max(1, (hi0 - lo0) * 0.04)
  const lo = lo0 - pad
  const span = Math.max(1, hi0 + pad - lo)
  const at = (n: number) => `${((n - lo) / span) * 100}%`
  // 앞 단계와 붙어 있으면 이름은 한 줄 아래로 내리고, 더 가까우면 막대 위 날짜는 뺀다 (아래 칸에 있다) — 글자가 겹치지 않게
  const lower = new Set<string>()
  const tight = new Set<string>()
  const inOrder = [...onAxis].sort((x, y) => dayNum(x.from!) - dayNum(y.from!))
  inOrder.forEach((s, i) => {
    const prev = inOrder[i - 1]
    if (!prev) return
    const gap = (dayNum(s.from!) - dayNum(prev.from!)) / span
    if (gap < 0.24 && !lower.has(prev.label)) lower.add(s.label)
    if (gap < 0.13 && !tight.has(prev.label)) tight.add(s.label)
  })
  // 막대의 띠·점과 아래 칸을 서로 짚어 준다 — 어느 쪽에 마우스를 올려도 같은 단계가 함께 주황으로 밝아진다
  const [hot, setHot] = useState<string | null>(null)
  const hover = (label: string) => ({ onMouseEnter: () => setHot(label), onMouseLeave: () => setHot(null) })

  return (
    // 칸 수는 화면이 아니라 이 칸의 폭으로 — 지도 옆 창은 넓은 화면에서도 좁다. 넷이면 2×2 아니면 한 줄, 하나만 남아 떨어지지 않게
    <div className="@container">
      {onAxis.length > 0 && (
        <div className={`relative mx-1 mt-14 h-2 rounded-full ${lower.size > 0 ? 'mb-13' : 'mb-9'} bg-neutral-100 dark:bg-neutral-800`} aria-hidden>
          {onAxis.map((s) => {
            const a = dayNum(s.from!)
            const b = dayNum(s.to ?? s.from!)
            const now = a <= t && t <= b
            const past = b < t
            const lit = hot === s.label
            const color = lit ? 'bg-orange-500' : now ? 'bg-orange-500' : past ? 'bg-neutral-400 dark:bg-neutral-600' : 'bg-neutral-500 dark:bg-neutral-400'
            const tone = lit ? 'font-semibold text-orange-600 dark:text-orange-400' : 'text-neutral-500 dark:text-neutral-400'
            const text = `absolute ${lower.has(s.label) ? 'top-8' : 'top-4'} text-[11px] whitespace-nowrap ${tone}`
            // 막대 위 날짜 — 범위는 시작일을 띠 왼쪽 끝에서 왼쪽으로, 종료일을 오른쪽 끝에서 오른쪽으로 펼쳐 짧은 띠에서도 겹치지 않게
            const date = `absolute bottom-full mb-1.5 text-[10px] tabular-nums whitespace-nowrap ${tight.has(s.label) && !lit ? 'invisible' : ''} ${tone}`
            // 띠가 아주 짧으면 양쪽 날짜가 붙어 '01.2501.29' 로 읽힌다 — 그때는 한 덩어리로 적는다
            const narrow = (b + 1 - a) / span < 0.07
            // 마우스가 잘 걸리게 위아래로 넓힌 투명한 칸 (before)
            return b > a ? (
              <span
                key={s.label}
                {...hover(s.label)}
                className={`absolute inset-y-0 cursor-default rounded-full transition-colors before:absolute before:-inset-y-2 before:inset-x-0 ${color} ${lit ? 'z-10 ring-2 ring-orange-300 dark:ring-orange-700' : ''}`}
                style={{ left: at(a), width: `calc(${at(b + 1)} - ${at(a)})` }}
              >
                {narrow ? (
                  <span className={`${date} left-1/2 -translate-x-1/2`}>{rangeDay(s.from!, s.to!)}</span>
                ) : (
                  <>
                    <span className={`${date} right-full -mr-1`}>{shortDay(s.from!)}</span>
                    <span className={`${date} left-full -ml-1`}>{shortDay(s.to!)}</span>
                  </>
                )}
                <span className={`${text} left-0`}>{s.label}</span>
              </span>
            ) : (
              <span
                key={s.label}
                {...hover(s.label)}
                className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 cursor-default rounded-full ring-2 ring-white transition-all before:absolute before:-inset-2 dark:ring-neutral-900 ${color} ${lit ? 'z-10 size-4' : 'size-3'}`}
                style={{ left: at(a) }}
              >
                {/* 오늘인 단계의 날짜는 '오늘' 세로줄이 글자를 가른다 — 아래 칸에 날짜가 있다 */}
                {a !== t && <span className={`${date} left-1/2 -translate-x-1/2`}>{shortDay(s.from!)}</span>}
                <span className={`${text} left-1/2 -translate-x-1/2`}>{s.label}</span>
              </span>
            )
          })}
          {/* 오늘 — 공매 지도 핀과 같은 깊은 크림슨 (주황 띠 위에서도 또렷하게). 단계에 마우스를 올리면 그 띠·날짜 뒤로 물러나 흐리게 */}
          <span
            className={`absolute -top-6 -bottom-2 w-0.5 -translate-x-1/2 bg-[#9F1239] transition-opacity ${hot ? 'z-0 opacity-30' : 'z-20'}`}
            style={{ left: at(t + 0.5) }}
          >
            <span className="absolute -top-5 left-1/2 -translate-x-1/2 rounded bg-[#9F1239] px-1 text-[10px] font-semibold whitespace-nowrap text-[#fffbeb] dark:ring-1 dark:ring-[#fffbeb]/50">오늘</span>
          </span>
        </div>
      )}

      <ol className={`grid gap-2 ${shown.length === 4 ? 'grid-cols-2 @2xl:grid-cols-4' : '@md:grid-cols-[repeat(auto-fit,minmax(130px,1fr))]'}`}>
        {shown.map((s) => {
          const a = s.from ? dayNum(s.from) : null
          const b = s.from ? dayNum(s.to ?? s.from) : null
          const now = a != null && b != null && a <= t && t <= b
          const past = b != null && b < t
          const days = a != null && b != null && b > a ? b - a + 1 : null
          const left = a != null && a > t ? a - t : null
          const endLeft = now && days != null && b != null ? b - t : null
          const state = now ? (days ? '진행 중' : '오늘') : past ? '지남' : left != null ? `D-${left}` : '예정'
          const lit = hot === s.label
          return (
            <li
              key={s.label}
              {...hover(s.label)}
              className={`rounded-lg border p-3 transition-[box-shadow,opacity] ${
                now
                  ? 'border-orange-300 bg-orange-50 dark:border-orange-500/50 dark:bg-orange-500/10'
                  : 'border-neutral-200 dark:border-neutral-800'
              } ${lit ? 'opacity-100 ring-2 ring-orange-500' : past ? 'opacity-60' : ''}`}
            >
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">{s.label}</span>
                <span
                  className={`ml-auto rounded px-1.5 py-0.5 text-[11px] font-semibold ${
                    now ? 'bg-orange-600 text-white dark:bg-orange-500' : past ? 'text-neutral-400' : 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300'
                  }`}
                >
                  {state}
                </span>
              </div>
              <p className="mt-1.5 text-sm font-semibold text-neutral-900 dark:text-neutral-50">
                {s.text ?? (s.to && s.to !== s.from ? `${dayText(s.from!)} ~ ${dayText(s.to)}` : dayText(s.from!))}
              </p>
              <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                {[s.from && s.from.slice(0, 4), days && `${days}일간`, endLeft != null && (endLeft === 0 ? '오늘 마감' : `마감까지 ${endLeft}일`), s.note]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

/** 바깥 사이트로 가는 버튼 */
export function ExternalButton({ href, children, primary }: { href: string; children: ReactNode; primary?: boolean }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={
        primary
          ? 'btn-accent flex h-10 items-center justify-center rounded-lg px-4 text-sm font-semibold'
          : 'flex h-10 items-center justify-center rounded-lg border border-neutral-200 px-4 text-sm text-neutral-700 hover:border-neutral-400 dark:border-neutral-700 dark:text-neutral-200 dark:hover:border-neutral-500'
      }
    >
      {children} ↗
    </a>
  )
}
