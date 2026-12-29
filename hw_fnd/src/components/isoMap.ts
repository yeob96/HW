import type {
  ExpressionSpecification,
  Map as MapLibreMap,
  MapLayerMouseEvent,
  StyleSpecification,
} from 'maplibre-gl'
import { isEnglish } from '../store/langStore'
import { outerBorder } from '../utils/geoShape'
import { useMapViewStore } from '../store/mapViewStore'
import { isWideMap } from './mapScale'

/**
 * 아이소메트릭 지도 바탕 — 건물·도로 없이 '시' 단위 구역을 두께 있는 판으로 세운다.
 * 윗면은 흰(다크 모드는 짙은 회색) 판, 옆면은 채도를 뺀 주황(회갈색). 마우스를 올린 구역만 살짝 떠오른다.
 * 넓게 본 지도(축척 5km 이상)에서는 시 대신 시도(서울·경기·인천…)가 통째로 떠오른다 — 그 시도의 시 판을 함께 올린다.
 *
 * 경계: public/geo (scripts/build-city-boundaries.mjs) — 통계청 SGIS 행정동 경계를 시 단위로 합친 것.
 *
 * 판 두께는 줌과 상관없이 화면에서 늘 같은 픽셀이 되게 줌마다 높이(m)를 바꾼다. 원근을 거의 없애(시야각 작게)
 * 등각 투영처럼 보이고, 그래서 바닥에 그려지는 경계선·마커도 같은 픽셀만큼 올려 판 윗면에 맞출 수 있다.
 */

/** 기울기(도) — 0 이 위에서 내려다본 것 */
export const ISO_PITCH = 52
/** 회전(도) — 0 이면 북쪽이 위. 틀면 입체감은 나지만 나라가 갸우뚱해 보여 똑바로 둔다 */
export const ISO_BEARING = 0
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

/**
 * 경계 파일 판 — 파일을 다시 만들면(scripts/build-*.mjs) 올린다. 주소가 바뀌어 브라우저·서버가 쥐고 있던 옛 파일을 쓰지 않는다
 * (예전 파일이 남아 시군구 테두리가 동 경계와 어긋나 보였다). 원본 행정동 경계의 판(verYYYYMMDD)과 만든 날
 */
export const GEO_VERSION = '20261001-1216'
const CITY_URL = `/geo/korea-city.geojson?v=${GEO_VERSION}`
const SIDO_URL = `/geo/korea-sido-lines.geojson?v=${GEO_VERSION}`
/** 시도 면 — 넓게 볼 때 떠오르는 시도의 테두리 */
const SIDO_AREA_URL = `/geo/korea-sido.geojson?v=${GEO_VERSION}`
const OUTLINE_URL = `/geo/korea-outline.geojson?v=${GEO_VERSION}`
/**
 * 지명을 띄울 남한 영역 (scripts/build-label-area.mjs, 꼭짓점 1.7천 개) — 지명 층의 within 거르개.
 * 시도 면(꼭짓점 2.3만 개)으로 거르면 MapLibre 가 지명마다 그 꼭짓점을 모두 타일 좌표로 바꿔 타일 하나에 1.5초씩 걸렸다
 */
const LABEL_AREA_URL = `/geo/korea-label-area.geojson?v=${GEO_VERSION}`
/** 시 안의 읍면동 경계선 (scripts/build-emd-lines.mjs) — 가까이 확대했을 때만 받는다 (약 2.3MB) */
const EMD_URL = `/geo/korea-emd-lines.geojson?v=${GEO_VERSION}`
export const ISO_ATTRIBUTION = '경계: 통계청 SGIS · vuski/admdongkor (CC BY 4.0)'

const LIGHT_SEA = '#adc6de'
const DARK_SEA = '#172234'

interface Palette {
  top: string
  topHover: string
  side: string
  line: string
  sido: string
  /** 가까이 확대했을 때(읍면동 선을 그을 때) 시 경계 — 읍면동 선과 확실히 갈리게 진하게 */
  cityNear: string
  /** 읍면동 경계 — 판 위에서 또렷하되 시 경계(cityNear)보다는 옅게 */
  emd: string
  lineHover: string
  shadow: string
  /** 히트맵 — 물건이 가장 많은 시의 윗면 (없는 시는 top 그대로) */
  heat: string
  /** 확대했을 때(축척 2.5km/5km 이하, 히트맵 대신) 땅 덮개 — 숲·산지 */
  wood: string
  /** 풀밭·공원·습지 — 숲보다 옅게 */
  grass: string
  /** 호수·강·저수지 면 */
  water: string
  /** 강·하천·개천 선 */
  waterway: string
  /** 숲·강을 칠할 때 판 밖 바다 — 가리개(korea-sea-mask)와 지도 뒤 배경(ISO_SEA)이 같은 색이어야 이음매가 안 보인다 */
  sea: string
}

const LIGHT: Palette = {
  top: '#f7f6f4',
  topHover: '#fffaf5',
  side: '#94735d', // 채도를 뺀 어두운 주황 — 회갈색
  line: '#d3cfca',
  sido: '#aaa29b',
  cityNear: '#6b625b',
  emd: '#aaa199',
  lineHover: '#c2410c',
  // 바닥 그림자 없이 — 흐린 선 그림자가 섬마다 지저분한 줄무늬로 번진다
  shadow: 'rgba(0, 0, 0, 0)',
  heat: '#ea580c',
  wood: '#d3e4c5',
  grass: '#e2eed6',
  water: '#bcd8ec',
  waterway: '#a6cbe6',
  sea: LIGHT_SEA,
}

const DARK: Palette = {
  top: '#3a3734',
  topHover: '#4a4541',
  side: '#7d6150',
  line: '#4f4a45',
  sido: '#6f6760',
  cityNear: '#a39a92',
  emd: '#706861',
  lineHover: '#fb923c',
  shadow: 'rgba(0, 0, 0, 0)', // 다크 모드도 바닥 그림자 없이
  heat: '#f97316',
  wood: '#3e4c37',
  grass: '#3e473a',
  water: '#2f3e4b',
  waterway: '#3a5164',
  sea: DARK_SEA,
}

/** 윗면 색 — 물건이 많을수록(heat 0~1) 짙은 주황, 없으면 빈 땅 색 */
function topColor(base: string, heat: string): ExpressionSpecification {
  return ['interpolate', ['linear'], ['coalesce', ['feature-state', 'heat'], 0], 0, base, 1, heat]
}

/**
 * 땅 덮개(숲·풀밭·물) — OpenFreeMap 벡터 타일 (OpenMapTiles 스키마, OSM). 확대했을 때(축척 2.5km/5km 이하)만 받아 판 윗면에 칠한다.
 * 출처 표기는 타일 정보(TileJSON)에 들어 있어 지도 오른쪽 아래에 저절로 붙는다
 */
const NATURE_TILES_URL = 'https://tiles.openfreemap.org/planet'
const NATURE_LAYERS = ['iso-nature-wood', 'iso-nature-water', 'iso-nature-waterway', 'iso-sea-mask', 'iso-side-front'] as const
/**
 * 남한 땅 밖 전부를 덮는 면 (scripts/build-city-boundaries.mjs) — 숲·강 타일은 나라를 가리지 않아 북한·중국 땅과 바다 위 갯벌까지 칠하므로,
 * 그 위를 바다색으로 덮는다
 */
