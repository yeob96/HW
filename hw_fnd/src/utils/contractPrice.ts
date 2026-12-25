/**
 * 현거주지 계약 가격과 최근 실거래 견주기 — 단지 창의 등락률 자리, 내 집 목록, 현거주지 설정이 같은 셈을 쓴다.
 * 금액은 실거래 자료처럼 만원.
 */

/** 견주는 계약 — 자가는 매매, 전세는 전세, 월세는 월세(보증금으로 환산) */
export type Contract = 'trade' | 'jeonse' | 'monthly'

export const CONTRACT_LABEL: Record<Contract, string> = { trade: '매매', jeonse: '전세', monthly: '월세' }

/** 견주는 내 쪽 금액의 이름 — '구매가 대비', '내 전세 대비' */
export const MINE_LABEL: Record<Contract, string> = { trade: '구매가', jeonse: '내 전세', monthly: '내 월세' }

/** 월세를 보증금으로 바꿔 견줄 때 쓰는 해마다의 비율 (전월세 전환율) */
export const CONVERSION_PCT = 5

/** 최근 거래로 보는 기간 — 단지 창의 '최근 평균가'와 같다 */
const RECENT_MONTHS = 6
/** 같은 평형으로 보는 전용면적 차이(㎡) — 같은 84형 A·B·C 타입을 함께 본다 */
const AREA_TOLERANCE = 1.5
/** 빌라·오피스텔에서 같은 동의 '비슷한 크기'로 보는 전용면적 차이(%) — 평형이 제각각이라 단지보다 넓게 본다 */
export const TOWN_AREA_PCT = 10

export function contractOf(tenure: 'OWN' | 'JEONSE' | 'MONTHLY' | 'FREE'): Contract | null {
  if (tenure === 'OWN') return 'trade'
  if (tenure === 'JEONSE') return 'jeonse'
  return tenure === 'MONTHLY' ? 'monthly' : null
}

/** 보증금 + 월세를 보증금 하나로 (만원) */
export function converted(deposit: number, monthlyRent: number): number {
  return Math.round(deposit + (monthlyRent * 1200) / CONVERSION_PCT)
}

/** 내 계약 금액(만원). 원으로 적어 둔 값에서 — 적지 않았으면 null */
export function myPrice(home: { tenure: 'OWN' | 'JEONSE' | 'MONTHLY' | 'FREE'; acquiredPrice: number | null; deposit: number | null; monthlyRent: number | null }): number | null {
  const man = (won: number) => Math.round(won / 10_000)
  if (home.tenure === 'OWN') return home.acquiredPrice ? man(home.acquiredPrice) : null
  if (home.tenure === 'JEONSE') return home.deposit ? man(home.deposit) : null
  if (home.tenure === 'MONTHLY') return home.monthlyRent ? converted(man(home.deposit ?? 0), man(home.monthlyRent)) : null
  return null
}

export interface DealSource {
  trades: readonly { dealDate: string; area: number; price: number; cancelled?: boolean }[]
  rents: readonly { dealDate: string; area: number; deposit: number; monthlyRent: number }[]
}

/** 그 계약의 거래 — value 는 매매가·전세 보증금·월세 환산 보증금 */
export function dealsOf(source: DealSource, contract: Contract): { date: string; area: number; value: number; deposit: number; monthlyRent: number }[] {
  if (contract === 'trade') return source.trades.filter((t) => !t.cancelled).map((t) => ({ date: t.dealDate, area: t.area, value: t.price, deposit: 0, monthlyRent: 0 }))
  return source.rents
    .filter((r) => (contract === 'jeonse' ? r.monthlyRent === 0 : r.monthlyRent > 0))
    .map((r) => ({ date: r.dealDate, area: r.area, value: contract === 'jeonse' ? r.deposit : converted(r.deposit, r.monthlyRent), deposit: r.deposit, monthlyRent: r.monthlyRent }))
}

export function sameArea(a: number, b: number): boolean {
  return Math.abs(a - b) <= AREA_TOLERANCE
}

/**
 * 평형 고르기에 보일 전용면적 — 1㎡ 안쪽으로 붙은 것(84.9 와 85)은 한 묶음이다.
 * area 는 묶음에서 거래가 가장 많은 면적, members 는 묶인 면적 전부
 */
export function areaGroups(areas: number[], traded: number[]): { area: number; members: number[] }[] {
  // 거래 면적은 소수 둘째 자리까지 오기도 해 한 자리로 맞춰 센다
  const count = (area: number) => traded.filter((t) => Math.round(t * 10) / 10 === area).length
  const groups: number[][] = []
  for (const area of [...areas].sort((a, b) => a - b)) {
    const last = groups.at(-1)
    if (last && area - last[0] < 1) last.push(area)
    else groups.push([area])
  }
  return groups.map((members) => ({ area: members.reduce((best, area) => (count(area) > count(best) ? area : best)), members }))
}

