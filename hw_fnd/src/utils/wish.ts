import type { HomeFeed, HomePick, Priority, Wish } from '../api/home'
import type { PropertyType, TradeType } from '../api/platform'
import { formatWon } from './format.ts'
import { PROPERTY_LABEL, TRADE_LABEL, areaText } from './platformText.ts'

/** 집 구하기 인터뷰의 답 — 글로 옮기기, 조건 넓히기, 추천한 까닭 */

export const MAX_REGIONS = 5
const EOK = 100_000_000

export const EMPTY_WISH: Wish = {
  now: { address: null, lat: null, lng: null, tenure: null, type: null },
  lawdCds: [],
  types: [],
  trades: [],
  cash: null,
  loan: null,
  monthlyMax: null,
  areaMin: null,
  areaMax: null,
  roomsMin: null,
  buildYearMin: null,
  commuteMode: 'TRANSIT',
  commuteMax: null,
  moveInBy: null,
  priorities: [],
}

export const PRIORITY_LABEL: Record<Priority, string> = {
  COMMUTE: '다니는 곳과 가까운 집',
  PRICE: '돈이 덜 드는 집',
  NEW: '새로 지은 집',
  SIZE: '넓은 집',
  GROWTH: '값이 오르는 집',
  LIQUIDITY: '사고팔기 쉬운 집',
}

/** 낼 수 있는 돈 — 가진 돈을 안 적었으면 null */
export const budgetOf = (w: Pick<Wish, 'cash' | 'loan'>): number | null => (w.cash == null ? null : w.cash + (w.loan ?? 0))

/** 12억 · 3.5억 · 8,000만 — 좁은 칸에 쓰는 짧은 금액 */
export function shortWon(won: number): string {
  if (won < EOK) return `${Math.round(won / 10_000).toLocaleString()}만`
  const eok = won / EOK
  return `${Number(eok.toFixed(eok < 10 ? 2 : 1)).toLocaleString()}억`
}

const list = <K extends string>(picked: readonly K[], labels: Record<K, string>, all: string) => (picked.length === 0 || picked.length === Object.keys(labels).length ? all : picked.map((k) => labels[k]).join('·'))

export const regionText = (codes: readonly string[], nameOf: (code: string) => string): string => {
  if (codes.length === 0) return '지역 상관없음'
  const first = nameOf(codes[0]).split(' ').slice(1).join(' ') || nameOf(codes[0])
  return codes.length === 1 ? first : `${first} 외 ${codes.length - 1}곳`
}
export const typesText = (types: readonly PropertyType[]) => list(types, PROPERTY_LABEL, '모든 형태')
export const tradesText = (trades: readonly TradeType[]) => list(trades, TRADE_LABEL, '매매·전세·월세')

export function moneyText(w: Wish): string {
  const budget = budgetOf(w)
  const rent = w.monthlyMax != null && (w.trades.length === 0 || w.trades.includes('MONTHLY')) ? `월세 ${shortWon(w.monthlyMax)}까지` : null
  return [budget != null && `${shortWon(budget)}까지`, rent].filter(Boolean).join(' · ') || '예산 상관없음'
}

export function commuteText(w: Wish, workplace: string | null): string {
  if (!workplace) return '다니는 곳 안 정함'
  const by = w.commuteMode === 'CAR' ? '자차' : '대중교통'
  return w.commuteMax == null ? `${workplace} · 시간 상관없음` : `${workplace}까지 ${by} ${w.commuteMax}분`
}

export function sizeText(w: Wish): string {
  const area = w.areaMin == null && w.areaMax == null ? null : w.areaMin == null ? `${w.areaMax}㎡까지` : w.areaMax == null ? `${w.areaMin}㎡부터` : `${w.areaMin}~${w.areaMax}㎡`
  return [area, w.roomsMin != null && `방 ${w.roomsMin}개부터`, w.buildYearMin != null && `${w.buildYearMin}년부터 지은 집`].filter(Boolean).join(' · ') || '크기·연식 상관없음'
}

/** 조건 한 줄 — 넘겨 보는 화면 위에 */
export const wishLine = (w: Wish, nameOf: (code: string) => string) => [regionText(w.lawdCds, nameOf), tradesText(w.trades), moneyText(w)].join(' · ')

