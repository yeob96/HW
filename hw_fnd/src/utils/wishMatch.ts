import type { OnbidPlace } from '../api/client'
import type { Wish } from '../api/home'
import type { PropertyType } from '../api/platform'
import { formatWon } from './format.ts'
import { type PresalePlace, type RentalPlace, compareDeadline, isNationwide, noticeIdOf, rentText, salePriceText } from './noticePlaces.ts'
import { dDay, daysLeft } from './onbidFormat.ts'
import { presaleStage, presaleStageText } from './presaleFilters.ts'
import { compareRentalDeadline, isClosedRental, rentalStage } from './rentalFilters.ts'
import { type Reason, budgetOf, shortWon } from './wish.ts'

/**
 * 인터뷰 답으로 청약·임대·공경매 고르기 — 공고와 물건은 화면이 전부 받아 두므로 여기서 거르고 차례를 정한다.
 * 모르는 값(분양가가 안 나온 공고 등)은 거르지 않고 '확인 필요'로 보인다
 */

/** 찾는 지역 "시도>시군구" 에 얼마나 맞는지 — 2 그 시군구, 1 같은 시도(또는 전국), 0 다른 곳 */
export function regionRank(paths: readonly string[], sido: string | null, sgg: string | null, nationwide = false): 0 | 1 | 2 {
  let rank: 0 | 1 | 2 = nationwide ? 1 : 0
  for (const path of paths) {
    const [sd, want] = path.split('>')
    if (sd !== sido) continue
    // 구가 나뉜 시는 한쪽이 시까지만 적혀 있기도 하다 — "성남시" 와 "성남시 분당구"
    if (sgg && want && (sgg === want || sgg.startsWith(`${want} `) || want.startsWith(`${sgg} `))) return 2
    rank = 1
  }
  return rank
}

export interface Match<T> {
  item: T
  /** 관심·넘기기에 쓰는 id */
  id: string
  /** 찾는 시군구인지 */
  near: boolean
  reasons: Reason[]
}

const regionReason = (near: boolean, sido: string | null, sgg: string | null, where: string | null): Reason => ({
  key: 'region',
  good: near,
  text: near ? `찾는 지역 · ${sgg?.split(' ').at(-1) ?? ''}` : (where ?? ([sido, sgg].filter(Boolean).join(' ') || '지역 미정')),
})

/** 분양 — 산다. 집의 형태는 아파트와 오피스텔·도시형만 있다 */
export function matchPresales(places: readonly PresalePlace[], wish: Wish, paths: readonly string[], today: string): Match<PresalePlace>[] {
  const budget = budgetOf(wish)
  const kinds = wish.types.filter((t) => t === 'APT' || t === 'OFFI')
  const best = new Map<string, Match<PresalePlace>>()
  for (const place of places) {
    const p = place.presale
    if (presaleStage(p, today) === 'closed') continue
    const rank = regionRank(paths, place.sido, place.sgg, isNationwide(place.where))
    if (!rank) continue
    if (kinds.length && !kinds.includes(p.category === 'URBTY' ? 'OFFI' : 'APT')) continue
    const r = p.range
    const lowest = r?.priceMin == null ? null : r.priceMin * 10_000
    if (budget != null && lowest != null && lowest > budget) continue
    if (wish.areaMax != null && r?.areaMin != null && r.areaMin > wish.areaMax) continue
    if (wish.areaMin != null && r?.areaMax != null && r.areaMax < wish.areaMin) continue
    const id = noticeIdOf(place.id)
    // LH 공고는 단지마다 한 자리 — 찾는 시군구의 것을 앞세워 공고마다 한 장
    if (best.has(id) && (best.get(id)!.near || rank < 2)) continue
    const stage = presaleStageText(p, today)
    const reasons: Reason[] = [
      regionReason(rank === 2, place.sido, place.sgg, place.where),
      { key: 'stage', good: stage.stage === 'open', text: stage.text },
      budget == null ? null : lowest == null ? { key: 'money', text: '분양가는 공고문에서 확인' } : { key: 'money', good: true, text: r?.priceMax != null && r.priceMax * 10_000 > budget ? '예산에 맞는 평형이 있어요' : '모든 평형이 예산 안' },
      p.moveInMonth ? { key: 'movein', text: `${moveInText(p.moveInMonth)} 입주` } : null,
    ].filter((x) => x != null)
    best.set(id, { item: place, id, near: rank === 2, reasons })
  }
  return [...best.values()].sort(
    (a, b) =>
      Number(b.near) - Number(a.near) ||
      compareDeadline({ start: a.item.presale.receiptStart, end: a.item.presale.receiptEnd }, { start: b.item.presale.receiptStart, end: b.item.presale.receiptEnd }, today),
  )
}

/** "202812" · "2028-12" → 2028년 12월 */
const moveInText = (s: string) => {
  const d = s.replace(/\D/g, '')
  return d.length >= 6 ? `${d.slice(0, 4)}년 ${Number(d.slice(4, 6))}월` : s
}

