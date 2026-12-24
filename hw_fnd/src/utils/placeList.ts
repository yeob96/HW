/** 지도 화면(PlaceMapScreen)의 물건 셈 — 어느 시군구에 드는지, 건수, 같은 자리 묶기, 짧은 이름 */

/** 지도 화면에 올리는 물건 — 탭마다 여기에 가격·마감 따위를 더한다 */
export interface MapPlace {
  id: string
  /** 시도·시군구를 뺀 짧은 이름 */
  title: string
  sido: string | null
  sgg: string | null
  /** 모르면 null — 목록에만 보인다 */
  lat: number | null
  lng: number | null
  /** 읍면동 가운데로 어림한 자리 */
  approx: boolean
}

/** 숫자로 세우기 — 모르는 값은 어느 차례든 늘 뒤로 */
export function byNumber<T>(value: (p: T) => number | null, dir: 1 | -1): (a: T, b: T) => number {
  return (a, b) => {
    const x = value(a)
    const y = value(b)
    return x === y ? 0 : x == null ? 1 : y == null ? -1 : (x - y) * dir
  }
}

/** 지도의 시군구 — 구가 나뉜 시(수원시)는 시 하나 */
export interface City {
  code: string
  name: string
  sido: string
}

/** 이름으로 지도의 시군구 찾기 — "수원시 장안구"는 수원시. 시군구가 없는 곳(세종)은 그 시도에 하나뿐인 시 */
export function cityFinder(cities: readonly City[]): (sido: string | null, sgg: string | null) => string | null {
  const bySido = new Map<string, City[]>()
  for (const c of cities) bySido.set(c.sido, [...(bySido.get(c.sido) ?? []), c])
  return (sido, sgg) => {
    const list = (sido && bySido.get(sido)) || []
    if (!sgg) return list.length === 1 ? list[0].code : null
    return (list.find((c) => c.name === sgg) ?? list.find((c) => sgg.startsWith(`${c.name} `)))?.code ?? null
  }
}

/**
 * 물건마다 든 시군구 코드 — 이름으로 먼저 (주소에 적힌 것이 좌표보다 확실하다), 모르는 이름이면 좌표로.
 * 어디인지 모르는 물건은 빠진다
 */
export function cityOfPlaces(places: readonly MapPlace[], cities: readonly City[], cityAt: (lng: number, lat: number) => string | null): Map<string, string> {
  const find = cityFinder(cities)
  const out = new Map<string, string>()
  for (const p of places) {
    const code = find(p.sido, p.sgg) ?? (p.lat != null && p.lng != null ? cityAt(p.lng, p.lat) : null)
    if (code) out.set(p.id, code)
  }
  return out
}

/** 시군구(5자리)·시도(앞 2자리) 코드마다 건수 */
export function countCities(codes: Iterable<string>): Map<string, number> {
  const out = new Map<string, number>()
  for (const code of codes) for (const key of [code, code.slice(0, 2)]) out.set(key, (out.get(key) ?? 0) + 1)
  return out
}

/** 같은 자리에 있는 것들 — 상가 한 동이 통째로 나오면 150건이 한 점에 겹친다 */
export interface Spot<T> {
  key: string
  lng: number
  lat: number
  items: T[]
}

export const spotKey = (p: { lat: number | null; lng: number | null }): string | null => (p.lat == null || p.lng == null ? null : `${p.lng},${p.lat}`)

/** 자리마다 묶는다 — 차례는 준 그대로. 좌표를 모르는 것은 빠진다 */
export function groupSpots<T extends { lat: number | null; lng: number | null }>(places: readonly T[]): Map<string, Spot<T>> {
  const out = new Map<string, Spot<T>>()
  for (const p of places) {
    const key = spotKey(p)
    if (key == null || p.lat == null || p.lng == null) continue
    const spot = out.get(key)
    if (spot) spot.items.push(p)
    else out.set(key, { key, lng: p.lng, lat: p.lat, items: [p] })
  }
  return out
}