const SEA_MASK_URL = `/geo/korea-sea-mask.geojson?v=${GEO_VERSION}`
/** 숲·강을 칠할 때 지도 뒤 배경(바다)색 — 가리개와 같은 색 (OnbidMap 이 컨테이너 배경으로 쓴다) */
export const ISO_SEA = { light: LIGHT_SEA, dark: DARK_SEA }

/** 위도 36.5° (남한 가운데)에서 줌 0 의 화면 1px 가 몇 m 인지 — 지구 둘레 × cos(위도) ÷ 512 */
export const METERS_PER_PX_Z0 = (40_075_016.686 * Math.cos((36.5 * Math.PI) / 180)) / 512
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
/** 시 하나만 떠올랐을 때 그 시의 테두리 (시도가 떠오르면 안쪽 시 경계는 그리지 않는다) */
const OUTLINE: ExpressionSpecification = ['boolean', ['feature-state', 'outline'], false]
/** 그 구역 판의 화면 높이 (px) */
const SLAB: ExpressionSpecification = ['+', SLAB_PX, ['*', LIFT_PX, LIFT]]

/**
 * 2D 보기 — 위에서 똑바로 내려다본다. 판 윗면이 바닥과 같은 자리에 보이므로 선·마커·글자를 올리지 않는다.
 * 사용자가 지도 위 2D/3D 버튼으로 고른다 (store/mapViewStore). 판 높이(m)는 그대로 두어 3D 로 돌아가면 바로 떠 보인다
 */
export function isFlatView(): boolean {
  return useMapViewStore.getState().view === '2d'
}

/** 판 윗면이 바닥보다 화면에서 위로 보이는 높이 (px) — 2D 면 0 */
export function slabTopPx(): number {
  return isFlatView() ? 0 : SLAB_PX
}

/** 바닥에 그리는 선을 화면에서 px 만큼 올리려면 땅 위에서 얼마나 옮기는지 (기울어 보이는 만큼 늘린다). 2D 면 옮기지 않는다 */
function lineShift(px: number): [number, number] {
  if (isFlatView()) return [0, 0]
  return [0, -px / COS]
}

/** 3D 보기에서 판 윗면의 높이 (m) — 화면에서 늘 같은 두께라 확대할수록 낮아진다. 판 위에 입체를 직접 그릴 때 */
export function slabTopMeters(zoom: number): number {
  return ((METERS_PER_PX_Z0 / SIN) * SLAB_PX) / 2 ** zoom
}

/** 바닥 좌표에 그리는 선·점을 판 윗면에 맞추는 옮김 (line-translate·circle-translate, viewport 기준) — 판이 떠 있지 않을 때 */
export function slabShift(): [number, number] {
  return lineShift(SLAB_PX)
}

/** 아이소메트릭 지도 스타일 — 바탕 타일 없이 비어 있다 (바다는 컨테이너 배경이 비친다) */
export function isoStyle(): StyleSpecification {
  return { version: 8, sources: {}, layers: [] }
}

/** 기울기(보기에 따라)와 방향. map 을 주면 지금 방향을 그대로 — 모바일에서 두 손가락으로 돌려 둔 방향을 옮길 때 풀지 않는다 */
export function isoCamera(map?: MapLibreMap) {
  return { pitch: isFlatView() ? 0 : ISO_PITCH, bearing: map ? map.getBearing() : ISO_BEARING }
}

/** 판 윗면에 맞춰 옮겨 둔 층의 옮김 속성 — 투명한 그림자(iso-shadow)는 판과 상관없어 빼고 모두 판 윗면 높이로 */
const TRANSLATE_PROPS = ['line-translate', 'circle-translate', 'fill-translate', 'text-translate'] as const
const NOT_ON_SLAB = new Set(['iso-shadow'])

/**
 * 2D/3D 보기를 바꾸면 지도를 다시 만들지 않고 그 자리에서 — 기울기를 바꾸고, 판 윗면에 맞춰 올려 둔 선·점·글자를 다시 맞춘다.
 * 마커는 지도마다 따로 두므로 onChange 에서 다시 올린다 (slabPx 가 이미 새 보기 값을 준다). 지도가 닫히면 저절로 그만 듣는다
 */
export function watchIsoView(map: MapLibreMap, onChange?: () => void): () => void {
  const apply = () => {
    if (!map.getStyle()) return
    map.easeTo({ ...isoCamera(map), duration: 450 })
    const lineUp = lineShift(SLAB_PX)
    const textUp: [number, number] = [0, -slabTopPx()]
    for (const layer of map.getStyle().layers) {
      if (NOT_ON_SLAB.has(layer.id)) continue
      const paint = (layer as { paint?: Record<string, unknown> }).paint
      if (!paint) continue
      for (const prop of TRANSLATE_PROPS) {
        if (paint[prop] === undefined) continue
        map.setPaintProperty(layer.id, prop, prop === 'text-translate' ? textUp : lineUp)
      }
    }
    onChange?.()
  }
  const unsubscribe = useMapViewStore.subscribe((state, prev) => {
    if (state.view !== prev.view) apply()
  })
  map.once('remove', unsubscribe)
  return unsubscribe
}

type Ring = [number, number][]
interface Region {
  code: string
  name: string
  /** 시도 이름 */
  sido: string
  sidoCode: string
  bbox: [number, number, number, number]
  /** 화면에 맞출 때 쓰는 상자 — 작은 먼 섬은 뺐다 */
  fitBox: [number, number, number, number]
  rings: Ring[]
  /** 고리(섬)마다 경계 상자·넓이 */
  parts: { bbox: [number, number, number, number]; area: number }[]
}

/** 마우스를 올린(누른) 곳 — 시 하나, 또는 넓게 볼 때 시도 하나 */
export interface IsoPick {
  kind: 'city' | 'sido'
  /** 시 코드(5자리) · 시도 코드(2자리) */
  code: string
  /** 시 이름(수원시) · 시도 이름(경기도) */
  name: string
  /** 시도 이름 */
  sido: string
  /** 누르면 화면에 맞출 경계 상자 [서, 남, 동, 북] — 작은 먼 섬은 뺐다 */
  bbox: [number, number, number, number]
}