/** 조건을 한 가지 넓히기 */
export interface Widen {
  label: string
  patch: Partial<Wish>
}

/** 추천이 없거나 다 봤을 때 — 걸러진 까닭이 큰 것부터 넓히기를 권한다 */
export function widenings(w: Wish, funnel: HomeFeed['funnel'] | null, /** 그 탭이 쓰는 조건만 — 없으면 전부 */ keys?: readonly (keyof Wish)[]): Widen[] {
  const out: Widen[] = []
  const commute = w.commuteMax
  if (commute != null) {
    const more = [45, 60, 90, 120].find((m) => m >= commute + 15)
    const item = more ? { label: `이동 시간 ${more}분까지`, patch: { commuteMax: more } } : { label: '이동 시간 안 보기', patch: { commuteMax: null } }
    // 멀어서 빠진 곳이 있으면 맨 앞에
    if (funnel && funnel.tooFar > 0) out.unshift(item)
    else out.push(item)
  }
  const budget = budgetOf(w)
  if (budget != null) {
    const more = Math.max(Math.round((budget * 0.1) / 10_000_000) * 10_000_000, 10_000_000)
    out.push({ label: `예산 ${shortWon(more)} 올리기`, patch: { loan: (w.loan ?? 0) + more } })
  }
  if (w.monthlyMax != null && (keys || w.trades.length === 0 || w.trades.includes('MONTHLY'))) out.push({ label: '월세 한도 안 보기', patch: { monthlyMax: null } })
  if (w.areaMin != null || w.areaMax != null || w.roomsMin != null) out.push({ label: '크기 상관없이', patch: { areaMin: null, areaMax: null, roomsMin: null } })
  if (w.buildYearMin != null) out.push({ label: '오래된 집도', patch: { buildYearMin: null } })
  if (w.trades.length > 0 && w.trades.length < 3) out.push({ label: '매매·전세·월세 모두', patch: { trades: [] } })
  if (w.types.length > 0) out.push({ label: '모든 형태', patch: { types: [] } })
  return out.filter((o) => !keys || Object.keys(o.patch).some((k) => keys.includes(k as keyof Wish))).slice(0, 4)
}

/** 매매 12억원 · 보증금 3억원 / 월세 80만원 */
export function pickPrice(p: Pick<HomePick, 'trade' | 'price' | 'monthlyRent'>): string {
  if (p.trade === 'MONTHLY') return `월세 ${formatWon(p.price)} / ${formatWon(p.monthlyRent ?? 0)}`
  return `${TRADE_LABEL[p.trade]} ${formatWon(p.price)}`
}

export interface Reason {
  key: string
  text: string
  /** 조건에 맞는 것은 초록 */
  good?: boolean
  /** 조심할 것은 빨강 */
  bad?: boolean
}

/** 왜 골랐는지 — 돈, 출퇴근, 크기, 연식 차례 */
export function pickReasons(w: Wish, p: HomePick): Reason[] {
  const budget = budgetOf(w)
  const out: Reason[] = []
  if (budget != null) {
    const left = budget - p.needed
    out.push({ key: 'money', good: true, text: left >= 10_000_000 ? `예산 안 · ${shortWon(left)} 남아요` : '예산에 꼭 맞아요' })
  }
  if (p.commuteMinutes != null) {
    out.push({ key: 'commute', good: w.commuteMax != null, text: `다니는 곳까지 ${w.commuteMode === 'CAR' ? '자차' : '대중교통'} ${minutesText(p.commuteMinutes)}` })
  }
  const area = areaText(p.area == null ? null : Math.round(p.area))
  if (area) out.push({ key: 'area', good: w.areaMin != null || w.areaMax != null, text: `전용 ${area}` })
  if (p.buildYear != null) out.push({ key: 'year', good: w.buildYearMin != null, text: `${p.buildYear}년에 지었어요` })
  if (p.rooms != null && w.roomsMin != null) out.push({ key: 'rooms', good: true, text: `방 ${p.rooms}개` })
  return out
}

export const minutesText = (m: number) => (m < 60 ? `${m}분` : m % 60 === 0 ? `${m / 60}시간` : `${Math.floor(m / 60)}시간 ${m % 60}분`)
