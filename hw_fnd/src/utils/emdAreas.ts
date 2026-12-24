import { GEO_VERSION } from '../components/isoMap'
import { boxOf, containsPoint } from './geoShape'
import { useLoad } from './useLoad'

/** 시군구 안의 칸(행정동) — scripts/build-emd-areas.mjs (서울·인천·경기) */
const EMD_AREAS_URL = `/geo/korea-emd-areas.geojson?v=${GEO_VERSION}`

/** 칸 자료 — 시군구를 처음 고를 때(want) 한 번 받는다 */
export function useEmdAreas(want: boolean) {
  return useLoad(want ? 'emd-areas' : null, (signal) =>
    fetch(EMD_AREAS_URL, { signal }).then((r) => {
      if (!r.ok) throw new Error(`${EMD_AREAS_URL} ${r.status}`)
      return r.json() as Promise<GeoJSON.FeatureCollection>
    }),
  )
}

export interface AreaInfo {
  name: string
  /** 든 시군구 코드 */
  sgg: string
  box: [number, number, number, number]
  count: number
  geometry: GeoJSON.Geometry
}

/** 칸마다 이름·든 시군구·경계 상자·건수, 물건마다 든 칸 — 좌표가 칸 안에 드는지로 (칸 이름과 주소의 동이 달라도) */
export function indexAreas(features: readonly GeoJSON.Feature[], points: readonly { id: string; lat: number | null; lng: number | null }[]): { info: Map<string, AreaInfo>; areaOf: Map<string, string> } {
  const info = new Map<string, AreaInfo>()
  for (const f of features) {
    const box = boxOf(f.geometry)
    if (box) info.set(String(f.properties?.code), { name: String(f.properties?.name), sgg: String(f.properties?.sgg), box, count: 0, geometry: f.geometry })
  }
  const areaOf = new Map<string, string>()
  for (const p of points) {
    if (p.lat == null || p.lng == null) continue
    for (const [code, a] of info) {
      const [w, s, e, n] = a.box
      if (p.lng < w || p.lng > e || p.lat < s || p.lat > n || !containsPoint(a.geometry, p.lng, p.lat)) continue
      areaOf.set(p.id, code)
      a.count++
      break
    }
  }
  return { info, areaOf }
}