export interface IsoRegions {
  setDark(dark: boolean): void
  /** 그 좌표가 든 구역 코드 */
  regionAt(lng: number, lat: number): string | null
  /** 화면 좌표(판 윗면)에 있는 구역 — 넓게 볼 때는 시도 */
  pickAt(x: number, y: number): IsoPick | null
  /** 시 코드로 그 시군구 — 점을 눌러 그 점이 든 시군구로 옮겨 갈 때 */
  cityPick(code: string): IsoPick | null
  /** 시군구 전부 — 이름으로 찾을 때 (구가 나뉜 시는 시 하나) */
  cities(): IsoPick[]
  /** 지금 그 구역이 떠 있는 정도 (0~1) */
  liftOf(code: string | null): number
  /** 판이 오르내릴 때마다 — 마커를 판 높이에 맞춰 옮긴다 */
  onLift(listener: (moving: ReadonlySet<string>) => void): void
  /** 히트맵 — 물건 좌표를 시마다 세어 많을수록 윗면을 짙은 주황으로 */
  setHeat(points: readonly [number, number][]): void
  /** 그 시의 히트맵 물건 수 */
  countOf(code: string): number
  /** 그 시군구를 화면에 맞출 경계 상자 (작은 먼 섬은 뺐다) */
  fitBoxOf(code: string): [number, number, number, number] | null
  /** 시도(이름)·지도 판의 시(코드)의 테두리 — 고른 곳을 짙게 그을 때. 구가 나뉜 시의 구는 없다 */
  borderOf(kind: 'sido' | 'city', key: string): GeoJSON.MultiLineString | null
  /**
   * 검색 지역들("시도", "시도>시군구", "시도>시군구>읍면동")을 다 담는 경계 상자 — 못 찾은 지역은 뺀다, 하나도 못 찾으면 null.
   * 읍면동은 경계가 없어 그 시군구로 본다
   */
  boxOfAreas(paths: readonly string[]): [number, number, number, number] | null
  /**
   * 가까이 확대했는지(축척 1km/2km 이하) — 그러면 시 경계를 시도 경계처럼 진하게, 그 안의 읍면동 경계를 예전 시 경계처럼 긋는다.
   * 이때는 마우스를 올린 시를 띄우지 않는다 (떠오른 판이 바닥의 읍면동 선을 덮으므로) — 테두리만 강조
   */
  setNear(near: boolean): void
  /** 판을 띄우지 않기 — 철도 노선도를 켰을 때. 노선은 바닥 높이에 그려 떠오른 판과 어긋나므로 테두리만 강조한다 */
  setFlat(flat: boolean): void
  /**
   * 땅 덮개 — 확대했을 때(축척 2.5km/5km 이하) 주황 히트맵 대신 숲·풀밭·강·호수를 칠한다.
   * 칠한 것은 바닥 높이에 그려 떠오른 판과 어긋나므로 이때도 판은 띄우지 않고 테두리만 강조한다
   */
  setNature(nature: boolean): void
  destroy(): void
}

type GeoSet = [GeoJSON.FeatureCollection, GeoJSON.FeatureCollection, GeoJSON.FeatureCollection, GeoJSON.FeatureCollection]
let geoCache: Promise<GeoSet> | null = null
/** 경계 네 파일 — 지도를 다시 열어도 한 번만 받는다 (실패하면 다음에 다시) */
function loadGeo(): Promise<GeoSet> {
  if (!geoCache) {
    const get = (u: string) =>
      fetch(u).then((r) => {
        if (!r.ok) throw new Error(`${u} ${r.status}`)
        return r.json() as Promise<GeoJSON.FeatureCollection>
      })
    const p = Promise.all([get(CITY_URL), get(SIDO_URL), get(OUTLINE_URL), get(SIDO_AREA_URL)])
    p.catch(() => (geoCache = null))
    geoCache = p
  }
  return geoCache
}

let emdCache: Promise<GeoJSON.FeatureCollection> | null = null
/** 읍면동 경계선 — 처음 가까이 확대할 때 한 번만 받는다 (실패하면 다음에 다시) */
function loadEmd(): Promise<GeoJSON.FeatureCollection> {
  if (!emdCache) {
    const p = fetch(EMD_URL).then((r) => {
      if (!r.ok) throw new Error(`${EMD_URL} ${r.status}`)
      return r.json() as Promise<GeoJSON.FeatureCollection>
    })
    p.catch(() => (emdCache = null))
    emdCache = p
  }
  return emdCache
}

/** 시 경계선 굵기 — 평소 (가까이 확대하면 시도 경계 굵기로) */
const CITY_LINE_WIDTH: ExpressionSpecification = ['interpolate', ['linear'], ['zoom'], 6, 0.6, 10, 1]
const SIDO_LINE_WIDTH: ExpressionSpecification = ['interpolate', ['linear'], ['zoom'], 6, 1, 10, 1.6]
/** 가까이 확대했을 때 시 경계 굵기 */
const CITY_NEAR_LINE_WIDTH = 2
/** 읍면동 경계 굵기 — 시 경계(2)보다 가늘게 */
const EMD_LINE_WIDTH = 1.2

/**
 * 지도에 시 단위 판을 올린다. 스타일이 다 읽힌 뒤(load) 부른다.
 * @param onHover 마우스를 올린 구역 (이름) — 없으면 null
 * @param onReady 경계를 받아 판을 올린 뒤
 */
