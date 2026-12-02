/**
 * 아이소메트릭 지도(components/isoMap.ts)의 읍면동 경계선을 만든다 — 가까이 확대했을 때(축척 1km/2km 이하) 긋는 선.
 *
 *   node scripts/build-emd-lines.mjs <HangJeongDong_verYYYYMMDD.geojson>
 *
 * 원본: 행정동 경계 https://github.com/vuski/admdongkor (통계청 SGIS 행정동 경계, CC BY 4.0 — 지도에 출처를 적는다)
 * 같은 시(build-city-boundaries.mjs 와 같은 '시' 단위 — 일반구는 시 하나로) 안에서 이웃한 행정동끼리 맞닿은 변만 남긴다.
 * 시 경계·국토 외곽은 다른 층이 그리므로 뺀다. 원본은 이웃 동이 경계 꼭짓점을 같이 쓰므로(위상 정합)
 * 두 동이 함께 가진 선분 = 동 경계다. 선분을 이어 선으로 만들고 Douglas–Peucker 로 단순화한다.
 * 외부 패키지 없이 돈다 (mapshaper 를 따로 설치하지 않아도 되게).
 *   결과: public/geo/korea-emd-lines.geojson (MultiLineString 하나)
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const src = process.argv[2]
if (!src) throw new Error('행정동 경계 geojson 경로를 주세요')
const out = resolve(dirname(fileURLToPath(import.meta.url)), '../public/geo/korea-emd-lines.geojson')

/** 꼭짓점을 맞춰 볼 격자 (1e-6 도 ≈ 0.1m) — 같은 꼭짓점이 소수점 끝자리만 다른 경우를 묶는다 */
const SNAP = 1e6
/** 단순화 허용 오차 (도, ≈ 22m). 1km/2km 축척에서 화면 1px ≈ 10~20m 라 눈에 띄지 않는다 */
const TOLERANCE = 0.0002
/** 출력 좌표 자릿수 — 소수 4자리 ≈ 10m (다른 경계 파일과 같다) */
const DIGITS = 4

const geo = JSON.parse(readFileSync(src, 'utf8'))

/** 꼭짓점 키 → 좌표 */
const points = new Map()
const keyOf = ([x, y]) => {
  const k = `${Math.round(x * SNAP)},${Math.round(y * SNAP)}`
  if (!points.has(k)) points.set(k, [x, y])
  return k
}

/** 선분 키 → 그 선분을 가진 동들과 그 동들의 시 */
const segments = new Map()
geo.features.forEach((f, dong) => {
  const p = f.properties
  const m = String(p.sggnm).match(/^(.+?시)(.+구)$/)
  const city = `${p.sido}|${m ? m[1] : p.sggnm}`
  const polygons = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates
  for (const polygon of polygons) {
    for (const ring of polygon) {
      for (let i = 0; i + 1 < ring.length; i++) {
        const a = keyOf(ring[i])
        const b = keyOf(ring[i + 1])
        if (a === b) continue
        const k = a < b ? `${a}|${b}` : `${b}|${a}`
        let s = segments.get(k)
        if (!s) segments.set(k, (s = { a, b, dongs: new Set(), cities: new Set() }))
        s.dongs.add(dong)
        s.cities.add(city)
      }
    }
  }
})

// 같은 시 안의 두 동이 함께 가진 선분만 — 시 경계(시가 둘)와 외곽(동 하나)은 뺀다
const kept = [...segments.values()].filter((s) => s.dongs.size === 2 && s.cities.size === 1)

// 선분을 이어 선으로 — 갈림길(차수 ≠ 2)에서 끊는다. 섬처럼 닫힌 고리는 남은 것에서 따로 돈다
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

// Douglas–Peucker
const simplify = (pts) => {
  if (pts.length < 3) return pts
  const keep = new Uint8Array(pts.length)
  keep[0] = keep[pts.length - 1] = 1
  const stack = [[0, pts.length - 1]]
  while (stack.length) {
    const [i, j] = stack.pop()
    const [x1, y1] = pts[i]
    const [x2, y2] = pts[j]
    const dx = x2 - x1
    const dy = y2 - y1
    const len = Math.hypot(dx, dy)
    let far = -1
    let farD = TOLERANCE
    for (let k = i + 1; k < j; k++) {
      const [x, y] = pts[k]
      const d = len === 0 ? Math.hypot(x - x1, y - y1) : Math.abs(dy * x - dx * y + x2 * y1 - y2 * x1) / len
      if (d > farD) {
        far = k
        farD = d
      }
    }
    if (far >= 0) {
      keep[far] = 1
      stack.push([i, far], [far, j])
    }
  }
  return pts.filter((_, k) => keep[k])
}
const round = (v) => Number(v.toFixed(DIGITS))
const coordinates = lines
  .map((keys) => simplify(keys.map((k) => points.get(k))).map(([x, y]) => [round(x), round(y)]))
  .filter((l) => l.length >= 2)

writeFileSync(
  out,
  JSON.stringify({
    type: 'FeatureCollection',
    features: [{ type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates } }],
  }),
)
console.log(
  `동 ${geo.features.length} · 선분 ${segments.size} → 같은 시 안 동 경계 ${kept.length} · 선 ${coordinates.length}개 → ${out}`,
)
