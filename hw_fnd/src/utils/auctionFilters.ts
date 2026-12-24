import type { OnbidSearch, SubscriptionInput } from '../api/client'
import { currentDefaultRegions } from './defaultRegions'
import { priceLabel } from './priceSteps'

/** 공매·경매 검색 조건 */
export interface Filters {
  areas: string[]
  orgNm: string
  maxPrice: string
  q: string
  // 상세검색
  usages: string[]
  minPrice: string
  maxRatio: string
  /** 유찰 횟수 범위 — '' 는 제한 없음. 최대 '0' 이면 신건만 */
  minUsbd: string
  maxUsbd: string
  endWithin: string
  dspsMthodCd: string
  pbctStatCd: string
  prptDivCd: string
  onlyOpen: boolean
  excludeCaution: boolean
  excludeWarning: boolean
  /** 건물 연식 범위 (년) — '' 는 제한 없음 */
  minAge: string
  maxAge: string
}

/** 처음 열었을 때·초기화했을 때 골라 두는 용도 — 사람이 사는 집 위주 */
export const DEFAULT_USAGES = ['아파트', '다세대주택', '연립주택', '단독주택', '다가구주택', '오피스텔']

export const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((v) => b.includes(v))

export const EMPTY: Filters = {
  areas: [],
  orgNm: '',
  maxPrice: '',
  q: '',
  usages: DEFAULT_USAGES,
  minPrice: '',
  maxRatio: '',
  minUsbd: '',
  maxUsbd: '',
  endWithin: '',
  dspsMthodCd: '',
  pbctStatCd: '',
  prptDivCd: '',
  onlyOpen: true,
  excludeCaution: false,
  excludeWarning: false,
  minAge: '',
  maxAge: '',
}

/** 처음 상태 · 초기화 — 기본 지역을 정해 둔 회원이면 그 지역으로 */
export const withDefaultAreas = (): Filters => ({ ...EMPTY, areas: currentDefaultRegions() })

/** 상세검색에 값이 몇 개 들어 있는지 — 접혀 있어도 알 수 있게 */
export function detailCount(f: Filters): number {
  return [
    !sameSet(f.usages, DEFAULT_USAGES),
    f.orgNm,
    f.maxRatio,
    f.minUsbd || f.maxUsbd,
    f.endWithin,
    f.dspsMthodCd,
    f.pbctStatCd,
    f.prptDivCd,
    !f.onlyOpen,
    f.excludeCaution,
    f.excludeWarning,
    f.minAge || f.maxAge,
  ].filter(Boolean).length
}

/** 조건 → 서버에 묻는 값 (정렬·쪽은 부르는 쪽이 더한다) */
export function toSearch(f: Filters): OnbidSearch {
  const endTo = f.endWithin ? isoDate(addDays(new Date(), Number(f.endWithin))) : undefined
  return {
    areas: f.areas.join(',') || undefined,
    orgNm: f.orgNm || undefined,
    maxPrice: f.maxPrice ? Number(f.maxPrice) : undefined,
    minPrice: f.minPrice ? Number(f.minPrice) : undefined,
    q: f.q.trim() || undefined,
    usgSclsNm: f.usages.join(',') || undefined,
    maxRatio: f.maxRatio ? Number(f.maxRatio) : undefined,
    minUsbdNft: f.minUsbd ? Number(f.minUsbd) : undefined,
    maxUsbdNft: f.maxUsbd ? Number(f.maxUsbd) : undefined,
    // 'N일 이내'는 오늘부터 — 마감이 지난 것까지 보는(onlyOpen 끔) 때에도 오늘 이전은 넣지 않는다
    endFrom: f.endWithin ? isoDate(new Date()) : undefined,
    endTo,
    dspsMthodCd: f.dspsMthodCd || undefined,
    pbctStatCd: f.pbctStatCd || undefined,
    prptDivCd: f.prptDivCd || undefined,
    onlyOpen: f.onlyOpen,
    excludeCaution: f.excludeCaution || undefined,
    excludeWarning: f.excludeWarning || undefined,
    // 연식을 고르면 서버가 연식을 아는 건물만 준다 — 용도를 따로 고르지 않아도 토지는 빠진다
    minAge: f.minAge ? Number(f.minAge) : undefined,
    maxAge: f.maxAge ? Number(f.maxAge) : undefined,
  }
}

/** 목록의 검색 조건 → 관심조건. 관심조건은 시도·시군구를 하나만 받으므로 지역이 한 곳일 때만 넣는다 */
export function subscriptionFrom(f: Filters): SubscriptionInput {
  const single = f.areas.length === 1 ? f.areas[0].split('>') : []
  const where = single.length > 0 ? single.join(' ') : '전국'
  const price = f.minPrice || f.maxPrice ? `가격 ${priceLabel(f.minPrice, f.maxPrice)}` : ''
  return {
    name: `공매 목록 — ${[where, price].filter(Boolean).join(', ')}`,
    sdNm: single[0] ?? null,
    sggNm: single[1] ?? null,
    usgMclsIds: null,
    prptDivCds: f.prptDivCd || null,
    minPrice: f.minPrice ? Number(f.minPrice) : null,
    maxPrice: f.maxPrice ? Number(f.maxPrice) : null,
    maxLowstRatio: f.maxRatio ? Number(f.maxRatio) : null,
    // 관심조건은 유찰 하한만 받는다
    minUsbdNft: f.minUsbd ? Number(f.minUsbd) : null,
  }
}

function addDays(d: Date, days: number): Date {
  const r = new Date(d)
  r.setDate(r.getDate() + days)
  return r
}

function isoDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
