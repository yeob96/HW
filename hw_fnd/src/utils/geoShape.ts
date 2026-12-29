/**
 * 지도 칸(GeoJSON 면) 도우미 — 점이 칸 안에 드는지, 칸의 경계 상자.
 * 좌표는 [경도, 위도]. Polygon·MultiPolygon 만 다룬다 (그 밖에는 안에 들지 않는 것으로)
 */

type Ring = number[][]

/** 점이 고리 안에 드는지 — 반직선 교차 세기 */
function inRing(lng: number, lat: number, ring: Ring): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

function polygonsOf(geometry: GeoJSON.Geometry | null | undefined): Ring[][] {
  if (!geometry) return []
  if (geometry.type === 'Polygon') return [geometry.coordinates]
  if (geometry.type === 'MultiPolygon') return geometry.coordinates
  return []
}

/** 점이 면 안에 드는지 — 바깥 고리 안이고 구멍 밖이면 */
export function containsPoint(geometry: GeoJSON.Geometry | null | undefined, lng: number, lat: number): boolean {
  return polygonsOf(geometry).some(([outer, ...holes]) => outer != null && inRing(lng, lat, outer) && !holes.some((h) => inRing(lng, lat, h)))
}

/** 상자를 적어도 min 도(度)만큼은 넓게 — 가운데는 그대로 */
export function atLeast([w, s, e, n]: [number, number, number, number], min: number): [number, number, number, number] {
  const padX = Math.max((min - (e - w)) / 2, 0)
  const padY = Math.max((min - (n - s)) / 2, 0)
  return [w - padX, s - padY, e + padX, n + padY]
}

/** 면의 테두리를 선으로 — 구멍의 테두리도 */
export function borderOf(geometry: GeoJSON.Geometry | null | undefined): GeoJSON.MultiLineString | null {
  const rings = polygonsOf(geometry).flat()
  return rings.length > 0 ? { type: 'MultiLineString', coordinates: rings } : null
}

/**
 * 이웃한 면들을 합친 바깥 테두리 — 두 면이 같이 쓰는 변은 안쪽이라 지운다.
 * 이웃끼리 꼭짓점이 똑같은 자료에서만 맞다 (칸 자료 korea-emd-areas 가 그렇다)
 */
export function outerBorder(geometries: readonly (GeoJSON.Geometry | null | undefined)[]): GeoJSON.MultiLineString | null {
  const id = (p: number[]) => `${p[0]},${p[1]}`
  const edges = new Map<string, [number[], number[]]>()
  for (const ring of geometries.flatMap((g) => polygonsOf(g).flat())) {
    for (let i = 1; i < ring.length; i++) {
      const [a, b] = [ring[i - 1], ring[i]]
      const key = [id(a), id(b)].sort().join('|')
      if (!edges.delete(key)) edges.set(key, [a, b])
    }
  }
  const at = new Map<string, string[]>()
  for (const [key, ends] of edges) for (const p of ends) at.set(id(p), [...(at.get(id(p)) ?? []), key])
  // 남은 변은 모두 고리를 이룬다 — 한 변에서 시작해 이어지는 변이 없을 때까지
  const lines: number[][][] = []
  for (const [first, ends] of edges) {
    edges.delete(first)
    const line = [...ends]
    for (;;) {
      const end = line[line.length - 1]
      const next = at.get(id(end))?.find((k) => edges.has(k))
      if (!next) break
      const [a, b] = edges.get(next)!
      edges.delete(next)
      line.push(id(a) === id(end) ? b : a)
    }
    lines.push(line)
  }
  return lines.length > 0 ? { type: 'MultiLineString', coordinates: lines } : null
}

/** 면의 경계 상자 [서, 남, 동, 북] — 면이 없으면 null */
export function boxOf(geometry: GeoJSON.Geometry | null | undefined): [number, number, number, number] | null {
  let w = Infinity
  let s = Infinity
  let e = -Infinity
  let n = -Infinity
  for (const polygon of polygonsOf(geometry)) {
    for (const [x, y] of polygon[0] ?? []) {
      if (x < w) w = x
      if (x > e) e = x
      if (y < s) s = y
      if (y > n) n = y
    }
  }
  return Number.isFinite(w) ? [w, s, e, n] : null
}
