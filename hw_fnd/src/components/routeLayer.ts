import type { GeoJSONSource, LngLatBoundsLike, Map as MapLibreMap } from 'maplibre-gl'
import type { Route, RouteLeg, RouteLegType } from '../api/client'

/**
 * 길찾기 결과(Route)를 MapLibre 지도에 선으로 그린다.
 *
 * 아직 어느 화면에도 붙이지 않았다. 붙일 때는:
 *   const route = await fetchCommuteRoute({ type: 'COMPLEX', id }, 'TRANSIT')
 *   drawRoute(map, route.route)        // 다시 부르면 선만 바꾼다
 *   clearRoute(map)                    // 지도에서 뺀다
 *
 * 구간 종류마다 색을 달리하고, 실제 길이 아닌 직선(도보 구간 등)은 점선으로 그린다.
 */

const SOURCE = 'hw-route'
const CASING = 'hw-route-casing'
const LINE = 'hw-route-line'
const DASHED = 'hw-route-dashed'

/** 구간 색 — 지하철·버스는 흔히 쓰는 색(파랑·초록) 계열, 자차는 진한 파랑 */
export const ROUTE_LEG_COLORS: Record<RouteLegType, string> = {
  CAR: '#2563eb',
  SUBWAY: '#7c3aed',
  BUS: '#16a34a',
  TRAIN: '#b45309',
  WALK: '#64748b',
}

export const ROUTE_LEG_LABELS: Record<RouteLegType, string> = {
  CAR: '자차',
  SUBWAY: '지하철',
  BUS: '버스',
  TRAIN: '열차',
  WALK: '도보',
}

/** 구간마다 Feature 하나. 속성 color·dashed 로 레이어가 모양을 고른다 */
export function routeToGeoJSON(route: Route): GeoJSON.FeatureCollection<GeoJSON.LineString> {
  return {
    type: 'FeatureCollection',
    features: route.legs
      .filter((leg) => leg.path.length >= 2)
      .map((leg, index) => ({
        type: 'Feature',
        properties: {
          index,
          type: leg.type,
          color: ROUTE_LEG_COLORS[leg.type],
          dashed: leg.straight || leg.type === 'WALK',
        },
        geometry: { type: 'LineString', coordinates: leg.path },
      })),
  }
}

/** 선을 그리거나 바꾼다. fit 이 true 면 경로가 다 보이게 지도를 맞춘다 */
export function drawRoute(map: MapLibreMap, route: Route, options: { fit?: boolean; padding?: number } = {}): void {
  const data = routeToGeoJSON(route)
  const source = map.getSource(SOURCE) as GeoJSONSource | undefined
  if (source) {
    source.setData(data)
  } else {
    map.addSource(SOURCE, { type: 'geojson', data })
    // 흰 테두리 → 실선 → 점선 순서로 쌓는다
    map.addLayer({
      id: CASING,
      type: 'line',
      source: SOURCE,
      filter: ['!', ['get', 'dashed']],
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': '#ffffff', 'line-width': 8, 'line-opacity': 0.9 },
    })
    map.addLayer({
      id: LINE,
      type: 'line',
      source: SOURCE,
      filter: ['!', ['get', 'dashed']],
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': ['get', 'color'], 'line-width': 5 },
    })
    map.addLayer({
      id: DASHED,
      type: 'line',
      source: SOURCE,
      filter: ['get', 'dashed'],
      layout: { 'line-join': 'round', 'line-cap': 'butt' },
      paint: { 'line-color': ['get', 'color'], 'line-width': 3, 'line-dasharray': [1.5, 1.5] },
    })
  }
  if (options.fit !== false && route.bbox) {
    const [w, s, e, n] = route.bbox
    map.fitBounds([[w, s], [e, n]] as LngLatBoundsLike, { padding: options.padding ?? 48, maxZoom: 16, duration: 600 })
  }
}

/** 지도에서 경로를 뺀다. 그린 적이 없으면 아무것도 안 한다 */
export function clearRoute(map: MapLibreMap): void {
  for (const id of [DASHED, LINE, CASING]) {
    if (map.getLayer(id)) map.removeLayer(id)
  }
  if (map.getSource(SOURCE)) map.removeSource(SOURCE)
}

/** "1시간 5분", "25분" */
export function formatMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes}분`
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return m === 0 ? `${h}시간` : `${h}시간 ${m}분`
}

/** "12.3km", "850m" */
export function formatDistance(meters: number): string {
  return meters >= 1000 ? `${(meters / 1000).toFixed(1)}km` : `${meters}m`
}

/** 구간 한 줄 설명 — "버스 146, 341 · A정류장 → B정류장 · 6정거장 · 15분" */
export function describeLeg(leg: RouteLeg): string {
  const parts = [leg.name ? `${ROUTE_LEG_LABELS[leg.type]} ${leg.name}` : ROUTE_LEG_LABELS[leg.type]]
  if (leg.from && leg.to) parts.push(`${leg.from} → ${leg.to}`)
  if (leg.stops) parts.push(`${leg.stops}${leg.type === 'SUBWAY' || leg.type === 'TRAIN' ? '개 역' : '정거장'}`)
  parts.push(leg.type === 'WALK' ? `${formatDistance(leg.distanceM)} · ${formatMinutes(leg.minutes)}` : formatMinutes(leg.minutes))
  return parts.join(' · ')
}

/** 경로 한 줄 요약 — "대중교통 42분 · 환승 1회 · 1,500원", "자차 25분 · 12.3km · 통행료 1,200원" */
export function summarizeRoute(route: Route): string {
  const parts = [`${route.mode === 'CAR' ? '자차' : '대중교통'} ${formatMinutes(route.minutes)}`]
  if (route.mode === 'TRANSIT') {
    if (route.transfers != null) parts.push(route.transfers === 0 ? '환승 없음' : `환승 ${route.transfers}회`)
    if (route.fare) parts.push(`${route.fare.toLocaleString()}원`)
  } else {
    parts.push(formatDistance(route.distanceM))
    if (route.fare) parts.push(`통행료 ${route.fare.toLocaleString()}원`)
  }
  return parts.join(' · ')
}
