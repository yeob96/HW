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

export function DetailSection({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={title} className="rounded-xl border border-neutral-200 bg-white p-4 sm:p-5 dark:border-neutral-800 dark:bg-neutral-800/40">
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

/** 일정 — 지난 것은 흐리게, 오늘 진행 중인 것은 강조 */
export function Timeline({ steps, today }: { steps: { label: string; from: string | null; to?: string | null }[]; today: string }) {
  const shown = steps.filter((s) => s.from)
  return (
    <ol className="relative space-y-3 border-l border-neutral-200 pl-4 dark:border-neutral-700">
      {shown.map((s) => {
        const end = s.to ?? s.from!
        const now = s.from! <= today && today <= end
        const past = end < today
        return (
          <li key={s.label} className={past ? 'opacity-50' : ''}>
            <span
              aria-hidden
              className={`absolute -left-[5px] mt-1.5 size-2.5 rounded-full ${now ? 'bg-orange-500 ring-4 ring-orange-500/20' : past ? 'bg-neutral-400' : 'bg-neutral-300 dark:bg-neutral-600'}`}
            />
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              {s.label}
              {now && <span className="ml-1.5 font-semibold text-orange-600 dark:text-orange-400">진행 중</span>}
            </p>
            <p className="text-sm font-medium">{s.to && s.to !== s.from ? `${s.from} ~ ${s.to}` : s.from}</p>
          </li>
        )
      })}
    </ol>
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
