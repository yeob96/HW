/**
 * 지명을 띄울 남한 영역(korea-label-area.geojson)을 만든다 — 지명 층(components/isoMap.ts addIsoPlaceLabels)의 within 거르개.
 *
 *   node scripts/build-label-area.mjs        (public/geo/korea-city.geojson 에서 — build-city-boundaries.mjs 끝에서도 부른다)
 *
 * 왜 따로 두나: MapLibre 의 within 은 지명 하나를 거를 때마다 거르개 모양의 꼭짓점을 모두 타일 좌표로 바꾼다.
 * 시도 면(korea-sido.geojson, 꼭짓점 2만 3천 개)을 그대로 쓰면 지명이 든 타일 하나에 1.5초씩 걸려,
 * 처음 가는 동네를 확대하면 숲·건물·길이 6~8초 뒤에야 보였다.
 *
 * 만드는 법: 남한 땅을 1.2km 부풀린 뒤 1km 단위로 줄인다 — 줄이며 안쪽으로 파이는 폭(≤1km)보다 부풀린 폭이 커서 땅은 모두 안에 남고,
 * 바깥으로는 땅에서 2.2km 안쪽까지만 넓어진다 (군사분계선 북쪽 비무장지대 2km 를 넘는 북한 마을은 들지 않는다).
 * 부풀리기에서 빠지는 작은 섬(1km 남짓)은 섬을 둘러싼 네모(200m 여유)를 따로 넣는다. 구멍(호수·강)은 메운다.
 * 끝으로 남한 땅의 꼭짓점이 모두 안에 드는지 확인한다.
 */
import { execFileSync } from 'node:child_process'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const geo = resolve(dirname(fileURLToPath(import.meta.url)), '../public/geo')
const city = resolve(geo, 'korea-city.geojson')
const dest = resolve(geo, 'korea-label-area.geojson')
const tmp = resolve(geo, 'korea-label-area.tmp.geojson')

/** 부풀리는 폭 · 줄이는 단위 (m) — 줄이는 단위가 부풀리는 폭보다 작아야 땅이 안에 남는다 */
const BUFFER_M = 1200
const SIMPLIFY_M = 1000
/** 작은 섬 네모의 여유 (도) — 약 200m */
const ISLAND_PAD = 0.002

// Windows 에서는 셸을 거치므로 인자에 빈칸·큰따옴표를 넣지 않는다 (build-city-boundaries.mjs 와 같다)
execFileSync(
  process.platform === 'win32' ? 'npx.cmd' : 'npx',
  ['--yes', 'mapshaper@0.6', city, '-dissolve', '-buffer', `${BUFFER_M}m`, '-dissolve', '-simplify', `interval=${SIMPLIFY_M}`, 'keep-shapes', '-o', tmp, 'precision=0.0001'],
  { stdio: 'inherit', shell: process.platform === 'win32' },
)

const polygonsOf = (json) => {
  const geoms = json.geometries ?? json.features?.map((f) => f.geometry) ?? [json]
  return geoms.flatMap((g) => (g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []))
}
const inRing = (x, y, ring) => {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

// 바깥 고리만 — 구멍(호수·강)은 메운다
const area = polygonsOf(JSON.parse(readFileSync(tmp, 'utf8'))).map((p) => [p[0]])
rmSync(tmp)
const inArea = (x, y) => area.some((p) => inRing(x, y, p[0]))

// 부풀리기에서 빠진 작은 섬 — 섬을 둘러싼 네모를 넣는다
const land = polygonsOf(JSON.parse(readFileSync(city, 'utf8')))
let islands = 0
for (const poly of land) {
  const ring = poly[0]
  if (ring.every(([x, y]) => inArea(x, y))) continue
  const xs = ring.map((v) => v[0])
  const ys = ring.map((v) => v[1])
  const [w, s, e, n] = [Math.min(...xs) - ISLAND_PAD, Math.min(...ys) - ISLAND_PAD, Math.max(...xs) + ISLAND_PAD, Math.max(...ys) + ISLAND_PAD].map((v) => +v.toFixed(4))
  area.push([[[w, s], [e, s], [e, n], [w, n], [w, s]]])
  islands++
}

// 확인 — 남한 땅의 꼭짓점이 하나라도 밖에 있으면 멈춘다
let outside = 0
for (const poly of land) for (const ring of poly) for (const [x, y] of ring) if (!inArea(x, y)) outside++
if (outside > 0) throw new Error(`지명 영역 밖에 남은 땅 꼭짓점 ${outside}개`)

writeFileSync(dest, JSON.stringify({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'MultiPolygon', coordinates: area } }] }))
const vertices = area.reduce((sum, p) => sum + p[0].length, 0)
console.log(`지명 영역: 면 ${area.length}개(작은 섬 네모 ${islands}개) · 꼭짓점 ${vertices}개 → ${dest}`)
