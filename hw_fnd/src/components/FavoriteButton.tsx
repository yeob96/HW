import { type MouseEvent, useEffect, useState } from 'react'
import { type FavoriteSnapshot, type FavoriteType, fetchFavoriteCount } from '../api/client'
import { useAuthStore } from '../store/authStore'
import { pass } from '../store/findStore'
import { AUTH_REQUIRED_MESSAGE, useUiStore } from '../store/uiStore'

const NOUN: Record<FavoriteType, string> = {
  COMPLEX: '관심 단지',
  AUCTION: '관심 물건',
  RENTAL: '관심 공고',
  PRESALE: '관심 공고',
  LISTING: '관심 매물',
}

/**
 * 관심(하트) 버튼 — 아파트·경공매·임대·분양 어디서나 같은 모양. 글자 없이 하트만, 마우스를 올리면
 * 하트 오른쪽으로 이 대상을 관심에 담은 회원 수가 스르르 나온다.
 * 로그인 전이면 로그인 창을 띄운다. snapshot 은 관심 탭 지도·목록에 쓸 이름·주소·좌표다.
 */
export function FavoriteButton({
  type,
  id,
  snapshot,
  variant = 'icon',
  small,
  className,
}: {
  type: FavoriteType
  id: string
  /** 누르는 순간 불러 쓰므로 함수로 넘겨도 된다 */
  snapshot?: FavoriteSnapshot | (() => FavoriteSnapshot)
  /** icon: 목록의 작은 하트 (수는 처음 마우스를 올릴 때 받는다) · label: 상세 화면 (수를 바로 받는다) */
  variant?: 'icon' | 'label'
  small?: boolean
  className?: string
}) {
  const liked = useAuthStore((s) => !!s.me && s.favorites[type].includes(id))
  const loggedIn = useAuthStore((s) => !!s.me)
  const toggle = useAuthStore((s) => s.toggleFavorite)
  const openAuthModal = useUiStore((s) => s.openAuthModal)
  const noun = NOUN[type]

  // 담은 회원 수 — 상세 화면은 열 때, 목록은 처음 마우스를 올릴 때 받는다
  const [count, setCount] = useState<{ key: string; n: number } | null>(null)
  const key = `${type}:${id}`
  const n = count?.key === key ? count.n : null
  const [wanted, setWanted] = useState(variant === 'label')
  useEffect(() => {
    if (!wanted) return
    let alive = true
    fetchFavoriteCount(type, id)
      .then((r) => alive && setCount({ key: `${type}:${id}`, n: r.count }))
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [wanted, type, id])

  const onClick = (e: MouseEvent) => {
    // 카드 전체가 링크인 곳에서도 하트만 눌리게
    e.preventDefault()
    e.stopPropagation()
    if (!loggedIn) {
      openAuthModal(AUTH_REQUIRED_MESSAGE)
      return
    }
    if (n != null) setCount({ key, n: Math.max(0, n + (liked ? -1 : 1)) })
    toggle(type, id, typeof snapshot === 'function' ? snapshot() : snapshot)
    // 관심에서 뺀 것은 넘긴 것으로 — 한 번 좋아요했던 것이 추천에 다시 나오지 않게
    if (liked) pass(type, id)
  }

  const big = variant === 'label' || !small
  const label = `${liked ? `${noun}에서 빼기` : `${noun}에 담기`}${n != null ? ` · ${n.toLocaleString()}명이 담음` : ''}`

  return (
    <button
      type="button"
      onClick={onClick}
      onMouseEnter={() => setWanted(true)}
      onFocus={() => setWanted(true)}
      aria-label={label}
      aria-pressed={liked}
      title={label}
      className={[
        'group/fav flex shrink-0 cursor-pointer items-center justify-center rounded-lg border transition-colors',
        big ? 'h-10 min-w-10 px-[10px]' : 'h-8 min-w-8 px-[7px]',
        liked
          ? 'border-orange-500 text-orange-600 dark:border-orange-400 dark:text-orange-400'
          : 'border-neutral-200 text-neutral-400 hover:border-neutral-400 hover:text-neutral-600 dark:border-neutral-700 dark:hover:border-neutral-500 dark:hover:text-neutral-200',
        className ?? '',
      ].join(' ')}
    >
      <HeartIcon filled={liked} size={big ? 18 : 16} />
      {/* 담은 수 — 평소엔 폭 0, 마우스를 올리거나 키보드로 오면 오른쪽으로 펼쳐진다 */}
      <span
        aria-hidden
        className={`max-w-0 overflow-hidden font-semibold whitespace-nowrap tabular-nums opacity-0 transition-[max-width,opacity,margin] duration-300 ease-out group-hover/fav:opacity-100 group-focus-visible/fav:opacity-100 ${
          n != null ? 'group-hover/fav:ml-1.5 group-hover/fav:max-w-16 group-focus-visible/fav:ml-1.5 group-focus-visible/fav:max-w-16' : ''
        } ${big ? 'text-sm' : 'text-xs'}`}
      >
        {n?.toLocaleString()}
      </span>
    </button>
  )
}

export function HeartIcon({ filled, size = 18 }: { filled: boolean; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden>
      <path d="M12 20s-7-4.4-9.2-9A5 5 0 0 1 12 6a5 5 0 0 1 9.2 5c-2.2 4.6-9.2 9-9.2 9z" />
    </svg>
  )
}
