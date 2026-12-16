/**
 * 아이소메트릭 지도(components/isoMap.ts)의 읍면동 경계선을 만든다 — 가까이 확대했을 때(축척 1km/2km 이하) 긋는 선.
 *
 *   node scripts/build-emd-lines.mjs <HangJeongDong_verYYYYMMDD.geojson>
 *
 * 원본: 행정동 경계 https://github.com/vuski/admdongkor (통계청 SGIS 행정동 경계, CC BY 4.0 — 지도에 출처를 적는다)
 * 같은 시(build-city-boundaries.mjs 와 같은 '시' 단위 — 일반구는 시 하나로) 안에서 이웃한 행정동끼리 맞닿은 변만 남긴다.
 * 시 경계·국토 외곽은 다른 층이 그리므로 뺀다. 단순화는 scripts/emd-topology.mjs 가 한 번에 해 두었으므로(시 경계·동 칸과
 * 같은 꼭짓점) 여기서는 두 동이 함께 가진 변을 골라 이을 뿐 다시 줄이지 않는다.
 *   결과: public/geo/korea-emd-lines.geojson (MultiLineString 하나)
 */
import { writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { cityOf, loadSimplifiedDongs } from './emd-topology.mjs'

const src = process.argv[2]
if (!src) throw new Error('행정동 경계 geojson 경로를 주세요')
const out = resolve(dirname(fileURLToPath(import.meta.url)), '../public/geo/korea-emd-lines.geojson')

const dongs = loadSimplifiedDongs(src)
const pk = (p) => `${p[0]},${p[1]}`
const points = new Map()

/** 변 키 → 그 변을 가진 동들과 그 동들의 시 */
const segments = new Map()
dongs.forEach((d, dong) => {
  const city = cityOf(d.properties).key
  for (const polygon of d.polygons) {
    for (const ring of polygon) {
      for (let i = 0; i + 1 < ring.length; i++) {
        const a = pk(ring[i])
        const b = pk(ring[i + 1])
        if (a === b) continue
        points.set(a, ring[i])
        points.set(b, ring[i + 1])
        const k = a < b ? `${a}|${b}` : `${b}|${a}`
        let s = segments.get(k)
        if (!s) segments.set(k, (s = { a, b, dongs: new Set(), cities: new Set() }))
        s.dongs.add(dong)
        s.cities.add(city)
      }
    }
  }
})

// 같은 시 안의 두 동이 함께 가진 변만 — 시 경계(시가 둘)와 외곽(동 하나)은 뺀다
const kept = [...segments.values()].filter((s) => s.dongs.size === 2 && s.cities.size === 1)

// 변을 이어 선으로 — 갈림길(차수 ≠ 2)에서 끊는다. 섬처럼 닫힌 고리는 남은 것에서 따로 돈다
const adj = new Map()
const link = (from, seg) => {
  if (!adj.has(from)) adj.set(from, [])
  adj.get(from).push(seg)
}
kept.forEach((s, i) => {
  link(s.a, i)
  link(s.b, i)
})
const used = new Uint8Array(kept.length)
const other = (s, k) => (s.a === k ? s.b : s.a)
const walk = (start, first) => {
  const line = [start]
  let at = start
  let seg = first
  while (seg != null && !used[seg]) {
    used[seg] = 1
    at = other(kept[seg], at)
    line.push(at)
    const next = adj.get(at)
    if (next.length !== 2) break
    seg = next[0] === seg ? next[1] : next[0]
  }
  return line
}
const lines = []
for (const [node, segs] of adj) {
  if (segs.length === 2) continue
  for (const seg of segs) if (!used[seg]) lines.push(walk(node, seg))
}
kept.forEach((s, i) => {
  if (!used[i]) lines.push(walk(s.a, i))
})
const coordinates = lines.map((keys) => keys.map((k) => points.get(k))).filter((l) => l.length >= 2)

writeFileSync(
  out,
  JSON.stringify({
    type: 'FeatureCollection',
    features: [{ type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates } }],
  }),
)
console.log(`동 ${dongs.length} · 변 ${segments.size} → 같은 시 안 동 경계 ${kept.length} · 선 ${coordinates.length}개 → ${out}`)
