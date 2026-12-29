import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useCurrentUser } from '../../store/authStore'
import { useUiStore } from '../../store/uiStore'
import { cardBox, mutedText, plainButton, primaryButton } from './styles'

/** 목적별 화면의 틀 — 제목·설명·오른쪽 버튼 */
export function Page({ title, summary, actions, children }: { title: string; summary?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  return (
    <div className="min-h-[calc(100vh-57px)] bg-white text-neutral-900 dark:bg-neutral-900 dark:text-neutral-100">
      <div className="mx-auto max-w-5xl space-y-4 px-4 py-5 sm:px-6 sm:py-6">
        <header className="flex flex-wrap items-end gap-3">
          <div className="w-full min-w-0 sm:w-auto sm:flex-1">
            <h1 className="text-xl font-bold">{title}</h1>
            {summary && <p className="mt-1 text-sm break-keep text-neutral-500 dark:text-neutral-400">{summary}</p>}
          </div>
          {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
        </header>
        {children}
      </div>
    </div>
  )
}

/** 로그인해야 볼 수 있는 화면 — 로그인 전이면 무엇을 할 수 있는지와 로그인 버튼. 막다른 길이 되지 않게 로그인 없이 갈 곳도 하나 */
export function LoginGate({
  text,
  points,
  browse,
  plain,
  children,
}: {
  text: string
  /** 로그인하면 할 수 있는 일 */
  points?: readonly string[]
  /** 로그인하지 않고 갈 수 있는 곳 */
  browse?: { label: string; to: string }
  /** 이미 칸 안이라 테두리 없이 */
  plain?: boolean
  children: ReactNode
}) {
  const user = useCurrentUser()
  const openAuthModal = useUiStore((s) => s.openAuthModal)
  if (user) return children
  return (
    <div className={plain ? 'text-center' : `${cardBox} py-12 text-center`}>
      <p className={points ? 'text-base font-semibold break-keep' : 'text-sm break-keep'}>{text}</p>
      {points && (
        <ul className="mx-auto mt-4 w-fit space-y-2 text-left text-sm text-neutral-600 dark:text-neutral-300">
          {points.map((p) => (
            <li key={p} className="flex gap-2 break-keep">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="mt-0.5 shrink-0 text-orange-600 dark:text-orange-400">
                <path d="m5 12.5 4.5 4.5L19 7.5" />
              </svg>
              {p}
            </li>
          ))}
        </ul>
      )}
      <div className={`flex flex-wrap justify-center gap-2 ${points ? 'mt-6' : 'mt-4'}`}>
        <button type="button" className={primaryButton} onClick={() => openAuthModal()}>
          로그인
        </button>
        {browse && (
          <Link to={browse.to} className={plainButton}>
            {browse.label}
          </Link>
        )}
      </div>
    </div>
  )
}

/** 비어 있을 때 — 다음에 할 일과 함께 */
export function Empty({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-neutral-300 px-4 py-10 text-center text-sm break-keep text-neutral-500 dark:border-neutral-700 dark:text-neutral-400">
      {children}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function Loading() {
  return <p className="py-10 text-center text-sm text-neutral-400">불러오는 중…</p>
}

export function ErrorLine({ error }: { error: string | null }) {
  if (!error) return null
  return (
    <p role="alert" className="text-sm break-keep text-red-600 dark:text-red-400">
      {error}
    </p>
  )
}

/** 켜고 끄는 줄 */
export function Switch({ on, disabled, label, note, onClick }: { on: boolean; disabled?: boolean; label: string; note?: string; onClick: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} disabled={disabled} onClick={onClick} className="flex w-full cursor-pointer items-center gap-3 text-left">
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{label}</span>
        {note && <span className={`block break-keep ${mutedText}`}>{note}</span>}
      </span>
      <span aria-hidden className={`relative h-6 w-10 shrink-0 rounded-full transition-colors ${on ? 'bg-[#ea580c]' : 'bg-neutral-300 dark:bg-neutral-600'}`}>
        <span className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-[#ffffff] shadow transition-transform ${on ? 'translate-x-4' : ''}`} />
      </span>
    </button>
  )
}

/** 숫자 하나 — 이름 위, 값 아래 */
export function Stat({ label, value, note }: { label: string; value: ReactNode; note?: ReactNode }) {
  return (
    <div className={cardBox}>
      <p className={mutedText}>{label}</p>
      {/* 휴대폰의 두 칸 배치에서는 '4억 6,785만원' 이 큰 글자로 안 들어간다 */}
      <p className="mt-1 text-base font-bold tabular-nums sm:text-lg">{value}</p>
      {note && <p className={`mt-0.5 break-keep ${mutedText}`}>{note}</p>}
    </div>
  )
}

const TONE = {
  plain: 'bg-neutral-100 text-neutral-700 dark:bg-neutral-700/60 dark:text-neutral-200',
  accent: 'bg-orange-500/10 text-orange-700',
  good: 'bg-emerald-500/10 text-emerald-700',
  bad: 'bg-red-500/10 text-red-700',
}

export function Badge({ tone = 'plain', children }: { tone?: keyof typeof TONE; children: ReactNode }) {
  return <span className={`inline-flex shrink-0 items-center rounded-md px-2 py-0.5 text-xs font-semibold ${TONE[tone]}`}>{children}</span>
}

/** 알아 둘 점 — 추정의 한계 등 */
export function Notes({ notes }: { notes: string[] }) {
  if (notes.length === 0) return null
  return (
    <ul className={`list-disc space-y-1 pl-4 break-keep ${mutedText}`}>
      {notes.map((n) => (
        <li key={n}>{n}</li>
      ))}
    </ul>
  )
}