export function setupIsoRegions(
  map: MapLibreMap,
  dark: boolean,
  onHover: (pick: IsoPick | null) => void,
  /** 경계를 받아 판을 올린 뒤 — 그 전에는 regionAt 이 늘 null 이다 */
  onReady?: () => void,
): IsoRegions {
  let palette = dark ? DARK : LIGHT
  let regions: Region[] = []
  /** 시도 코드 → 이름·경계 상자·그 시도의 시 코드들 */
  const sidos = new Map<string, { name: string; bbox: [number, number, number, number]; cities: string[] }>()
  /** 시도 테두리 — 처음 고를 때 만든다 (borderOf) */
  const sidoBorders = new Map<string, GeoJSON.MultiLineString | null>()
  /**
   * 시도 화면 밖에 따로 떨어진 시군구 — 시도를 눌러 맞춘 상자(작은 먼 섬은 뺐다)와 겹치지 않는 시군구. 지금은 울릉군 하나.
   * 넓게 볼 때도 시도로 묶지 않고 그 시군구 하나로 떠오르고, 누르면 그 시군구로 따로 확대한다
   * (경상북도를 누르면 울릉도가 화면에 들지 않아, 울릉도를 눌러도 본토만 보였다)
   */
  const detached = new Set<string>()
  /** 히트맵 — 시 코드 → 물건 수. 경계를 받기 전에 온 좌표는 받은 뒤 센다 */
  let counts = new Map<string, number>()
  let pendingHeat: readonly [number, number][] | null = null
  const lifts = new Map<string, number>()
  const targets = new Map<string, number>()
  const listeners: ((moving: ReadonlySet<string>) => void)[] = []
  /** 떠오른 것 — 'c:41110'(시) · 's:41'(시도) */
  let hovered: string | null = null
  let frame = 0
  let destroyed = false
  /** 가까이 확대했는지 — 읍면동 경계를 긋고 시 경계를 진하게, 마우스를 올린 시는 띄우지 않는다 */
  let near = false
  /** 판을 띄우지 않는지 — 철도 노선도를 켰을 때 */
  let flat = false
  /** 히트맵 대신 숲·물을 칠하는지 */
  let nature = false

  map.setVerticalFieldOfView(ISO_FOV)
  map.setLight({ anchor: 'viewport', color: '#ffffff', intensity: 0.28, position: [1.2, 200, 40] })

  const addLayers = (
    city: GeoJSON.FeatureCollection,
    sido: GeoJSON.FeatureCollection,
    outline: GeoJSON.FeatureCollection,
    sidoArea: GeoJSON.FeatureCollection,
  ) => {
    map.addSource('iso-city', { type: 'geojson', data: city, promoteId: 'code' })
    map.addSource('iso-sido', { type: 'geojson', data: sido })
    map.addSource('iso-outline', { type: 'geojson', data: outline })
    map.addSource('iso-sido-area', { type: 'geojson', data: sidoArea, promoteId: 'sido' })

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
        'fill-extrusion-color': topPaint(palette.top),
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
        'line-color': near ? palette.cityNear : palette.line,
        'line-width': near ? CITY_NEAR_LINE_WIDTH : CITY_LINE_WIDTH,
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
        'line-width': SIDO_LINE_WIDTH,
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
        'fill-extrusion-color': topPaint(palette.topHover),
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
        'line-opacity': ['case', OUTLINE, 1, 0],
        'line-translate': lineShift(SLAB_PX),
        'line-translate-anchor': 'viewport',
      },
    })
    // 떠오른 시도의 테두리
    map.addLayer({
      id: 'iso-hover-sido-line',
      type: 'line',
      source: 'iso-sido-area',
      paint: {
        'line-color': palette.lineHover,
        'line-width': 1.8,
        'line-opacity': ['case', HOVER, 1, 0],
        'line-translate': lineShift(SLAB_PX),
        'line-translate-anchor': 'viewport',
      },
    })
  }

  /**
   * 윗면 색 — 평소는 히트맵, 확대하면(nature) 히트맵 없이 빈 땅 색 (그 위에 숲·물을 칠한다).
   * 빈 땅 색도 feature-state 를 읽는 식으로 둔다 — 글자 하나로 바꾸면, 타일을 다시 만들기 전에 heat 가 바뀔 때 MapLibre 가 오류를 낸다
   */
  const topPaint = (base: string): ExpressionSpecification => topColor(base, nature ? base : palette.heat)
  const natureColor = (): ExpressionSpecification => ['match', ['get', 'class'], 'wood', palette.wood, palette.grass]

  /**
   * 숲·풀밭·물을 판 윗면에 칠한다 — 처음이면 타일 소스와 층을 만든다. 읍면동·시 경계선 아래, 판 윗면 위에.
   * 바다(ocean)는 칠하지 않는다 — 바다는 판 밖이라 컨테이너 배경이 비친다.
   * 그 위에 남한 땅 밖을 바다색으로 덮는 가리개를 깐다 (북한 땅·바다 위 갯벌의 숲·물을 가린다). 가리개는 판 윗면 높이라
   * 남쪽 해안의 판 옆면까지 덮으므로, 옆면을 가리개 위에 한 번 더 그린다 (iso-side-front — 윗면은 깊이 검사로 가려진다)
   */
  const showNature = () => {
    if (map.getLayer('iso-nature-wood')) {
      for (const id of NATURE_LAYERS) map.setLayoutProperty(id, 'visibility', 'visible')
      return
    }
    if (!map.getLayer('iso-line')) return
    if (!map.getSource('iso-nature')) map.addSource('iso-nature', { type: 'vector', url: NATURE_TILES_URL })
    const before = map.getLayer('iso-emd-line') ? 'iso-emd-line' : 'iso-line'
    const shift = { translate: lineShift(SLAB_PX), anchor: 'viewport' as const }
    map.addLayer(
      {
        id: 'iso-nature-wood',
        type: 'fill',
        source: 'iso-nature',
        'source-layer': 'landcover',
        filter: ['match', ['get', 'class'], ['wood', 'grass', 'wetland'], true, false],
        paint: { 'fill-color': natureColor(), 'fill-translate': shift.translate, 'fill-translate-anchor': shift.anchor },
      },
      before,
    )
    map.addLayer(
      {
        id: 'iso-nature-water',
        type: 'fill',
        source: 'iso-nature',
        'source-layer': 'water',
        filter: ['!=', ['get', 'class'], 'ocean'],
        paint: { 'fill-color': palette.water, 'fill-translate': shift.translate, 'fill-translate-anchor': shift.anchor },
      },
      before,
    )
    map.addLayer(
      {
        id: 'iso-nature-waterway',
        type: 'line',
        source: 'iso-nature',
        'source-layer': 'waterway',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': palette.waterway,
          // 강은 굵게, 하천·개천은 가늘게
          'line-width': ['match', ['get', 'class'], 'river', 2.2, 'canal', 1.6, 1],
          'line-translate': shift.translate,
          'line-translate-anchor': shift.anchor,
        },
      },
      before,
    )
    map.addSource('iso-sea-mask', { type: 'geojson', data: SEA_MASK_URL })
    map.addLayer(
      {
        id: 'iso-sea-mask',
        type: 'fill',
        source: 'iso-sea-mask',
        paint: { 'fill-color': palette.sea, 'fill-translate': shift.translate, 'fill-translate-anchor': shift.anchor },
      },
      before,
    )
    map.addLayer(
      {
        id: 'iso-side-front',
        type: 'fill-extrusion',
        source: 'iso-city',
        paint: {
          'fill-extrusion-color': palette.side,
          'fill-extrusion-height': heightAt(['-', SLAB, CAP_PX]),
          'fill-extrusion-base': 0,
          'fill-extrusion-vertical-gradient': true,
        },
      },
      before,
    )
  }

  /** 읍면동 경계선을 보인다 — 처음이면 받아서 층을 만든다 (시 경계선 아래에 — 시 경계가 그 위로 진하게 보이게) */
  const showEmd = () => {
    if (map.getLayer('iso-emd-line')) {
      map.setLayoutProperty('iso-emd-line', 'visibility', 'visible')
      return
    }
    loadEmd()
      .then((emd) => {
        if (destroyed || !map.getLayer('iso-line') || map.getLayer('iso-emd-line')) return
        map.addSource('iso-emd', { type: 'geojson', data: emd })
        map.addLayer(
          {
            id: 'iso-emd-line',
            type: 'line',
            source: 'iso-emd',
            layout: { visibility: near ? 'visible' : 'none' },
            paint: {
              'line-color': palette.emd,
              'line-width': EMD_LINE_WIDTH,
              'line-translate': lineShift(SLAB_PX),
              'line-translate-anchor': 'viewport',
            },
          },
          'iso-line',
        )
      })
      .catch(() => {
        // 못 받으면 읍면동 선 없이 — 다음에 가까이 확대할 때 다시
      })
  }

  const applyPalette = () => {
    if (!map.getLayer('iso-side')) return
    map.setPaintProperty('iso-shadow', 'line-color', palette.shadow)
    map.setPaintProperty('iso-side', 'fill-extrusion-color', palette.side)
    map.setPaintProperty('iso-hover-side', 'fill-extrusion-color', palette.side)
    map.setPaintProperty('iso-top', 'fill-extrusion-color', topPaint(palette.top))
    map.setPaintProperty('iso-hover-top', 'fill-extrusion-color', topPaint(palette.topHover))
    if (map.getLayer('iso-nature-wood')) {
      map.setPaintProperty('iso-nature-wood', 'fill-color', natureColor())
      map.setPaintProperty('iso-nature-water', 'fill-color', palette.water)
      map.setPaintProperty('iso-nature-waterway', 'line-color', palette.waterway)
      map.setPaintProperty('iso-sea-mask', 'fill-color', palette.sea)
      map.setPaintProperty('iso-side-front', 'fill-extrusion-color', palette.side)
    }
    map.setPaintProperty('iso-line', 'line-color', near ? palette.cityNear : palette.line)
    if (map.getLayer('iso-emd-line')) map.setPaintProperty('iso-emd-line', 'line-color', palette.emd)
    map.setPaintProperty('iso-sido', 'line-color', palette.sido)
    map.setPaintProperty('iso-hover-line', 'line-color', palette.lineHover)
    map.setPaintProperty('iso-hover-sido-line', 'line-color', palette.lineHover)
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
    shiftHoverLines()
    for (const l of listeners) l(moving)
    frame = targets.size > 0 ? requestAnimationFrame(step(now)) : 0
  }
  const eased = (code: string) => 1 - (1 - (lifts.get(code) ?? 0)) ** 3
  const animate = () => {
    if (!frame) frame = requestAnimationFrame(step(performance.now()))
  }

  /** 떠오른 것의 시 코드들 */
  const citiesOf = (key: string | null): string[] =>
    !key ? [] : key.startsWith('s:') ? (sidos.get(key.slice(2))?.cities ?? []) : [key.slice(2)]
  /** 떠오른 것이 지금 떠 있는 정도 — 함께 오르내리므로 첫 시로 본다 */
  function hoveredLift() {
    const first = citiesOf(hovered)[0]
    return first ? eased(first) : 0
  }
  /** 테두리는 바닥에 그리므로 떠오른 만큼 따라 올린다 */
  function shiftHoverLines() {
    if (!hovered) return
    const shift = lineShift(SLAB_PX + LIFT_PX * hoveredLift())
    map.setPaintProperty(hovered.startsWith('s:') ? 'iso-hover-sido-line' : 'iso-hover-line', 'line-translate', shift)
  }

  const setHovered = (key: string | null) => {
    if (key === hovered) return
    if (hovered) {
      for (const code of citiesOf(hovered)) {
        map.setFeatureState({ source: 'iso-city', id: code }, { hover: false, outline: false })
        targets.set(code, 0)
      }
      if (hovered.startsWith('s:')) map.setFeatureState({ source: 'iso-sido-area', id: hovered.slice(2) }, { hover: false })
    }
    hovered = key
    if (key) {
      const sido = key.startsWith('s:')
      for (const code of citiesOf(key)) {
        // 가까이 확대했을 때는 띄우지 않고 테두리만 — 떠오른 판이 바닥에 그린 읍면동 경계를 덮는다. 노선도를 켰을 때도 (노선이 판과 어긋난다)
        if (near || flat || nature) {
          map.setFeatureState({ source: 'iso-city', id: code }, { hover: false, outline: !sido })
          continue
        }
        map.setFeatureState({ source: 'iso-city', id: code }, { hover: true, outline: !sido })
        targets.set(code, 1)
      }
      if (sido) map.setFeatureState({ source: 'iso-sido-area', id: key.slice(2) }, { hover: true })
      shiftHoverLines()
    }
    onHover(pickOf(key))
    map.getCanvas().style.cursor = key ? 'pointer' : ''
    animate()
  }

  const pickOf = (key: string | null): IsoPick | null => {
    if (!key) return null
    if (key.startsWith('s:')) {
      const s = sidos.get(key.slice(2))
      return s ? { kind: 'sido', code: key.slice(2), name: s.name, sido: s.name, bbox: s.bbox } : null
    }
    const r = regions.find((x) => x.code === key.slice(2))
    return r ? { kind: 'city', code: r.code, name: r.name, sido: r.sido, bbox: r.fitBox } : null
  }

  /** 시마다 세어 제곱근 눈금으로 0~1 — 한두 건인 시는 아주 옅게, 가장 많은 시가 가장 짙다 */
  const applyHeat = (points: readonly [number, number][]) => {
    const next = new Map<string, number>()
    for (const [lng, lat] of points) {
      const code = regionAt(lng, lat)
      if (code) next.set(code, (next.get(code) ?? 0) + 1)
    }
    counts = next
    const max = Math.max(0, ...next.values())
    for (const r of regions) {
      const n = next.get(r.code) ?? 0
      map.setFeatureState({ source: 'iso-city', id: r.code }, { heat: max > 0 ? Math.sqrt(n / max) : 0 })
    }
  }

  /**
   * 화면 좌표 → 떠오를 것의 키 (넓게 볼 때는 시도).
   * 판 윗면은 바닥보다 떠 있어 마우스 아래의 바닥 좌표가 판 높이만큼 어긋난다 — 그만큼 아래를 본다
   */
  const keyAt = (x: number, y: number): string | null => {
    const ground = map.unproject([x, y + slabPx(hoveredLift())])
    const code = regionAt(ground.lng, ground.lat)
    if (!code) return null
    if (!isWideMap(map) || detached.has(code)) return `c:${code}`
    const r = regions.find((c) => c.code === code)
    return r ? `s:${r.sidoCode}` : null
  }

  const onMove = (e: MapLayerMouseEvent) => setHovered(keyAt(e.point.x, e.point.y))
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
    .then(([city, sido, outline, sidoArea]) => {
      if (destroyed) return
      regions = city.features.map(toRegion).filter((r): r is Region => r != null)
      for (const f of sidoArea.features) {
        const p = f.properties as { sido?: string; sidonm?: string } | null
        if (p?.sido) {
          sidos.set(p.sido, { name: p.sidonm ?? '', bbox: [Infinity, Infinity, -Infinity, -Infinity], cities: [] })
        }
      }
      // 시도의 경계 상자 — 그 시들의 고리(섬 하나하나)를 합치되, 시도 전체 넓이의 2% 도 안 되는 작은 섬은 뺀다.
      // 울릉도·독도(경북)나 남해 섬들까지 넣으면 상자가 바다로 늘어나 본토가 작게 보인다
      const total = new Map<string, number>()
      for (const r of regions) {
        for (const part of r.parts) total.set(r.sidoCode, (total.get(r.sidoCode) ?? 0) + part.area)
      }
      for (const r of regions) {
        const s = sidos.get(r.sidoCode)
        if (!s) continue
        s.cities.push(r.code)
        const min = (total.get(r.sidoCode) ?? 0) * 0.02
        for (const { bbox, area } of r.parts) {
          if (area < min) continue
          s.bbox = [
            Math.min(s.bbox[0], bbox[0]),
            Math.min(s.bbox[1], bbox[1]),
            Math.max(s.bbox[2], bbox[2]),
            Math.max(s.bbox[3], bbox[3]),
          ]
        }
      }
      for (const r of regions) {
        const s = sidos.get(r.sidoCode)
        if (s && !overlaps(r.fitBox, s.bbox)) detached.add(r.code)
      }
      addLayers(city, sido, outline, sidoArea)
      if (near) showEmd()
      if (nature) showNature()
      if (pendingHeat) applyHeat(pendingHeat)
      pendingHeat = null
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
    pickAt: (x, y) => pickOf(keyAt(x, y)),
    cityPick: (code) => pickOf(`c:${code}`),
    cities: () => regions.flatMap((r) => pickOf(`c:${r.code}`) ?? []),
    liftOf: (code) => (code ? eased(code) : 0),
    onLift: (l) => listeners.push(l),
    setHeat(points) {
      if (map.getSource('iso-city')) applyHeat(points)
      else pendingHeat = points
    },
    countOf: (code) => counts.get(code) ?? 0,
    fitBoxOf: (code) => regions.find((r) => r.code === code)?.fitBox ?? null,
    borderOf(kind, key) {
      if (kind === 'sido') {
        // 시도 경계 파일은 더 성글게 줄인 것이라 시군구 테두리와 어긋나 두 줄로 보인다 — 시들의 고리를 합친다
        if (!sidoBorders.has(key)) sidoBorders.set(key, outerBorder(regions.filter((r) => r.sido === key).map((r) => ({ type: 'Polygon', coordinates: r.rings }))))
        return sidoBorders.get(key) ?? null
      }
      const city = regions.find((r) => r.code === key)
      return city ? { type: 'MultiLineString', coordinates: city.rings } : null
    },
    boxOfAreas(paths) {
      const boxes: [number, number, number, number][] = []
      for (const path of paths) {
        const [sd, sgg] = path.split('>').map((v) => v.trim())
        const sido = [...sidos.values()].find((s) => s.name === sd)
        if (!sido) continue
        if (!sgg) {
          boxes.push(sido.bbox)
          continue
        }
        // 물건의 시군구 이름은 일반구까지 적힌다("수원시 장안구") — 경계는 시 하나("수원시")로 합쳐 두었다
        const cities = regions.filter((r) => r.sido === sd && (r.name === sgg || sgg.startsWith(`${r.name} `)))
        if (cities.length > 0) for (const c of cities) boxes.push(c.fitBox)
        else boxes.push(sido.bbox) // 이름이 바뀐 시군구 등 — 시도로라도
      }
      return boxes.length > 0 ? unionBox(boxes.map((bbox) => ({ bbox }))) : null
    },
    setFlat(next) {
      if (next === flat) return
      flat = next
      // 떠 있던 구역을 내려놓고 다시 고른다
      const was = hovered
      setHovered(null)
      if (was) setHovered(was)
    },
    setNear(next) {
      if (next === near) return
      near = next
      // 떠 있던 시는 내려놓고 다시 고른다 (가까이서는 띄우지 않는다)
      const was = hovered
      setHovered(null)
      if (was && !was.startsWith('s:')) setHovered(was)
      if (!map.getLayer('iso-line')) return // 경계를 아직 못 받았으면 addLayers 가 near 를 보고 그린다
      map.setPaintProperty('iso-line', 'line-color', near ? palette.cityNear : palette.line)
      map.setPaintProperty('iso-line', 'line-width', near ? CITY_NEAR_LINE_WIDTH : CITY_LINE_WIDTH)
      if (!near) {
        if (map.getLayer('iso-emd-line')) map.setLayoutProperty('iso-emd-line', 'visibility', 'none')
        return
      }
      showEmd()
    },
    setNature(next) {
      if (next === nature) return
      nature = next
      // 떠 있던 구역을 내려놓고 다시 고른다 (칠하는 동안은 띄우지 않는다)
      const was = hovered
      setHovered(null)
      if (was) setHovered(was)
      if (!map.getLayer('iso-top')) return // 경계를 아직 못 받았으면 addLayers·load 가 nature 를 보고 그린다
      map.setPaintProperty('iso-top', 'fill-extrusion-color', topPaint(palette.top))
      map.setPaintProperty('iso-hover-top', 'fill-extrusion-color', topPaint(palette.topHover))
      if (nature) showNature()
      else for (const id of NATURE_LAYERS) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'none')
    },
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
  if (isFlatView()) return 0
  return SLAB_PX + LIFT_PX * lift
}

