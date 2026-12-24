/** 지역 부동산 뉴스에 쓰는 셈 — 붙어 있는 지역 찾기, 기사 제목 풀기 (화면은 components/RegionNews.tsx) */

interface Region {
  code: string
  sido: string
  name: string
}

export interface NewsPlace {
  /** 뉴스를 물을 시군구코드 — 구가 나뉜 시는 그중 하나 */
  code: string
  /** "하남시" · "강동구" — 구가 나뉜 시(성남시 수정구)는 시 이름 */
  label: string
}

/** 기사는 시 단위로 나오므로 구가 나뉜 시는 시 이름으로. 서울·인천 자치구는 그대로 */
const labelOf = (r: Region) => (r.sido.endsWith('도') ? r.name.split(' ')[0] : r.name)
const placeKey = (r: Region) => `${r.sido} ${labelOf(r)}`

/**
 * 고른 시군구와, 거기 붙어 있는 지역들 — 맞닿은 경계가 긴 순서로 limit 곳까지.
 * 붙어 있는지는 지도의 동 칸(properties.sgg 가 시군구코드)이 꼭짓점을 함께 쓰는지로 안다. 칸을 아직 못 받았으면 고른 곳만
 */
export function newsPlaces(region: Region, regions: Region[], areas: GeoJSON.Feature[], limit = 6): NewsPlace[] {
  const own = { code: region.code, label: labelOf(region) }
  const ownKey = placeKey(region)
  const placeOf = new Map(regions.map((r) => [r.code, r]))
  const border = new Set<string>()
  const others: { region: Region; geometry: GeoJSON.Geometry }[] = []
  for (const f of areas) {
    const r = placeOf.get(String(f.properties?.sgg))
    if (!r) continue
    if (placeKey(r) === ownKey) eachVertex(f.geometry, (v) => border.add(v))
    else others.push({ region: r, geometry: f.geometry })
  }
  const shared = new Map<string, { place: NewsPlace; count: number }>()
  for (const { region: r, geometry } of others) {
    let count = 0
    eachVertex(geometry, (v) => {
      if (border.has(v)) count++
    })
    if (count === 0) continue
    const old = shared.get(placeKey(r))
    if (old) old.count += count
    else shared.set(placeKey(r), { place: { code: r.code, label: labelOf(r) }, count })
  }
  const near = [...shared.values()].sort((a, b) => b.count - a.count).slice(0, limit)
  return [own, ...near.map((n) => n.place)]
}

function eachVertex(geometry: GeoJSON.Geometry, visit: (key: string) => void) {
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.type === 'MultiPolygon' ? geometry.coordinates : []
  for (const polygon of polygons) {
    for (const ring of polygon) {
      for (const [x, y] of ring) visit(`${x},${y}`)
    }
  }
}

const ENTITIES: Record<string, string> = { quot: '"', amp: '&', lt: '<', gt: '>', apos: "'", nbsp: ' ' }

/** 네이버가 준 제목("<b>하남시</b> &quot;교통&quot;")을 글자와 굵은 글자로 — HTML 로 넣지 않고 글자로만 그린다 */
export function newsText(html: string): { text: string; bold: boolean }[] {
  const out: { text: string; bold: boolean }[] = []
  let bold = false
  for (const part of html.split(/(<\/?b>)/i)) {
    if (/^<b>$/i.test(part)) bold = true
    else if (/^<\/b>$/i.test(part)) bold = false
    else if (part) out.push({ text: decode(part), bold })
  }
  return out
}

const decode = (s: string) =>
  s.replace(/&(?:#(\d{1,6})|#x([0-9a-f]{1,5})|([a-z]+));/gi, (whole, dec, hex, name) => {
    if (name) return ENTITIES[name.toLowerCase()] ?? whole
    const code = dec ? parseInt(dec, 10) : parseInt(hex, 16)
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole
  })

/** 기사를 낸 곳 — 원문 주소의 앞부분 ("https://www.example.com/a" → "example.com") */
export function newsSource(url: string): string {
  try {
    return new URL(url).hostname.replace(/^(www|m|news)\./, '')
  } catch {
    return ''
  }
}
