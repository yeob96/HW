import type { IsoRegions } from './isoMap'

/**
 * 좌표들을 시군구(5자리)·시도(2자리) 코드마다 센다 — 지도에 마우스를 올린 구역의 건수.
 * 시 코드는 시도 코드로 시작한다. 경계를 받기 전(iso 없음)이면 빈 맵
 */
export function countByRegion(iso: IsoRegions | null, coords: Iterable<readonly [number, number]>): Map<string, number> {
  const c = new Map<string, number>()
  if (!iso) return c
  for (const [lng, lat] of coords) {
    const code = iso.regionAt(lng, lat)
    if (!code) continue
    c.set(code, (c.get(code) ?? 0) + 1)
    c.set(code.slice(0, 2), (c.get(code.slice(0, 2)) ?? 0) + 1)
  }
  return c
}
