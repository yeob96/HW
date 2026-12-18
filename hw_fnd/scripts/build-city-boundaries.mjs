/**
 * 아이소메트릭 지도(components/isoMap.ts)의 시 단위 경계를 만든다.
 *
 *   node scripts/build-city-boundaries.mjs <HangJeongDong_verYYYYMMDD.geojson>
 *
 * 원본: 행정동 경계 https://github.com/vuski/admdongkor (통계청 SGIS 행정동 경계, CC BY 4.0 — 지도에 출처를 적는다)
 * 행정동을 '시' 단위로 합친다 — 수원시 장안구·권선구 같은 일반구는 수원시 하나로, 서울·광역시의 자치구는
 * 그 자체가 기초자치단체라 따로 둔다. 단순화는 scripts/emd-topology.mjs 가 동 단위로 한 번 한다 — 동 경계선·동 칸과
 * 같은 꼭짓점이다. 나머지 파일은 그 시 면에서 mapshaper 로 (단순화 없이 — 꼭짓점이 그대로 남게) 만든다.
 *   korea-city.geojson       시 단위 면 (code·name·sido·sidonm)
 *   korea-sido-lines.geojson 시도 경계선 (안쪽 선만)
 *   korea-sido.geojson       시도 면 (sido·sidonm·cx·cy — 넓게 볼 때 떠오르는 단위와 그 가운데 점)
 *   korea-outline.geojson    국토 외곽선 (바닥 그림자)
 *   korea-sea-mask.geojson   남한 땅 밖 전부를 덮는 면 (확대했을 때 북한 등 판 밖의 숲·강을 바다색으로 가린다)
 *   korea-label-area.geojson 지명을 띄울 남한 영역 (scripts/build-label-area.mjs — 시 면을 다 만든 뒤 부른다)
 * mapshaper 는 프로젝트 의존성이 아니어서 npx 로 부른다.
 * 가까이 확대했을 때 긋는 읍면동 경계선(korea-emd-lines.geojson)은 같은 원본으로 scripts/build-emd-lines.mjs 가 만든다.
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { cityOf, dissolve, loadSimplifiedDongs } from './emd-topology.mjs'

const src = process.argv[2]
if (!src) throw new Error('행정동 경계 geojson 경로를 주세요')
const out = resolve(dirname(fileURLToPath(import.meta.url)), '../public/geo')
mkdirSync(out, { recursive: true })

// Windows 에서는 셸을 거치므로 인자에 빈칸·큰따옴표를 넣지 않는다 (빈칸에서 나뉘고 큰따옴표는 벗겨진다)
const mapshaper = (...args) =>
  execFileSync(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['--yes', 'mapshaper@0.6', ...args], {
    stdio: 'inherit',
    shell: process.platform === 'win32',
  })

const city = resolve(out, 'korea-city.geojson')
// 시 면 — 단순화한 동(scripts/emd-topology.mjs)을 시마다 합친다. 동 경계선·동 칸과 같은 꼭짓점이라 시군구 테두리와
// 지도 위 동 경계가 꼭 겹친다 (예전에는 mapshaper 로 4% 만 남겨 테두리가 동 경계와 어긋났다)
{
  const groups = new Map()
  for (const d of loadSimplifiedDongs(src)) {
    const c = cityOf(d.properties)
    let g = groups.get(c.key)
    if (!g) groups.set(c.key, (g = { properties: { code: c.code, name: c.name, sido: String(d.properties.sido), sidonm: d.properties.sidonm }, list: [] }))
    g.list.push(d.polygons)
  }
  let loose = 0
  const features = [...groups.values()].map((g) => {
    const r = dissolve(g.list)
    loose += r.loose
    return { type: 'Feature', properties: g.properties, geometry: { type: 'MultiPolygon', coordinates: r.coordinates } }
  })
  writeFileSync(city, JSON.stringify({ type: 'FeatureCollection', features }))
  console.log(`시 ${features.length}개 (짝 없이 남은 변 ${loose}) → ${city}`)
}
mapshaper(city, '-dissolve', 'sido', '-innerlines', '-o', resolve(out, 'korea-sido-lines.geojson'), 'precision=0.00001')
// 시도 면·국토 외곽선은 넓게 볼 때만 쓰므로(시도 테두리, 바닥 그림자) 다시 줄인다 — 시 경계와 꼭 겹칠 필요가 없다.
// 시도 경계선(위)과 바다 가리개(아래)는 가까이 확대해도 시 경계·판 가장자리와 겹쳐 보이므로 줄이지 않는다
const WIDE = ['-simplify', 'interval=150', 'keep-shapes']
// 시도 면 — 넓게 볼 때 떠오르는 테두리와, 누르면 옮겨 갈 가운데 점 (면 안쪽에 있는 점이라 경기도처럼 가운데가 비어도 안전)
mapshaper(
  city,
  '-dissolve', 'sido', 'copy-fields=sidonm',
  ...WIDE,
  '-each', 'cx=+this.innerX.toFixed(4);cy=+this.innerY.toFixed(4)',
  '-o', resolve(out, 'korea-sido.geojson'), 'precision=0.0001',
)
mapshaper(city, '-dissolve', ...WIDE, '-lines', '-o', resolve(out, 'korea-outline.geojson'), 'precision=0.0001')

// 바다 가리개 — 남한 땅 밖 전부(북한·중국·일본·바다)를 덮는 면. 확대했을 때 숲·강 타일이 판 밖(북한 등)에 칠해지지 않게
// 바다색으로 덮는다 (components/isoMap.ts). 큰 네모에 남한 땅의 바깥 고리들을 구멍으로 뚫는다.
// 구멍은 바깥 네모와 감는 방향이 반대여야 MapLibre 가 구멍으로 본다.
const land = resolve(out, 'korea-land.tmp.geojson')
mapshaper(city, '-dissolve', 'copy-fields=sido', '-each', "sido='kr'", '-o', land, 'precision=0.00001')
writeSeaMask(land, resolve(out, 'korea-sea-mask.geojson'))
rmSync(land)

// 지명 영역 — 지명 층의 within 거르개 (꼭짓점을 줄인 남한 땅, scripts/build-label-area.mjs)
execFileSync(process.execPath, [resolve(dirname(fileURLToPath(import.meta.url)), 'build-label-area.mjs')], { stdio: 'inherit' })

function writeSeaMask(src, dest) {
  const geo = JSON.parse(readFileSync(src, 'utf8'))
  const signedArea = (ring) => ring.reduce((sum, [x, y], i) => {
    const [nx, ny] = ring[(i + 1) % ring.length]
    return sum + (x * ny - nx * y)
  }, 0)
  const outer = [[110, 20], [150, 20], [150, 50], [110, 50], [110, 20]] // 반시계 (넓이 +)
  const holes = []
  for (const f of geo.features) {
    const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates
    for (const poly of polys) {
      const ring = poly[0]
      holes.push(signedArea(ring) > 0 ? [...ring].reverse() : ring) // 시계 방향으로
    }
  }
  writeFileSync(dest, JSON.stringify({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [outer, ...holes] } }] }))
  console.log(`바다 가리개: 구멍(남한 땅) ${holes.length}개 → ${dest}`)
}
