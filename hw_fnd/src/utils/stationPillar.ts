/**
 * 단지 둘레 지하철역마다 세우는 안내 기둥을 어디에 둘지 (그리기는 components/stationPillars.ts).
 * 역마다 하나만, 고른 단지에서 가장 가까운 출구에 세운다 — 역 한가운데는 대개 차가 다니는 길 위라서. 출구를 모르는 역은 한가운데에
 */

export interface StationPlace {
  name: string
  lng: number
  lat: number
  lines: { name: string; color: string }[]
}

export interface Place {
  lng: number
  lat: number
}

/** 한꺼번에 세우는 기둥 — 역이 몰린 도심에서도 너무 많지 않게 가까운 역부터 */
export const MAX_PILLARS = 8
/** 단지에서 이 안에 있는 역만 (m) — 이보다 멀면 화면 밖이거나 아주 흐린 자리다 */
const WITHIN_M = 1200
/** 출구가 이보다 먼 역의 것이면 짝을 잘못 지은 것으로 본다 (m) — 환승역의 긴 통로까지 */
const EXIT_OF_M = 400
const M_PER_LAT = 110_990

/** "미사" → "미사역" */
export const stationName = (name: string) => (name.endsWith('역') ? name : `${name}역`)

/**
 * 지나는 노선을 이름표에 넣을 만큼 짧게 — 번호 노선은 묶어서 "3·8호선", "부산 1·2호선", 그 밖은 이름 그대로 "수인분당선".
 * 셋이 넘으면 앞의 둘과 "외 n"
 */
export function lineSummary(lines: { name: string }[]): string {
  const numbered = new Map<string, Set<number>>()
  const named = new Set<string>()
  for (const { name } of lines) {
    const m = /^(.*?)\s*(\d+)호선/.exec(name)
    if (m) numbered.set(m[1], (numbered.get(m[1]) ?? new Set()).add(Number(m[2])))
    else named.add(name.replace(/[:(].*$/, '').replace(/·/g, '').trim())
  }
  const parts = [...numbered].map(([city, n]) => `${city} ${[...n].sort((a, b) => a - b).join('·')}호선`.trim())
  parts.push(...named)
  return parts.length > 2 ? `${parts.slice(0, 2).join(' · ')} 외 ${parts.length - 2}` : parts.join(' · ')
}

const distance = (a: Place, b: Place) =>
  Math.hypot((a.lng - b.lng) * Math.cos((b.lat * Math.PI) / 180), a.lat - b.lat) * M_PER_LAT

/** 기둥을 세울 역 — 가까운 역부터. lng·lat 은 기둥 자리 */
export function pickPillars(stations: StationPlace[], exits: Place[], at: Place): StationPlace[] {
  // 출구는 가장 가까운 역의 것 — 바로 밖의 역 출구를 안쪽 역 것으로 헷갈리지 않게 조금 넓게 모아 견준다
  const near = stations.filter((s) => distance(s, at) <= WITHIN_M + EXIT_OF_M * 2)
  const best = new Map<StationPlace, Place & { away: number }>()
  for (const e of exits) {
    const away = distance(e, at)
    if (away > WITHIN_M) continue
    let owner: StationPlace | null = null
    let gap = EXIT_OF_M
    for (const s of near) {
      const d = distance(s, e)
      if (d <= gap) [owner, gap] = [s, d]
    }
    if (owner && away < (best.get(owner)?.away ?? Infinity)) best.set(owner, { lng: e.lng, lat: e.lat, away })
  }
  return near
    .map((s) => ({ s, spot: best.get(s) ?? { lng: s.lng, lat: s.lat, away: distance(s, at) } }))
    .filter(({ spot }) => spot.away <= WITHIN_M)
    .sort((a, b) => a.spot.away - b.spot.away)
    .slice(0, MAX_PILLARS)
    .map(({ s, spot }) => ({ name: s.name, lines: s.lines, lng: spot.lng, lat: spot.lat }))
}
