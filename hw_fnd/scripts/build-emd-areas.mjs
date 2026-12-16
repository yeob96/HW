/**
 * 아파트 시세 지도의 읍면동(행정동) 구역 — 시군구를 고른 뒤 그 안의 동 칸에 마우스를 올리고 눌러 들어갈 때 쓰는 면.
 *
 *   node scripts/build-emd-areas.mjs <HangJeongDong_verYYYYMMDD.geojson> [시도코드,…]
 *
 * 원본: 행정동 경계 https://github.com/vuski/admdongkor (통계청 SGIS 행정동 경계, CC BY 4.0 — 지도에 출처를 적는다).
 * 시도코드를 주지 않으면 아파트 시세가 다루는 서울(11)·인천(28)·경기(41)만.
 * 단순화는 scripts/emd-topology.mjs 가 전국을 한 번에 한다 — 시 경계(build-city-boundaries.mjs)·동 경계선
 * (build-emd-lines.mjs)과 같은 꼭짓점이라 칸 테두리와 시군구 테두리가 꼭 겹친다.
 *   결과: public/geo/korea-emd-areas.geojson — 동 하나가 Feature 하나 (code 행정동코드, name 동 이름, sgg 시군구코드)
 */
import { writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadSimplifiedDongs } from './emd-topology.mjs'

const src = process.argv[2]
if (!src) throw new Error('행정동 경계 geojson 경로를 주세요')
const sidos = new Set((process.argv[3] ?? '11,28,41').split(',').map((s) => s.trim()))
const out = resolve(dirname(fileURLToPath(import.meta.url)), '../public/geo/korea-emd-areas.geojson')

const outFeatures = loadSimplifiedDongs(src)
  .filter((d) => sidos.has(String(d.properties.sido)))
  .map(({ properties: p, polygons }) => ({
    type: 'Feature',
    properties: { code: String(p.adm_cd2), name: String(p.adm_nm).split(' ').at(-1), sgg: String(p.sgg), sggnm: p.sggnm, sido: p.sidonm },
    geometry: { type: 'MultiPolygon', coordinates: polygons },
  }))

writeFileSync(out, JSON.stringify({ type: 'FeatureCollection', features: outFeatures }))
console.log(`${outFeatures.length}개 동 → ${out}`)
