import type { RentalNotice } from '../api/client'
import { type Stage, compareDeadline, daysBetween, isNationwide, stageText } from './noticePlaces.ts'
import { matchesAreas } from './regionMatch.ts'

/** 임대주택 공고의 검색 조건 — 지도와 달력·목록이 같은 조건을 쓴다 */
export interface RentalFilters {
  /** 공급 주체 — 민간(청약홈 공공지원민간임대)·공공(마이홈·LH) */
  kinds: { private: boolean; public: boolean }
  areas: string[]
  /** 공고 상태 — 여러 개 골라 하나라도 맞으면 (공고중은 정정공고중도). 비우면 전체 */
  statuses: string[]
  q: string
  /** 공급 유형 (행복주택·국민임대 …) — 비우면 전체 */
  types: string[]
  /** 공급 기관 (LH · 지방 공사 …) — 비우면 전체 */
  suppliers: string[]
  /** 마감 — '' 전체, '0' 오늘, N 일 이내 */
  closeWithin: string
  /** 게시 — '' 석 달 전체, '7' · '30' 일 이내 */
  postedWithin: string
  /** 마감된 공고 빼기 */
  hideClosed: boolean
  /** 상시·수시 모집(접수 기간 60일 넘게) 빼기 — 기본 켬 */
  hideOngoing: boolean
}

export const STATUS_OPTIONS = [
  { value: '공고중', label: '공고중' },
  { value: '접수중', label: '접수중' },
  { value: '접수마감', label: '접수마감' },
] as const

export const EMPTY_RENTAL: RentalFilters = { kinds: { private: true, public: true }, areas: [], statuses: [], q: '', types: [], suppliers: [], closeWithin: '', postedWithin: '', hideClosed: false, hideOngoing: true }

/** 상세검색에 걸린 조건 수. 공급 유형과 민간·공공은 어디에 두는지가 화면마다 달라 부르는 쪽이 더한다 */
export const rentalDetailCount = (f: RentalFilters): number => [f.suppliers.length > 0, f.closeWithin, f.postedWithin, f.hideClosed, !f.hideOngoing].filter(Boolean).length

/** 민간 임대 — 청약홈 공공지원민간임대 (서버 id 가 PR 로 시작) */
export const isPrivateRental = (n: RentalNotice): boolean => n.id?.startsWith('PR') === true

/** 상시·수시 모집 — 청약 접수 기간이 60일을 넘는다 (정례·상시 모집은 몇 달~몇 년) */
export const isOngoing = (n: RentalNotice): boolean => !!n.receiptStart && !!n.receiptEnd && daysBetween(n.receiptStart, n.receiptEnd) > 60

export const isClosedRental = (n: RentalNotice, today: string): boolean => n.status === '접수마감' || (!!n.closeDate && n.closeDate < today)

export const isAnnouncing = (n: RentalNotice): boolean => n.status === '공고중' || n.status === '정정공고중'

/** 접수 시작·끝 — 접수 기간이 없는 공고(LH 공고문)는 마감일만 */
const period = (n: RentalNotice) => ({ start: n.receiptStart, end: n.receiptEnd ?? n.closeDate })

export function rentalStage(n: RentalNotice, today: string): { stage: Stage; text: string; soon: boolean } {
  return isClosedRental(n, today) ? { stage: 'closed', text: '접수 마감', soon: false } : stageText(period(n).start, period(n).end, today)
}

export const compareRentalDeadline = (a: RentalNotice, b: RentalNotice, today: string): number =>
  Number(isClosedRental(a, today)) - Number(isClosedRental(b, today)) || compareDeadline(period(a), period(b), today)

export function matchesRental(n: RentalNotice, f: RentalFilters, today: string): boolean {
  if (!(isPrivateRental(n) ? f.kinds.private : f.kinds.public)) return false
  if (!matchesAreas(f.areas, n.region, null, isNationwide(n.region))) return false
  if (f.statuses.length > 0 && !f.statuses.some((s) => n.status === s || (s === '공고중' && isAnnouncing(n)))) return false
  const q = f.q.trim()
  if (q && ![n.name, n.address, ...n.complexes.flatMap((c) => [c.name, c.address])].some((v) => v?.includes(q))) return false
  if (f.types.length > 0 && !(n.type && f.types.includes(n.type))) return false
  if (f.suppliers.length > 0 && !(n.supplier && f.suppliers.includes(n.supplier))) return false
  if (f.hideClosed && isClosedRental(n, today)) return false
  if (f.hideOngoing && isOngoing(n)) return false
  if (f.closeWithin) {
    const left = n.closeDate ? daysBetween(today, n.closeDate) : null
    if (left == null || left < 0 || left > Number(f.closeWithin)) return false
  }
  return !f.postedWithin || (!!n.postedDate && daysBetween(n.postedDate, today) <= Number(f.postedWithin))
}
