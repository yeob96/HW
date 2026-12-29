import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { type FavoriteSnapshot, type FavoriteType, type PopularPeriod, type Sigungu, fetchRegions } from '../api/client'
import { type AreaInfo, indexAreas, useEmdAreas } from '../utils/emdAreas'
import { kindColor } from '../utils/favoriteStyle'
import { atLeast } from '../utils/geoShape'
import { type MyItem, boxOfItems, nextIndex, pointOf } from '../utils/myPlaces'
import { type MapPlace, cityFinder, cityOfPlaces, countCities, groupSpots, spotKey } from '../utils/placeList'
import { newsPlaces } from '../utils/regionNews'
import { type PanelPager, type PanelSwipe, type SheetPos, useLinger } from '../utils/sidePanel'
import { type LastPlace, decideStart, mineLabel, placeItem, readLastPlace, saveLastPlace, visitOf } from '../utils/startPlace'
import { useLoad } from '../utils/useLoad'
import { AREA_MIN_DEG, KOREA_CENTER, isCompact, isTouch, isShort, isWide, useMapStage } from '../utils/useMapStage'
import { useMyPlaces } from '../utils/useMyPlaces'
import { ROW_H, useListPages } from '../utils/usePageSize'
import { ApiProblem } from './ApiProblem'
import { ComplexMap, type ComplexMapControls, type MapPin } from './ComplexMap'
import { FavoriteButton } from './FavoriteButton'
import type { IsoPick, IsoRegions } from './isoMap'
import { Pager } from './ListPager'
import { FindSwitch } from './find/FindSwitch'
import { WishInvite } from './find/WishInvite'
import { MapLoading } from './MapLoading'
import { AreaTag, MapCorner, MapListPanel, MapSearchOverlay, MapStagePage, MapStatus, MineEntryButton, TopTenRow } from './MapStageParts'
import type { MapTool } from './MapToolsMenu'
import { MyPlacesPanel } from './MyPlacesPanel'
import { RegionMultiPicker } from './RegionMultiPicker'
import { RegionNews } from './RegionNews'

/** 목록 한 줄에 적을 것 */
export interface PlaceRow {
  /** 이름 앞의 작은 표시 (경고) */
  badge?: ReactNode
  /** 둘째 줄의 큰 글자 */
  price: string
  /** 금액이 아닌 말("임대료는 공고문에")이라 회색으로 */
  muted?: boolean
  sub: string
  note?: ReactNode
  /** 핀 이름 뒤에 붙일 짧은 금액 — 없으면 price, null 이면 이름만 */
  pin?: string | null
}

/** 물건 창(SidePanelFrame)에 그대로 넘길 것 */
export interface PlacePanelProps {
  top: number
  narrow: boolean
  leaving: boolean
  pos: SheetPos
  onMove: (pos: SheetPos) => void
  onClose: () => void
  pager?: PanelPager
  /** 추천을 넘겨 보는 카드로 — 관심·닫기 단추는 카드의 단추가 대신한다 */
  swipe?: PanelSwipe
  /** 지도에 찍힌 자리 — 다니는 곳까지 걸리는 시간을 잰다. 모르면 null */
  point?: { lat: number; lng: number } | null
}

/** 지도의 자리 — 정확히 / 읍면동 가운데로 어림 / 모름 */
export type Placed = 'exact' | 'approx' | 'none'

/** 어디를 보는지 — 전국 → 시도 → 시군구(목록 창이 열린다) → 동 */
interface Where {
  sido: string | null
  city: IsoPick | null
  area: string | null
}
const KOREA: Where = { sido: null, city: null, area: null }
/** 창에 연 물건 — 조건을 바꿔 목록에서 빠져도 창과 지도는 그대로 두게 자리까지 적어 둔다 */
interface Opened {
  id: string
  lng: number | null
  lat: number | null
  from: PanelPager['from']
}
/** 연 것이나 열 것 — 목록의 물건이든 내 관심이든 */
type Openable = Pick<Opened, 'id' | 'lng' | 'lat'>

/** 동 칸과 지역 뉴스가 있는 곳 */
const hasAreas = (sido: string | null) => sido === '서울특별시' || sido === '인천광역시' || sido === '경기도'
const NO_COMPLEXES: never[] = []

/**
 * 지도가 화면을 가득 채우는 물건 화면 — 아파트 시세(AptMapPage)와 같은 모습과 움직임. 공매·경매, 임대, 분양, 중개 매물이 함께 쓴다.
 *
 * 조건에 맞는 물건 전부(places)를 한 번에 받아 시도·시군구 건수, 목록, 핀을 모두 이것으로 그린다. 시도 → 시군구 → 동(수도권) → 물건으로 들어가고
 * 휠을 아래로 굴리면 한 단계씩 나온다. 로그인한 사람의 관심이 있으면 그 목록에서 시작해 옆으로 넘겨 본다.
 */
