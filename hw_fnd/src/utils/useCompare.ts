import { type CommuteMode, type FavoriteView, fetchCommuteMinutes, fetchOnbidItem, fetchPickedComplexes, fetchPresale, fetchRentalNotice } from '../api/client'
import { fetchListing } from '../api/platform'
import { formatManwon, formatWon } from './format'
import { rentText, salePriceText } from './noticePlaces'
import { areaText, priceText } from './platformText'
import { useLoad } from './useLoad'

/** 한 번에 견주는 수 — 그 뒤는 이름과 마감만 보인다 */
const MAX = 30

export interface Compared {
  group: string
  /** 만원 */
  price: number | null
  priceText: string | null
  area: number | null
  /** 이름 아래 덧붙일 말 (최근 한 달 -2.3%, 감정가의 70%) */
  note: string | null
  /** 등기 분석에 쓰는 물건관리번호 */
  target?: string | null
}

const NONE: Compared = { group: '', price: null, priceText: null, area: null, note: null }
const toMan = (won: number | null | undefined) => (won == null ? null : Math.round(won / 10_000))

async function one(f: FavoriteView, signal: AbortSignal): Promise<Compared> {
  const id = f.targetId
  switch (f.targetType) {
    case 'LISTING': {
      const { listing: l } = await fetchListing(id, signal)
      return { group: l.tradeType, price: toMan(l.tradeType === 'SALE' ? l.price : l.tradeType === 'JEONSE' ? l.deposit : l.monthlyRent), priceText: priceText(l), area: l.areaM2, note: areaText(l.areaM2) }
    }
    case 'AUCTION': {
      const i = await fetchOnbidItem(id, signal)
      return { group: 'AUCTION', price: toMan(i.lowstBidPrc), priceText: i.lowstBidPrc == null ? null : `최저 ${formatWon(i.lowstBidPrc)}`, area: null, note: i.lowstRatio == null ? null : `감정가의 ${i.lowstRatio}%`, target: i.cltrMngNo }
    }
    case 'RENTAL': {
      const n = await fetchRentalNotice(id, signal)
      return { group: 'RENTAL', price: n.deposit ?? null, priceText: rentText(n), area: null, note: n.type }
    }
    case 'PRESALE': {
      const [house, pblanc = null] = id.split(':')
      const p = await fetchPresale(house, pblanc, signal)
      return { group: 'PRESALE', price: p.range?.priceMin ?? null, priceText: salePriceText(p.range), area: null, note: p.houseType }
    }
    default:
      return NONE
  }
}

/** 담아 둔 것들의 가격·크기 — 못 받은 것(끝난 공고)은 빈 채로 */
export function useCompared(views: readonly FavoriteView[]) {
  const list = views.slice(0, MAX)
  return useLoad(list.length ? list.map((f) => `${f.targetType}:${f.targetId}`).join(',') : null, async (signal) => {
    const ids = list.filter((f) => f.targetType === 'COMPLEX').map((f) => f.targetId)
    const [complexes, rest] = await Promise.all([
      ids.length ? fetchPickedComplexes(ids, signal).catch(() => []) : [],
      Promise.all(list.filter((f) => f.targetType !== 'COMPLEX').map(async (f) => [`${f.targetType}:${f.targetId}`, await one(f, signal).catch(() => NONE)] as const)),
    ])
    const known = new Map<string, Compared>(rest)
    for (const c of complexes) {
      const g = c.stats.growth1mPct
      known.set(`COMPLEX:${c.id}`, { group: 'SALE', price: c.stats.price, priceText: `시세 ${formatManwon(c.stats.price)}`, area: null, note: g ? `최근 한 달 ${g > 0 ? '+' : ''}${g}%` : null })
    }
    return known
  })
}

/** 다니는 곳까지 걸리는 시간 — 다니는 곳을 정한 회원만 (서버가 한 달 동안 기억한다) */
export function useCompareMinutes(views: readonly FavoriteView[], place: string | null, mode: CommuteMode) {
  const list = views.slice(0, MAX)
  return useLoad(place && list.length ? `${place}|${mode}|${list.map((f) => f.targetId).join(',')}` : null, async () => {
    const { items } = await fetchCommuteMinutes(
      list.map((f) => ({ type: f.targetType, id: f.targetId, lat: f.lat, lng: f.lng })),
      mode,
    )
    return new Map(list.map((f, i) => [`${f.targetType}:${f.targetId}`, items[i]?.minutes ?? null]))
  })
}
