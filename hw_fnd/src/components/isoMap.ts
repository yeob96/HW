import type {
  ExpressionSpecification,
  Map as MapLibreMap,
  MapLayerMouseEvent,
  StyleSpecification,
} from 'maplibre-gl'

/**
 * 아이소메트릭 지도 바탕 — 건물·도로 없이 '시' 단위 구역을 두께 있는 판으로 세운다.
 * 윗면은 흰(다크 모드는 짙은 회색) 판, 옆면은 채도를 뺀 주황(회갈색). 마우스를 올린 구역만 살짝 떠오른다.
 *
 * 경계: public/geo (scripts/build-city-boundaries.mjs) — 통계청 SGIS 행정동 경계를 시 단위로 합친 것.
 *
 * 판 두께는 줌과 상관없이 화면에서 늘 같은 픽셀이 되게 줌마다 높이(m)를 바꾼다. 원근을 거의 없애(시야각 작게)
 * 등각 투영처럼 보이고, 그래서 바닥에 그려지는 경계선·마커도 같은 픽셀만큼 올려 판 윗면에 맞출 수 있다.
 */

/** 기울기(도) — 0 이 위에서 내려다본 것 */
export const ISO_PITCH = 52
/** 회전(도) — 살짝 틀어 입체감을 준다 */
export const ISO_BEARING = -12
/** 세로 시야각(도) — 작을수록 원근이 사라져 등각 투영에 가깝다 */
const ISO_FOV = 6
/** 판 두께 (화면 px) */
export const SLAB_PX = 9
/** 마우스를 올린 구역이 더 떠오르는 높이 (화면 px) */
const LIFT_PX = 9
/** 떠오르고 가라앉는 시간 (ms) */
const LIFT_MS = 170
/** 윗면 판의 두께 (화면 px) — 옆면 판과 같은 높이에 두 윗면이 겹쳐 깜박이지 않게 얇게 따로 올린다 */
const CAP_PX = 0.6

const CITY_URL = '/geo/korea-city.geojson'
const SIDO_URL = '/geo/korea-sido-lines.geojson'
const OUTLINE_URL = '/geo/korea-outline.geojson'
export const ISO_ATTRIBUTION = '경계: 통계청 SGIS · vuski/admdongkor (CC BY 4.0)'

interface Palette {
  top: string
  topHover: string
  side: string
  line: string
  sido: string
  lineHover: string
  shadow: string
}

const LIGHT: Palette = {
  top: '#f7f6f4',
  topHover: '#fffaf5',
  side: '#94735d', // 채도를 뺀 어두운 주황 — 회갈색
  line: '#d3cfca',
  sido: '#aaa29b',
  lineHover: '#c2410c',
  shadow: 'rgba(40, 30, 20, 0.30)',
}

const DARK: Palette = {
  top: '#3a3734',
  topHover: '#4a4541',
  side: '#7d6150',
  line: '#4f4a45',
  sido: '#6f6760',
  lineHover: '#fb923c',
  shadow: 'rgba(0, 0, 0, 0.55)',
}

/** 위도 36.5° (남한 가운데)에서 줌 0 의 화면 1px 가 몇 m 인지 — 지구 둘레 × cos(위도) ÷ 512 */
const METERS_PER_PX_Z0 = (40_075_016.686 * Math.cos((36.5 * Math.PI) / 180)) / 512
const SIN = Math.sin((ISO_PITCH * Math.PI) / 180)
const COS = Math.cos((ISO_PITCH * Math.PI) / 180)
const MAX_Z = 24

/** 화면 px 높이 식 → 줌마다 m 로. 줌이 1 오르면 m 는 반 — 밑이 0.5 인 지수 보간은 두 점만으로 정확히 그렇게 된다 */
function heightAt(px: ExpressionSpecification | number): ExpressionSpecification {
  const k = METERS_PER_PX_Z0 / SIN
  return ['interpolate', ['exponential', 0.5], ['zoom'], 0, ['*', k, px], MAX_Z, ['*', k / 2 ** MAX_Z, px]]
}

const LIFT: ExpressionSpecification = ['coalesce', ['feature-state', 'lift'], 0]
const HOVER: ExpressionSpecification = ['boolean', ['feature-state', 'hover'], false]
/** 그 구역 판의 화면 높이 (px) */
const SLAB: ExpressionSpecification = ['+', SLAB_PX, ['*', LIFT_PX, LIFT]]

