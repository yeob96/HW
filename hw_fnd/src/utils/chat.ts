import type { InquiryMessage, InquiryRoom } from '../api/platform'

const DAY = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' })
const TIME = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', hour: 'numeric', minute: '2-digit' })
const SHORT_DAY = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric' })

export const chatDay = (iso: string) => DAY.format(new Date(iso))
export const chatTime = (iso: string) => TIME.format(new Date(iso))

/** 목록의 시각 — 오늘이면 시각, 아니면 날짜 */
export function chatWhen(iso: string, now: Date = new Date()): string {
  const at = new Date(iso)
  return DAY.format(at) === DAY.format(now) ? TIME.format(at) : SHORT_DAY.format(at)
}

export interface ChatLine {
  message: InquiryMessage
  /** 날짜가 바뀐 첫 글이면 그 날짜 */
  day: string | null
  /** 같은 사람이 같은 분에 이어 보낸 첫 글 — 이름을 보인다 */
  first: boolean
  /** 그 마지막 글 — 시각을 보인다 */
  last: boolean
}

/** 주고받은 글을 채팅처럼 묶는다 */
export function chatLines(messages: InquiryMessage[]): ChatLine[] {
  const same = (a: InquiryMessage | undefined, b: InquiryMessage | undefined) =>
    a != null && b != null && a.side === b.side && a.senderName === b.senderName && chatDay(a.createdAt) === chatDay(b.createdAt) && chatTime(a.createdAt) === chatTime(b.createdAt)
  return messages.map((message, i) => {
    const before = messages[i - 1]
    return {
      message,
      day: !before || chatDay(before.createdAt) !== chatDay(message.createdAt) ? chatDay(message.createdAt) : null,
      first: !same(before, message),
      last: !same(message, messages[i + 1]),
    }
  })
}

/** 방 목록의 이름 — 파는 쪽이면 손님, 사는 쪽이면 판매자 */
export function partnerOf(room: InquiryRoom): string {
  return room.side === 'SELLER' ? room.buyerName : (room.listing.broker?.officeName ?? '집주인')
}
