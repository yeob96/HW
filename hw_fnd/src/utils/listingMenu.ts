import type { FavoriteType } from '../api/client'
import type { ListingCard } from '../api/platform'
import type { MoreItem } from '../components/MoreMenu'
import { type Subject, openSafety } from '../store/safetyStore'

type Known = Pick<ListingCard, 'id' | 'title' | 'broker'>
const sellerOf = (l: Known): Subject => ({ type: 'LISTING', id: l.id, against: 'LISTING', name: l.broker?.officeName ?? '집주인', label: l.title })

/** 이 매물을 올린 사람에게 할 일 — '추천에서 안 보기'(매물 하나)와 섞이지 않게 무엇이 안 보이는지 적는다 */
export function sellerItems(l: Known, onBlocked?: () => void): MoreItem[] {
  const who = sellerOf(l)
  return [
    { label: '이 사람 차단하기', note: '이 사람의 매물·메시지가 모두 안 보여요', run: () => openSafety('block', who, onBlocked) },
    { label: '신고하기', danger: true, run: () => openSafety('report', who, onBlocked) },
  ]
}

export const HIDE_LABEL = '추천에서 안 보기'
const ONE: Record<FavoriteType, string> = { LISTING: '매물', COMPLEX: '단지', AUCTION: '물건', PRESALE: '공고', RENTAL: '공고' }
export const hideNote = (type: FavoriteType) => `이 ${ONE[type]}만 추천에 안 나와요`