/** 바닥에 그리는 선을 화면에서 px 만큼 올리려면 땅 위에서 얼마나 옮기는지 (기울어 보이는 만큼 늘린다) */
function lineShift(px: number): [number, number] {
  return [0, -px / COS]
}

/** 아이소메트릭 지도 스타일 — 바탕 타일 없이 비어 있다 (바다는 컨테이너 배경이 비친다) */
export function isoStyle(): StyleSpecification {
  return { version: 8, sources: {}, layers: [] }
}

export function isoCamera() {
  return { pitch: ISO_PITCH, bearing: ISO_BEARING }
}

type Ring = [number, number][]
interface Region {
  code: string
  name: string
  sido: string
  bbox: [number, number, number, number]
  rings: Ring[]
}

export interface IsoRegions {
  setDark(dark: boolean): void
  /** 그 좌표가 든 구역 코드 */
  regionAt(lng: number, lat: number): string | null
  /** 지금 그 구역이 떠 있는 정도 (0~1) */
  liftOf(code: string | null): number
  /** 판이 오르내릴 때마다 — 마커를 판 높이에 맞춰 옮긴다 */
  onLift(listener: (moving: ReadonlySet<string>) => void): void
  /** 그 구역의 경계 상자 */
  boundsOf(code: string): [number, number, number, number] | null
  destroy(): void
}

type GeoSet = [GeoJSON.FeatureCollection, GeoJSON.FeatureCollection, GeoJSON.FeatureCollection]
let geoCache: Promise<GeoSet> | null = null
/** 경계 세 파일 — 지도를 다시 열어도 한 번만 받는다 (실패하면 다음에 다시) */
function loadGeo(): Promise<GeoSet> {
  if (!geoCache) {
    const get = (u: string) =>
      fetch(u).then((r) => {
        if (!r.ok) throw new Error(`${u} ${r.status}`)
        return r.json() as Promise<GeoJSON.FeatureCollection>
      })
    const p = Promise.all([get(CITY_URL), get(SIDO_URL), get(OUTLINE_URL)])
    p.catch(() => (geoCache = null))
    geoCache = p
  }
  return geoCache
}

/**
 * 지도에 시 단위 판을 올린다. 스타일이 다 읽힌 뒤(load) 부른다.
 * @param onHover 마우스를 올린 구역 (이름) — 없으면 null
 * @param onReady 경계를 받아 판을 올린 뒤
 */
