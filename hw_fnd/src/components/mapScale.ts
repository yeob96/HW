import type { Map as MapLibreMap } from 'maplibre-gl'

/** 축척 막대가 차지할 수 있는 가장 긴 길이 (px) */
export const SCALE_MAX_PX = 120
/** 축척이 이 거리(m) 이상이면 "넓게 본 지도" (0 · 25km · 50km 부터) — 시 대신 시도 단위로 고르고, 마우스를 올리면 마커를 숨긴다 */
export const WIDE_SCALE_METERS = 50_000
/** 축척이 이 거리(m) 이상이면 (0 · 10km · 20km 부터) 지도의 가격 라벨을 숨긴다 — 히트맵과 옆 목록만 */
export const LABEL_HIDE_SCALE_METERS = 20_000
/** 축척이 이 거리(m) 이하로 확대되면 (0 · 2.5km · 5km 부터) 지도에 보이는 물건을 모두 점으로 찍는다 */
export const DOTS_SCALE_METERS = 5_000

/** 축척이 이 거리(m) 이하로 확대되면 (0 · 1km · 2km 부터) 시군구 안의 읍면동 경계선을 긋고 시군구 경계를 진하게 */
export const EMD_SCALE_METERS = 2_000

/** 축척이 이 거리(m) 이하로 확대되면 (0 · 250m · 500m 부터) 건물·길을 그린다 — 동 하나를 볼 만큼 */
export const STREET_SCALE_METERS = 500

/** 건물·길을 그릴 만큼 확대했는지 — 축척이 500m(0 · 250m · 500m) 이하 */
export function isStreetMap(map: MapLibreMap): boolean {
  const perPx = metersPerPx(map)
  return perPx != null && scaleMeters(perPx) <= STREET_SCALE_METERS
}

/** 고른 곳이 작아져 이름표를 세울 만큼 멀어졌는지 — 축척이 500m(0 · 250m · 500m) 이상 */
export function isPlacePinMap(map: MapLibreMap): boolean {
  const perPx = metersPerPx(map)
  return perPx != null && scaleMeters(perPx) >= STREET_SCALE_METERS
}

/** 축척이 이 거리(m) 이상이면 (0 · 5km · 10km 부터) 철도 노선도의 역 점을 숨긴다 — 노선만, 마우스를 올리면 노선 이름만 */
export const RAIL_STATION_HIDE_SCALE_METERS = 10_000

/** 철도 노선도에 역 점을 찍을 만큼 확대했는지 — 축척이 5km(0 · 2.5km · 5km) 이하 */
export function showsRailStations(map: MapLibreMap): boolean {
  const perPx = metersPerPx(map)
  return perPx != null && scaleMeters(perPx) < RAIL_STATION_HIDE_SCALE_METERS
}

/** 읍면동 경계를 그을 만큼 확대했는지 — 축척이 2km(0 · 1km · 2km) 이하 */
export function isEmdMap(map: MapLibreMap): boolean {
  const perPx = metersPerPx(map)
  return perPx != null && scaleMeters(perPx) <= EMD_SCALE_METERS
}

/** 가격 라벨을 숨길 만큼 넓게 봤는지 — 축척이 20km(0 · 10km · 20km) 이상. 그때는 히트맵만 */
export function isLabelHiddenMap(map: MapLibreMap): boolean {
  const perPx = metersPerPx(map)
  return perPx != null && scaleMeters(perPx) >= LABEL_HIDE_SCALE_METERS
}

/** 점을 모두 찍을 만큼 확대했는지 — 축척이 5km(0 · 2.5km · 5km) 이하 */
export function isNearMap(map: MapLibreMap): boolean {
  const perPx = metersPerPx(map)
  return perPx != null && scaleMeters(perPx) <= DOTS_SCALE_METERS
}

/** 지도 가운데에서 화면 가로 1px 이 몇 m 인지. 아이소메트릭 지도는 원근이 거의 없어 화면 어디서나 거의 같다 */
export function metersPerPx(map: MapLibreMap): number | null {
  const { clientWidth: w, clientHeight: h } = map.getContainer()
  if (w === 0) return null
  const a = map.unproject([w / 2 - 50, h / 2])
  const b = map.unproject([w / 2 + 50, h / 2])
  const perPx = a.distanceTo(b) / 100
  return Number.isFinite(perPx) && perPx > 0 ? perPx : null
}

/** max 이하에서 가장 긴 1·2·5 × 10ⁿ m */
export function niceDistance(max: number): number {
  const pow = 10 ** Math.floor(Math.log10(max))
  const lead = max / pow
  return (lead >= 5 ? 5 : lead >= 2 ? 2 : 1) * pow
}

/** 축척 막대가 보일 거리 (m) */
export function scaleMeters(perPx: number): number {
  return niceDistance(perPx * SCALE_MAX_PX)
}

/** 넓게 본 지도인지 — 축척이 50km(0 · 25km · 50km) 이상 */
export function isWideMap(map: MapLibreMap): boolean {
  const perPx = metersPerPx(map)
  return perPx != null && scaleMeters(perPx) >= WIDE_SCALE_METERS
}
