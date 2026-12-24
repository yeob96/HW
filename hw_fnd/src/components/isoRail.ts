import type { ExpressionSpecification, Map as MapLibreMap, MapLayerMouseEvent } from 'maplibre-gl'
import type { Place, StationPlace } from '../utils/stationPillar'
import { slabShift } from './isoMap'
import { showsRailStations } from './mapScale'

/**
 * 아이소메트릭 지도 위 철도 노선도 — 지하철·경전철·광역철도(GTX·경의중앙·수인분당 …)·KTX 를 노선 색으로 긋고, 역은 작은 점으로.
 * 지도 오른쪽 위 지하철 버튼으로 켜고 끈다 (기본은 꺼짐, 아파트 시세는 시군구로 들어가면 저절로 보인다). 마우스를 올리면 그 노선 이름(역이면 역 이름과 지나는 노선들)을 알려 준다.
 * 노선은 바닥 높이(판 윗면)에 그리므로 켜 두는 동안 판은 띄우지 않는다 (IsoRegions.setFlat).
 *
 * 데이터: public/rail-routes.geojson · public/rail-stations.geojson (scripts/fetch-rail-routes.mjs · fetch-rail-stations.mjs, OpenStreetMap ODbL).
 * 노선에는 ref(호선 번호·노선 약칭)와 색만 있어 부산 1호선·대구 1호선처럼 ref 가 같은 노선은 색으로 가른다 → {@link railLineName}.
 * 처음 켤 때 한 번만 받는다 (약 3MB).
 */

const ROUTES_URL = '/rail-routes.geojson'
const STATIONS_URL = '/rail-stations.geojson'
export const RAIL_ATTRIBUTION = '철도: © OpenStreetMap contributors'

const LINE_LAYER = 'rail-line'
const CASING_LAYER = 'rail-line-casing'
const STATION_LAYER = 'rail-station'
/** 마우스를 올린 곳을 찾을 너비 (화면 px, 가운데에서 위아래·양옆으로) */
const HIT_PX = 5
/** 오른쪽 끝에서 이만큼(px) 안이면 안내를 커서 왼쪽에 띄운다 */
export const FLIP_PX = 200

/** ref|색 → 노선 이름. ref 만으로는 도시가 갈리지 않는 것(1·2·3호선)과 약칭인 것만 적는다 — 나머지는 아래 규칙으로 */
const LINE_NAMES: Record<string, string> = {
  '1|#004a85': '1호선',
  '1|#007448': '대전 1호선',
  '1|#009088': '광주 1호선',
  '1|#d93f5c': '대구 1호선',
  '1|#f06a00': '부산 1호선',
  '2|#00a23f': '2호선',
  '2|#00aa80': '대구 2호선',
  '2|#5fc0b9': '대전 2호선 (트램)',
  '2|#6b7280': '광주 2호선',
  '2|#81bf48': '부산 2호선',
  '3|#bb8c00': '부산 3호선',
  '3|#ed6c00': '3호선',
  'AREX|#0079ac': '공항철도',
  '공항철도|#0079ac': '공항철도',
  'BGL|#8652a1': '부산김해경전철',
  'I2|#f4a462': '인천 2호선',
  '인천1|#b4c7e7': '인천 1호선',
  'Silim|#6789ca': '신림선',
  'U|#f0831e': '의정부경전철',
  '|#f0831e': '의정부경전철',
  'W|#bacc50': '우이신설선',
  '|#6b7280': '인천공항 자기부상철도',
  '용인|#44a436': '용인경전철 (에버라인)',
  '김포 골드라인|#957326': '김포골드라인',
}

/** 노선 이름 — 표에 없으면 숫자는 "n호선", 영문 약칭(KTX·GTX-A)·"…선"은 그대로, 그 밖은 끝에 "선"을 붙인다 (경강 → 경강선) */
export function railLineName(ref: string | undefined, color: string | undefined): string {
  const r = (ref ?? '').trim()
  const named = LINE_NAMES[`${r}|${(color ?? '').toLowerCase()}`]
  if (named) return named
  if (/^\d+$/.test(r)) return `${r}호선`
  if (!r) return '철도'
  if (/^[A-Z0-9-]+$/.test(r) || r.endsWith('선')) return r
  return `${r}선`
}