export function setupIsoRegions(
  map: MapLibreMap,
  dark: boolean,
  onHover: (region: { code: string; name: string; sido: string } | null) => void,
  /** 경계를 받아 판을 올린 뒤 — 그 전에는 regionAt 이 늘 null 이다 */
  onReady?: () => void,
): IsoRegions {
  let palette = dark ? DARK : LIGHT
  let regions: Region[] = []
  const lifts = new Map<string, number>()
  const targets = new Map<string, number>()
  const listeners: ((moving: ReadonlySet<string>) => void)[] = []
  let hovered: string | null = null
  let frame = 0
  let destroyed = false

  map.setVerticalFieldOfView(ISO_FOV)
  map.setLight({ anchor: 'viewport', color: '#ffffff', intensity: 0.28, position: [1.2, 200, 40] })

  const addLayers = (city: GeoJSON.FeatureCollection, sido: GeoJSON.FeatureCollection, outline: GeoJSON.FeatureCollection) => {
    map.addSource('iso-city', { type: 'geojson', data: city, promoteId: 'code' })
    map.addSource('iso-sido', { type: 'geojson', data: sido })
    map.addSource('iso-outline', { type: 'geojson', data: outline })

    // 바닥 그림자 — 국토 외곽선을 흐리게 넓혀 오른쪽 아래로
    map.addLayer({
      id: 'iso-shadow',
      type: 'line',
      source: 'iso-outline',
      paint: {
        'line-color': palette.shadow,
        'line-width': 22,
        'line-blur': 20,
        'line-translate': [10, 14],
        'line-translate-anchor': 'viewport',
      },
    })
    // 옆면 판 — 떠오른(마우스 올린) 구역은 여기서 빼고 아래 hover 층에서 그린다
    map.addLayer({
      id: 'iso-side',
      type: 'fill-extrusion',
      source: 'iso-city',
      paint: {
        'fill-extrusion-color': palette.side,
        'fill-extrusion-height': heightAt(['case', HOVER, 0, ['-', SLAB, CAP_PX]]),
        'fill-extrusion-base': 0,
        'fill-extrusion-vertical-gradient': true,
      },
    })
    // 윗면 — 얇은 판
    map.addLayer({
      id: 'iso-top',
      type: 'fill-extrusion',
      source: 'iso-city',
      paint: {
        'fill-extrusion-color': palette.top,
        'fill-extrusion-height': heightAt(['case', HOVER, 0, SLAB]),
        'fill-extrusion-base': heightAt(['case', HOVER, 0, ['-', SLAB, CAP_PX]]),
        'fill-extrusion-vertical-gradient': false,
      },
    })
    // 구역 경계 · 시도 경계 — 바닥에 그리므로 판 두께만큼 올린다
    map.addLayer({
      id: 'iso-line',
      type: 'line',
      source: 'iso-city',
      paint: {
        'line-color': palette.line,
        'line-width': ['interpolate', ['linear'], ['zoom'], 6, 0.6, 10, 1],
        'line-translate': lineShift(SLAB_PX),
        'line-translate-anchor': 'viewport',
      },
    })
    map.addLayer({
      id: 'iso-sido',
      type: 'line',
      source: 'iso-sido',
      paint: {
        'line-color': palette.sido,
        'line-width': ['interpolate', ['linear'], ['zoom'], 6, 1, 10, 1.6],
        'line-translate': lineShift(SLAB_PX),
        'line-translate-anchor': 'viewport',
      },
    })
    // 떠오른 구역 — 경계선보다 위에 그려야 이웃 구역의 선이 떠오른 윗면을 가로지르지 않는다
    map.addLayer({
      id: 'iso-hover-side',
      type: 'fill-extrusion',
      source: 'iso-city',
      paint: {
        'fill-extrusion-color': palette.side,
        'fill-extrusion-height': heightAt(['case', HOVER, ['-', SLAB, CAP_PX], 0]),
        'fill-extrusion-base': 0,
        'fill-extrusion-vertical-gradient': true,
      },
    })
    map.addLayer({
      id: 'iso-hover-top',
      type: 'fill-extrusion',
      source: 'iso-city',
      paint: {
        'fill-extrusion-color': palette.topHover,
        'fill-extrusion-height': heightAt(['case', HOVER, SLAB, 0]),
        'fill-extrusion-base': heightAt(['case', HOVER, ['-', SLAB, CAP_PX], 0]),
        'fill-extrusion-vertical-gradient': false,
      },
    })
    map.addLayer({
      id: 'iso-hover-line',
      type: 'line',
      source: 'iso-city',
      paint: {
        'line-color': palette.lineHover,
        'line-width': 1.6,
        'line-opacity': ['case', HOVER, 1, 0],
        'line-translate': lineShift(SLAB_PX),
        'line-translate-anchor': 'viewport',
      },
    })
  }

  const applyPalette = () => {
    if (!map.getLayer('iso-side')) return
    map.setPaintProperty('iso-shadow', 'line-color', palette.shadow)
    map.setPaintProperty('iso-side', 'fill-extrusion-color', palette.side)
    map.setPaintProperty('iso-hover-side', 'fill-extrusion-color', palette.side)
    map.setPaintProperty('iso-top', 'fill-extrusion-color', palette.top)
    map.setPaintProperty('iso-hover-top', 'fill-extrusion-color', palette.topHover)
    map.setPaintProperty('iso-line', 'line-color', palette.line)
    map.setPaintProperty('iso-sido', 'line-color', palette.sido)
    map.setPaintProperty('iso-hover-line', 'line-color', palette.lineHover)
  }

  // 오르내림 — 바뀌는 구역의 lift(0~1)를 매 프레임 조금씩 목표로
  const step = (last: number) => (now: number) => {
    if (destroyed) return
    const dt = Math.min(64, now - last)
    const moving = new Set<string>()
    for (const [code, target] of targets) {
      const cur = lifts.get(code) ?? 0
      const next = target > cur ? Math.min(target, cur + dt / LIFT_MS) : Math.max(target, cur - dt / LIFT_MS)
      lifts.set(code, next)
      // 끝에서 천천히 서도록 (ease-out)
      map.setFeatureState({ source: 'iso-city', id: code }, { lift: 1 - (1 - next) ** 3 })
      moving.add(code)
      if (next === target) {
        targets.delete(code)
        if (next === 0) lifts.delete(code)
      }
    }
    if (hovered) map.setPaintProperty('iso-hover-line', 'line-translate', lineShift(SLAB_PX + LIFT_PX * eased(hovered)))
    for (const l of listeners) l(moving)
    frame = targets.size > 0 ? requestAnimationFrame(step(now)) : 0
  }
  const eased = (code: string) => 1 - (1 - (lifts.get(code) ?? 0)) ** 3
  const animate = () => {
    if (!frame) frame = requestAnimationFrame(step(performance.now()))
  }

  const setHovered = (code: string | null) => {
    if (code === hovered) return
    if (hovered) {
      map.setFeatureState({ source: 'iso-city', id: hovered }, { hover: false })
      targets.set(hovered, 0)
    }
    hovered = code
    if (code) {
      map.setFeatureState({ source: 'iso-city', id: code }, { hover: true })
      targets.set(code, 1)
      map.setPaintProperty('iso-hover-line', 'line-translate', lineShift(SLAB_PX + LIFT_PX * eased(code)))
    }
    const r = code ? regions.find((x) => x.code === code) : undefined
    onHover(r ? { code: r.code, name: r.name, sido: r.sido } : null)
    map.getCanvas().style.cursor = code ? 'pointer' : ''
    animate()
  }

  const onMove = (e: MapLayerMouseEvent) => {
    // 판 윗면은 바닥보다 떠 있어 마우스 아래의 바닥 좌표가 판 높이만큼 어긋난다 — 그만큼 아래를 본다
    const p = e.point
    const lngLat = map.unproject([p.x, p.y + SLAB_PX + (hovered ? LIFT_PX * eased(hovered) : 0)])
    setHovered(regionAt(lngLat.lng, lngLat.lat))
  }
  const onLeave = () => setHovered(null)

  const regionAt = (lng: number, lat: number): string | null => {
    for (const r of regions) {
      const [w, s, e, n] = r.bbox
      if (lng < w || lng > e || lat < s || lat > n) continue
      if (inside(lng, lat, r.rings)) return r.code
    }
    return null
  }

  loadGeo()
    .then(([city, sido, outline]) => {
      if (destroyed) return
      regions = city.features.map(toRegion).filter((r): r is Region => r != null)
      addLayers(city, sido, outline)
      map.on('mousemove', onMove)
      map.on('mouseout', onLeave)
      map.on('movestart', onLeave)
      onReady?.()
    })
    .catch(() => {
      // 경계를 못 받으면 판 없이 마커만 — 지도는 계속 쓸 수 있다
    })

  return {
    setDark(next) {
      palette = next ? DARK : LIGHT
      applyPalette()
    },
    regionAt,
    liftOf: (code) => (code ? eased(code) : 0),
    onLift: (l) => listeners.push(l),
    boundsOf: (code) => regions.find((r) => r.code === code)?.bbox ?? null,
    destroy() {
      destroyed = true
      cancelAnimationFrame(frame)
      map.off('mousemove', onMove)
      map.off('mouseout', onLeave)
      map.off('movestart', onLeave)
    },
  }
}

