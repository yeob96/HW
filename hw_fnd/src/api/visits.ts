import { apiGet, apiUrl } from './client'

/** 화면 하나를 본 것 — 열 때와 떠날 때 같은 id 로 보낸다. 누구인지(회원·IP)와 어느 단지·매물인지는 보내지 않는다 */
export interface VisitHit {
  id: string
  visitor: string
  page: string
  seconds: number
  entry: boolean
  returning: boolean
  device: 'PHONE' | 'TABLET' | 'PC'
  source: string | null
}

/** 화면을 떠나는 순간에도 끝까지 보낸다(keepalive). 실패해도 화면에는 영향 없다 */
export function sendVisit(hit: VisitHit) {
  void fetch(apiUrl('/api/visits'), { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(hit) }).catch(() => {})
}

export interface VisitDay {
  day: string
  views: number
  visitors: number
  staySeconds: number
}

export interface PageStat {
  page: string
  views: number
  visitors: number
  staySeconds: number
  /** 10초 안에 나간 횟수 */
  quick: number
  /** 그날 처음 연 화면이었던 횟수 */
  entries: number
}

export interface VisitTotal {
  visitors: number
  views: number
  staySeconds: number
  /** 화면 하나만 보고 나간 방문자 */
  onePage: number
  /** 전에도 온 적 있는 방문자 */
  returning: number
}

export interface VisitStats {
  from: string
  to: string
  firstDay: string | null
  total: VisitTotal
  before: VisitTotal | null
  days: VisitDay[]
  pages: PageStat[]
  sources: { name: string | null; visitors: number }[]
  devices: { name: string; visitors: number }[]
  dailyLimit: number
  full: boolean
}

export function fetchVisitStats(days: number, signal?: AbortSignal): Promise<VisitStats> {
  return apiGet(`/api/visits/stats?days=${days}`, { signal })
}