export interface RailLine {
  name: string
  color: string
}

/** 마우스를 올린 철도 — 역이면 역 이름과 지나는 노선들, 선이면 그 자리를 지나는 노선들 */
export interface RailHover {
  /** 지도 컨테이너 안 화면 좌표 */
  x: number
  y: number
  /** 오른쪽 끝 가까이면 커서 왼쪽에 띄운다 */
  flip: boolean
  station: string | null
  lines: RailLine[]
}

export interface IsoRail {
  /** 보이기·숨기기 — 처음 보일 때 데이터를 받는다. 판(setupIsoRegions)을 다 올린 뒤에 불러야 노선이 판 위에 그려진다 */
  setVisible(visible: boolean): void
  setDark(dark: boolean): void
  destroy(): void
}

interface Station {
  name: string
  lines: RailLine[]
}

const dataCache = new Map<string, Promise<GeoJSON.FeatureCollection>>()
/** 노선·역 — 지도를 다시 열어도 한 번만 받는다 (실패하면 다음에 다시) */
function loadOnce(url: string): Promise<GeoJSON.FeatureCollection> {
  const cached = dataCache.get(url)
  if (cached) return cached
  const p = fetch(url).then((r) => {
    if (!r.ok) throw new Error(`${url} ${r.status}`)
    return r.json() as Promise<GeoJSON.FeatureCollection>
  })
  p.catch(() => dataCache.delete(url))
  dataCache.set(url, p)
  return p
}

/** 역과 출구의 자리 — 고른 단지 둘레의 역 안내 기둥 (stationPillars) */
export async function loadStationPlaces(): Promise<{ stations: StationPlace[]; exits: Place[] }> {
  const fc = await loadOnce(STATIONS_URL)
  const at = (f: GeoJSON.Feature) => {
    const [lng, lat] = (f.geometry as GeoJSON.Point).coordinates
    return { lng, lat }
  }
  const labels = fc.features.filter(isLabel)
  return {
    stations: buildStations(fc).map((s, i) => ({ ...s, ...at(labels[i]) })),
    exits: fc.features.filter((f) => f.properties?.kind === 'exit' && f.geometry?.type === 'Point').map(at),
  }
}

const isLabel = (f: GeoJSON.Feature) => {
  const p = f.properties as { kind?: string; name?: string } | null
  return p?.kind === 'label' && !!p.name && f.geometry?.type === 'Point'
}

/**
 * 역 — 이름 라벨(kind: label) 하나에 같은 자리의 호선 배지(kind: badge)들을 붙인다 (환승역은 배지가 노선 수만큼).
 * 출입구(kind: exit)는 쓰지 않는다. 지도의 점(i)과 같은 순서다
 */
function buildStations(fc: GeoJSON.FeatureCollection): Station[] {
  const keyOf = (f: GeoJSON.Feature) => {
    const [x, y] = (f.geometry as GeoJSON.Point).coordinates
    return `${x.toFixed(6)},${y.toFixed(6)}`
  }
  const lines = new Map<string, RailLine[]>()
  for (const f of fc.features) {
    const p = f.properties as { kind?: string; ref?: string; color?: string } | null
    if (p?.kind !== 'badge' || f.geometry?.type !== 'Point') continue
    const line = { name: railLineName(p.ref, p.color), color: p.color ?? '#6b7280' }
    const list = lines.get(keyOf(f))
    if (!list) lines.set(keyOf(f), [line])
    else if (!list.some((l) => l.name === line.name)) list.push(line)
  }
  return fc.features
    .filter(isLabel)
    .map((f) => ({ name: (f.properties as { name: string }).name, lines: lines.get(keyOf(f)) ?? [] }))
}

