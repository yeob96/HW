import type { ExpressionSpecification, GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl'
import { slabShift } from './isoMap'

const SOURCE = 'iso-picked'
const CASING = 'iso-picked-casing'
const LINE = 'iso-picked-line'

/** 고른 시도 · 시군구 · 읍면동의 테두리 */
export interface PickedBorders {
  sido: GeoJSON.Geometry | null
  sgg: GeoJSON.Geometry | null
  area: GeoJSON.Geometry | null
}

/** 좁은 곳일수록 굵게 — 겹치는 변은 좁은 곳의 것이 위로 */
const byLevel = (sido: number, sgg: number, area: number): ExpressionSpecification => ['match', ['get', 'level'], 'area', area, 'sgg', sgg, sido]
const COLORS = {
  light: { line: '#c2410c', casing: '#ffffff' },
  dark: { line: '#ff6a00', casing: '#171412' },
}

/**
 * 고른 곳의 테두리를 짙은 주황으로 — 노선도·길과 섞이지 않게 바탕색 띠를 두른다.
 * 시도 경계선 바로 위, 떠오르는 판 아래에 둔다 (판이 떠오르면 iso-sido 처럼 가려진다). 2D/3D 를 바꾸면 watchIsoView 가 높이를 다시 맞춘다
 */
export function showPickedBorders(map: MapLibreMap, borders: PickedBorders, dark: boolean) {
  const features = (['sido', 'sgg', 'area'] as const).flatMap((level): GeoJSON.Feature[] => {
    const geometry = borders[level]
    return geometry ? [{ type: 'Feature', properties: { level }, geometry }] : []
  })
  const data: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features }
  const color = COLORS[dark ? 'dark' : 'light']
  const source = map.getSource(SOURCE) as GeoJSONSource | undefined
  if (source) {
    source.setData(data)
    map.setPaintProperty(CASING, 'line-color', color.casing)
    map.setPaintProperty(LINE, 'line-color', color.line)
    return
  }
  if (features.length === 0) return
  map.addSource(SOURCE, { type: 'geojson', data })
  const before = map.getLayer('iso-hover-side') ? 'iso-hover-side' : undefined
  const layout = { 'line-join': 'round' as const, 'line-cap': 'round' as const, 'line-sort-key': byLevel(0, 1, 2) }
  const translate = { 'line-translate': slabShift(), 'line-translate-anchor': 'viewport' as const }
  map.addLayer({ id: CASING, type: 'line', source: SOURCE, layout, paint: { 'line-color': color.casing, 'line-opacity': 0.75, 'line-width': byLevel(4.5, 6, 6.5), ...translate } }, before)
  map.addLayer({ id: LINE, type: 'line', source: SOURCE, layout, paint: { 'line-color': color.line, 'line-width': byLevel(2, 3, 3.5), ...translate } }, before)
}
