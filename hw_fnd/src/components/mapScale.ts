import type { Map as MapLibreMap } from 'maplibre-gl'

/** 축척 막대가 차지할 수 있는 가장 긴 길이 (px) */
export const SCALE_MAX_PX = 120
/** 축척이 이 거리(m) 이상이면 "넓게 본 지도" — 시 대신 시도 단위로 고르고, 마우스를 올리면 마커를 숨긴다 */
export const WIDE_SCALE_METERS = 5000
/** 시도를 눌러 옮겨 갈 때의 축척 — 화면 1px 이 25m 면 축척 막대가 0 · 1km · 2km 가 된다 */
export const PICK_METERS_PER_PX = 25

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

/** 넓게 본 지도인지 — 축척이 5km(0 · 2.5km · 5km) 이상 */
export function isWideMap(map: MapLibreMap): boolean {
  const perPx = metersPerPx(map)
  return perPx != null && scaleMeters(perPx) >= WIDE_SCALE_METERS
}

/** 그 위도에서 화면 1px 이 perPx(m) 가 되는 줌 (512px 타일) */
export function zoomForMetersPerPx(perPx: number, lat: number): number {
  return Math.log2((40_075_016.686 * Math.cos((lat * Math.PI) / 180)) / 512 / perPx)
}