function toRegion(f: GeoJSON.Feature): Region | null {
  const p = f.properties as { code?: string; name?: string; sido?: string; sidonm?: string } | null
  if (!p?.code || !f.geometry) return null
  const rings: Ring[] =
    f.geometry.type === 'Polygon'
      ? (f.geometry.coordinates as Ring[])
      : f.geometry.type === 'MultiPolygon'
        ? (f.geometry.coordinates as Ring[][]).flat()
        : []
  if (rings.length === 0) return null
  const parts = rings.map(ringPart)
  const bbox = unionBox(parts)
  // 화면에 맞출 상자 — 시 넓이의 2% 도 안 되는 먼 섬(옹진군·신안군의 작은 섬 등)은 빼야 본토가 작아지지 않는다
  const total = parts.reduce((sum, q) => sum + q.area, 0)
  const fitBox = unionBox(parts.filter((q) => q.area >= total * 0.02))
  return { code: p.code, name: p.name ?? '', sido: p.sidonm ?? '', sidoCode: p.sido ?? '', bbox, fitBox, rings, parts }
}

/** 두 경계 상자 [서, 남, 동, 북] 가 겹치는지 */
function overlaps(a: [number, number, number, number], b: [number, number, number, number]): boolean {
  return a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3]
}

function unionBox(parts: { bbox: [number, number, number, number] }[]): [number, number, number, number] {
  return [
    Math.min(...parts.map((q) => q.bbox[0])),
    Math.min(...parts.map((q) => q.bbox[1])),
    Math.max(...parts.map((q) => q.bbox[2])),
    Math.max(...parts.map((q) => q.bbox[3])),
  ]
}

