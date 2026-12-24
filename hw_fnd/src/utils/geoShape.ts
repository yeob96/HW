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