/** n 개월 전 날짜 (yyyy-MM-dd) */
export function monthsBefore(n: number, today = new Date()): string {
  const d = new Date(today)
  d.setMonth(d.getMonth() - n)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export interface RecentPrice {
  /** 최근 6개월 평균(만원) — 거래가 없으면 null */
  avg: number | null
  count: number
  /** 월세 계약이면 최근 거래의 평균 보증금·월세(만원) */
  deposit: number | null
  monthlyRent: number | null
}

/** 내 평형의 최근 6개월 평균 */
export function recentPrice(source: DealSource, contract: Contract, areaM2: number, today = new Date()): RecentPrice {
  const since = monthsBefore(RECENT_MONTHS, today)
  const rows = dealsOf(source, contract).filter((d) => d.date >= since && sameArea(d.area, areaM2))
  const mean = (pick: (d: (typeof rows)[number]) => number) => (rows.length ? Math.round(rows.reduce((s, d) => s + pick(d), 0) / rows.length) : null)
  return {
    avg: mean((d) => d.value),
    count: rows.length,
    deposit: contract === 'monthly' ? mean((d) => d.deposit) : null,
    monthlyRent: contract === 'monthly' ? mean((d) => d.monthlyRent) : null,
  }
}

/** 빌라·오피스텔의 주변 거래 — sameBuilding 은 지번이 같다 */
export interface HouseSource {
  trades: readonly { dealDate: string; area: number; price: number; sameBuilding: boolean }[]
  rents: readonly { dealDate: string; area: number; deposit: number; monthlyRent: number; sameBuilding: boolean }[]
}

/** 어느 거래로 낸 값인지 — 아파트 단지의 같은 평형 / 같은 건물의 같은 평형 / 같은 동의 비슷한 크기 */
export type Scope = 'complex' | 'building' | 'town'

/**
 * 빌라·오피스텔의 최근 6개월 시세. 같은 건물에 같은 평형 거래가 있으면 그 평균,
 * 없으면 같은 동의 비슷한 크기(±10%) 거래의 중간값 — 동네 안에서도 값이 크게 벌어져 평균은 몇 건에 휘둘린다
 */
export function recentHousePrice(source: HouseSource, contract: Contract, areaM2: number, today = new Date()): RecentPrice & { scope: 'building' | 'town' } {
  const own = recentPrice({ trades: source.trades.filter((t) => t.sameBuilding), rents: source.rents.filter((r) => r.sameBuilding) }, contract, areaM2, today)
  if (own.count > 0) return { ...own, scope: 'building' }
  const since = monthsBefore(RECENT_MONTHS, today)
  const rows = dealsOf(source, contract).filter((d) => d.date >= since && Math.abs(d.area - areaM2) <= (areaM2 * TOWN_AREA_PCT) / 100)
  const median = (pick: (d: (typeof rows)[number]) => number) => {
    if (rows.length === 0) return null
    const sorted = rows.map(pick).sort((a, b) => a - b)
    const mid = Math.floor(sorted.length / 2)
    return Math.round(sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2)
  }
  return {
    scope: 'town',
    avg: median((d) => d.value),
    count: rows.length,
    deposit: contract === 'monthly' ? median((d) => d.deposit) : null,
    monthlyRent: contract === 'monthly' ? median((d) => d.monthlyRent) : null,
  }
}

/** 비교의 근거 — '같은 평형 평균', '같은 건물 평균', '역삼동 비슷한 크기 중간값' */
export function basisText(scope: Scope, town: string | null): string {
  if (scope === 'complex') return '같은 평형 평균'
  return scope === 'building' ? '같은 건물 평균' : `${town ?? '같은 동'} 비슷한 크기 중간값`
}

export interface HomeCompare {
  contract: Contract
  /** 내 계약 금액(만원, 월세는 환산) */
  mine: number
  recent: RecentPrice
  /** 최근 평균이 내 계약보다 몇 % — 최근 거래가 없으면 null */
  pct: number | null
  scope: Scope
  /** 빌라·오피스텔의 법정동 */
  town: string | null
}

/** 현거주지 한 곳의 비교 — 계약 금액이나 평형을 모르면 null */
export function compareHome(
  home: { tenure: 'OWN' | 'JEONSE' | 'MONTHLY' | 'FREE'; acquiredPrice: number | null; deposit: number | null; monthlyRent: number | null; areaM2: number | null },
  source: DealSource,
  today = new Date(),
): HomeCompare | null {
  const contract = contractOf(home.tenure)
  const mine = myPrice(home)
  if (!contract || mine == null || home.areaM2 == null) return null
  const recent = recentPrice(source, contract, home.areaM2, today)
  return { contract, mine, recent, pct: changePct(mine, recent.avg), scope: 'complex', town: null }
}

/** 빌라·오피스텔 현거주지의 비교 — 계약 금액이나 면적을 모르면 null */
export function compareHouse(
  home: Parameters<typeof compareHome>[0],
  source: HouseSource & { umdNm: string | null },
  today = new Date(),
): HomeCompare | null {
  const contract = contractOf(home.tenure)
  const mine = myPrice(home)
  if (!contract || mine == null || home.areaM2 == null) return null
  const { scope, ...recent } = recentHousePrice(source, contract, home.areaM2, today)
  return { contract, mine, recent, pct: changePct(mine, recent.avg), scope, town: source.umdNm }
}

/** 최근 시세가 내 계약보다 몇 % 높은지(+)·낮은지(−). 소수 한 자리 */
export function changePct(mine: number | null, recent: number | null): number | null {
  return mine && recent != null ? Math.round(((recent - mine) / mine) * 1000) / 10 : null
}