/** 고리 하나의 경계 상자와 넓이 (경위도 제곱 — 같은 시도 안에서 크기를 견주는 데만 쓴다) */
function ringPart(ring: Ring): { bbox: [number, number, number, number]; area: number } {
  let w = Infinity
  let s = Infinity
  let e = -Infinity
  let n = -Infinity
  let twice = 0
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x, y] = ring[i]
    if (x < w) w = x
    if (x > e) e = x
    if (y < s) s = y
    if (y > n) n = y
    twice += ring[j][0] * y - x * ring[j][1]
  }
  return { bbox: [w, s, e, n], area: Math.abs(twice) / 2 }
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

/**
 * 처음 열 때 화면에 맞출 대한민국 끝점들 (본토 해안 끝, 서해 끝 섬, 제주, 울릉도) [경도, 위도].
 * 지도가 돌아가 있어(아이소메트릭) 네모 범위로 맞추면 모서리가 튀어나와 땅이 작아지므로, 실제 땅 끝으로 맞춘다
 */
export const KOREA_EXTREMES: [number, number][] = [
  [124.65, 37.95], // 백령도
  [125.1, 34.07], // 가거도
  [130.9, 37.5], // 울릉도
  [126.1, 37.75], // 강화
  [127.3, 38.3], // 철원
  [128.4, 38.6], // 고성(강원 북단)
  [129.45, 37.2], // 삼척
  [129.6, 36.0], // 포항 호미곶
  [129.2, 35.1], // 부산
  [127.8, 34.5], // 여수·남해
  [126.3, 34.3], // 진도
  [126.1, 36.7], // 태안
  [126.15, 33.3], // 제주 서쪽
  [126.55, 33.15], // 제주 남쪽(서귀포)
  [126.95, 33.45], // 제주 동쪽(성산)
]
/** 땅 끝과 지도 테두리 사이 여백 — 지도 짧은 변의 이만큼 (위쪽 북단까지 여유 있게 보이게) */
const KOREA_FIT_PAD_RATIO = 0.08

