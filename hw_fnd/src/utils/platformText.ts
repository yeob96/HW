import type { InquiryMessage, ListingCard, ListingStatus, NoteStage, PropertyType, Tenure, TradeType, ValueBasis } from '../api/platform'
import { formatWon } from './format.ts'

/** 목적별 기능 화면의 이름표와 글 — 서버 값(enum)을 사람 말로 */

export const PROPERTY_LABEL: Record<PropertyType, string> = {
  APT: '아파트',
  OFFI: '오피스텔',
  VILLA: '빌라·연립',
  HOUSE: '단독·다가구',
  STORE: '상가·사무실',
  LAND: '토지',
  ETC: '기타',
}

export const TRADE_LABEL: Record<TradeType, string> = { SALE: '매매', JEONSE: '전세', MONTHLY: '월세' }

export const TENURE_LABEL: Record<Tenure, string> = { OWN: '자가', JEONSE: '전세', MONTHLY: '월세', FREE: '무상 거주' }

export const STATUS_LABEL: Record<ListingStatus, string> = { ACTIVE: '거래 가능', RESERVED: '예약 중', DONE: '거래 끝', HIDDEN: '숨김' }

export const BASIS_LABEL: Record<ValueBasis, string> = {
  MANUAL: '직접 적은 시세',
  TRADE: '같은 면적 실거래',
  TRADE_UNIT: '단지 ㎡당가로 어림',
  NONE: '시세 모름',
}

export const STAGE_LABEL: Record<NoteStage, string> = {
  RESEARCH: '조사 중',
  READY: '입찰 준비',
  BID: '입찰함',
  WON: '낙찰',
  LOST: '패찰',
  DROPPED: '포기',
}

/** 매매 5억원 · 전세 3억원 · 월세 5,000만원 / 80만원 */
export function priceText(l: Pick<ListingCard, 'tradeType' | 'price' | 'deposit' | 'monthlyRent'>): string {
  const label = TRADE_LABEL[l.tradeType]
  if (l.tradeType === 'SALE') return `${label} ${formatWon(l.price)}`
  if (l.tradeType === 'JEONSE') return `${label} ${formatWon(l.deposit)}`
  return `${label} ${formatWon(l.deposit)} / ${formatWon(l.monthlyRent)}`
}

/** 마이너스 금액도 읽히게 — -1억 2,000만원 */
export function signedWon(won: number | null): string {
  if (won == null) return '-'
  return won < 0 ? `-${formatWon(-won)}` : formatWon(won)
}

export function areaText(m2: number | null): string | null {
  return m2 == null ? null : `${Number(m2.toFixed(2))}㎡ (${Math.round(m2 / 3.3058)}평)`
}

/** 15/25층 · 15층 */
export function floorText(floor: number | null, total: number | null): string | null {
  if (floor == null) return total == null ? null : `전체 ${total}층`
  const name = floor < 0 ? `지하 ${-floor}` : String(floor)
  return total == null ? `${name}층` : `${name}/${total}층`
}

/** 매물 한 줄 요약 — 아파트 · 59㎡ · 15/25층 · 방 3 */
export function listingFacts(l: ListingCard): string {
  return [
    PROPERTY_LABEL[l.propertyType],
    areaText(l.areaM2),
    floorText(l.floorNo, l.totalFloors),
    l.rooms != null ? `방 ${l.rooms}` : null,
    l.buildYear != null ? `${l.buildYear}년` : null,
  ]
    .filter(Boolean)
    .join(' · ')
}

/** 시세와 견준 말 — 실거래보다 10% 싸요 */
export function diffText(diffPct: number): string {
  const n = Math.abs(diffPct)
  if (n < 1) return '최근 실거래와 비슷해요'
  return `최근 실거래보다 ${Number(n.toFixed(1))}% ${diffPct < 0 ? '싸요' : '비싸요'}`
}

/** 문의 글 한 줄 — 목록에서 마지막 글로 보인다 */
export function messageText(m: Pick<InquiryMessage, 'kind' | 'content' | 'offerPrice' | 'visitAt'>): string {
  if (m.kind === 'OFFER') return `가격 제안 ${formatWon(m.offerPrice)}`
  if (m.kind === 'VISIT') return `방문 신청 ${dateTimeText(m.visitAt)}`
  return m.content ?? ''
}

/** 사업자등록번호 123-45-67890 */
export function businessNoText(no: string): string {
  return no.replace(/^(\d{3})(\d{2})(\d{5})$/, '$1-$2-$3')
}

/** 서버의 한국 시각(시간대 없는 yyyy-MM-ddTHH:mm:ss) → 2026.12.24 14:00 */
export function dateTimeText(value: string | null): string {
  if (!value) return '-'
  return `${value.slice(0, 10).replaceAll('-', '.')} ${value.slice(11, 16)}`
}

/** 시각(Instant) → 한국 시각 12.24 14:00 */
export function momentText(iso: string): string {
  return new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso))
}
