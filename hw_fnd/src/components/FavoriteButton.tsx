import type { MouseEvent } from 'react'
import type { FavoriteSnapshot, FavoriteType } from '../api/client'
import { useAuthStore } from '../store/authStore'
import { AUTH_REQUIRED_MESSAGE, useUiStore } from '../store/uiStore'

const NOUN: Record<FavoriteType, string> = {
  COMPLEX: '관심 단지',
  AUCTION: '관심 물건',
  RENTAL: '관심 공고',
  PRESALE: '관심 공고',
}

/**
 * 관심(하트) 버튼 — 아파트·경공매·임대·분양 어디서나 같은 모양.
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
  /** icon: 네모 아이콘만 · label: 아이콘 + 글자 */
  variant?: 'icon' | 'label'
  small?: boolean
  className?: string
}) {
  const liked = useAuthStore((s) => !!s.me && s.favorites[type].includes(id))
  const loggedIn = useAuthStore((s) => !!s.me)
  const toggle = useAuthStore((s) => s.toggleFavorite)
  const openAuthModal = useUiStore((s) => s.openAuthModal)
  const noun = NOUN[type]

  const onClick = (e: MouseEvent) => {
    // 카드 전체가 링크인 곳에서도 하트만 눌리게
    e.preventDefault()
    e.stopPropagation()
    if (!loggedIn) {
      openAuthModal(AUTH_REQUIRED_MESSAGE)
      return
    }
    toggle(type, id, typeof snapshot === 'function' ? snapshot() : snapshot)
  }

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={liked ? `${noun}에서 빼기` : `${noun}에 담기`}
      aria-pressed={liked}
      title={liked ? `${noun}에서 빼기` : `${noun}에 담기`}
      className={[
        'flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg border transition-colors',
        variant === 'label' ? 'h-10 px-3 text-sm font-medium' : small ? 'h-8 w-8' : 'h-10 w-10',
        liked
          ? 'border-orange-500 text-orange-600 dark:border-orange-400 dark:text-orange-400'
          : 'border-neutral-200 text-neutral-400 hover:border-neutral-400 hover:text-neutral-600 dark:border-neutral-700 dark:hover:border-neutral-500 dark:hover:text-neutral-200',
        variant === 'label' && !liked ? 'text-neutral-600 dark:text-neutral-300' : '',
        className ?? '',
      ].join(' ')}
    >
      <HeartIcon filled={liked} size={small ? 16 : 18} />
      {variant === 'label' && (liked ? noun : '관심 담기')}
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
