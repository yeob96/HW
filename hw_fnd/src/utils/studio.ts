import type { StudioBuilding, StudioDeal } from '../api/platform'
import { converted } from './contractPrice.ts'
import { regionOf } from './noticePlaces.ts'
import { type MapPlace, byNumber } from './placeList.ts'

/** 원룸·작은 집의 전월세 — 건물마다의 계약을 거르고, 보통 계약 하나를 고른다. 금액은 만원 */

export interface StudioFilter {
  trade: 'MONTHLY' | 'JEONSE'
  kind: StudioBuilding['kind'] | null
  /** 월세 범위 (월세를 볼 때만) */
  rentMin: number | null
  rentMax: number | null
  depositMax: number | null
  areaMax: number | null
  /** 건물 이름·동 */
  q: string
}
export const NO_FILTER: StudioFilter = { trade: 'MONTHLY', kind: null, rentMin: null, rentMax: null, depositMax: null, areaMax: null, q: '' }

export const STUDIO_KIND: Record<StudioBuilding['kind'], string> = { OFFI: '오피스텔', RH: '빌라', APT: '소형 아파트' }

/** 월세 눈금 — 맨 끝은 제한 없음 */
export const RENT_STEPS = [0, 20, 30, 40, 50, 60, 70, 80, 90, 100, 120, 150, 200] as const
export const DEPOSIT_CAPS = [300, 500, 1_000, 3_000, 5_000, 10_000] as const
export const AREA_CAPS = [20, 30] as const

export const studioDetailCount = (f: StudioFilter) => Number(f.kind != null) + Number(f.depositMax != null) + Number(f.areaMax != null)
export const studioNarrowed = (f: StudioFilter) => studioDetailCount(f) > 0 || f.rentMin != null || f.rentMax != null || f.q.trim() !== ''

export type StudioPlace = MapPlace & {
  building: StudioBuilding
  /** 조건에 맞는 계약 — 새것부터 */
  deals: StudioDeal[]
  typical: StudioDeal
}

/**
 * 보통 계약 — 보증금과 월세를 합쳐 견준 값이 가운데인 실제 계약. 보증금과 월세를 따로 가운데로 고르면
 * 있지도 않은 짝(보증금은 비싼 집, 월세는 싼 집)이 나온다
 */
export function typicalDeal(deals: readonly StudioDeal[]): StudioDeal | null {
  if (deals.length === 0) return null
  const sorted = [...deals].sort((a, b) => converted(a.deposit, a.monthlyRent) - converted(b.deposit, b.monthlyRent))
  return sorted[Math.floor((sorted.length - 1) / 2)]
}

const matches = (d: StudioDeal, f: StudioFilter) =>
  (f.trade === 'JEONSE' ? d.monthlyRent === 0 : d.monthlyRent > 0 && d.monthlyRent >= (f.rentMin ?? 0) && d.monthlyRent <= (f.rentMax ?? Infinity)) &&
  d.deposit <= (f.depositMax ?? Infinity) &&
  d.area <= (f.areaMax ?? Infinity)

/** 이름이 없는 빌라는 국토부가 이름 자리에 "(12-3)" 처럼 지번을 적어 둔다 — 동과 지번으로 부른다 */
export function buildingName(b: Pick<StudioBuilding, 'name' | 'umdNm' | 'address'>): string {
  if (b.name && !/^\(?[\d-]+\)?$/.test(b.name.trim())) return b.name
  return `${b.umdNm} ${b.address.split(' ').at(-1)}`
}

export function studioPlaces(buildings: readonly StudioBuilding[], f: StudioFilter): StudioPlace[] {
  const word = f.q.replace(/\s/g, '')
  return buildings.flatMap((building) => {
    if (f.kind && building.kind !== f.kind) return []
    const title = buildingName(building)
    if (word && !`${title}${building.umdNm}`.replace(/\s/g, '').includes(word)) return []
    const deals = building.deals.filter((d) => matches(d, f))
    const typical = typicalDeal(deals)
    return typical ? [{ id: building.id, title, ...regionOf(building.address), lat: building.lat, lng: building.lng, approx: false, building, deals, typical }] : []
  })
}

const man = (v: number) => (v >= 10_000 ? `${Math.floor(v / 10_000)}억${v % 10_000 ? ` ${(v % 10_000).toLocaleString('ko-KR')}만원` : '원'}` : `${v.toLocaleString('ko-KR')}만원`)
/** "보증금 1,000만원 · 월 65만원" · "전세 1억 2,000만원" */
export const studioPrice = (d: Pick<StudioDeal, 'deposit' | 'monthlyRent'>) => (d.monthlyRent === 0 ? `전세 ${man(d.deposit)}` : `보증금 ${man(d.deposit)} · 월 ${man(d.monthlyRent)}`)
/** 핀에 — "월 65만원" */
export const studioPin = (d: Pick<StudioDeal, 'deposit' | 'monthlyRent'>) => (d.monthlyRent === 0 ? man(d.deposit) : `월 ${man(d.monthlyRent)}`)

export const STUDIO_SORTS: readonly { value: string; label: string; compare: (a: StudioPlace, b: StudioPlace) => number }[] = [
  { value: 'MANY', label: '계약 많은순', compare: byNumber<StudioPlace>((p) => p.deals.length, -1) },
  { value: 'CHEAP', label: '싼 순', compare: byNumber<StudioPlace>((p) => converted(p.typical.deposit, p.typical.monthlyRent), 1) },
  { value: 'NEW', label: '새 건물순', compare: byNumber<StudioPlace>((p) => p.building.buildYear, -1) },
  { value: 'WIDE', label: '넓은순', compare: byNumber<StudioPlace>((p) => p.typical.area, -1) },
]