/** 판 높이(화면 px) — 그 구역이 떠오른 정도까지 더한 것. 마커를 이만큼 올린다 */
export function slabPx(lift: number): number {
  return SLAB_PX + LIFT_PX * lift
}

function toRegion(f: GeoJSON.Feature): Region | null {
  const p = f.properties as { code?: string; name?: string; sidonm?: string } | null
  if (!p?.code || !f.geometry) return null
  const rings: Ring[] =
    f.geometry.type === 'Polygon'
      ? (f.geometry.coordinates as Ring[])
      : f.geometry.type === 'MultiPolygon'
        ? (f.geometry.coordinates as Ring[][]).flat()
        : []
  if (rings.length === 0) return null
  let w = Infinity
  let s = Infinity
  let e = -Infinity
  let n = -Infinity
  for (const ring of rings) {
    for (const [x, y] of ring) {
      if (x < w) w = x
      if (x > e) e = x
      if (y < s) s = y
      if (y > n) n = y
    }
  }
  return { code: p.code, name: p.name ?? '', sido: p.sidonm ?? '', bbox: [w, s, e, n], rings }
}

/** 짝홀 규칙 — 구멍(안쪽 고리)까지 한 번에 */
function inside(x: number, y: number, rings: Ring[]): boolean {
  let hit = false
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i]
      const [xj, yj] = ring[j]
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit
    }
  }
  return hit
}
