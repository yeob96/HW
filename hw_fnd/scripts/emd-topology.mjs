/**
 * 행정동 경계를 한 번만 단순화해 세 경계 파일이 같은 꼭짓점을 쓰게 한다.
 *   build-city-boundaries.mjs  시 단위 면 = 단순화한 동들을 시마다 합친 것
 *   build-emd-lines.mjs        같은 시 안 동 경계선 = 단순화한 동들이 함께 가진 변
 *   build-emd-areas.mjs        동 칸 = 단순화한 동 그대로
 * 셋을 따로 단순화하면(예전: 시는 mapshaper 4%, 동 선은 22m, 동 칸은 11m) 시군구 테두리와 지도 위 동 경계가 어긋나 보였다.
 *
 * 원본: 행정동 경계 https://github.com/vuski/admdongkor (통계청 SGIS 행정동 경계, CC BY 4.0)
 * 원본은 이웃 동이 경계 꼭짓점을 같이 쓰므로, 꼭짓점마다 그 점을 가진 동들을 세어 "같은 동들이 함께 가진 구간"의
 * 양 끝(동 구성이 바뀌는 점)을 고정하고 그 사이만 Douglas–Peucker 로 줄인다. 같은 구간은 양쪽 동에서 같은 점들·같은
 * 양 끝이라 같은 결과가 나온다. 외부 패키지 없이 돈다.
 */
import { readFileSync } from 'node:fs'

/** 꼭짓점을 맞춰 볼 격자 (1e-6 도 ≈ 0.1m) */
const SNAP = 1e6
/** 단순화 허용 오차 (도, ≈ 11m) */
export const TOLERANCE = 0.0001
/** 출력 좌표 자릿수 — 소수 5자리 ≈ 1m */
export const DIGITS = 5

const keyOf = ([x, y]) => `${Math.round(x * SNAP)},${Math.round(y * SNAP)}`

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

export const polygonsOf = (geometry) => (geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates)

/** 일반구(수원시장안구)는 시 하나로 — 시 키·코드·이름 */
export function cityOf(p) {
  const m = String(p.sggnm).match(/^(.+?시)(.+구)$/)
  return {
    key: `${p.sido}|${m ? m[1] : p.sggnm}`,
    code: m ? String(p.sgg).slice(0, 4) + '0' : String(p.sgg),
    name: m ? m[1] : String(p.sggnm),
  }
}

/**
 * 원본을 읽어 동마다 단순화한 면을 돌려준다 — 같은 경계를 가진 이웃 동은 그 구간에서 꼭 같은 좌표를 쓴다.
 * @returns {{ properties: object, polygons: number[][][][] }[]} 원본 순서 그대로
 */
export function loadSimplifiedDongs(src) {
  const geo = JSON.parse(readFileSync(src, 'utf8'))
  /** 꼭짓점 키 → 그 점을 가진 동 번호들 */
  const owners = new Map()
  geo.features.forEach((f, i) => {
    for (const polygon of polygonsOf(f.geometry)) {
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
  const sigCache = new Map()
  const sig = (p) => {
    const k = keyOf(p)
    let s = sigCache.get(k)
    if (s === undefined) sigCache.set(k, (s = [...owners.get(k)].sort((a, b) => a - b).join(',')))
    return s
  }

  /** 고리 하나를 — 동 구성이 바뀌는 점에서 끊어 구간마다 줄인 뒤 다시 잇는다 */
  function simplifyRing(ring) {
    const pts = ring.slice(0, -1) // 닫는 점 빼고
    const n = pts.length
    if (n < 4) return round(ring)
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
      outPts.push(...simplify(run).slice(0, -1))
      i = j
    } while (i !== start)
    if (outPts.length < 3) return round(ring)
    outPts.push(outPts[0])
    return round(outPts)
  }

  return geo.features.map((f) => ({
    properties: f.properties,
    polygons: polygonsOf(f.geometry).map((polygon) => polygon.map(simplifyRing)),
  }))
}

/** 좌표를 DIGITS 자리로 — 반올림으로 겹친 이웃 점은 하나로 */
function round(ring) {
  const out = []
  for (const [x, y] of ring) {
    const p = [+x.toFixed(DIGITS), +y.toFixed(DIGITS)]
    const last = out[out.length - 1]
    if (!last || last[0] !== p[0] || last[1] !== p[1]) out.push(p)
  }
  return out
}

/** 고리의 넓이 (부호 — 반시계 +) */
export function signedArea(ring) {
  let sum = 0
  for (let i = 0; i + 1 < ring.length; i++) sum += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1]
  return sum / 2
}

function inside([x, y], ring) {
  let hit = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit
  }
  return hit
}