/**
 * 대한민국 땅 끝점들이 지도에 여백을 두고 다 들어오게 — 화면에 찍힌 끝점들의 폭·높이를 재서 배율과 가운데를 맞춘다.
 * 기울어진 지도라 한 번에 딱 맞지 않아 세 번 잰다(두 번째부터 거의 그대로). 판이 떠 있는 높이만큼 위쪽 여백을 더 둔다
 */
export function fitKorea(map: MapLibreMap) {
  const { clientWidth: w, clientHeight: h } = map.getContainer()
  if (w === 0 || h === 0) return
  const pad = Math.max(16, Math.round(Math.min(w, h) * KOREA_FIT_PAD_RATIO))
  for (let pass = 0; pass < 3; pass++) {
    const pts = KOREA_EXTREMES.map((p) => map.project(p))
    const minX = Math.min(...pts.map((p) => p.x))
    const maxX = Math.max(...pts.map((p) => p.x))
    const minY = Math.min(...pts.map((p) => p.y)) - slabTopPx()
    const maxY = Math.max(...pts.map((p) => p.y))
    const scale = Math.min((w - 2 * pad) / (maxX - minX), (h - 2 * pad) / (maxY - minY))
    const mid = map.unproject([(minX + maxX) / 2, (minY + maxY) / 2])
    map.jumpTo({ center: mid, zoom: map.getZoom() + Math.log2(scale) })
  }
}

/** 지도에 적는 이름 — 영어 모드면 로마자 이름이 있는 것은 그것으로 */
export const MAP_NAME: ExpressionSpecification = isEnglish() ? ['coalesce', ['get', 'name:en'], ['get', 'name:latin'], ['get', 'name']] : ['coalesce', ['get', 'name:ko'], ['get', 'name']]

/** 지명 글꼴 — 영문·숫자만 받는다. 한글은 지도가 브라우저 글꼴로 직접 그린다 (localIdeographFontFamily) */
const PLACE_GLYPHS = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf'
const PLACE_COLOR = { light: { text: '#3f3f46', halo: '#ffffffd9' }, dark: { text: '#e7e5e4', halo: '#1c1b1ad9' } }

/** 남한 땅(을 조금 부풀려 줄인 모양) — 지명을 남한 것만 남기는 데 쓴다 (한 번 받아 둔다) */
let southKoreaShape: Promise<GeoJSON.MultiPolygon | null> | null = null
function loadSouthKoreaShape(): Promise<GeoJSON.MultiPolygon | null> {
  southKoreaShape ??= fetch(LABEL_AREA_URL)
    .then((r) => (r.ok ? (r.json() as Promise<GeoJSON.FeatureCollection>) : null))
    .then((fc) => {
      if (!fc) return null
      const coordinates: GeoJSON.Position[][][] = []
      for (const f of fc.features) {
        const g = f.geometry
        if (g.type === 'Polygon') coordinates.push(g.coordinates)
        else if (g.type === 'MultiPolygon') coordinates.push(...g.coordinates)
      }
      return { type: 'MultiPolygon' as const, coordinates }
    })
    .catch(() => null)
  return southKoreaShape
}

const PLACE_CLASSES: ExpressionSpecification = ['match', ['get', 'class'], ['city', 'town', 'village', 'suburb', 'quarter', 'neighbourhood', 'hamlet'], true, false]

/**
 * 지명(시·읍·면·동·마을 이름)을 한글로 판 윗면에 얹는다 — 상세 화면 위치 지도에만 (createIsoMap placeLabels).
 * OpenFreeMap 타일의 place 층, 이름은 name:ko 가 있으면 그것, 없으면 name (국내 OSM 은 대개 한글).
 * 남한 땅(LABEL_AREA_URL) 안의 지명만 —북한·중국·일본 지명은 판이 없는 바다·회색 땅 위에 떠 어수선하므로 뺀다.
 * place 층에는 나라 표시가 없어 위치로 거른다(within). 남한 모양을 받기 전에는 아무 지명도 보이지 않게 숨겨 둔다.
 * 스타일이 다 읽힌 뒤(load) 부른다. 돌려준 setDark 로 다크 모드 색을, setShown 으로 보이기를 바꾼다
 * (아파트 시세처럼 넓게도 보는 지도는 확대했을 때만 — 전국에 지명이 다 뜨면 어수선하다).
 */
export interface IsoPlaceLabels {
  setDark(dark: boolean): void
  setShown(shown: boolean): void
}

export function addIsoPlaceLabels(map: MapLibreMap, dark: boolean, shown = true): IsoPlaceLabels {
  /** 남한 모양을 받아 거를 수 있게 됐는지 — 그 전에는 숨긴다 */
  let ready = false
  let show = shown
  const apply = () => {
    try {
      if (map.getLayer('iso-place-label')) map.setLayoutProperty('iso-place-label', 'visibility', ready && show ? 'visible' : 'none')
    } catch {
      // 닫힌 지도 — 할 일 없음
    }
  }
  map.setGlyphs(PLACE_GLYPHS)
  if (!map.getSource('iso-nature')) map.addSource('iso-nature', { type: 'vector', url: NATURE_TILES_URL })
  const c = dark ? PLACE_COLOR.dark : PLACE_COLOR.light
  map.addLayer({
    id: 'iso-place-label',
    type: 'symbol',
    source: 'iso-nature',
    'source-layer': 'place',
    filter: PLACE_CLASSES,
    layout: {
      visibility: 'none',
      'text-field': MAP_NAME,
      'text-font': ['Noto Sans Regular'],
      'text-size': ['match', ['get', 'class'], 'city', 15, 'town', 14, ['village', 'suburb'], 13, 12],
      'text-max-width': 8,
      'text-padding': 4,
    },
    // 판 윗면 높이만큼 올린다 (글자는 화면을 보고 서 있어 화면 px 그대로)
    paint: { 'text-color': c.text, 'text-halo-color': c.halo, 'text-halo-width': 1.4, 'text-translate': [0, -slabTopPx()], 'text-translate-anchor': 'viewport' },
  })
  void loadSouthKoreaShape().then((shape) => {
    // 모양을 못 받았으면 지명을 아예 띄우지 않는다 (북한 지명이 섞이는 것보다 낫다)
    if (!shape) return
    try {
      // 지도가 그새 닫혔으면 그만 (닫힌 지도는 스타일이 없어 getLayer 가 던질 수 있다)
      if (!map.getLayer('iso-place-label')) return
      map.setFilter('iso-place-label', ['all', PLACE_CLASSES, ['within', shape]])
      ready = true
      apply()
    } catch {
      // 닫힌 지도 — 할 일 없음
    }
  })
  return {
    setDark(next) {
      if (!map.getLayer('iso-place-label')) return
      const p = next ? PLACE_COLOR.dark : PLACE_COLOR.light
      map.setPaintProperty('iso-place-label', 'text-color', p.text)
      map.setPaintProperty('iso-place-label', 'text-halo-color', p.halo)
    },
    setShown(next) {
      if (next === show) return
      show = next
      apply()
    },
  }
}

