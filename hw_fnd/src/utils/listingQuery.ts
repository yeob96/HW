import type { ListingCard, ListingQuery, ListingSort, PropertyType, TradeType } from '../api/platform'
import { regionOf, townOf } from './noticePlaces.ts'
import { type MapPlace, byNumber } from './placeList.ts'

/** 중개 매물의 조건 — 주소(쿼리)에 담아 새로 고치거나 주소를 보내도 같은 것이 열린다. 지도와 목록이 함께 쓴다 */
export function listingQueryFrom(p: URLSearchParams): ListingQuery {
  const num = (k: string) => (p.get(k) ? Number(p.get(k)) : null)
  return {
    tradeType: p.get('tradeType') as TradeType | null,
    propertyType: p.get('propertyType') as PropertyType | null,
    lawdCds: p.get('lawdCds')?.split(',').filter(Boolean) ?? [],
    complexId: p.get('complexId'),
    brokerId: p.get('brokerId'),
    postedAs: p.get('postedAs') as 'OWNER' | 'BROKER' | null,
    priceMin: num('priceMin'),
    priceMax: num('priceMax'),
    rentMax: num('rentMax'),
    areaMin: num('areaMin'),
    areaMax: num('areaMax'),
    roomsMin: num('roomsMin'),
    q: p.get('q') ?? '',
    sort: (p.get('sort') as ListingSort | null) ?? 'RECENT',
  }
}

export type ListingPatch = Partial<Record<keyof ListingQuery, string | number | string[] | null>>

/** 조건을 바꾼 주소 — 빈 값은 빼고, 첫 쪽부터 */
export function patchListingParams(params: URLSearchParams, patch: ListingPatch): URLSearchParams {
  const next = new URLSearchParams(params)
  next.delete('page')
  for (const [k, v] of Object.entries(patch)) {
    if (v == null || v === '' || (Array.isArray(v) && v.length === 0)) next.delete(k)
    else next.set(k, Array.isArray(v) ? v.join(',') : String(v))
  }
  return next
}

/** 거래 방식을 바꾸면 금액 조건은 비운다 — 매매가 10억이 보증금 10억이 되지 않게 */
export const tradePatch = (tradeType: TradeType | null): ListingPatch => ({ tradeType, priceMin: null, priceMax: null, rentMax: null })

/** 상세검색 안에 걸린 조건 수 */
export const listingDetailCount = (q: ListingQuery): number =>
  Number(q.propertyType != null) + Number(q.areaMin != null || q.areaMax != null) + Number(q.roomsMin != null) + Number(q.rentMax != null) + Number(q.postedAs != null)

/** 지역·정렬 말고 걸린 조건이 있는지 */
export const listingNarrowed = (q: ListingQuery): boolean =>
  listingDetailCount(q) > 0 || q.tradeType != null || q.priceMin != null || q.priceMax != null || !!q.q || q.complexId != null || q.brokerId != null

// ───────────────────────── 지도 ─────────────────────────

export type ListingPlace = MapPlace & { listing: ListingCard; town: string | null }

export function listingPlaces(items: readonly ListingCard[]): ListingPlace[] {
  return items.map((listing) => {
    const region = regionOf(listing.address)
    return { id: listing.id, title: listing.title, ...region, lat: listing.lat, lng: listing.lng, approx: false, listing, town: townOf(listing.address, region.sgg) }
  })
}

/** 견줄 금액 — 매매가, 전월세는 보증금 */
const moneyOf = (p: ListingPlace) => (p.listing.tradeType === 'SALE' ? p.listing.price : p.listing.deposit)

export const LISTING_SORTS: readonly { value: ListingSort; label: string; compare: (a: ListingPlace, b: ListingPlace) => number }[] = [
  { value: 'RECENT', label: '최근 등록순', compare: (a, b) => b.listing.createdAt.localeCompare(a.listing.createdAt) },
  { value: 'PRICE_ASC', label: '낮은 가격순', compare: byNumber(moneyOf, 1) },
  { value: 'PRICE_DESC', label: '높은 가격순', compare: byNumber(moneyOf, -1) },
  { value: 'AREA_DESC', label: '넓은 순', compare: byNumber((p) => p.listing.areaM2, -1) },
]

/** 핀에 쓰는 짧은 금액 — "5.4억", "전세 3억", "월세 5000/80" */
export function listingPriceShort(l: Pick<ListingCard, 'tradeType' | 'price' | 'deposit' | 'monthlyRent'>): string | null {
  const man = (won: number) => Math.round(won / 10_000)
  const short = (won: number) => (won >= 100_000_000 ? `${Number((won / 100_000_000).toFixed(1))}억` : String(man(won)))
  const alone = (won: number) => (won >= 100_000_000 ? short(won) : `${man(won).toLocaleString('ko-KR')}만`)
  if (l.tradeType === 'SALE') return l.price == null ? null : alone(l.price)
  if (l.tradeType === 'JEONSE') return l.deposit == null ? null : `전세 ${alone(l.deposit)}`
  return l.monthlyRent == null ? null : `월세 ${short(l.deposit ?? 0)}/${man(l.monthlyRent)}`
}
