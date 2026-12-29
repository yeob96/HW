import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { FavoriteSnapshot, FavoriteType } from '../../api/client'
import { isEnglish } from '../../store/langStore'
import { journeyOfFavorite } from '../../utils/journey'
import { useFavorite } from '../../utils/useFavorite'
import { HeartIcon } from '../FavoriteButton'

/** 다음 할 일 하나 — 갈 곳(to)이나 누르면 할 일(onClick) */
export interface NextAction {
  label: string
  to?: string
  onClick?: () => void
}

const main = 'btn-accent flex h-11 min-w-0 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-3 text-sm font-bold'

/**
 * 상세 창·상세 화면 맨 아래의 '다음 할 일' — 왼쪽은 관심에 담기, 오른쪽 주황은 다음 단계. 무엇을 보든 같은 자리다.
 * next 가 없으면(null) 담는 것이 다음 할 일이고, 담았으면 관심 비교로 간다. 아직 받는 중이면 undefined
 */
export function PanelActions({
  favorite,
  next,
  keepLabel = '관심에 담기',
}: {
  /** 내 매물처럼 담을 것이 아니면 null */
  favorite: { type: FavoriteType; id: string; snapshot?: FavoriteSnapshot | (() => FavoriteSnapshot) } | null
  next: NextAction | null | undefined
  /** 담는 것이 다음 할 일일 때의 글자 */
  keepLabel?: string
}) {
  return (
    <div className="flex items-stretch gap-2">
      {favorite ? <Keep favorite={favorite} next={next} keepLabel={keepLabel} /> : next && <Go next={next} />}
    </div>
  )
}

function Keep({ favorite: f, next, keepLabel }: { favorite: { type: FavoriteType; id: string; snapshot?: FavoriteSnapshot | (() => FavoriteSnapshot) }; next: NextAction | null | undefined; keepLabel: string }) {
  const { liked, n, toggle, noun, want } = useFavorite(f.type, f.id, f.snapshot)
  if (next === null && !liked) {
    return (
      <button type="button" aria-pressed={false} onClick={toggle} className={main}>
        <HeartIcon filled={false} size={17} />
        <span className="truncate">{keepLabel}</span>
      </button>
    )
  }
  const then = next === null ? { label: '관심 비교하기', to: `/favorites?for=${journeyOfFavorite(f.type)}` } : next
  return (
    <>
      <button
        type="button"
        onClick={toggle}
        onMouseEnter={want}
        onFocus={want}
        aria-pressed={liked}
        aria-label={liked ? `${noun}에서 빼기` : `${noun}에 담기`}
        title={n ? `${n.toLocaleString()}명이 담았어요` : undefined}
        className={`flex h-11 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border bg-white px-3.5 text-sm font-semibold whitespace-nowrap transition-colors dark:bg-neutral-900 ${
          liked ? 'border-orange-500 text-orange-700 dark:border-orange-400 dark:text-orange-400' : 'border-neutral-300 text-neutral-700 hover:border-neutral-500 dark:border-neutral-600 dark:text-neutral-200 dark:hover:border-neutral-400'
        }`}
      >
        <HeartIcon filled={liked} size={17} />
        {/* 영어에서 '관심'은 탭 이름(Saved)이라, 아직 안 담은 단추는 따로 적는다 */}
        {liked ? '담음' : isEnglish() ? 'Save' : '관심'}
      </button>
      {then ? <Go next={then} /> : <span aria-hidden className="h-11 flex-1 animate-pulse rounded-xl bg-neutral-500/15" />}
    </>
  )
}

function Go({ next }: { next: NextAction }) {
  const body: ReactNode = (
    <>
      <span className="truncate">{next.label}</span>
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0">
        <path d="M5 12h14M13 6l6 6-6 6" />
      </svg>
    </>
  )
  return next.to ? (
    <Link to={next.to} className={main}>
      {body}
    </Link>
  ) : (
    <button type="button" onClick={next.onClick} className={main}>
      {body}
    </button>
  )
}

/** 상세 화면(전체 화면)에서는 화면 맨 아래에 붙어 따라온다 */
export function StickyActions({ children }: { children: ReactNode }) {
  return (
    <div className="sticky bottom-3 z-30 mx-auto mt-6 max-w-xl rounded-2xl border border-neutral-200 bg-white/95 p-2.5 shadow-xl backdrop-blur-md dark:border-neutral-700 dark:bg-neutral-900/95">{children}</div>
  )
}