/** 역 점 — 속성은 역 목록의 번호(i)만 */
function stationPoints(fc: GeoJSON.FeatureCollection): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: fc.features.filter(isLabel).map((f, i) => ({ type: 'Feature', geometry: f.geometry, properties: { i } })),
  }
}

/**
 * 노선 굵기 — 전국은 굵게, 시도로 들어가면 가늘게, 더 확대할수록 더 가늘게 (가까이서는 지도 위 길·동네가 보여야 하므로 노선이 덮지 않게).
 * 줌 7.2 는 전국과 시도 화면 사이 (휴대폰의 경기도 화면이 7.4 즈음), 10 은 축척 2.5km/5km, 11.5 는 축척 1km/2km 즈음
 */
const LINE_STEP_ZOOMS = [7.2, 10, 11.5] as const
const byZoom = ([country, sido, city, near]: [number, number, number, number]): ExpressionSpecification => [
  'step', ['zoom'], country, LINE_STEP_ZOOMS[0], sido, LINE_STEP_ZOOMS[1], city, LINE_STEP_ZOOMS[2], near,
]
const LINE_WIDTH = byZoom([2.6, 1.5, 1.3, 1])
/** 바깥 테두리 — 노선보다 양쪽 0.8px 씩, 가는 노선은 0.5px 씩 */
const CASING_WIDTH = byZoom([4.2, 2.5, 2.3, 2])
const STATION_RADIUS: ExpressionSpecification = ['interpolate', ['linear'], ['zoom'], 10, 1.8, 14, 3.6, 17, 5]

/** 선 바깥 테두리 · 역 점 — 판 윗면 위에서 노선 색이 또렷하게 */
const THEME = {
  light: { casing: '#ffffff', station: '#ffffff', stationRim: '#3f3f46' },
  dark: { casing: 'rgba(245, 245, 244, 0.55)', station: '#f5f5f4', stationRim: '#1c1b1a' },
}

/**
 * 지도에 철도 노선도를 올린다. 스타일이 다 읽힌 뒤(load) 부른다 — 처음 보일 때(setVisible(true)) 데이터를 받아 층을 만든다.
 * @param onHover 마우스를 올린 철도 — 없으면 null
 */
