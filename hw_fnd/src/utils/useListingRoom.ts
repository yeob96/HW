import { type InquiryRoom, fetchInquiries } from '../api/platform'
import type { NextAction } from '../components/journey/PanelActions'
import { useCurrentUser } from '../store/authStore'
import { AUTH_REQUIRED_MESSAGE, useUiStore } from '../store/uiStore'
import { useLoad } from './useLoad'

/** 채팅 칸의 자리 — '물어보기' 를 누르면 이리로 내려간다 */
export const LISTING_ASK_ID = 'listing-ask'

/** 이미 물어본 매물이면 그 대화 */
export function useListingRoom(listingId: string): InquiryRoom | null {
  const user = useCurrentUser()
  const { data: rooms } = useLoad(user ? `${user.memberId}#${listingId}` : null, fetchInquiries)
  return (user && rooms?.find((r) => r.side === 'BUYER' && r.listing.id === listingId)) || null
}

/** 매물의 다음 할 일 — 물어본 적이 있으면 그 대화로, 없으면 채팅 칸으로. 로그인 전이면 로그인부터 */
export function useListingNext(room: InquiryRoom | null, broker: boolean): NextAction {
  const user = useCurrentUser()
  const openAuthModal = useUiStore((s) => s.openAuthModal)
  if (room) return { label: room.unread > 0 ? `채팅 이어서 하기 (새 글 ${room.unread})` : '채팅 이어서 하기', to: `/inquiries/${room.id}` }
  return {
    label: broker ? '중개사에게 물어보기' : '집주인에게 물어보기',
    onClick: () => {
      if (!user) return openAuthModal(AUTH_REQUIRED_MESSAGE)
      const box = document.getElementById(LISTING_ASK_ID)
      box?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      box?.querySelector<HTMLElement>('textarea, input')?.focus({ preventScroll: true })
    },
  }
}
