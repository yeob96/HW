import type { CommuteMode, Route, RouteLeg, RouteLegType } from '../api/client'

/** 출퇴근 길찾기 결과를 글과 색으로 — 화면은 CommuteBox */

/** 구간 기본색 — 서버가 노선 색(leg.color)을 주면 그쪽이 먼저다 */
export const ROUTE_LEG_COLORS: Record<RouteLegType, string> = {
  CAR: '#dc2626',
  SUBWAY: '#7c3aed',
  BUS: '#16a34a',
  TRAIN: '#b45309',
  WALK: '#94a3b8',
}

/** 구간 색 — 지하철은 노선 색(2호선 초록 …), 버스는 버스 종류 색(간선 파랑·지선 초록·광역 빨강), 모르면 종류별 기본색 */
export const legColor = (leg: Pick<RouteLeg, 'type' | 'color'>) => leg.color || ROUTE_LEG_COLORS[leg.type]

/** "1시간 5분", "25분" */
export function formatMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes}분`
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return m === 0 ? `${h}시간` : `${h}시간 ${m}분`
}

/** "12.3km", "850m" */
export const formatDistance = (meters: number) => (meters >= 1000 ? `${(meters / 1000).toFixed(1)}km` : `${meters}m`)

/** 다니는 곳까지 두 자차 길 — 앞의 것이 뒤의 것보다 '15분 빠르고 5.2km 가까워요' */
export function compareRoutes(a: Pick<Route, 'minutes' | 'distanceM'>, b: Pick<Route, 'minutes' | 'distanceM'>): string {
  const minutes = a.minutes - b.minutes
  const meters = Math.round((a.distanceM - b.distanceM) / 100) * 100
  const time = minutes && `${formatMinutes(Math.abs(minutes))} ${minutes < 0 ? '빠르' : '느리'}`
  const far = meters && `${formatDistance(Math.abs(meters))} ${meters < 0 ? '가까워요' : '멀어요'}`
  if (time && far) return `${time}고 ${far}`
  if (time) return `${formatMinutes(Math.abs(minutes))} ${minutes < 0 ? '빨라요' : '느려요'}`
  return far || '현거주지와 비슷해요'
}

/** 노선 이름표 — '서울8호선'·'수도권 2호선' 은 '8호선'. 이름을 모르면 '버스'·'지하철'·'열차' */
export function lineName(leg: Pick<RouteLeg, 'type' | 'name'>): string {
  const name = leg.name?.trim()
  if (!name) return leg.type === 'BUS' ? '버스' : leg.type === 'SUBWAY' ? '지하철' : leg.type === 'TRAIN' ? '열차' : '걷기'
  return name.replace(/^(?:서울|수도권)\s*(?=\d+호선)/, '')
}

/** 대중교통 길의 한 단계 — 걷기 · 갈아타기 · 타기 */
export type CommuteStep =
  | { kind: 'walk'; minutes: number; distanceM: number; /** 이 걷기 다음에 타는 곳. 없으면 다니는 곳까지 걷는 것 */ to: string | null }
  | { kind: 'transfer'; minutes: number; /** 갈아타는 곳 */ at: string | null; /** 다음에 탈 것 */ next: string }
  | { kind: 'ride'; type: RouteLegType; line: string; color: string; from: string | null; to: string | null; stops: string | null; minutes: number }

/**
 * 대중교통 구간 → 따라가기 쉬운 단계. 탈것 사이의 걷기는 '갈아타기' 하나로 묶고,
 * 걷지 않고 바로 갈아타는 곳(서버가 0분짜리 걷기를 뺀 곳)에도 '갈아타기' 를 넣는다
 */
export function commuteSteps(route: Pick<Route, 'legs'>): CommuteStep[] {
  const steps: CommuteStep[] = []
  let last: RouteLeg | null = null
  let walk = { minutes: 0, distanceM: 0 }
  for (const leg of route.legs) {
    if (leg.type === 'WALK') {
      walk = { minutes: walk.minutes + leg.minutes, distanceM: walk.distanceM + leg.distanceM }
      continue
    }
    if (last) steps.push({ kind: 'transfer', minutes: walk.minutes, at: last.to, next: lineName(leg) })
    else if (walk.minutes > 0) steps.push({ kind: 'walk', ...walk, to: leg.from })
    walk = { minutes: 0, distanceM: 0 }
    steps.push({
      kind: 'ride',
      type: leg.type,
      line: lineName(leg),
      color: legColor(leg),
      from: leg.from,
      to: leg.to,
      stops: leg.stops ? `${leg.stops}${leg.type === 'BUS' ? '정거장' : '개 역'}` : null,
      minutes: leg.minutes,
    })
    last = leg
  }
  if (walk.minutes > 0) steps.push({ kind: 'walk', ...walk, to: null })
  return steps
}

/** 걸린 시간 옆의 짧은 설명 — '18.5km · 통행료 2,000원' / '환승 2회 · 걷기 23분' */
export function commuteFacts(route: Pick<Route, 'mode' | 'distanceM' | 'fare' | 'transfers' | 'legs'>): string {
  if (route.mode === 'CAR') return [formatDistance(route.distanceM), route.fare ? `통행료 ${route.fare.toLocaleString()}원` : null].filter(Boolean).join(' · ')
  const walk = route.legs.reduce((sum, l) => sum + (l.type === 'WALK' ? l.minutes : 0), 0)
  // 걸어서만 가는 길
  if (route.legs.every((l) => l.type === 'WALK')) return `걸어서 ${formatDistance(route.distanceM)}`
  return [route.transfers == null ? null : route.transfers === 0 ? '환승 없음' : `환승 ${route.transfers}회`, walk > 0 ? `걷기 ${walk}분` : null].filter(Boolean).join(' · ')
}

export interface Spot {
  name: string
  lat: number
  lng: number
}

/** 주소 칸에 넣을 이름 — 쉼표와 빗금은 네이버·카카오 주소의 칸막이라 뺀다 */
const slot = (name: string) => encodeURIComponent(name.replace(/[,/]+/g, ' ').trim() || '출발')

/** 위도·경도 → 네이버지도 주소가 쓰는 좌표 (웹 메르카토르, m) */
function mercator({ lat, lng }: Spot): string {
  const r = 6378137
  const x = (r * lng * Math.PI) / 180
  const y = r * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))
  return `${x.toFixed(1)},${y.toFixed(1)}`
}

/** 같은 길을 네이버지도·카카오맵의 길찾기로 */
export function directionLinks(from: Spot, to: Spot, mode: CommuteMode): { naver: string; kakao: string } {
  const kakaoSpot = (s: Spot) => `${slot(s.name)},${s.lat},${s.lng}`
  const naverSpot = (s: Spot) => `${mercator(s)},${slot(s.name)},,`
  return {
    naver: `https://map.naver.com/p/directions/${naverSpot(from)}/${naverSpot(to)}/-/${mode === 'CAR' ? 'car' : 'transit'}`,
    kakao: `https://map.kakao.com/link/by/${mode === 'CAR' ? 'car' : 'traffic'}/${kakaoSpot(from)}/${kakaoSpot(to)}`,
  }
}
