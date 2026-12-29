import { shown } from '../i18n'
import type { ExpressionSpecification, GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl'
import type { ComplexDong } from '../api/client'
import { BUILDING_DEFAULT_M, isFlatView, slabTopPx } from './isoMap'
import { metersPerPx } from './mapScale'

const SOURCE = 'apt-dong'
const LAYER = 'apt-dong-label'
/** 글자 크기 (px) */
const SIZE = 11
/** 동이 이보다 많은 단지는 '101동' 대신 '101' — 지도를 확대할 수 없어 긴 글자는 서로 밀어내 많이 숨는다 */
const SHORT_FROM = 30
/**
 * 번호 자리에 세워 둔 건물이 없으면 이 거리(m) 안에서 가장 가까운 건물의 높이를 쓴다 — 번호는 브이월드, 세워 둔 건물은
 * OpenFreeMap 이라 ㄱ자·Y자 건물은 바닥 모양이 몇 m 어긋나 번호 자리가 건물 바로 옆에 떨어지기도 한다
 */
const NEAR_M = 25
/** 건물 타일이 이어서 올 때 다시 맞추는 간격 (ms) */
const TILE_GAP_MS = 250
/** 이보다 멀리 보면(축척 250m/500m 부터) 동 번호를 숨긴다 — 건물이 안 보이는데 번호만 떠 있지 않게 */
const MIN_ZOOM = 13.9
/** 높이 식의 끝 (m) — 우리나라에서 가장 높은 건물보다 높게 */
const TOP_M = 600
const COLOR = { light: { text: '#1c1917', halo: '#ffffff' }, dark: { text: '#ffffff', halo: '#1c1b1a' } }

export interface DongLabels {
  /** 이 단지의 동 번호를 띄운다 — 빈 목록이면 지운다 */
  show(dongs: ComplexDong[]): void
  setDark(dark: boolean): void
  destroy(): void
}

/**
 * 고른 단지의 건물마다 동 번호 — 3D 에서는 그 건물의 옥상 가운데에, 2D 에서는 바닥 가운데에.
 *
 * 지도의 글자는 바닥 좌표에 찍혀 높은 건물이면 밑동에(앞 건물에 겹쳐) 보인다. 원근이 거의 없는 지도라
 * 높이 h(m) 인 옥상은 화면에서 바닥보다 h ÷ (1px 이 몇 m) × sin(기울기) 만큼 위라, 글자마다 그만큼 올린다.
 * 어느 쪽으로 돌아도 같은 만큼이라 오빗으로 도는 동안은 다시 셈하지 않는다. 배율·보기가 바뀌어 멈추면 다시 맞춘다.
 * 높이는 지도에 세워 둔 건물(OpenFreeMap)에서 읽어 그려진 옥상과 맞춘다
 */
export function addDongLabels(map: MapLibreMap, dark: boolean): DongLabels {
  let dongs: (ComplexDong & { h: number; away: number })[] = []
  let colors = dark ? COLOR.dark : COLOR.light
  let timer: ReturnType<typeof setTimeout> | undefined
  /** 건물 타일이 새로 와서 높이를 다시 읽어야 하는지 */
  let stale = true

  const offset = (): ExpressionSpecification => {
    const perPx = metersPerPx(map)
    const up = isFlatView() || !perPx ? 0 : ((TOP_M / perPx) * Math.sin((map.getPitch() * Math.PI) / 180)) / SIZE
    // 도는 동안 1px 의 길이가 끝자리만 흔들리는 것은 같은 값으로 본다
    return ['interpolate', ['linear'], ['get', 'h'], 0, ['literal', [0, 0]], TOP_M, ['literal', [0, -Math.round(up * 10) / 10]]]
  }

  const data = (): GeoJSON.FeatureCollection => ({
    type: 'FeatureCollection',
    features: dongs.map((d, i) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [d.lng, d.lat] },
      properties: { label: dongs.length > SHORT_FROM ? d.name.replace(/동$/, '') : shown(d.name), h: d.h, order: i },
    })),
  })

  /** 지도에 세워 둔 건물에서 동마다 높이를 읽는다 — 자리에 딱 맞는 건물을 찾은 동은 다시 읽지 않는다. 바뀐 것이 있으면 true */
  const readHeights = (): boolean => {
    const left = dongs.filter((d) => d.away > 0)
    if (!stale || left.length === 0 || !map.getSource('iso-nature')) return false
    stale = false
    const [w, s, e, n] = boxOf(left)
    let changed = false
    for (const f of map.querySourceFeatures('iso-nature', { sourceLayer: 'building' })) {
      const g = f.geometry
      const polygons = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []
      for (const rings of polygons) {
        const [x, y] = rings[0][0]
        if (x < w || y < s || x > e || y > n) continue
        const raw = f.properties?.render_height
        const h = typeof raw === 'number' ? raw : BUILDING_DEFAULT_M
        for (const d of left) {
          if (d.away === 0 || Math.abs(x - d.lng) > 0.002 || Math.abs(y - d.lat) > 0.002) continue
          const away = distance(rings, d.lng, d.lat)
          if (away > NEAR_M || away >= d.away) continue
          d.away = away
          if (d.h !== h) {
            d.h = h
            changed = true
          }
        }
      }
    }
    return changed
  }

  const place = () => {
    if (dongs.length === 0 || !map.getLayer(LAYER)) return
    if (readHeights()) (map.getSource(SOURCE) as GeoJSONSource | undefined)?.setData(data())
    const next = offset()
    // 같은 값을 또 넣으면 글자를 처음부터 다시 앉힌다 — 오빗은 6초마다 멈춤(moveend)이 오므로 바뀌었을 때만
    if (JSON.stringify(next) !== JSON.stringify(map.getLayoutProperty(LAYER, 'text-offset'))) map.setLayoutProperty(LAYER, 'text-offset', next)
    if (map.getLayoutProperty(LAYER, 'visibility') !== 'visible') map.setLayoutProperty(LAYER, 'visibility', 'visible')
  }
  /** 옮기는 중에는 배율이 계속 바뀌어 어긋나므로 멈춘 뒤에 — 잇따라 불려도 한 번만 */
  const placeSoon = (gap = 0) => {
    if (timer != null) return
    timer = setTimeout(() => {
      timer = undefined
      if (!map.isZooming()) place()
    }, gap)
  }
  const onMoveEnd = () => placeSoon()
  const onTiles = (e: { sourceId?: string; tile?: unknown }) => {
    if (e.sourceId !== 'iso-nature' || !e.tile || dongs.length === 0) return
    stale = true
    placeSoon(TILE_GAP_MS)
  }
  map.on('moveend', onMoveEnd)
  map.on('sourcedata', onTiles)

  return {
    show(next) {
      dongs = next.map((d) => ({ ...d, h: 0, away: Infinity }))
      stale = true
      if (!map.getSource(SOURCE)) {
        if (dongs.length === 0) return
        map.addSource(SOURCE, { type: 'geojson', data: data() })
        map.addLayer({
          id: LAYER,
          type: 'symbol',
          source: SOURCE,
          minzoom: MIN_ZOOM,
          layout: {
            visibility: 'none',
            'text-field': ['get', 'label'],
            'text-font': ['Noto Sans Bold'],
            'text-size': SIZE,
            'text-padding': 1,
            'symbol-sort-key': ['get', 'order'],
          },
          // text-translate 는 판 윗면만큼 — 2D/3D 를 바꾸면 watchIsoView 가 맞춘다. 옥상까지는 text-offset 이 올린다
          paint: { 'text-color': colors.text, 'text-halo-color': colors.halo, 'text-halo-width': 1.6, 'text-translate': [0, -slabTopPx()], 'text-translate-anchor': 'viewport' },
        })
      } else {
        // 앞 단지의 번호가 새 자리에 잠깐 보이지 않게 숨겨 두고, 멈춘 뒤 제 높이로 띄운다
        map.setLayoutProperty(LAYER, 'visibility', 'none')
        ;(map.getSource(SOURCE) as GeoJSONSource).setData(data())
      }
      placeSoon()
    },
    setDark(next) {
      colors = next ? COLOR.dark : COLOR.light
      if (!map.getLayer(LAYER)) return
      map.setPaintProperty(LAYER, 'text-color', colors.text)
      map.setPaintProperty(LAYER, 'text-halo-color', colors.halo)
    },
    destroy() {
      clearTimeout(timer)
      map.off('moveend', onMoveEnd)
      map.off('sourcedata', onTiles)
      try {
        if (map.getLayer(LAYER)) map.removeLayer(LAYER)
        if (map.getSource(SOURCE)) map.removeSource(SOURCE)
      } catch {
        // 닫힌 지도 — 할 일 없음
      }
    },
  }
}

/** 동들을 둘러싼 상자 [서, 남, 동, 북] — 건물 하나 크기(약 200m)만큼 넉넉히 */
function boxOf(dongs: ComplexDong[]): [number, number, number, number] {
  const pad = 0.002
  const xs = dongs.map((d) => d.lng)
  const ys = dongs.map((d) => d.lat)
  return [Math.min(...xs) - pad, Math.min(...ys) - pad, Math.max(...xs) + pad, Math.max(...ys) + pad]
}

/** 점에서 다각형까지 거리 (m) — 안에 있으면 0 */
function distance(rings: GeoJSON.Position[][], x: number, y: number): number {
  const kx = 111_320 * Math.cos((y * Math.PI) / 180)
  const ky = 110_990
  let hit = false
  let best = Infinity
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i]
      const [xj, yj] = ring[j]
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit
      const ax = (xi - x) * kx
      const ay = (yi - y) * ky
      const dx = (xj - xi) * kx
      const dy = (yj - yi) * ky
      const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)))
      best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy))
    }
  }
  return hit ? 0 : best
}
