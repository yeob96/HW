import { useEffect, useState } from 'react'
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

/** 관심에 담고 빼기 — 하트 버튼과 상세 창 아래 '관심 담기' 가 같이 쓴다. 로그인 전이면 로그인 창을 띄운다 */
export function useFavorite(
  type: FavoriteType,
  id: string,
  /** 누르는 순간 불러 쓰므로 함수로 넘겨도 된다 */
  snapshot?: FavoriteSnapshot | (() => FavoriteSnapshot),
  /** 담은 회원 수를 바로 받을지 — 아니면 want() 를 부를 때 */
  countNow = false,
) {
  const liked = useAuthStore((s) => !!s.me && s.favorites[type].includes(id))
  const loggedIn = useAuthStore((s) => !!s.me)
  const toggleFavorite = useAuthStore((s) => s.toggleFavorite)
  const openAuthModal = useUiStore((s) => s.openAuthModal)

  const [count, setCount] = useState<{ key: string; n: number } | null>(null)
  const key = `${type}:${id}`
  const n = count?.key === key ? count.n : null
  const [wanted, setWanted] = useState(countNow)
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

  const toggle = () => {
    if (!loggedIn) {
      openAuthModal(AUTH_REQUIRED_MESSAGE)
      return
    }
    if (n != null) setCount({ key, n: Math.max(0, n + (liked ? -1 : 1)) })
    toggleFavorite(type, id, typeof snapshot === 'function' ? snapshot() : snapshot)
    // 관심에서 뺀 것은 넘긴 것으로 — 한 번 좋아요했던 것이 추천에 다시 나오지 않게
    if (liked) pass(type, id)
  }
  return { liked, n, noun: NOUN[type], toggle, want: () => setWanted(true) }
}