/** 임대 — 공고마다 한 장. 여러 단지면 찾는 시군구의 것, 그다음 보증금이 적은 것으로 */
export function matchRentals(places: readonly RentalPlace[], wish: Wish, paths: readonly string[], today: string): Match<RentalPlace>[] {
  const budget = budgetOf(wish)
  const best = new Map<string, Match<RentalPlace> & { deposit: number }>()
  for (const place of places) {
    const n = place.notice
    if (isClosedRental(n, today)) continue
    const rank = regionRank(paths, place.sido, place.sgg, isNationwide(n.region))
    if (!rank) continue
    const cost = place.complex && rentText(place.complex) ? place.complex : n
    if (budget != null && cost.deposit != null && cost.deposit > budget) continue
    if (wish.monthlyMax != null && cost.monthlyRent != null && cost.monthlyRent > wish.monthlyMax) continue
    const known = best.get(n.id)
    const deposit = cost.deposit ?? Infinity
    if (known && (Number(known.near) > Number(rank === 2) || (known.near === (rank === 2) && known.deposit <= deposit))) continue
    const stage = rentalStage(n, today)
    const reasons: Reason[] = [
      regionReason(rank === 2, place.sido, place.sgg, place.where),
      { key: 'stage', good: stage.stage === 'open', text: stage.text },
      budget != null && cost.deposit != null ? { key: 'money', good: true, text: '보증금이 예산 안' } : null,
      wish.monthlyMax != null && cost.monthlyRent != null ? { key: 'rent', good: true, text: `월 ${shortWon(cost.monthlyRent)}` } : null,
      n.type ? { key: 'type', text: n.type } : null,
    ].filter((x) => x != null)
    best.set(n.id, { item: place, id: n.id, near: rank === 2, reasons, deposit })
  }
  return [...best.values()].sort((a, b) => Number(b.near) - Number(a.near) || compareRentalDeadline(a.item.notice, b.item.notice, today))
}

/** 공매 물건의 용도 → 집의 형태 */
export function auctionType(p: Pick<OnbidPlace, 'usage' | 'kind'>): PropertyType {
  const u = p.usage ?? ''
  if (u === '아파트') return 'APT'
  if (u === '오피스텔') return 'OFFI'
  if (/^(다세대주택|연립주택|빌라|도시형생활주택)$/.test(u)) return 'VILLA'
  if (/^(단독주택|다가구주택|상가주택)$/.test(u)) return 'HOUSE'
  if (p.kind === '토지') return 'LAND'
  if (p.kind === '상가용및업무용건물') return 'STORE'
  return 'ETC'
}
const HOMES: PropertyType[] = ['APT', 'OFFI', 'VILLA', 'HOUSE']

/** 공매 — 형태를 안 골랐으면 집만, 빌리는 물건은 매매를 안 찾을 때만 */
export function matchAuctions(places: readonly OnbidPlace[], wish: Wish, paths: readonly string[]): Match<OnbidPlace>[] {
  const budget = budgetOf(wish)
  const types = wish.types.length ? wish.types : HOMES
  const renting = wish.trades.length > 0 && !wish.trades.includes('SALE')
  const out: Match<OnbidPlace>[] = []
  for (const p of places) {
    if (p.rent !== renting || !types.includes(auctionType(p))) continue
    const rank = regionRank(paths, p.sdNm, p.sggNm)
    if (!rank) continue
    if (budget != null && p.price != null && p.price > budget) continue
    const days = daysLeft(p.endAt)
    out.push({
      item: p,
      id: String(p.id),
      near: rank === 2,
      reasons: [
        p.warning ? { key: 'risk', bad: true, text: '떠안을 보증금·빚이 있을 수 있어요' } : null,
        regionReason(rank === 2, p.sdNm, p.sggNm, null),
        p.ratio == null ? null : { key: 'ratio', good: p.ratio < 80, text: `감정가의 ${p.ratio}%` },
        budget != null && p.price != null ? { key: 'money', good: true, text: `예산 안 · ${shortWon(budget - p.price)} 남아요` } : null,
        days == null ? null : { key: 'stage', text: `입찰 마감 ${dDay(p.endAt)}` },
        p.failed ? { key: 'failed', text: `유찰 ${p.failed}회` } : null,
      ].filter((x) => x != null),
    })
  }
  // 찾는 시군구 → 위험 표시가 없는 것 → 감정가보다 싼 것
  return out.sort((a, b) => Number(b.near) - Number(a.near) || Number(a.item.warning) - Number(b.item.warning) || (a.item.ratio ?? 999) - (b.item.ratio ?? 999))
}

// ── 뒤에 비치는 카드에 쓰는 짧은 가격 ──
export const presalePrice = (p: PresalePlace) => salePriceText(p.presale.range) ?? '분양가는 공고문에서'
export const rentalPrice = (p: RentalPlace) => (p.complex && rentText(p.complex)) || rentText(p.notice) || '임대료는 공고문에서'
export const auctionPrice = (p: OnbidPlace) => (p.price == null ? '최저가 비공개' : `최저 ${formatWon(p.price)}`)