/** 이름 맨 앞의 "서울특별시 강남구 ", "인천 남동구 ", "경기도 수원시 장안구 " */
const REGION = new RegExp(
  '^(?:(?:서울|부산|대구|인천|광주|대전|울산)(?:특별시|광역시)?|세종(?:특별자치시|시)?|전남광주통합특별시|(?:경기|강원|제주|전북)(?:특별자치도|도)?|(?:충청|전라|경상)[남북]도|충[남북]|전남|경[남북])\\s+' +
    '(?:\\S{1,5}[시군구]\\s+(?:\\S{1,4}구\\s+)?)?',
)

/** 이름 앞의 시도·시군구를 뺀다 — 목록에는 고른 지역이 이미 위에 있다. "인천 남동구 만수동 1011-1" → "만수동 1011-1" */
export function shortTitle(name: string, sgg: string | null): string {
  const s = name.trim()
  // 시군구 이름이 맨 앞이나 시도 이름 바로 뒤에 있을 때만 (단지 이름 속의 같은 글자는 그대로)
  const at = sgg ? s.indexOf(`${sgg} `) : -1
  if (sgg && at >= 0 && at <= 10) return s.slice(at + sgg.length).trim() || s
  // 시군구를 모르거나(내 목록) 이름에 옛 구 이름이 적혀 있으면(서구 청라동 — 지금은 서해구) 글자 모양으로
  return s.replace(REGION, '') || s
}

/** "문산읍 선유리 772-27외 2필지 온누리파크1단지 …" → 동네 / 지번 / 나머지. "국채보상로 지하 470" 처럼 지번이 아닌 것은 맞지 않는다 */
const LOT_NAME =
  /^((?:\S+[읍면]\s+)?\S+[리동가로길]\d*\s+)((?:산\s?)?\d+(?:-\d+)?(?:번지)?(?:\s*,\s*(?:산\s?)?\d+(?:-\d+)?(?:번지)?(?=[\s,]|$))*)(?:\s*외\s*\d*\s*필지)?[,\s]*(.*)$/

/** "제102동 제2층 제201호" → "102동 201호" — 호수가 있으면 층은 뺀다 (좁은 목록에서 호수가 잘리지 않게) */
const shortUnit = (s: string) => s.replace(/(^|\s)제\s?(?=(?:비|지하?)?\d+(?:-\d+)?[동층호])/g, '$1').replace(/(^|\s)(?:(?:지하?)?\d+층|제지층)\s(?=\S*\d호(?:[\s(]|$))/g, '$1')

/** 그것만으로는 어디인지 모르는 것 — "제2층 제201호", "B동 15-2호", "주1동 502호", "B102호", "외 1,603호", "토지 및 위지상건물", "근린생활시설(임대 3)" */
const NOT_BUILDING = /^(?:제?\s?(?:비|지하?)?\s?\d|제지|[A-Za-z]{1,2}-?\d|[가-힣A-Za-z]{1,2}\d*동\s|외\s|토지|건물|[가-힣]{2,6}시설(?:[\s(]|$))/

/**
 * 목록·핀에 쓰는 이름 — 건물 이름과 호수를 앞에, 동네는 따로. 한 건물의 여러 호가 나란히 나오면 주소가 앞에 있을 때 모두 같아 보인다.
 * 건물 이름이 없으면(토지, "203호"만 있는 것) 지번까지 이름에 둔다. 맨 뒤의 용도(다세대주택)는 아랫줄에 따로 보이므로 뺀다
 */
export function placeName(name: string, sgg: string | null, usage: string | null): { title: string; area: string | null } {
  const short = shortTitle(name, sgg)
  const m = LOT_NAME.exec(short)
  if (!m) return { title: short, area: null }
  const area = m[1].trim()
  const rest = shortUnit(usage && m[3].endsWith(usage) ? m[3].slice(0, -usage.length).trim() : m[3].trim())
  const building = rest.length > 3 && /^[가-힣A-Za-z]/.test(rest) && !NOT_BUILDING.test(rest)
  return building ? { title: rest, area } : { title: [area, m[2].trim(), rest].filter(Boolean).join(' '), area: null }
}