/** 건물·길 — 판 위 시가지. 많이 확대했을 때(축척 500m 이하)만 보인다 (createIsoMap streets) */
export interface IsoStreets {
  setVisible(visible: boolean): void
  setDark(dark: boolean): void
  /** 2D/3D 를 바꾸면 — 3D 는 건물을 높이만큼 세우고, 2D 는 바닥 모양만 (스르륵 솟고 내려앉는다) */
  applyView(): void
}

const STREET_LAYERS = ['iso-street', 'iso-building', 'iso-street-name'] as const
/**
 * 다크는 판 윗면(#3a3734)보다 확실히 밝게 — 예전 건물 #4d4844·골목 #4a4642 는 판 윗면과 거의 같아
 * 3D 로 세운 건물도 길도 판에 묻혀 안 보였다
 */
const STREET_COLOR = {
  light: { minor: '#e6e0d9', major: '#d9d0c6', motorway: '#e6c7a6', building: '#e2dcd5', text: '#57534e', halo: '#ffffffd9' },
  dark: { minor: '#57524c', major: '#6a635c', motorway: '#86684f', building: '#6f6861', text: '#d6d3d1', halo: '#1c1b1ad9' },
}
/** 높이를 모르는 건물 (m) */
export const BUILDING_DEFAULT_M = 6
/** 2D 에서 건물 윗면을 판 윗면보다 이만큼(m)만 — 평면으로 보이되 판에 묻히지 않게 */
const BUILDING_FLAT_M = 0.3

/**
 * 판 윗면 위에 올린 높이 (m) — 판 두께(heightAt(SLAB_PX))는 줌마다 다른 m 라 줌 보간의 양 끝에 같은 값을 더한다
 * (줌 식은 맨 바깥 interpolate 의 입력으로만 쓸 수 있다)
 */
function onSlab(extra: ExpressionSpecification | number): ExpressionSpecification {
  const k = METERS_PER_PX_Z0 / SIN
  return ['interpolate', ['exponential', 0.5], ['zoom'], 0, ['+', k * SLAB_PX, extra], MAX_Z, ['+', (k / 2 ** MAX_Z) * SLAB_PX, extra]]
}

/**
 * 건물(바닥 모양·높이)과 길(큰 길은 굵게, 골목은 가늘게, 큰 길 이름) — OpenFreeMap 타일(OpenMapTiles 스키마)의 building · transportation · transportation_name.
 * 길은 숲·강처럼 판 윗면 높이로 올려 긋고, 건물은 판 윗면 위에 세운다 (3D 는 높이만큼, 2D 는 바닥 모양만).
 * 판 경계(iso-line)를 받은 뒤에 부른다. 처음에는 숨겨 둔다
 */
export function addIsoStreets(map: MapLibreMap, dark: boolean): IsoStreets {
  if (!map.getSource('iso-nature')) map.addSource('iso-nature', { type: 'vector', url: NATURE_TILES_URL })
  map.setGlyphs(PLACE_GLYPHS)
  const before = map.getLayer('iso-emd-line') ? 'iso-emd-line' : map.getLayer('iso-line') ? 'iso-line' : undefined
  let c = dark ? STREET_COLOR.dark : STREET_COLOR.light
  const roadClass = ['get', 'class'] as ExpressionSpecification
  map.addLayer(
    {
      id: 'iso-street',
      type: 'line',
      source: 'iso-nature',
      'source-layer': 'transportation',
      filter: ['match', roadClass, ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service'], true, false],
      layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': ['match', roadClass, ['motorway', 'trunk'], c.motorway, ['primary', 'secondary'], c.major, c.minor],
        // 큰 길은 굵게, 골목은 가늘게 — 확대할수록 굵게
        'line-width': [
          'interpolate',
          ['linear'],
          ['zoom'],
          14,
          ['match', roadClass, ['motorway', 'trunk'], 3, ['primary', 'secondary'], 2.2, 'tertiary', 1.6, 0.8],
          17,
          ['match', roadClass, ['motorway', 'trunk'], 10, ['primary', 'secondary'], 8, 'tertiary', 6, 3],
        ],
        'line-translate': lineShift(SLAB_PX),
        'line-translate-anchor': 'viewport',
      },
    },
    before,
  )
  const buildingHeight = (): ExpressionSpecification =>
    onSlab(isFlatView() ? BUILDING_FLAT_M : ['coalesce', ['get', 'render_height'], BUILDING_DEFAULT_M])
  const buildingBase = (): ExpressionSpecification => onSlab(isFlatView() ? 0.05 : ['coalesce', ['get', 'render_min_height'], 0])
  map.addLayer({
    id: 'iso-building',
    type: 'fill-extrusion',
    source: 'iso-nature',
    'source-layer': 'building',
    layout: { visibility: 'none' },
    paint: {
      'fill-extrusion-color': c.building,
      'fill-extrusion-height': buildingHeight(),
      'fill-extrusion-base': buildingBase(),
      'fill-extrusion-opacity': 0.92,
      'fill-extrusion-vertical-gradient': true,
      'fill-extrusion-height-transition': { duration: 600, delay: 0 },
      'fill-extrusion-base-transition': { duration: 600, delay: 0 },
    },
  })
  map.addLayer({
    id: 'iso-street-name',
    type: 'symbol',
    source: 'iso-nature',
    'source-layer': 'transportation_name',
    filter: ['match', roadClass, ['motorway', 'trunk', 'primary', 'secondary', 'tertiary'], true, false],
    layout: {
      visibility: 'none',
      'symbol-placement': 'line',
      'text-field': MAP_NAME,
      'text-font': ['Noto Sans Regular'],
      'text-size': 11,
    },
    paint: { 'text-color': c.text, 'text-halo-color': c.halo, 'text-halo-width': 1.4, 'text-translate': [0, -slabTopPx()], 'text-translate-anchor': 'viewport' },
  })
  let visible = false
  return {
    setVisible(next) {
      if (next === visible) return
      visible = next
      for (const id of STREET_LAYERS) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', next ? 'visible' : 'none')
    },
    setDark(next) {
      c = next ? STREET_COLOR.dark : STREET_COLOR.light
      if (!map.getLayer('iso-street')) return
      map.setPaintProperty('iso-street', 'line-color', ['match', roadClass, ['motorway', 'trunk'], c.motorway, ['primary', 'secondary'], c.major, c.minor])
      map.setPaintProperty('iso-building', 'fill-extrusion-color', c.building)
      map.setPaintProperty('iso-street-name', 'text-color', c.text)
      map.setPaintProperty('iso-street-name', 'text-halo-color', c.halo)
    },
    applyView() {
      if (!map.getLayer('iso-building')) return
      map.setPaintProperty('iso-building', 'fill-extrusion-height', buildingHeight())
      map.setPaintProperty('iso-building', 'fill-extrusion-base', buildingBase())
    },
  }
}