/**
 * 면 여러 개를 하나로 합친다 — 바깥 고리는 반시계, 구멍은 시계로 돌린 뒤, 두 면이 거꾸로 함께 가진 변을 지우고
 * 남은 변을 이어 고리로. 좌표를 다시 계산하지 않으므로 합친 테두리는 동 경계와 꼭짓점까지 같다.
 * @param {number[][][][][]} polygonsList 면마다의 polygons
 * @returns {{ coordinates: number[][][][], loose: number }} MultiPolygon 좌표와, 짝을 못 찾아 남은 변 수
 */
export function dissolve(polygonsList) {
  const pk = (p) => `${p[0]},${p[1]}`
  const pt = new Map()
  /** 방향 있는 변 "a>b" → 개수 */
  const edges = new Map()
  const add = (a, b) => {
    const ka = pk(a)
    const kb = pk(b)
    if (ka === kb) return
    pt.set(ka, a)
    pt.set(kb, b)
    const rev = `${kb}>${ka}`
    const rc = edges.get(rev)
    if (rc) {
      if (rc === 1) edges.delete(rev)
      else edges.set(rev, rc - 1)
      return
    }
    const k = `${ka}>${kb}`
    edges.set(k, (edges.get(k) ?? 0) + 1)
  }
  for (const polygons of polygonsList) {
    for (const polygon of polygons) {
      polygon.forEach((ring, r) => {
        if (ring.length < 4) return
        const ccw = signedArea(ring) > 0
        const want = r === 0 // 바깥 고리는 반시계
        const rr = ccw === want ? ring : [...ring].reverse()
        for (let i = 0; i + 1 < rr.length; i++) add(rr[i], rr[i + 1])
      })
    }
  }
  // 남은 변을 이어 고리로
  const out = new Map()
  for (const [k, c] of edges) {
    const [a, b] = k.split('>')
    for (let i = 0; i < c; i++) {
      if (!out.has(a)) out.set(a, [])
      out.get(a).push(b)
    }
  }
  const rings = []
  let loose = 0
  for (const startKey of [...out.keys()]) {
    while (out.get(startKey)?.length) {
      const ring = [startKey]
      let at = startKey
      let closed = false
      for (;;) {
        const nexts = out.get(at)
        if (!nexts?.length) break
        const next = nexts.pop()
        ring.push(next)
        at = next
        if (at === startKey) {
          closed = true
          break
        }
      }
      if (closed && ring.length >= 4) rings.push(ring.map((k) => pt.get(k)))
      else loose += ring.length - 1
    }
  }
  const outers = []
  const holes = []
  for (const ring of rings) {
    const a = signedArea(ring)
    if (a > 0) outers.push({ ring, area: a, holes: [] })
    else if (a < 0) holes.push(ring)
  }
  for (const hole of holes) {
    const owner = outers.filter((o) => inside(hole[0], o.ring) || inside(hole[1], o.ring)).sort((x, y) => x.area - y.area)[0]
    if (owner) owner.holes.push(hole)
  }
  return { coordinates: outers.map((o) => [o.ring, ...o.holes]), loose }
}
