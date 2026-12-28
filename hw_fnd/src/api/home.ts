import type { ComplexSummary, FavoriteType } from './client'
import { apiGet, apiSend } from './client'
import type { ListingCard, PropertyType, Tenure, TradeType } from './platform'

// 집 구하기 — 인터뷰 답, 답에 맞는 집 추천, 넘긴 것

export type Priority = 'COMMUTE' | 'PRICE' | 'NEW' | 'SIZE' | 'GROWTH' | 'LIQUIDITY'

/** 인터뷰의 답. 금액은 원. 건너뛴 것은 null(목록은 빈 목록) — 상관없음으로 본다 */
export interface Wish {
  /** 지금 사는 집 */
  now: { address: string | null; lat: number | null; lng: number | null; tenure: Tenure | null; type: PropertyType | null }
  /** 구하고 싶은 시군구 (1~5곳) */
  lawdCds: string[]
  types: PropertyType[]
  trades: TradeType[]
  cash: number | null
  loan: number | null
  /** 월세 상한 */
  monthlyMax: number | null
  areaMin: number | null
  areaMax: number | null
  roomsMin: number | null
  buildYearMin: number | null
  commuteMode: 'CAR' | 'TRANSIT'
  /** 다니는 곳까지 걸리는 시간 상한 (분) */
  commuteMax: number | null
  /** yyyy-MM-dd */
  moveInBy: string | null
  /** 중요한 것부터 */
  priorities: Priority[]
}

/** 추천 한 곳 — listing 이 없으면 아직 매물이 없는 단지다. 금액은 원 */
export interface HomePick {
  listing: ListingCard | null
  complex: ComplexSummary | null
  trade: TradeType
  /** 매매가 또는 보증금. 단지는 최근 실거래 중앙값 */
  price: number
  monthlyRent: number | null
  area: number | null
  rooms: number | null
  buildYear: number | null
  /** 들어가는 데 드는 돈 — 매매는 취득세·중개보수 어림까지 */
  needed: number
  /** 다니는 곳까지 (분) */
  commuteMinutes: number | null
  score: number
}

export interface HomeFeed {
  picks: HomePick[]
  /** 어디에서 얼마나 걸러졌는지 — 추천이 없을 때 까닭을 알린다 */
  funnel: { listings: number; complexes: number; matched: number; tooFar: number }
  notes: string[]
}

/** 아직 답하지 않았으면 null */
export const fetchHomeWish = () => apiSend<Wish>('/api/home-wish', 'GET')
export const saveHomeWish = (wish: Wish) => apiSend<Wish>('/api/home-wish', 'PUT', wish) as Promise<Wish>
export const deleteHomeWish = () => apiSend<null>('/api/home-wish', 'DELETE')

/** 답에 맞는 집 — exclude 는 이미 고르거나 넘긴 것("LISTING:id"). 로그인하지 않아도 된다 */
export const fetchHomeFeed = (wish: Wish, workplace: { lat: number; lng: number } | null, exclude: string[]) =>
  apiSend<HomeFeed>('/api/home-feed', 'POST', { wish, workplace, exclude }) as Promise<HomeFeed>

/** 넘긴 것. hidden 이면 '추천에서 안 보기' — 넘긴 것을 다시 봐도 돌아오지 않는다 */
export interface Pass {
  targetType: FavoriteType
  targetId: string
  hidden?: boolean | null
  /** 안 보기로 한 때의 이름 */
  title?: string | null
}

const passUrl = (type: FavoriteType, id: string) => `/api/passes/${type}/${encodeURIComponent(id)}`
export const fetchPasses = () => apiGet<Pass[]>('/api/passes')
export const addPass = (type: FavoriteType, id: string) => apiSend<unknown>(passUrl(type, id), 'PUT')
/** 추천에서 안 보기 — 앞서 넘긴 것이어도 된다 */
export const hidePass = (type: FavoriteType, id: string, title: string) => apiSend<unknown>(passUrl(type, id), 'PUT', { hidden: true, title })
export const removePass = (type: FavoriteType, id: string) => apiSend<unknown>(passUrl(type, id), 'DELETE')
export const clearPasses = (types: FavoriteType[]) => apiSend<unknown>(`/api/passes?types=${types.join(',')}`, 'DELETE')
export const importPasses = (passes: Pass[]) => apiSend<unknown>('/api/passes/import', 'POST', passes)