export function PlaceMapScreen<T extends MapPlace>({
  tab,
  title,
  kind,
  unit = '건',
  spread = false,
  favorite,
  faded,
  places,
  loading,
  error,
  startAt,
  search,
  lead,
  summary,
  notice,
  empty,
  sorts,
  row,
  topTen,
  head,
  onCity,
  panel,
  tools,
  children,
}: {
  /** 탭 이름 — 이번 접속에 보던 쪽을 탭마다 따로 기억한다 */
  tab: 'listings' | 'studio' | 'presale' | 'rental' | 'auction'
  title: string
  kind: FavoriteType
  unit?: string
  /** 시군구를 모르는 것(시도 전체·전국을 대상으로 한 공고)을 그 시도의 시군구 목록 끝에 함께 보인다. 끄면 목록에 없다 */
  spread?: boolean
  /** 관심에 담을 id 와 보일 정보 — 없으면 물건 id 그대로 (공고는 한 공고가 여러 자리다) */
  favorite?: (place: T) => { id: string; snapshot?: FavoriteSnapshot } | null
  /** 흐린 점으로 — 이미 끝난 것 */
  faded?: (place: T) => boolean
  /** 조건에 맞는 전부 — 처음 받는 중이면 undefined */
  places: T[] | undefined
  loading: boolean
  error: unknown
  /** 여기서 시작 — 카드·목록에서 고른 지역을 이어 본다 ("경기도>하남시") */
  startAt?: string | null
  /** 떠 있는 검색창 — 지역 고르개는 이 화면이 만들어 준다 */
  search: (region: ReactNode) => ReactNode
  /** 검색창 아래 줄 맨 앞 — 종류를 바꿀 때는 열어 둔 창을 닫는다(closeItem) */
  lead?: (closeItem: () => void) => ReactNode
  /** 무엇이 몇 건인지 ("집 650건") */
  summary: string
  /** 안내 대신 보일 글 (아직 준비 중) */
  notice?: string
  /** 목록이 비었을 때 */
  empty: string
  sorts: readonly { value: string; label: string; compare: (a: T, b: T) => number }[]
  row: (place: T) => PlaceRow
  /** 목록 창의 TOP 10 — open 은 그 물건이 지도에 있으면 그 지역으로 가서 연다 (없으면 null) */
  topTen?: (period: PopularPeriod, onPeriod: (p: PopularPeriod) => void, open: (id: string) => (() => void) | undefined) => ReactNode
  /** 목록 맨 위에 보일 것 — 보고 있는 지역의 물건으로 */
  head?: (shown: readonly T[]) => ReactNode
  /**
   * 시군구마다 따로 받는 자료(원룸 월세) — 고른 시군구가 바뀔 때마다 부르고, places 는 그 시군구의 것만 준다.
   * 전국 건수를 모르니 지도에 건수를 적지 않고, 관심에 담지 않는 것이라 내 관심으로 시작하지도 않는다
   */
  onCity?: (code: string | null) => void
  /** 물건 창 — placed 는 지도에 어떻게 표시했는지 (목록에 없는 것이면 모른다) */
  panel: (item: { id: string; title: string | null; placed?: Placed }, props: PlacePanelProps) => ReactNode
  /** 지도 설정에 더할 단추 — here 는 보고 있는 지역 ("경기도>수원시 장안구", …) */
  tools?: (here: string[]) => MapTool[]
  children?: ReactNode
}) {
  const visit = visitOf(tab)
  const [where, setWhere] = useState<Where>(KOREA)
  const { sido, city, area } = where
  const [opened, setOpened] = useState<Opened | null>(null)
  const openId = opened?.id ?? null
  const shownId = useLinger(openId)
  /** 내 관심을 보는 중 — 왼쪽에 시군구 목록 대신 내 관심만 */
  const [mine, setMine] = useState(false)
  const purpose = tab === 'listings' || tab === 'studio' ? 'home' : tab
  const way = <FindSwitch kind={purpose} at={purpose === 'home' ? (tab as 'listings' | 'studio') : 'map'} />
  const my = useMyPlaces(mine && shownId ? `${kind}:${shownId}` : null)
  const keeps = onCity == null
  const favorites = useMemo(() => (keeps ? (my.favorites?.filter((i) => i.kind === kind) ?? null) : null), [my.favorites, kind, keeps])
  const mineItems = useMemo(() => (mine ? (favorites ?? []) : null), [mine, favorites])

  const [sort, setSort] = useState(sorts[0].value)
  const [period, setPeriod] = useState<PopularPeriod>('day')
  /** 목록에서 마우스를 올린 것 · 지도의 점에 마우스를 올린 자리 · 마우스를 올린 동 */
  const [hoverId, setHoverId] = useState<string | null>(null)
  const [hoverSpot, setHoverSpot] = useState<string | null>(null)
  const [hoverArea, setHoverArea] = useState<string | null>(null)
  const [mapBusy, setMapBusy] = useState(false)
  const [iso, setIso] = useState<IsoRegions | null>(null)

  const all = useMemo(() => places ?? [], [places])
  const cities = useMemo(() => iso?.cities() ?? [], [iso])
  const cityOf = useMemo(() => (iso ? cityOfPlaces(all, cities, (lng, lat) => iso.regionAt(lng, lat)) : new Map<string, string>()), [iso, cities, all])
  /** 시군구를 모르는 것 — 시도도 없으면 전국 */
  const wide = useMemo(() => (spread && iso ? all.filter((p) => !cityOf.has(p.id)) : []), [spread, iso, all, cityOf])
  const counts = useMemo(() => {
    const out = countCities(cityOf.values())
    const sidos = new Map(cities.map((c) => [c.sido, c.code.slice(0, 2)]))
    for (const p of wide) {
      const code = p.sido && sidos.get(p.sido)
      if (code) out.set(code, (out.get(code) ?? 0) + 1)
    }
    return out
  }, [cityOf, cities, wide])
  const points = useMemo(() => all.flatMap((p) => (p.lng != null && p.lat != null ? [[p.lng, p.lat] as [number, number]] : [])), [all])

  // ── 고른 시군구 ──
  const cityCode = city?.code ?? null
  useEffect(() => onCity?.(cityCode), [onCity, cityCode])
  const cityPlaces = useMemo(() => (city ? all.filter((p) => cityOf.get(p.id) === city.code) : []), [city, all, cityOf])
  // 동 칸은 수도권만 — 처음 들어갈 때 한 번 받는다
  const [wantAreas, setWantAreas] = useState(false)
  if (city && hasAreas(city.sido) && !wantAreas) setWantAreas(true)
  const areasData = useEmdAreas(wantAreas)
  const subAreas = useMemo<GeoJSON.FeatureCollection | null>(() => {
    // 지도 판은 시(수원시) 단위라 그 안 구들의 칸을 모두 (구 코드는 시 코드와 앞 네 자리가 같다)
    const features = city && hasAreas(city.sido) ? areasData.data?.features.filter((f) => String(f.properties?.sgg).slice(0, 4) === city.code.slice(0, 4)) : null
    return features?.length ? { type: 'FeatureCollection', features } : null
  }, [city, areasData.data])
  const areaIndex = useMemo(() => indexAreas(subAreas?.features ?? [], cityPlaces), [subAreas, cityPlaces])
  const compare = sorts.find((s) => s.value === sort)?.compare ?? sorts[0].compare
  const here = useMemo(() => cityPlaces.filter((p) => !area || areaIndex.areaOf.get(p.id) === area).sort(compare), [cityPlaces, area, areaIndex, compare])
  const wideHere = useMemo(() => (city && !area ? wide.filter((p) => !p.sido || p.sido === city.sido).sort(compare) : []), [city, area, wide, compare])
  const listed = useMemo(() => (wideHere.length ? [...here, ...wideHere] : here), [here, wideHere])
  const pages = useListPages(listed, `${city?.code}|${area}|${sort}|${places?.length}`, hoverSpot ? listed.findIndex((p) => spotKey(p) === hoverSpot) : -1)

  // ── 자리 ──
  const mapControls = useRef<ComplexMapControls>(null)
  const spots = useMemo(() => groupSpots<Openable>(mineItems ?? listed), [mineItems, listed])
  /** 같은 자리에 겹친 것들 — 옆으로 넘겨 본다 */
  const group = opened ? (spots.get(spotKey(opened) ?? '')?.items ?? []) : []
  const flipping: readonly Openable[] = mineItems ?? group
  const extra = tools?.(hereOf(where, cityPlaces)) ?? []
  const stage = useMapStage({
    controls: mapControls,
    pickedId: openId,
    placeKey: `${mine}|${area}`,
    listOpen: city != null,
    bare: mine,
    paged: flipping.length > 1,
    tools: 2 + extra.length,
  })
  const { narrow, listYields, panelTop, listTop } = stage

  // 철도 노선도 — 시군구로 들어가면 저절로. 단추로 고른 뜻은 저절로와 같아지게 누를 때까지 이어진다 (시세 지도와 같다)
  const [railPref, setRailPref] = useState<boolean | null>(null)
  const railAuto = city != null || (mine && openId != null)
  const railShown = railPref ?? railAuto
  useEffect(() => mapControls.current?.setRail(railShown), [railShown])

  // ── 옮겨 다니기 ──
  /** 지난번에 보던 동·물건을 여는 중 — 받는 대로 이어서 들어간다. 그 사이에 다른 곳을 누르면 그만둔다 */
  const [resume, setResume] = useState<LastPlace | null>(null)
  const go = (next: Where) => {
    setResume(null)
    setOpened(null)
    if (mine) {
      visit.browsing = true
      setMine(false)
    }
    setWhere(next)
  }
  const openCity = (c: IsoPick, fly: boolean) => {
    go({ sido: c.sido, city: c, area: null })
    if (fly) mapControls.current?.showRegion(c.code)
  }
  const showSido = (name: string) => {
    go({ sido: name, city: null, area: null })
    mapControls.current?.showSido(name)
  }
  const showArea = (box: AreaInfo['box']) => mapControls.current?.showBox(atLeast(box, AREA_MIN_DEG))
  const enterArea = (code: string) => {
    const a = areaIndex.info.get(code)
    if (!a) return
    go({ ...where, area: code })
    showArea(a.box)
  }
  const pickRegion = (pick: IsoPick) => {
    if (pick.kind === 'city') openCity(pick, false)
    else go({ sido: pick.name, city: null, area: null })
  }
  /** 한 단계 위로 — 동 → 시군구 → 시도 → 전국 */
  const goUp = () => {
    if (area && city) openCity(city, true)
    else if (city) showSido(city.sido)
    else {
      go(KOREA)
      mapControls.current?.home()
    }
  }

  /** 물건을 연다 — 지도는 그 자리를 창에 가리지 않는 곳 가운데에 두고 빙 돈다. 같은 자리에서 넘기는 것(still)이면 지도는 그대로 */
  const openItem = (p: Openable, { from = 0, pos = 'half', still = false }: { from?: PanelPager['from']; pos?: SheetPos; still?: boolean } = {}) => {
    setResume(null)
    setOpened({ id: p.id, lng: p.lng, lat: p.lat, from })
    stage.setSheet({ id: p.id, pos })
    if (mine) visit.key = p.id
    if (still) return
    if (p.lng != null && p.lat != null) stage.showSpot(p.lng, p.lat, undefined, pos === 'down' ? 'down' : 'half')
    else if (city && !mine) mapControls.current?.showRegion(city.code, stage.spotPadding(pos === 'down' ? 'down' : 'half')) // 자리를 모르면 그 시를 창에 가리지 않게
    else mapControls.current?.home() // 위치를 모르면 앞에 보던 곳을 계속 돌지 않게
  }
  /** 다른 지역에 있어도 그 지역으로 가서 연다 (TOP 10) */
  const openAnywhere = (id: string) => {
    const p = all.find((x) => x.id === id)
    const code = p && cityOf.get(id)
    const c = code ? iso?.cityPick(code) : null
    if (!p || !c) return undefined
    return () => {
      if (c.code !== city?.code) go({ sido: c.sido, city: c, area: null })
      else if (area && areaIndex.areaOf.get(id) !== area) go({ ...where, area: null })
      openItem(p)
    }
  }
  const closeItem = () => {
    if (!opened) return
    setResume(null)
    setOpened(null)
    const a = area ? areaIndex.info.get(area) : null
    if (mine) {
      visit.key = null
      showMine(mineItems ?? [])
    } else if (a) showArea(a.box)
    else if (city) mapControls.current?.showRegion(city.code)
    else mapControls.current?.stopOrbit(true)
  }

  // ── 내 관심 ──
  const showMine = (items: MyItem[]) => {
    const box = boxOfItems(items)
    if (box) mapControls.current?.showBox(box, stage.boxPadding())
    else mapControls.current?.home()
  }
  /** 내 관심으로 — 넓은 화면은 목록 옆에 하나(보던 것, 없으면 맨 앞)를 바로 열고, 휴대폰은 목록부터 */
  const enterMine = () => {
    const items = favorites ?? []
    visit.browsing = false
    setResume(null)
    setMine(true)
    setWhere(KOREA)
    setHoverId(null)
    setOpened(null)
    const first = isCompact() || isTouch() ? null : (items.find((i) => i.id === visit.key) ?? items[0])
    if (first) openItem(first)
    else showMine(items)
  }
  const at = opened ? flipping.findIndex((i) => i.id === opened.id) : -1
  const pager: PanelPager | undefined =
    opened && at >= 0 && flipping.length > 1
      ? {
          label: mine ? mineLabel('favorites') : '이 자리',
          index: at,
          total: flipping.length,
          from: opened.from,
          go: (step) => openItem(flipping[nextIndex(at, step, flipping.length)], { from: step, pos: narrow ? stage.sheetOf(opened.id) : 'half', still: !mine }),
        }
      : undefined

  // ── 지도의 점 — 여러 건이 겹친 점의 이름은 열어 둔 물건이 있으면 그것 ──
  const openedKey = opened ? spotKey(opened) : null
  const openedTitle = openId ? (mineItems ?? listed).find((p) => p.id === openId)?.title : undefined
  const pins = useMemo<MapPin[] | undefined>(() => {
    const color = kindColor(kind)
    const name = (p: T, n: number) => {
      const { pin, price } = row(p)
      return labelOf(p.title, n, pin === undefined ? price : (pin ?? undefined))
    }
    if (mineItems) return [...groupSpots(mineItems).values()].map((s) => ({ key: s.key, lng: s.lng, lat: s.lat, color, count: s.items.length, label: labelOf((s.key === openedKey && openedTitle) || s.items[0].title, s.items.length) }))
    if (!city) return undefined
    return [...groupSpots(listed).values()].map((s) => ({
      key: s.key,
      lng: s.lng,
      lat: s.lat,
      color: faded && s.items.every(faded) ? FADED : color,
      count: s.items.length,
      approx: s.items.every((p) => p.approx),
      label: s.key === openedKey && openedTitle ? labelOf(openedTitle, s.items.length) : name(s.items[0], s.items.length),
    }))
    // row·faded 는 화면마다 새로 만들어지는 함수라 물건이 바뀔 때만 다시 적는다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mineItems, city, listed, kind, openedKey, openedTitle])
  const hovered = hoverId ? (mineItems ?? listed).find((p) => p.id === hoverId) : null
  const hoveredKey = hovered ? spotKey(hovered) : null
  const activePins = useMemo(() => [hoveredKey, openedKey], [hoveredKey, openedKey])

  // ── 처음 여는 자리 ──
  const [locating, setLocating] = useState(false)
  /** 시작 자리를 정해 준 회원 (손님 null) — undefined 면 아직 */
  const startedFor = useRef<string | null | undefined>(undefined)
  /** 어딘가를 보고 있는지 — 위치를 묻는 동안 사람이 먼저 고르면 그대로 둔다 */
  const settledRef = useRef(false)
  useEffect(() => {
    settledRef.current = mine || sido != null
  }, [mine, sido])
  /** 보던 곳으로 — deep 이면 동·물건까지 */
  const goPlace = (map: IsoRegions, place: LastPlace, deep: boolean) => {
    // 아파트 시세에서 보던 곳은 구 코드(수원시 장안구)라, 그 구가 든 시로
    const found = place.code && (map.cityPick(place.code) ?? cities.find((c) => c.sido === place.sido && c.code.slice(0, 4) === place.code?.slice(0, 4)))
    if (!found) {
      showSido(place.sido)
      return
    }
    openCity(found, true)
    if (deep && (place.area || placeItem(place, kind))) setResume(place)
  }
  /** 처음 온 사람 — 지금 있는 곳의 시도로. 위치는 이 안에서 시도를 찾는 데만 쓰고 어디에도 보내지 않는다. 못 받으면 전국 그대로 */
  const goHere = (map: IsoRegions) => {
    if (!navigator.geolocation) return
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocating(false)
        const code = map.regionAt(coords.longitude, coords.latitude)
        const here = code ? map.cityPick(code)?.sido : null
        if (here && !settledRef.current) showSido(here)
      },
      () => setLocating(false),
      { timeout: 10_000, maximumAge: 3_600_000 },
    )
  }
  useEffect(() => {
    if (!iso || startedFor.current === my.member) return
    const first = startedFor.current === undefined
    if (visit.member !== my.member) Object.assign(visit, { member: my.member, browsing: false, key: null })
    // 들어가 보던 중에 로그인하면 보던 곳 그대로 — 검색창 아래 '내 관심' 단추로 연다
    if (city || (first && sido)) {
      startedFor.current = my.member
      return
    }
    const [atSido, atSgg] = startAt?.split('>') ?? []
    const picked: LastPlace | null = atSido ? { sido: atSido, code: atSgg ? cityFinder(cities)(atSido, atSgg) : null, area: null, item: null } : null
    const start = decideStart({ loggedIn: keeps && my.member != null && !visit.browsing && !picked, favorites: favorites?.length ?? null, homes: 0, last: picked ?? readLastPlace() })
    if (!start) return
    startedFor.current = my.member
    if (start.kind === 'mine') enterMine()
    else if (first || mine) {
      if (start.kind === 'resume') goPlace(iso, start.place, first)
      else if (first) goHere(iso)
      else {
        go(KOREA)
        mapControls.current?.home()
      }
    }
    // 시작 자리는 받을 것(지도·관심)이 갖춰질 때 한 번만 정한다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [iso, my.member, favorites, city, sido])

  // 보던 동·물건으로 이어서 — 동 칸이 오면 칸을 고르고, 물건이 오면 연다
  useEffect(() => {
    if (!resume || !city) return
    const id = placeItem(resume, kind)
    if (resume.area && resume.area !== area) {
      if (areasData.loading) return
      if (!areaIndex.info.has(resume.area)) setResume({ ...resume, area: null })
      else if (id) setWhere({ ...where, area: resume.area })
      else enterArea(resume.area)
      return
    }
    if (id && !places) return
    const p = id && all.find((x) => x.id === id)
    if (p) openItem(p)
    else {
      setResume(null)
      if (area) enterArea(area) // 물건이 없어졌으면 보던 동까지만
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resume, city, area, areaIndex, areasData.loading, places])

  // 지금 보는 곳을 이 브라우저에 적어 둔다 — 시세 지도와 함께 쓴다. 내 관심과 전국은 적지 않고, 이어서 들어가는 중에는 다 들어간 뒤에
  useEffect(() => {
    if (mine || resume || !sido) return
    saveLastPlace({ sido, code: city?.code ?? null, area, item: keeps && city && openId ? `${kind}:${openId}` : null })
  }, [mine, resume, sido, city, area, openId, kind, keeps])

  // ── 그리기 ──
  const tree = useMemo(() => {
    const out: Record<string, string[]> = {}
    for (const c of cities) (out[c.sido] ??= []).push(c.name)
    for (const list of Object.values(out)) list.sort((a, b) => a.localeCompare(b, 'ko'))
    return out
  }, [cities])
  /** 닫히는 동안에도 목록 창에 이름이 남아 있게 */
  const shownCity = useLinger(city)
  const regions = useLoad(wantAreas ? 'regions' : null, () => fetchRegions())
  const news = useMemo(() => {
    const home: Sigungu | undefined = shownCity ? regions.data?.find((r) => r.sido === shownCity.sido && r.code.slice(0, 4) === shownCity.code.slice(0, 4)) : undefined
    return home ? newsPlaces(home, regions.data ?? [], areasData.data?.features ?? []) : []
  }, [shownCity, regions.data, areasData.data])
  const [newsOpen, setNewsOpen] = useState(() => isWide() && !isShort())

  const sidoCode = sido ? cities.find((c) => c.sido === sido)?.code.slice(0, 2) : null
  const status =
    city || mine
      ? null
      : (notice ??
        (locating && !sido
          ? '지금 계신 곳의 시도를 찾고 있어요'
          : !keeps
            ? sido
              ? '시군구를 누르면 목록이 열려요'
              : `${summary} · 시도를 눌러 보세요`
          : !places
            ? null
            : sido
              ? `${sido} ${(counts.get(sidoCode ?? '') ?? 0).toLocaleString()}${unit} · 시군구를 누르면 목록이 열려요`
              : `${summary} · 시도를 눌러 보세요`))
  const busy = mapBusy || (loading && !places && (keeps || city != null)) || (city != null && areasData.loading)
  const hoveredArea = city && hoverArea ? areaIndex.info.get(hoverArea) : null
  const mineCount = favorites?.length ?? 0
  const shownPlace = shownId ? all.find((p) => p.id === shownId) : undefined

  return (
    <MapStagePage stage={stage} title={title} covered={shownId != null}>
      <ComplexMap
        ref={mapControls}
        externalControls
        locked
        onWheelOut={() => {
          if (opened) closeItem()
          else if (!mine && sido) goUp() // 내 관심은 목록 전체가 맨 바깥
        }}
        cityPadding={stage.cityPadding}
        nearDetail
        complexes={NO_COMPLEXES}
        heatPoints={points}
        heat={!city && !mine}
        regionCounts={counts}
        unit={unit}
        onReady={setIso}
        pins={pins}
        activePins={activePins}
        onPin={(key) => {
          const first = spots.get(key)?.items[0]
          if (first && key !== openedKey) openItem(first)
        }}
        onPinHover={setHoverSpot}
        place={opened?.lng != null && opened.lat != null ? { lng: opened.lng, lat: opened.lat } : null}
        frozen={mine && openId != null}
        center={KOREA_CENTER}
        startWide
        onRegionClick={pickRegion}
        subAreas={subAreas}
        subAreaSelected={area}
        pickedSido={sido}
        pickedSgg={city?.code}
        parcels
        onBusy={setMapBusy}
        onSubAreaHover={setHoverArea}
        onSubAreaClick={enterArea}
        // 시군구를 고른 뒤에는 구역 이름표 대신 동 이름표 (아래)
        hoverTag={keeps && !city && openId == null}
        hoverTagClassName="absolute bottom-3 left-1/2 z-40 -translate-x-1/2"
      />

      <MapLoading show={busy} />

      <MapSearchOverlay
        stage={stage}
        views={way}
        lead={lead?.(closeItem)}
        search={search(
          <RegionMultiPicker
            regions={tree}
            depth={2}
            single
            value={city ? [`${city.sido}>${city.name}`] : []}
            onChange={([path]) => {
              const c = cities.find((x) => `${x.sido}>${x.name}` === path)
              if (c) openCity(c, true)
            }}
          />,
        )}
        below={
          <>
            {status && <MapStatus>{status}</MapStatus>}
            {!mine && mineCount > 0 && <MineEntryButton onClick={enterMine}>내 관심 {mineCount} 보기</MineEntryButton>}
            {error != null && !city && (
              <div className="w-full">
                <ApiProblem error={error} />
              </div>
            )}
          </>
        }
      />

      {/* 전국·시도를 보는 동안만 — 지역을 고르면 그 자리는 목록이 쓴다 */}
      {!city && !mine && openId == null && <WishInvite kind={purpose} top={listTop} />}

      {hoveredArea && <AreaTag name={hoveredArea.name} count={hoveredArea.count} unit={unit} current={hoverArea === area} />}

      <MapCorner stage={stage} controls={mapControls} picked={openId != null} shown={shownId != null} rail={railShown} onRail={(on) => setRailPref(on === railAuto ? null : on)} extra={extra} />

      {shownId &&
        panel(
          { id: shownId, title: (shownPlace ?? favorites?.find((i) => i.id === shownId))?.title ?? null, placed: shownPlace && (shownPlace.lat == null ? 'none' : shownPlace.approx ? 'approx' : 'exact') },
          { top: panelTop, narrow, leaving: openId !== shownId, pos: stage.sheetOf(shownId), onMove: (pos) => stage.moveSheet(shownId, pos), onClose: closeItem, pager, point: pointOf(shownPlace ?? favorites?.find((i) => i.id === shownId)) },
        )}

      {my.member && keeps && (
        <MyPlacesPanel
          kinds={['favorites']}
          kind="favorites"
          items={mineItems}
          counts={{ favorites: favorites?.length ?? null }}
          activeKey={openId && `${kind}:${openId}`}
          shown={mine && !listYields}
          top={listTop}
          onKind={enterMine}
          onPick={(item) => item.id !== openId && openItem(item)}
          onHover={(key) => setHoverId(key && key.slice(kind.length + 1))}
          onBrowse={() => {
            const last = readLastPlace()
            if (last && iso) goPlace(iso, last, false)
            else {
              go(KOREA)
              mapControls.current?.home()
            }
          }}
        />
      )}

      <MapListPanel
        label="고른 시군구 물건 목록"
        shown={city != null && !listYields}
        top={listTop}
        eyebrow={[shownCity?.sido, wideHere.length > 0 && `전역 공고 ${wideHere.length.toLocaleString()}`].filter(Boolean).join(' · ')}
        eyebrowTitle={wideHere.length > 0 ? `시군구를 정하지 않은 공고(시도 전체·전국) ${wideHere.length}건을 목록 끝에 함께 보여요` : undefined}
        title={shownCity?.name}
        area={area ? areaIndex.info.get(area)?.name : null}
        count={places ? `${listed.length.toLocaleString()}${unit}` : '…'}
        sort={sort}
        sorts={sorts}
        onSort={setSort}
        onClose={goUp}
        closeLabel={area ? '구역 닫기 — 시군구 화면으로' : '목록 닫기 — 시도 화면으로'}
      >
        {topTen && (
          <TopTenRow period={period} onPeriod={setPeriod}>
            {shownCity && topTen(period, setPeriod, openAnywhere)}
          </TopTenRow>
        )}
        {places && head?.(listed)}
        <ul ref={pages.listRef} className={`flex min-h-0 flex-1 basis-0 flex-col divide-y divide-neutral-500/20 overflow-hidden px-2 transition-opacity tight:group-has-data-[news=full]/list:hidden ${loading && places ? 'opacity-60' : ''}`}>
          {error != null && (
            <li className="px-1 py-2">
              <ApiProblem error={error} />
            </li>
          )}
          {loading && !places && <li className="px-2 py-6 text-center text-xs text-neutral-500">불러오는 중…</li>}
          {error == null && places && listed.length === 0 && <li className="px-2 py-6 text-center text-xs break-keep text-neutral-500">{notice ?? empty}</li>}
          {pages.items.map((p) => (
            <Row
              key={p.id}
              title={p.title}
              {...rowOnly(row(p))}
              over={faded?.(p)}
              active={p.id === openId || (hoverSpot != null && spotKey(p) === hoverSpot)}
              onHover={(on) => setHoverId(on ? p.id : null)}
              onPick={() => p.id !== openId && openItem(p)}
              heart={keeps && <Heart kind={kind} target={favorite ? favorite(p) : { id: p.id }} />}
            />
          ))}
        </ul>
        {pages.count > 1 && (
          <div className="tight:group-has-data-news/list:hidden">
            <Pager page={pages.page} count={pages.count} onPage={pages.setPage} />
          </div>
        )}
        {news.length > 0 && <RegionNews places={news} open={newsOpen} onOpen={setNewsOpen} pager={pages.count > 1 && <Pager mini page={pages.page} count={pages.count} onPage={pages.setPage} />} />}
      </MapListPanel>

      {children}
    </MapStagePage>
  )
}

const rowOnly = ({ badge, price, muted, sub, note }: PlaceRow) => ({ badge, price, muted, sub, note })

/** 끝난 것의 점 */
const FADED = '#9a928b'

const Heart = ({ kind, target }: { kind: FavoriteType; target: { id: string; snapshot?: FavoriteSnapshot } | null }) => target && <FavoriteButton type={kind} id={target.id} snapshot={target.snapshot} small />

const labelOf = (title: string, n: number, price?: string) => (n > 1 ? `${title} 외 ${n - 1}건` : [title, price].filter(Boolean).join(' '))

/** 보고 있는 지역을 목록 조건(시도>시군구)으로 — 지도의 시 하나에 든 구들을 모두. 세종은 시군구가 없어 시도로 */
function hereOf({ sido, city }: Where, cityPlaces: readonly MapPlace[]): string[] {
  if (!sido) return []
  if (!city) return [sido]
  const names = new Set(cityPlaces.flatMap((p) => (p.sido === city.sido && p.sgg ? [`${p.sido}>${p.sgg}`] : [])))
  return names.size ? [...names] : [city.sido.startsWith('세종') ? city.sido : `${city.sido}>${city.name}`]
}

/** 목록 한 줄 — 이름 / 가격·비고 / 설명. 한 건물의 여러 호는 이름 끝(호수)에서 갈리므로 이름이 한 줄을 다 쓴다. 높이는 시세 지도의 단지 줄과 같다 */
function Row({ title, badge, price, muted, sub, note, over, active, onHover, onPick, heart }: Omit<PlaceRow, 'pin'> & { title: string; /** 이미 끝난 것 — 금액을 회색으로 */ over?: boolean; active: boolean; onHover: (on: boolean) => void; onPick: () => void; heart: ReactNode }) {
  return (
    <li
      className={`flex items-center gap-1.5 rounded-lg pr-2 transition-colors ${active ? 'bg-orange-500/15 ring-1 ring-orange-500/50 ring-inset' : 'hover:bg-neutral-500/10'}`}
      style={{ height: `${ROW_H / 16}rem` }}
      onMouseEnter={() => onHover(true)}
      onMouseLeave={() => onHover(false)}
    >
      <button type="button" onClick={onPick} className="flex h-full min-w-0 flex-1 cursor-pointer flex-col justify-center pl-2.5 text-left">
        <span className="flex w-full items-center gap-1">
          {badge}
          <span className="truncate text-sm leading-[1.125rem] font-semibold" title={title}>
            {title}
          </span>
        </span>
        <span className="flex w-full items-baseline justify-between gap-2 leading-[1.125rem]">
          <span className={`truncate ${muted ? 'text-xs text-neutral-500 dark:text-neutral-400' : `text-sm font-bold ${over ? 'text-neutral-500 dark:text-neutral-400' : 'text-orange-600 dark:text-orange-400'}`}`}>{price}</span>
          <span className="shrink-0 text-xs text-neutral-500 dark:text-neutral-400">{note}</span>
        </span>
        <span className="w-full truncate text-[11px] leading-4 text-neutral-500 dark:text-neutral-400">{sub}</span>
      </button>
      {heart}
    </li>
  )
}