export function setupIsoRail(map: MapLibreMap, dark: boolean, onHover: (hover: RailHover | null) => void): IsoRail {
  let theme = dark ? THEME.dark : THEME.light
  let visible = false
  let loading = false
  let destroyed = false
  let stations: Station[] = []
  let hovering = false

  const addLayers = (routes: GeoJSON.FeatureCollection, stationFc: GeoJSON.FeatureCollection) => {
    stations = buildStations(stationFc)
    map.addSource('rail-routes', { type: 'geojson', data: routes })
    map.addSource('rail-stations', { type: 'geojson', data: stationPoints(stationFc) })
    const visibility = visible ? 'visible' : 'none'
    // 건물을 세우는 지도(아파트 시세)는 건물 아래에 — 맨 위에 그으면 가까이서 노선이 건물을 덮는다
    const before = map.getLayer('iso-building') ? 'iso-building' : undefined
    const lineLayout = { visibility, 'line-cap': 'round', 'line-join': 'round' } as const
    // 노선 — 바닥 좌표에 그리므로 판 두께만큼 올린다. 바깥 테두리(casing)를 깔아 겹친 노선·판 위에서 또렷하게
    map.addLayer({
      id: CASING_LAYER,
      type: 'line',
      source: 'rail-routes',
      layout: lineLayout,
      paint: {
        'line-color': theme.casing,
        'line-width': CASING_WIDTH,
        'line-translate': slabShift(),
        'line-translate-anchor': 'viewport',
      },
    }, before)
    map.addLayer({
      id: LINE_LAYER,
      type: 'line',
      source: 'rail-routes',
      layout: lineLayout,
      paint: {
        'line-color': ['coalesce', ['get', 'color'], '#6b7280'],
        'line-width': LINE_WIDTH,
        'line-translate': slabShift(),
        'line-translate-anchor': 'viewport',
      },
    }, before)
    // 역 — 작은 흰 점
    map.addLayer({
      id: STATION_LAYER,
      type: 'circle',
      source: 'rail-stations',
      layout: { visibility: stationVisibility() },
      paint: {
        'circle-radius': STATION_RADIUS,
        'circle-color': theme.station,
        'circle-stroke-color': theme.stationRim,
        'circle-stroke-width': 1.2,
        'circle-translate': slabShift(),
        'circle-translate-anchor': 'viewport',
      },
    }, before)
  }

  const ensureLayers = () => {
    if (map.getLayer(LINE_LAYER) || loading) return
    loading = true
    Promise.all([loadOnce(ROUTES_URL), loadOnce(STATIONS_URL)])
      .then(([routes, stationFc]) => {
        loading = false
        if (destroyed || map.getLayer(LINE_LAYER)) return
        addLayers(routes, stationFc)
      })
      .catch(() => {
        loading = false // 못 받으면 노선도 없이 — 다음에 가까이 확대할 때 다시
      })
  }

  /** 역 점 — 축척 5km/10km 이상으로 넓게 보면 점이 노선을 덮어 숨긴다 (그때 마우스를 올리면 노선 이름만) */
  const stationVisibility = () => (visible && showsRailStations(map) ? 'visible' : 'none')
  const updateStations = () => {
    if (map.getLayer(STATION_LAYER)) map.setLayoutProperty(STATION_LAYER, 'visibility', stationVisibility())
  }

  const clearHover = () => {
    if (!hovering) return
    hovering = false
    onHover(null)
  }

  /** 마우스 아래 — 역이 먼저, 없으면 그 자리를 지나는 노선들 */
  const onMove = (e: MapLayerMouseEvent) => {
    if (!visible || !map.getLayer(LINE_LAYER)) return clearHover()
    const { x, y } = e.point
    const flip = x > map.getContainer().clientWidth - FLIP_PX
    const box: [[number, number], [number, number]] = [
      [x - HIT_PX, y - HIT_PX],
      [x + HIT_PX, y + HIT_PX],
    ]
    // 역 점을 숨겼으면(넓게 볼 때) 노선만 찾는다
    const station = showsRailStations(map) ? map.queryRenderedFeatures(box, { layers: [STATION_LAYER] })[0] : undefined
    const s = station ? stations[(station.properties as { i: number }).i] : undefined
    if (s) {
      hovering = true
      onHover({ x, y, flip, station: s.name, lines: s.lines })
      return
    }
    const lines: RailLine[] = []
    for (const f of map.queryRenderedFeatures(box, { layers: [LINE_LAYER] })) {
      const p = f.properties as { ref?: string; color?: string }
      const name = railLineName(p.ref, p.color)
      if (!lines.some((l) => l.name === name)) lines.push({ name, color: p.color ?? '#6b7280' })
    }
    if (lines.length === 0) return clearHover()
    hovering = true
    onHover({ x, y, flip, station: null, lines })
  }

  map.on('mousemove', onMove)
  map.on('mouseout', clearHover)
  map.on('movestart', clearHover)
  map.on('zoomend', updateStations)

  return {
    setVisible(next) {
      visible = next
      if (next) ensureLayers()
      else clearHover()
      for (const id of [CASING_LAYER, LINE_LAYER]) {
        if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', next ? 'visible' : 'none')
      }
      updateStations()
    },
    setDark(next) {
      theme = next ? THEME.dark : THEME.light
      if (!map.getLayer(LINE_LAYER)) return
      map.setPaintProperty(CASING_LAYER, 'line-color', theme.casing)
      map.setPaintProperty(STATION_LAYER, 'circle-color', theme.station)
      map.setPaintProperty(STATION_LAYER, 'circle-stroke-color', theme.stationRim)
    },
    destroy() {
      destroyed = true
      map.off('mousemove', onMove)
      map.off('mouseout', clearHover)
      map.off('movestart', clearHover)
      map.off('zoomend', updateStations)
    },
  }
}
