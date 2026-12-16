/**
 * 아파트 시세 지도의 읍면동(행정동) 구역 — 시군구를 고른 뒤 그 안의 동 칸에 마우스를 올리고 눌러 들어갈 때 쓰는 면.
 *
 *   node scripts/build-emd-areas.mjs <HangJeongDong_verYYYYMMDD.geojson> [시도코드,…]
 *
 * 원본: 행정동 경계 https://github.com/vuski/admdongkor (통계청 SGIS 행정동 경계, CC BY 4.0 — 지도에 출처를 적는다).
 * 읍면동 경계선(build-emd-lines.mjs)과 같은 원본이다. 시도코드를 주지 않으면 아파트 시세가 다루는 서울(11)·인천(28)·경기(41)만.
 *
 * 이웃한 동끼리 맞닿은 변이 단순화 뒤에도 꼭 맞도록(틈·겹침 없이) — 원본은 이웃 동이 경계 꼭짓점을 같이 쓰므로,
 * 꼭짓점마다 그 점을 가진 동들을 세어 "같은 동들이 함께 가진 구간"의 양 끝(동 구성이 바뀌는 점)을 고정하고
 * 그 사이만 Douglas–Peucker 로 줄인다. 같은 구간은 양쪽 동에서 같은 점들·같은 양 끝이라 같은 결과가 나온다.
 * 외부 패키지 없이 돈다.
 *   결과: public/geo/korea-emd-areas.geojson — 동 하나가 Feature 하나 (code 행정동코드, name 동 이름, sgg 시군구코드)
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const src = process.argv[2]
if (!src) throw new Error('행정동 경계 geojson 경로를 주세요')
const sidos = new Set((process.argv[3] ?? '11,28,41').split(',').map((s) => s.trim()))
const out = resolve(dirname(fileURLToPath(import.meta.url)), '../public/geo/korea-emd-areas.geojson')

/** 꼭짓점을 맞춰 볼 격자 (1e-6 도 ≈ 0.1m) */
const SNAP = 1e6
/** 단순화 허용 오차 (도, ≈ 11m) — 동 칸은 확대해서 보므로 경계선(22m)보다 촘촘히 */
const TOLERANCE = 0.0001
/** 출력 좌표 자릿수 — 소수 5자리 ≈ 1m */
const DIGITS = 5

const geo = JSON.parse(readFileSync(src, 'utf8'))
const features = geo.features.filter((f) => sidos.has(String(f.properties.sido)))

const keyOf = ([x, y]) => `${Math.round(x * SNAP)},${Math.round(y * SNAP)}`

/** 꼭짓점 키 → 그 점을 가진 동 번호들 */
const owners = new Map()
const ringsOf = (f) => (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates)
features.forEach((f, i) => {
  for (const polygon of ringsOf(f)) {
    for (const ring of polygon) {
      for (const p of ring) {
        const k = keyOf(p)
        let s = owners.get(k)
        if (!s) owners.set(k, (s = new Set()))
        s.add(i)
      }
    }
  }
})
const sig = (p) => [...owners.get(keyOf(p))].sort((a, b) => a - b).join(',')

/** 점 p 와 선분 a–b 사이 거리의 제곱 (도) */
function segDist2(p, a, b) {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const len = dx * dx + dy * dy
  let t = len ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len : 0
  t = Math.max(0, Math.min(1, t))
  const x = a[0] + t * dx - p[0]
  const y = a[1] + t * dy - p[1]
  return x * x + y * y
}

/** Douglas–Peucker — 양 끝은 남긴다. 방향을 바꿔도 같은 점을 고르도록, 거리가 같으면 좌표가 작은 점을 고른다 */
function simplify(points) {
  if (points.length <= 2) return points
  const keep = new Array(points.length).fill(false)
  keep[0] = keep[points.length - 1] = true
  const stack = [[0, points.length - 1]]
  const tol2 = TOLERANCE * TOLERANCE
  while (stack.length) {
    const [s, e] = stack.pop()
    let best = -1
    let bestD = tol2
    for (let i = s + 1; i < e; i++) {
      const d = segDist2(points[i], points[s], points[e])
      if (d > bestD || (d === bestD && best >= 0 && keyOf(points[i]) < keyOf(points[best]))) {
        best = i
        bestD = d
      }
    }
    if (best >= 0) {
      keep[best] = true
      stack.push([s, best], [best, e])
    }
  }
  return points.filter((_, i) => keep[i])
}

/** 고리 하나를 — 동 구성이 바뀌는 점에서 끊어 구간마다 줄인 뒤 다시 잇는다 */
function simplifyRing(ring) {
  const pts = ring.slice(0, -1) // 닫는 점 빼고
  const n = pts.length
  if (n < 4) return ring
  const sigs = pts.map(sig)
  const fixed = sigs.map((s, i) => s !== sigs[(i - 1 + n) % n] || s !== sigs[(i + 1) % n] || s.split(',').length >= 3)
  let start = fixed.indexOf(true)
  if (start < 0) {
    // 한 동만 가진 고리(섬·나라 끝) — 고정점이 없으면 맨 앞과 가장 먼 점을 고정한다
    const far = pts.reduce((b, p, i) => (segDist2(p, pts[0], pts[0]) > segDist2(pts[b], pts[0], pts[0]) ? i : b), 0)
    fixed[0] = fixed[far] = true
    start = 0
  }
  const outPts = []
  let i = start
  do {
    let j = (i + 1) % n
    const run = [pts[i]]
    while (!fixed[j]) {
      run.push(pts[j])
      j = (j + 1) % n
    }
    run.push(pts[j])
    const s = simplify(run)
    outPts.push(...s.slice(0, -1))
    i = j
  } while (i !== start)
  if (outPts.length < 3) return ring
  const r = outPts.map(([x, y]) => [+x.toFixed(DIGITS), +y.toFixed(DIGITS)])
  r.push(r[0])
  return r
}

const outFeatures = features.map((f) => {
  const p = f.properties
  const name = String(p.adm_nm).split(' ').at(-1)
  const polygons = ringsOf(f).map((polygon) => polygon.map(simplifyRing))
  return {
    type: 'Feature',
    properties: { code: String(p.adm_cd2), name, sgg: String(p.sgg), sggnm: p.sggnm, sido: p.sidonm },
    geometry: { type: 'MultiPolygon', coordinates: polygons },
  }
})

writeFileSync(out, JSON.stringify({ type: 'FeatureCollection', features: outFeatures }))
console.log(`${outFeatures.length}개 동 → ${out}`)
