import type { LngLat, PaddingOptions } from 'maplibre-gl'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  type ComplexSummary,
  type FavoriteSnapshot,
  type PopularPeriod,
  type Sigungu,
  fetchComplexPoints,
  fetchComplexes,
  fetchPopularComplexes,
  fetchRegions,
} from '../api/client'
import { ApiProblem } from '../components/ApiProblem'
import { ComplexMap, type ComplexMapControls, type MapPin } from '../components/ComplexMap'
import { ComplexSidePanel } from '../components/ComplexSidePanel'
import { FavoriteButton } from '../components/FavoriteButton'
import { Pager } from '../components/ListPager'
import { LabeledRange, LabeledSelect, SearchPanel } from '../components/ListTemplate'
import { MapLoading } from '../components/MapLoading'
import { MapToolsMenu } from '../components/MapToolsMenu'
import { MyItemPanel } from '../components/MyItemPanel'
import { MyPlacesPanel } from '../components/MyPlacesPanel'
import { ORBIT_CONTROLS_H, OrbitControls } from '../components/OrbitControls'
import { TopTenCell } from '../components/PopularPanel'
import { PriceRangePicker } from '../components/PriceRangePicker'
import { RegionMultiPicker } from '../components/RegionMultiPicker'
import { RegionNews } from '../components/RegionNews'
import { StepRangePicker } from '../components/StepRangePicker'
import { ISO_MAP_BG } from '../components/createIsoMap'
import { GEO_VERSION, type IsoPick, type IsoRegions } from '../components/isoMap'
import { kindColor } from '../utils/favoriteStyle'
import { formatManwon } from '../utils/format'
import { boxOf, containsPoint } from '../utils/geoShape'
import { formatArea } from '../utils/area'
import { listPanelW, sidePanelW, uiScale } from '../utils/layoutSize'
import { type MyItem, boxOfItems, nextIndex } from '../utils/myPlaces'
import { popularRange, scoreDetail } from '../utils/popular'
import { newsPlaces } from '../utils/regionNews'
import { NARROW_MIN_H, type PanelPager, type SheetPos, narrowPeekRem } from '../utils/sidePanel'
import { type LastPlace, type MineKind, decideStart, mineLabel, readLastPlace, saveLastPlace } from '../utils/startPlace'
import { useLoad } from '../utils/useLoad'
import { useMyPlaces } from '../utils/useMyPlaces'
import { ROW_H, usePageSize } from '../utils/usePageSize'

/**
 * 아파트 시세 — 지도가 화면을 가득 채우고, 그 위 가운데에 반투명 검색창(지역·가격 슬라이더·단지명 + 상세검색·초기화), 오른쪽 위에 지도 설정.
 *
 * 지도는 손으로 확대·축소·이동하지 않는다 (끌면 튕겨 돌아온다). 대신 누르는 대로 스르륵 옮긴다:
 * 전국 → 시도를 누르면 그 시도 → 시군구를 누르면 그 시군구 + 왼쪽 목록 창. 목록 창을 닫으면 그 시도로,
 * 휠을 아래로 굴리면 처음 연 화면(전국)으로. 검색창의 지역 창에서 시군구를 고르면 그 시군구로 바로 간다.
 * 단지는 고른 시군구 것만 지도에 띄운다 (다른 지역은 지도만). 데이터는 국토교통부 실거래가 API 에서 시군구 단위로 받는다.
 *
 * 처음 여는 자리 (utils/startPlace): 로그인했고 관심이 있으면 왼쪽에 관심 목록만, 관심은 없고 내 집을 등록했으면 내 집 목록 —
 * 옆으로 밀거나 ‹ › 로 하나씩 넘겨 본다. 그 밖에는 지난번에 보던 곳(시도·시군구·동·단지), 처음 온 사람은 지금 있는 곳의 시도.
 */

/**
 * 전용면적 슬라이더 눈금 (㎡) — 흔한 평형 경계 (59·84·114㎡ 가 국민평형 근처). 맨 끝 칸은 "200㎡ 이상 · 제한 없음".
 * 단지의 대표 면적(최근 거래 면적 중앙값)으로 거른다
 */
const AREA_STEPS = [0, 40, 50, 60, 70, 85, 100, 115, 135, 165, 200]
const AREA_LAST = AREA_STEPS.length - 1
/** 연식 슬라이더 끝 칸 — "30년 넘어도 (제한 없음)" (공매 건물 연식과 같다) */
const AGE_LAST = 30

interface Filters {
  q: string
  /** 시세(최근 6개월 실거래 중앙값) 범위 — 원 단위 문자열, 빈 값이면 제한 없음 (공매 가격 슬라이더와 같은 값) */
  minPrice: string
  maxPrice: string
  /** 대표 전용면적 범위 (㎡) — 빈 값이면 제한 없음 */
  areaMin: string
  areaMax: string
  /** 준공 후 햇수 범위 (년) — 빈 값이면 제한 없음 */
  ageMin: string
  ageMax: string
  minTrades: string
}
const EMPTY: Filters = { q: '', minPrice: '', maxPrice: '', areaMin: '', areaMax: '', ageMin: '', ageMax: '', minTrades: '' }

/** TOP 10 기간 — 목록 창 정렬 자리의 고르개 */
const TOP_PERIODS: { value: PopularPeriod; label: string }[] = [
  { value: 'day', label: '일간' },
  { value: 'week', label: '주간' },
  { value: 'month', label: '월간' },
]
type Sort = 'popular' | 'price' | 'name'
const SORTS: { value: Sort; label: string }[] = [
  { value: 'popular', label: '인기순' },
  { value: 'price', label: '가격순' },
  { value: 'name', label: '이름순' },
]

/** 접은 검색창 손잡이 높이 (px) — 위 메뉴 줄 바로 아래에 이만큼 남는다 */
const FOLD_HANDLE_H = 26
/** 검색창을 접었을 때 양옆 창의 위 끝 (px) — 오른쪽 위 지도 설정 단추를 덮을 만큼 올린다 */
const FOLDED_TOP = 12
/** 창이 가운데 손잡이 자리까지 닿으면 손잡이 아래로 (겹치지 않게) */
const FOLDED_TOP_UNDER_HANDLE = FOLD_HANDLE_H + 6
/** 손잡이('검색 ⌄') 폭의 절반 + 여유 (px) */
const HANDLE_HALF = 48
/** 칸으로 들어갈 때 화면에 담을 가장 작은 범위(도, 약 800m) — 아주 작은 칸도 동네가 보이게 */
const AREA_MIN_DEG = 0.008
/** 시군구 안의 칸(행정동) — scripts/build-emd-areas.mjs (서울·인천·경기). 시군구를 처음 고를 때 한 번 받는다 */
const EMD_AREAS_URL = `/geo/korea-emd-areas.geojson?v=${GEO_VERSION}`
/** 지도는 늘 같은 자리에서 연다 (전국) — 옮기기는 지도 조작(ComplexMapControls)이 맡는다 */
const KOREA_CENTER = { lat: 36.0, lng: 127.8 }

const pathOf = (r: Sigungu) => `${r.sido}>${r.name}`
const isWide = () => window.matchMedia('(min-width: 640px)').matches
/**
 * 이보다 좁으면 단지 창을 오른쪽 옆 창 대신 휴대폰처럼 아래 반에 (목록 창은 왼쪽으로 비켜 준다) —
 * 옆 창으로 두면 왼쪽 목록 창(384px)·가운데 지도(112px)를 빼고 480px 도 안 남아 단지명·탭·표가 찌그러진다 (태블릿 세로 768px → 272px)
 */
const COMPACT_W = 976
/** 손가락으로 쓰는 화면 — 태블릿·폴더블처럼 넓어도 */
const isTouch = () => window.matchMedia('(pointer: coarse)').matches

/** 좁은 화면에서 단지 창의 위 끝 (px, 지도 높이 h 에서) — ComplexSidePanel 과 같은 셈 (반이면 낮은 화면에서도 NARROW_MIN_H 는 보이게) */
const sheetTop = (h: number, pos: 'half' | 'down', paged: boolean) => (pos === 'down' ? h - 12 - narrowPeekRem(paged) * 16 * uiScale() : Math.min(h * 0.5, h - 12 - NARROW_MIN_H))

/** 이번 접속 동안 — 다른 탭에 다녀와도 내 목록과 지역 둘러보기 가운데 보던 쪽, 보던 물건으로 돌아온다 */
const visit: { member: string | null; browsing: boolean; key: string | null } = { member: null, browsing: false, key: null }

export function AptMapPage() {
  const [regions, setRegions] = useState<Sigungu[]>([])
  const [regionsError, setRegionsError] = useState<unknown>(null)
  /** 고른 시군구 — 있으면 왼쪽 목록 창이 열리고 그 시군구 단지만 지도에 */
  const [focus, setFocus] = useState<Sigungu | null>(null)
  /** 시도를 누른 화면의 시도 — 목록 창을 닫으면 여기로 돌아간다 */
  const [sido, setSido] = useState<string | null>(null)
  /** 실거래를 다루지 않는 곳을 눌렀을 때 그 이름 (서울·경기·인천 밖) */
  const [outside, setOutside] = useState<string | null>(null)
  /** 시군구 안에서 한 단계 더 들어간 칸(행정동 코드) — 지도의 구분선 칸. 있으면 그 칸 안 단지만 */
  const [area, setArea] = useState<string | null>(null)
  /** 시군구 화면에서 마우스를 올린 칸 — 지도 아래 이름표 */
  const [hoverArea, setHoverArea] = useState<string | null>(null)
  const [filters, setFilters] = useState<Filters>(EMPTY)
  const update = (patch: Partial<Filters>) => setFilters((f) => ({ ...f, ...patch }))
  const [showDetail, setShowDetail] = useState(false)
  /** 검색창 접기를 손잡이로 고른 뜻 — null 이면 저절로 (아래 canFold·searchFolded) */
  const [searchPref, setSearchPref] = useState<boolean | null>(null)
  const [sort, setSort] = useState<Sort>('popular')
  const [period, setPeriod] = useState<PopularPeriod>('day')
  /** 왼쪽 목록에서 마우스를 올린 단지 — 지도의 그 자리에 핀 */
  const [hoverId, setHoverId] = useState<string | null>(null)
  /** 지도에서 마우스를 올린 단지 대지 — 왼쪽 목록에서 그 단지를 밝힌다 */
  const [mapHoverId, setMapHoverId] = useState<string | null>(null)
  /** 지도가 움직이는 중 (다 그려질 때까지는 기다리지 않는다 — ComplexMap onBusy) */
  const [mapBusy, setMapBusy] = useState(false)
  /**
   * 고른 단지 — 목록·TOP 10·지도의 대지를 누르면 상세 화면으로 넘어가지 않고 오른쪽 창(ComplexSidePanel)에 띄운다.
   * 지도는 그 단지를 왼쪽 목록 창과 오른쪽 창 사이 가운데에 크게. 시군구·칸을 옮기면 닫는다
   */
  const [picked, setPicked] = useState<{ id: string; open: boolean; from?: PanelPager['from'] } | null>(null)
  /** 창에 띄운 단지 — 닫아도(picked 가 비어도) 스르륵 빠질 동안(0.5초 + 여유)은 남긴다 */
  const pickedId = picked?.open ? picked.id : null
  const [shownPick, setShownPick] = useState<string | null>(null)
  if (pickedId && pickedId !== shownPick) setShownPick(pickedId)
  useEffect(() => {
    if (pickedId || !shownPick) return
    const t = setTimeout(() => setShownPick(null), 550)
    return () => clearTimeout(t)
  }, [pickedId, shownPick])
  /**
   * 내 목록을 보는 중 — 왼쪽에 시군구 단지 대신 관심·내 집만, 지도에는 그 자리마다 점. 이때 picked.id 는 단지 id 가 아니라 MyItem.key.
   * null 이면 시도·시군구를 눌러 둘러보는 중
   */
  const [mine, setMine] = useState<MineKind | null>(null)
  const my = useMyPlaces(mine && shownPick)
  const mineItems = mine ? my[mine] : null
  const [hoverKey, setHoverKey] = useState<string | null>(null)
  const mapControls = useRef<ComplexMapControls>(null)
  /** 좁은 화면에서 단지 창을 올리거나 내린 자리 — 단지를 새로 열면 다시 반부터 */
  const [sheet, setSheet] = useState<{ id: string; pos: SheetPos } | null>(null)
  /** 지도 설정 버튼들이 아래로 내려와 있는지 */
  const [toolsOpen, setToolsOpen] = useState(false)

  /**
   * 동(읍·면) 칸에 들어가거나 오른쪽 단지 창이 뜨면 검색창·상세검색을 위로 스르륵 접는다 — 지도를 넓게.
   * 위 메뉴 줄 바로 아래 손잡이를 누르면 내려오고 다시 누르면 올라간다 (양옆 창도 같이 오르내린다).
   * 손잡이로 고른 뜻은 다른 칸·다른 단지로 옮기면 다시 저절로(접힘)
   */
  const placeKey = `${mine}|${area}|${picked?.open ? picked.id : ''}`
  const [prevPlaceKey, setPrevPlaceKey] = useState(placeKey)
  if (placeKey !== prevPlaceKey) {
    setPrevPlaceKey(placeKey)
    setSearchPref(null)
  }
  const canFold = area != null || picked?.open === true || mine != null
  // 내 목록은 지역·조건으로 찾는 것이 아니라 검색창을 손잡이까지 감춘다 ('지역 둘러보기'를 누르면 내려온다)
  const searchFolded = canFold && (mine != null || searchPref == null || !searchPref)

  // 화면 가득 — 위 메뉴 줄 높이(글꼴·버튼에 따라 57~61px)를 재서 나머지를 모두 지도로. 창 크기가 바뀌면 다시 잰다
  const pageRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = pageRef.current
    if (!el) return
    const fit = () => {
      el.style.height = `calc(100dvh - ${Math.max(0, el.getBoundingClientRect().top + window.scrollY)}px)`
    }
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [])

  // 검색창 아래 끝 — 목록 창은 그 아래부터. 상세검색을 펼치면 같이 내려간다
  const searchRef = useRef<HTMLDivElement>(null)
  const [searchBottom, setSearchBottom] = useState(84)
  const searchBottomRef = useRef(84)
  useLayoutEffect(() => {
    const el = searchRef.current
    if (!el) return
    const measure = () => {
      const page = pageRef.current?.getBoundingClientRect().top ?? 0
      const bottom = Math.round(el.getBoundingClientRect().bottom - page)
      searchBottomRef.current = bottom
      setSearchBottom(bottom)
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // 검색창 덩어리(검색창·안내·손잡이) 높이 — 접을 때 손잡이만 남기고 그만큼 올린다
  const overlayRef = useRef<HTMLDivElement>(null)
  const [overlayH, setOverlayH] = useState(0)
  useLayoutEffect(() => {
    const el = overlayRef.current
    if (!el) return
    const measure = () => setOverlayH(el.offsetHeight)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  /** 시군구를 맞출 때 목록 창 자리를 비운다 — 넓은 화면은 왼쪽, 휴대폰은 아래 반 */
  const cityPadding = (): PaddingOptions => {
    const top = searchBottomRef.current + 16
    if (isWide()) return { top, left: listPanelW() + 40, right: 72, bottom: 56 }
    const h = pageRef.current?.clientHeight ?? 700
    return { top, left: 16, right: 16, bottom: Math.round(h * 0.5) + 16 }
  }

  useEffect(() => {
    fetchRegions().then(setRegions).catch(setRegionsError)
  }, [])

  /** 시도 → 그 안 시군구 이름 (지역 창의 두 칸) */
  const tree = useMemo(() => {
    const out: Record<string, string[]> = {}
    for (const r of regions) (out[r.sido] ??= []).push(r.name)
    return out
  }, [regions])

  /**
   * 철도 노선도 — 시군구로 들어가면(읍면동·단지까지) 저절로 보이고, 그보다 넓은 전국·시도에서는 지도 설정 단추로 켠다.
   * 단추로 고른 뜻(railPref)은 단계를 옮겨도 이어지고, 저절로와 같아지게 누르면 다시 저절로(null)에 맡긴다
   */
  const [railPref, setRailPref] = useState<boolean | null>(null)
  const railAuto = focus != null || (mine != null && pickedId != null)
  const railShown = railPref ?? railAuto
  useEffect(() => mapControls.current?.setRail(railShown), [railShown])

  /** 시군구를 고른다 — fly 면 지도도 그 시군구로 (지역 창에서 고를 때. 지도에서 누르면 지도가 이미 옮겼다) */
  const openRegion = (r: Sigungu, fly: boolean) => {
    setResume(null)
    if (mine) leaveMine()
    setFocus(r)
    setSido(r.sido)
    setOutside(null)
    setArea(null)
    if (fly) mapControls.current?.showCity(r.lng, r.lat)
  }
  /** 목록 창 닫기 — 동을 보고 있으면 그 시군구로, 아니면 시도를 누른 화면으로 (한 단계씩 위로) */
  const closeRegion = () => {
    setResume(null)
    if (area && focus) {
      setArea(null)
      mapControls.current?.showCity(focus.lng, focus.lat)
      return
    }
    const back = focus?.sido ?? sido
    setFocus(null)
    if (back) mapControls.current?.showSido(back)
    else mapControls.current?.home()
  }
  /**
   * 휠을 아래로 — 들어온 길을 한 단계씩 되돌아 나간다: 단지 → 동(면·읍·동) → 시군구 → 시도 → 전국.
   * (예전에는 시도로 바로 나가거나, 휠이 길게 이어지면 한 번에 전국까지 튀어 나갔다)
   */
  const wheelOut = () => {
    setResume(null)
    if (mine && !picked) return // 내 목록 전체가 맨 바깥
    if (picked) {
      closeComplex() // 단지 → 보던 동 (동을 안 골랐으면 시군구, 내 목록이면 목록 전체)
      return
    }
    if (area && focus) {
      setArea(null) // 동 → 시군구
      mapControls.current?.showCity(focus.lng, focus.lat)
      return
    }
    const back = focus?.sido ?? sido
    if (back && (focus || outside)) {
      setFocus(null) // 시군구 → 시도
      setOutside(null)
      setSido(back)
      mapControls.current?.showSido(back)
      return
    }
    goHome() // 시도 → 전국
  }
  /** 처음 연 화면(전국)으로 */
  const goHome = () => {
    setArea(null)
    setFocus(null)
    setSido(null)
    setOutside(null)
    mapControls.current?.home()
  }

  /**
   * 지도에서 구역을 누르면 (지도는 그 구역에 맞춰 스르륵 옮긴 뒤) — 시도면 그 시도 화면, 시군구면 그 시군구 목록 창.
   * 지도 판은 시(수원시) 단위라, 구가 나뉜 시는 누른 자리에서 가장 가까운 구
   */
  const pickRegion = (pick: IsoPick, at: LngLat) => {
    setResume(null)
    if (mine) leaveMine()
    setArea(null)
    if (pick.kind === 'sido') {
      setFocus(null)
      setSido(pick.name)
      setOutside(null)
      return
    }
    const exact = regions.find((r) => r.code === pick.code)
    const parts = regions.filter((r) => r.code.slice(0, 4) === pick.code.slice(0, 4) && r.name.startsWith(`${pick.name} `))
    const near = (r: Sigungu) => (r.lat - at.lat) ** 2 + (r.lng - at.lng) ** 2
    const next = exact ?? [...parts].sort((a, b) => near(a) - near(b))[0]
    if (next) openRegion(next, false)
    else {
      setFocus(null)
      setSido(pick.sido)
      setOutside(pick.name)
    }
  }

  /** 시군구마다 단지를 받아 둔다 — 한 번 받은 시군구는 다시 고르면 바로 */
  const [byCode, setByCode] = useState<Record<string, ComplexSummary[]>>({})
  const [failed, setFailed] = useState<Record<string, unknown>>({})
  const haveRef = useRef(new Set<string>())
  useEffect(() => {
    if (!focus || haveRef.current.has(focus.code)) return
    const code = focus.code
    fetchComplexes(code)
      .then((list) => {
        haveRef.current.add(code)
        setByCode((m) => ({ ...m, [code]: list }))
        setFailed((m) => {
          if (!(code in m)) return m
          const rest = { ...m }
          delete rest[code]
          return rest
        })
      })
      .catch((e) => setFailed((m) => ({ ...m, [code]: e })))
  }, [focus])

  const complexes = useMemo(() => (focus ? (byCode[focus.code] ?? []) : []), [focus, byCode])
  const loading = focus != null && !(focus.code in byCode) && !(focus.code in failed)
  const loadError = focus != null && !(focus.code in byCode) ? failed[focus.code] : undefined

  // 시군구 안의 칸(행정동) — 시군구를 처음 고를 때 한 번 받는다
  const [wantAreas, setWantAreas] = useState(false)
  if (focus && !wantAreas) setWantAreas(true)
  const areasData = useLoad(wantAreas ? 'emd-areas' : null, (signal) =>
    fetch(EMD_AREAS_URL, { signal }).then((r) => {
      if (!r.ok) throw new Error(`${EMD_AREAS_URL} ${r.status}`)
      return r.json() as Promise<GeoJSON.FeatureCollection>
    }),
  )
  /**
   * 고른 시군구와 같은 지도 판(시)에 든 시군구들 — 구가 나뉜 시(용인시 처인구·기흥구·수지구)는 판이 시 하나라 같이 묶는다.
   * 서울·광역시 자치구나 구가 없는 시는 자기 하나
   */
  const boardCodes = useMemo(() => {
    if (!focus) return new Set<string>()
    const same = regions.filter((r) => r.code.slice(0, 4) === focus.code.slice(0, 4) && r.sido === focus.sido)
    return new Set([focus.code, ...same.map((r) => r.code)])
  }, [focus, regions])
  /**
   * 고른 시군구가 든 판(시)의 칸들 — 지도에 구분선 칸으로. 구가 나뉜 시는 이웃 구의 칸도 넣어, 판 테두리 안 어디를 눌러도 동으로 들어간다
   * (예전에는 고른 구의 칸만 있어 같은 시의 다른 구 자리는 마우스를 올려도 아무것도 안 떠 누를 수 없는 곳처럼 보였다)
   */
  const subAreas = useMemo<GeoJSON.FeatureCollection | null>(() => {
    if (!focus || !areasData.data) return null
    return { type: 'FeatureCollection', features: areasData.data.features.filter((f) => boardCodes.has(String(f.properties?.sgg))) }
  }, [focus, areasData.data, boardCodes])
  /** 칸마다 이름·든 시군구·경계 상자·단지 수, 단지마다 든 칸 — 단지 좌표가 칸 안에 드는지로 (칸 이름과 단지 주소의 동이 달라도) */
  const areaIndex = useMemo(() => {
    const info = new Map<string, { name: string; sgg: string; box: [number, number, number, number]; count: number; geometry: GeoJSON.Geometry }>()
    for (const f of subAreas?.features ?? []) {
      const box = boxOf(f.geometry)
      if (box) info.set(String(f.properties?.code), { name: String(f.properties?.name), sgg: String(f.properties?.sgg), box, count: 0, geometry: f.geometry })
    }
    const areaOf = new Map<string, string>()
    for (const c of complexes) {
      if (c.lat == null || c.lng == null) continue
      for (const [code, a] of info) {
        const [w, s, e, n] = a.box
        if (c.lng < w || c.lng > e || c.lat < s || c.lat > n || !containsPoint(a.geometry, c.lng, c.lat)) continue
        areaOf.set(c.id, code)
        a.count++
        break
      }
    }
    return { info, areaOf }
  }, [subAreas, complexes])

  /** 칸으로 한 단계 더 — 그 칸이 꽉 차게 스르륵. 같은 시의 다른 구 칸이면 그 구로 바꾸면서 바로 그 칸으로 */
  const enterArea = (code: string) => {
    const a = areaIndex.info.get(code)
    if (!a) return
    if (focus && a.sgg !== focus.code) {
      const sibling = regions.find((r) => r.code === a.sgg)
      if (sibling) openRegion(sibling, false) // 구를 바꾸고(지도는 아래에서 그 칸으로 옮긴다)
    }
    setArea(code)
    showAreaBox(a.box)
  }
  /** 칸(동) 하나가 꽉 차게 — 너무 작은 칸은 AREA_MIN_DEG 만큼은 보이게 */
  const showAreaBox = ([w, s, e, n]: [number, number, number, number]) => {
    const padX = Math.max((AREA_MIN_DEG - (e - w)) / 2, 0)
    const padY = Math.max((AREA_MIN_DEG - (n - s)) / 2, 0)
    mapControls.current?.showBox([w - padX, s - padY, e + padX, n + padY])
  }

  /** 내 목록에서 옆으로 넘겨 볼 것이 있는지 — 창 손잡이 줄이 그만큼 높다 */
  const paged = (mineItems?.length ?? 0) > 1
  /** 휴대폰·태블릿 세로에서 단지를 둘 자리 — 검색 손잡이 아래부터 단지 창 위까지 */
  const roomAbove = (pos: 'half' | 'down') => {
    // 단지 창이 뜨면 검색창이 접히므로 접힌 높이로 맞춘다
    const top = FOLDED_TOP_UNDER_HANDLE + 16
    const h = pageRef.current?.clientHeight ?? 700
    const side = pos === 'down' ? 4 : 16
    return { top, left: side, right: side, bottom: Math.min(h - Math.max(top, sheetTop(h, pos, paged)) + 16, h - top - 40) }
  }
  /** 단지 창을 올리고 내린다 — 끝까지 내리면 도는 단지를 넓어진 지도 가운데로, 다시 올리면 위 반으로 */
  const moveSheet = (id: string, pos: SheetPos) => {
    setSheet({ id, pos })
    const was = sheet?.id === id ? sheet.pos : 'half'
    if ((was === 'down') !== (pos === 'down')) mapControls.current?.reframe(roomAbove(pos === 'down' ? 'down' : 'half'))
  }

  /** 단지를 고른다 — 오른쪽 창을 띄우고, 지도는 그 단지를 양옆 창 사이 가운데에 크게 */
  const openComplex = (id: string) => {
    setResume(null)
    setPicked({ id, open: true })
    setSheet(null)
    const c = complexes.find((x) => x.id === id)
    if (c?.lat != null && c.lng != null) showSpot(c.lng, c.lat, c.id)
  }
  /** 지도를 그 자리로 — 창이 가리지 않는 곳 가운데에 크게. id 는 단지면 (대지가 다 보이게 맞춘다) */
  const showSpot = (lng: number, lat: number, id?: string, pos: 'half' | 'down' = 'half') => {
    if (window.innerWidth < COMPACT_W) {
      // 휴대폰·태블릿 세로 — 단지 창이 아래 반을 차지하므로 위 반 가운데에 두고, 여기서도 오빗 촬영처럼 빙 돈다
      mapControls.current?.showComplex(lng, lat, roomAbove(pos), true, id)
      return
    }
    const top = FOLDED_TOP_UNDER_HANDLE + 16
    const side = sidePanelW(window.innerWidth)
    // 단지를 가운데 두고 카메라가 빙 돈다 — 오빗 촬영처럼.
    // 넓은 터치 화면은 목록 창이 왼쪽으로 비켜 주므로 그 자리까지 써서 단지를 둔다
    mapControls.current?.showComplex(lng, lat, { top, left: isTouch() ? 16 : listPanelW() + 40, right: side + 28, bottom: 56 }, true, id)
  }
  /** 오른쪽 창 닫기 — 지도는 보던 칸(동)으로, 칸을 안 골랐으면 시군구로 다시 */
  const closeComplex = () => {
    setResume(null)
    setPicked(null)
    if (mine) {
      visit.key = null
      showMine(mineItems ?? [])
      return
    }
    const a = area ? areaIndex.info.get(area) : null
    // 옮겨 가면 그 길에 돌기 전 방향으로 돌려놓는다 — 옮길 곳이 없으면 그 자리에서 방향만 되돌린다
    if (a) showAreaBox(a.box)
    else if (focus) mapControls.current?.showCity(focus.lng, focus.lat)
    else mapControls.current?.stopOrbit(true)
  }

  // ── 내 목록 (관심 · 내 집) ──
  /** 목록의 것들이 다 보이게 */
  const showMine = (items: MyItem[]) => {
    const box = boxOfItems(items)
    if (!box) {
      mapControls.current?.home()
      return
    }
    const h = pageRef.current?.clientHeight ?? 700
    mapControls.current?.showBox(box, isWide() ? { top: 72, left: listPanelW() + 64, right: 88, bottom: 72 } : { top: 56, left: 36, right: 64, bottom: Math.round(h * 0.5) + 32 })
  }
  /** 목록에서 하나를 연다 — from 은 넘겨 온 쪽, 휴대폰에서 창을 올리고 내려 둔 자리(pos)는 넘겨도 그대로 */
  const openMine = (item: MyItem, from: PanelPager['from'] = 0, pos: SheetPos = 'half') => {
    setPicked({ id: item.key, open: true, from })
    setSheet({ id: item.key, pos })
    visit.key = item.key
    if (item.lat != null && item.lng != null) showSpot(item.lng, item.lat, item.complex?.id, pos === 'down' ? 'down' : 'half')
    else mapControls.current?.home() // 위치를 모르면 앞에 보던 곳을 계속 돌지 않게 전국으로
  }
  /** 내 목록으로 — 넓은 화면은 목록 옆에 하나(보던 것, 없으면 맨 앞)를 바로 열고, 휴대폰은 목록부터 */
  const enterMine = (kind: MineKind) => {
    visit.browsing = false
    setResume(null)
    setMine(kind)
    setFocus(null)
    setSido(null)
    setOutside(null)
    setArea(null)
    setHoverKey(null)
    setPicked(null)
    const items = my[kind] ?? []
    const first = window.innerWidth < COMPACT_W || isTouch() ? null : (items.find((i) => i.key === visit.key) ?? items[0])
    if (first) openMine(first)
    else showMine(items)
  }
  /** 내 목록에서 나온다 (지도는 부르는 쪽이 옮긴다) */
  const leaveMine = () => {
    visit.browsing = true
    setMine(null)
    setPicked(null)
  }
  const mineIndex = mineItems && shownPick ? mineItems.findIndex((i) => i.key === shownPick) : -1
  const mineItem = mineIndex >= 0 ? mineItems![mineIndex] : null
  const pager: PanelPager | undefined =
    mine && mineItems && mineIndex >= 0 && paged
      ? {
          label: mineLabel(mine),
          index: mineIndex,
          total: mineItems.length,
          from: picked?.from ?? 0,
          go: (step) => openMine(mineItems[nextIndex(mineIndex, step, mineItems.length)], step, narrow && sheet?.id === shownPick ? sheet.pos : 'half'),
        }
      : undefined
  /** 지도에 넘기는 것 — 시세를 아는 단지(대지·동 번호·차·역 기둥), 점, 단지가 아닌 고른 곳 */
  const mineComplexes = useMemo(() => [...new Map((mineItems ?? []).flatMap((i) => (i.complex ? [[i.complex.id, i.complex] as const] : []))).values()], [mineItems])
  const openKey = mine ? pickedId : null
  const openItem = openKey ? (mineItems?.find((i) => i.key === openKey) ?? null) : null
  const openComplexId = openItem?.complex?.id ?? null
  const minePins = useMemo<MapPin[] | undefined>(
    () =>
      mineItems?.flatMap((i) =>
        // 크게 보고 있는 단지는 대지를 칠해 보여 준다
        i.lat == null || i.lng == null || (openComplexId && i.complex?.id === openComplexId) ? [] : [{ key: i.key, lng: i.lng, lat: i.lat, label: i.price ? `${i.title} ${i.price}` : i.title, color: kindColor(i.kind) }],
      ),
    [mineItems, openComplexId],
  )
  const activePins = useMemo(() => [hoverKey, openKey], [hoverKey, openKey])

  // ── 처음 여는 자리 ──
  const [iso, setIso] = useState<IsoRegions | null>(null)
  /** 지난번에 보던 동·단지를 여는 중 — 칸과 단지를 받는 대로 이어서 들어간다. 그 사이에 다른 곳을 누르면 그만둔다 */
  const [resume, setResume] = useState<LastPlace | null>(null)
  /** 지금 있는 곳을 묻는 중 */
  const [locating, setLocating] = useState(false)
  /** 시작 자리를 정해 준 회원 (손님 null) — undefined 면 아직 */
  const startedFor = useRef<string | null | undefined>(undefined)
  /** 어딘가를 보고 있는지 — 위치를 묻는 동안 사람이 먼저 고르면 그대로 둔다 */
  const settledRef = useRef(false)
  useEffect(() => {
    settledRef.current = mine != null || sido != null
  }, [mine, sido])
  /** 보던 곳으로 — deep 이면 동·단지까지 */
  const goPlace = (place: LastPlace, deep: boolean) => {
    const r = regions.find((x) => x.code === place.code)
    if (!r) {
      setSido(place.sido)
      mapControls.current?.showSido(place.sido)
      return
    }
    openRegion(r, true)
    if (deep && (place.area || place.complexId)) setResume(place)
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
        if (!here || settledRef.current) return
        setSido(here)
        mapControls.current?.showSido(here)
      },
      () => setLocating(false),
      { timeout: 10_000, maximumAge: 3_600_000 },
    )
  }
  useEffect(() => {
    if (!iso || (regions.length === 0 && regionsError == null) || startedFor.current === my.member) return
    const first = startedFor.current === undefined
    if (visit.member !== my.member) Object.assign(visit, { member: my.member, browsing: false, key: null })
    // 시군구까지 들어가 보던 중에 로그인하면 보던 곳 그대로 — 검색창 아래 '내 관심' 단추로 연다
    if (focus || (first && sido)) {
      startedFor.current = my.member
      return
    }
    const start = decideStart({ loggedIn: my.member != null && !visit.browsing, favorites: my.favorites?.length ?? null, homes: my.homes?.length ?? null, last: readLastPlace() })
    if (!start) return
    startedFor.current = my.member
    if (start.kind === 'mine') enterMine(start.list)
    else if (first || mine) {
      // 로그아웃하면 내 목록에서 나와 보던 지역으로
      if (mine) leaveMine()
      if (start.kind === 'resume') goPlace(start.place, first)
      else if (first) goHere(iso)
      else mapControls.current?.home()
    }
    // 시작 자리는 받을 것(지도·지역·관심·내 집)이 갖춰질 때 한 번만 정한다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [iso, regions, regionsError, my.member, my.favorites, my.homes, focus, sido])

  // 보던 동·단지로 이어서 — 동 칸이 오면 칸을 고르고, 단지 목록이 오면 단지를 연다 (칸을 바꾸면 단지 창이 닫히므로 한 번에 하나씩)
  useEffect(() => {
    if (!resume || !focus || focus.code !== resume.code) return
    if (resume.area && resume.area !== area) {
      if (areasData.loading) return
      if (!areaIndex.info.has(resume.area)) setResume({ ...resume, area: null })
      else if (resume.complexId) setArea(resume.area)
      else enterArea(resume.area)
      return
    }
    if (resume.complexId && loading) return
    if (resume.complexId && complexes.some((c) => c.id === resume.complexId)) openComplex(resume.complexId)
    else {
      setResume(null)
      if (area) enterArea(area) // 단지가 없어졌으면 보던 동까지만
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resume, focus, area, areaIndex, areasData.loading, loading, complexes])

  // 지금 보는 곳을 이 브라우저에 적어 둔다 — 다음에 여기서 시작한다. 내 목록과 전국은 적지 않고, 이어서 들어가는 중에는 다 들어간 뒤에
  useEffect(() => {
    if (mine || resume || !sido) return
    saveLastPlace({ sido, code: focus?.code ?? null, area, complexId: focus ? pickedId : null })
  }, [mine, resume, sido, focus, area, pickedId])

  /**
   * 고른 시군구 안을 눌렀는데 그 시군구 칸 밖이면 — 구가 나뉜 시(수원시)는 지도 판이 시 하나라, 같은 시의 다른 구를 누른 것으로 보고 그 구로
   */
  const insideClick = (at: LngLat) => {
    if (!focus || !subAreas) return
    if (subAreas.features.some((f) => containsPoint(f.geometry, at.lng, at.lat))) return // 칸을 누른 것 — onSubAreaClick 이 맡는다
    const siblings = regions.filter((r) => r.code.slice(0, 4) === focus.code.slice(0, 4) && r.sido === focus.sido && r.code !== focus.code)
    const near = (r: Sigungu) => (r.lat - at.lat) ** 2 + (r.lng - at.lng) ** 2
    const nearest = [...siblings].sort((a, b) => near(a) - near(b))[0]
    if (nearest) openRegion(nearest, false)
  }

  const items = useMemo(() => {
    const q = filters.q.trim()
    const thisYear = new Date().getFullYear()
    // 시세는 만 원, 슬라이더는 원
    const minWon = filters.minPrice ? Number(filters.minPrice) : null
    const maxWon = filters.maxPrice ? Number(filters.maxPrice) : null
    return complexes.filter((c) => {
      if (area && areaIndex.areaOf.get(c.id) !== area) return false
      if (q && !c.aptNm.includes(q) && !c.umdNm.includes(q)) return false
      if (minWon != null && c.stats.price * 10_000 < minWon) return false
      if (maxWon != null && c.stats.price * 10_000 > maxWon) return false
      if (filters.areaMin && c.stats.area < Number(filters.areaMin)) return false
      if (filters.areaMax && c.stats.area > Number(filters.areaMax)) return false
      if (filters.ageMin || filters.ageMax) {
        // 준공연도를 모르는 단지는 연식 조건을 걸면 뺀다
        if (c.buildYear == null) return false
        const age = thisYear - c.buildYear
        if (filters.ageMin && age < Number(filters.ageMin)) return false
        if (filters.ageMax && age > Number(filters.ageMax)) return false
      }
      if (filters.minTrades && c.stats.tradeCount12m < Number(filters.minTrades)) return false
      return true
    })
  }, [complexes, filters, area, areaIndex])

  // 인기순 — TOP 10 과 같은 기간의 인기 순위가 먼저, 나머지는 1년 거래가 많은 순
  const focusCode = focus?.code ?? null
  // 시군구·칸을 옮기면 고른 단지 창을 닫는다 (지도는 옮긴 곳으로 가므로 되돌리지 않는다)
  const [prevPlace, setPrevPlace] = useState(`${focusCode}|${area}`)
  if (`${focusCode}|${area}` !== prevPlace) {
    setPrevPlace(`${focusCode}|${area}`)
    if (picked && !mine) setPicked(null)
  }
  const popular = useLoad(focusCode ? `${focusCode}|${period}` : null, (signal) => fetchPopularComplexes(focusCode ?? '', period, signal))
  const sorted = useMemo(() => {
    const rank = new Map((popular.data?.items ?? []).map((p) => [p.complexId, p.rank]))
    const list = [...items]
    if (sort === 'price') list.sort((a, b) => a.stats.price - b.stats.price)
    else if (sort === 'name') list.sort((a, b) => a.aptNm.localeCompare(b.aptNm, 'ko'))
    else list.sort((a, b) => (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity) || b.stats.tradeCount12m - a.stats.tradeCount12m)
    return list
  }, [items, sort, popular.data])

  // 목록 쪽 나누기 — 창 높이에 들어가는 줄 수만큼 (끌어 내리기 없이 쪽을 넘긴다)
  const listRef = useRef<HTMLUListElement>(null)
  const pageSize = usePageSize(listRef)
  const [page, setPage] = useState(0)
  const pageCount = Math.max(1, Math.ceil(sorted.length / pageSize))
  // 시군구·조건·정렬이 바뀌면 첫 쪽으로 (그리는 중에 바로 맞춘다)
  const listKey = `${focusCode}|${area}|${JSON.stringify(filters)}|${sort}`
  const [prevListKey, setPrevListKey] = useState(listKey)
  if (listKey !== prevListKey) {
    setPrevListKey(listKey)
    setPage(0)
  }
  const pageNow = Math.min(page, pageCount - 1)
  const pageItems = sorted.slice(pageNow * pageSize, (pageNow + 1) * pageSize)
  // 지도에서 마우스를 올린 단지가 다른 쪽에 있으면 그 쪽으로 — 지나가며 스친 대지마다 쪽이 넘어가지 않게 잠깐 머물 때만
  useEffect(() => {
    if (!mapHoverId) return
    const index = sorted.findIndex((c) => c.id === mapHoverId)
    if (index < 0 || Math.floor(index / pageSize) === pageNow) return
    const t = window.setTimeout(() => setPage(Math.floor(index / pageSize)), 250)
    return () => window.clearTimeout(t)
  }, [mapHoverId, sorted, pageSize, pageNow])


  // 구역에 마우스를 올리면 뜨는 단지 수 — 받아 둔 시군구 전부의 단지 좌표 (판을 칠하는 히트맵은 끈다: heat={false})
  const allPoints = useLoad('all', (signal) => fetchComplexPoints(signal))
  const heatPoints = useMemo(() => {
    const others = Object.entries(allPoints.data?.byRegion ?? {}).flatMap(([lawd, pts]) => (lawd === focusCode && complexes.length > 0 ? [] : pts))
    const own = complexes.flatMap((c) => (c.lat != null && c.lng != null ? [[c.lng, c.lat] as [number, number]] : []))
    return [...others, ...own]
  }, [allPoints.data, focusCode, complexes])

  // 목록 창이 닫히는 동안에도 내용이 남아 있게 — 마지막으로 연 시군구
  const [shownRegion, setShownRegion] = useState<Sigungu | null>(null)
  if (focus && focus !== shownRegion) setShownRegion(focus)
  /** 목록 창 아래 절반의 뉴스 — 고른 시군구와 붙어 있는 지역. 휴대폰은 창이 낮아 접어 두고, 펴면 목록 자리를 다 쓴다 */
  const places = useMemo(() => (shownRegion ? newsPlaces(shownRegion, regions, areasData.data?.features ?? []) : []), [shownRegion, regions, areasData.data])
  const [newsOpen, setNewsOpen] = useState(isWide)
  const panelOpen = focus != null

  // 검색창 아래 한 줄 안내 — 목록 창이 열려 있으면 창 안에서 알린다
  const status =
    focus || mine
      ? null
      : locating && !sido
        ? '지금 계신 곳의 시도를 찾고 있어요'
        : outside
          ? `${outside}은(는) 아직 아파트 실거래를 보여 주지 않아요 (서울·경기·인천만)`
          : sido
            ? '시군구를 누르면 그 지역 단지 목록이 열려요 · 휠을 아래로 굴리면 전국 보기'
            : '시도를 누르고, 시군구를 누르면 그 지역 단지가 보여요'

  // 불러오는 중 — 시도·시군구를 눌러 지도가 옮겨 가는 동안, 시군구 단지·동 칸·지역 목록을 받는 동안.
  // 그동안은 마우스를 올려도 판·칸이 늦게 반응하므로 지도에 '불러오는 중'을 띄운다 (지도 조작은 막지 않는다)
  const busy = mapBusy || loading || (focus != null && areasData.loading) || (regions.length === 0 && regionsError == null)

  // 접힌 손잡이와 양옆 창이 겹치는지 — 휴대폰은 창이 가로를 다 쓰고, 좁은 창에서는 오른쪽 단지 창(최대 780px)이 가운데까지 온다
  const [viewW, setViewW] = useState(() => window.innerWidth)
  const [viewH, setViewH] = useState(() => window.innerHeight)
  useEffect(() => {
    const onResize = () => {
      setViewW(window.innerWidth)
      setViewH(window.innerHeight)
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  const center = viewW / 2
  const leftReachesHandle = listPanelW() + 16 > center - HANDLE_HALF
  /** 단지 창을 휴대폰처럼 아래 반에 (가로를 다 쓴다) — 태블릿 세로까지 */
  const narrow = viewW < COMPACT_W
  const rightReachesHandle = picked?.open === true && (narrow || viewW - 12 - sidePanelW(viewW) < center + HANDLE_HALF)
  const handleCovered = viewW < 640 || leftReachesHandle || rightReachesHandle
  /**
   * 왼쪽 목록 창 — 단지 창이 뜨면 왼쪽으로 스르륵 비켜 준다: 좁은 화면, 그리고 넓어도 터치 화면(태블릿 가로·펼친 폴더블)은
   * 목록 창과 단지 창 사이가 좁아 도는 지도가 거의 안 보이므로 목록 자리에서 돌게 한다. 닫으면 목록 창이 왼쪽에서 돌아온다
   */
  const listYields = (narrow || isTouch()) && pickedId != null
  const listShown = panelOpen && !listYields
  /** 둘러보는 중에 내 목록으로 돌아가는 단추 — 관심이 있으면 관심, 없으면 내 집 */
  const mineEntry: MineKind | null = mine ? null : my.favorites?.length ? 'favorites' : my.homes?.length ? 'homes' : null
  const foldedTop = handleCovered && !mine ? FOLDED_TOP_UNDER_HANDLE : FOLDED_TOP

  /** 목록 창·누른 단지 카드의 위 끝 — 검색창 아래 (접었으면 손잡이 아래) */
  const panelTop = canFold ? (searchFolded ? foldedTop : overlayH + 8) : searchBottom + 8

  /** 좁은 화면에서 단지 창의 자리 — 위까지 펼치면 지도가 가려지므로 도는 것을 멈추고, 내리면 이어서 돈다 */
  const sheetPos = narrow && pickedId != null && sheet?.id === pickedId ? sheet.pos : 'half'
  const raised = sheetPos === 'up'
  useEffect(() => mapControls.current?.coverOrbit(raised), [raised])
  /**
   * 회전 멈춤 단추·나침반 자리 — 좁은 화면은 지도 설정 단추 자리(검색창이 접혀 설정 단추가 숨었을 때), 검색창이 내려와 있으면 그 아래.
   * 설정 버튼들이 내려오면 그만큼 더 아래로. 넓은 화면은 오른쪽이 단지 창이라 창 바로 왼쪽, 창과 같은 높이에
   */
  const toolsTop = viewW < 640 ? 22 : 26
  const orbitTop = !narrow ? panelTop : searchFolded ? toolsTop : toolsTop + 48 + (toolsOpen ? 94 : 0)
  const orbitRight = !narrow ? 12 + sidePanelW(viewW) + 12 : viewW < 640 ? 12 : 16
  /** 단지 창 위로 단추가 들어갈 자리가 있는지 — 가로로 눕힌 휴대폰은 지도가 거의 안 남는다 */
  const mapH = viewH - 57
  const orbitFits = !narrow || sheetTop(mapH, sheetPos === 'down' ? 'down' : 'half', paged) >= orbitTop + ORBIT_CONTROLS_H + 8

  return (
    // 화면 가득 — 위 메뉴 줄을 뺀 나머지가 모두 지도 (높이는 위에서 잰다. 재기 전에는 57px 로)
    // 단지 창이 떠 있으면 지도 오른쪽 아래 정보(i) 단추를 숨긴다 — 넓은 화면은 창 모서리 밖으로 반쯤 삐져나와 보였다 (닫으면 다시).
    // 좁은 화면은 단지 창이 아래 끝까지 덮으므로 왼쪽 아래 축척도 숨긴다 (비치는 창 뒤로 어른거리지 않게)
    <div
      ref={pageRef}
      className={`relative h-[calc(100dvh-57px)] overflow-hidden text-neutral-900 dark:text-neutral-100 ${ISO_MAP_BG} ${shownPick ? '[&_.maplibregl-ctrl-bottom-right]:invisible' : ''} ${shownPick && narrow ? '[&_.map-scale]:invisible' : ''}`}
    >
      <h1 className="sr-only">아파트 시세</h1>
      <ComplexMap
        ref={mapControls}
        externalControls
        locked
        onWheelOut={wheelOut}
        cityPadding={cityPadding}
        nearDetail
        complexes={mine ? mineComplexes : items}
        heatPoints={heatPoints}
        heat={false}
        pinsOnly
        previewId={mine ? null : hoverId}
        onReady={setIso}
        pins={minePins}
        activePins={activePins}
        onPin={(key) => {
          const item = mineItems?.find((i) => i.key === key)
          if (item) openMine(item)
        }}
        place={openItem && !openItem.complex && openItem.lat != null && openItem.lng != null ? { lng: openItem.lng, lat: openItem.lat } : null}
        frozen={openKey != null}
        center={KOREA_CENTER}
        startWide
        onRegionClick={pickRegion}
        onInsideClick={insideClick}
        subAreas={subAreas}
        subAreaSelected={area}
        parcels
        onParcelHover={setMapHoverId}
        onBusy={setMapBusy}
        onParcelClick={(id) => {
          if (!mine) return openComplex(id)
          const item = mineItems?.find((i) => i.complex?.id === id)
          if (item && id !== openComplexId) openMine(item)
        }}
        selectedId={mine ? openComplexId : pickedId}
        onSubAreaHover={setHoverArea}
        onSubAreaClick={enterArea}
        // 시군구를 고른 뒤에는 구역 이름표 대신 동 이름표 (아래)
        hoverTag={!focus && openKey == null}
        // 왼쪽은 목록 창 자리 — 구역 이름표는 아래 가운데
        hoverTagClassName="absolute bottom-3 left-1/2 z-40 -translate-x-1/2"
      />

      <MapLoading show={busy} />

      {/* 지도 위 — 가운데 검색창과 그 아래 안내 한 줄. 빈 자리는 지도를 그대로 누를 수 있게 */}
      {/* 동 칸에 들어가면 위로 접힌다 — 손잡이만 위 메뉴 줄 바로 아래에 남는다 */}
      <div
        ref={overlayRef}
        style={{ transform: searchFolded ? `translateY(-${Math.max(overlayH - (mine ? 0 : FOLD_HANDLE_H), 0)}px)` : undefined }}
        className={`pointer-events-none absolute inset-x-0 top-0 z-[70] flex flex-col gap-2 p-3 pr-16 transition-transform duration-500 ease-out sm:p-4 sm:pr-[72px] min-[1040px]:pr-4 ${canFold ? 'pb-0!' : ''}`}
      >
        <div className={`pointer-events-auto mx-auto w-full max-w-(--search-w) transition-opacity duration-500 ${searchFolded ? 'pointer-events-none! opacity-0' : ''}`} inert={searchFolded}>
          <div ref={searchRef}>
            <SearchPanel
              floating
              label="아파트 단지 검색"
              region={
                // 임대와 같은 지역 창 — 아파트 시세는 시군구 하나만 (고르면 그 시군구로 스르륵 가고 창이 닫힌다)
                <RegionMultiPicker
                  regions={tree}
                  depth={2}
                  single
                  value={focus ? [pathOf(focus)] : []}
                  onChange={(paths) => {
                    const r = regions.find((x) => pathOf(x) === paths[0])
                    if (r) openRegion(r, true)
                  }}
                />
              }
              second={
                // 공매와 같은 가격 슬라이더 — 최근 6개월 실거래 중앙값
                <PriceRangePicker title="시세 (최근 6개월 실거래 중앙값)" min={filters.minPrice} max={filters.maxPrice} onChange={(range) => update(range)} />
              }
              query={filters.q}
              onQuery={(q) => update({ q })}
              placeholder="단지명·동"
              detailCount={[filters.areaMin || filters.areaMax, filters.ageMin || filters.ageMax, filters.minTrades].filter(Boolean).length}
              detailOpen={showDetail}
              onDetailToggle={() => setShowDetail((v) => !v)}
              onReset={() => setFilters(EMPTY)}
              detail={
                // 전용면적·연식은 가격처럼 슬라이더로 범위를 고른다
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <LabeledRange label="전용면적 (대표 평형)">
                    <AreaRangePicker min={filters.areaMin} max={filters.areaMax} onChange={(areaMin, areaMax) => update({ areaMin, areaMax })} />
                  </LabeledRange>
                  <LabeledRange label="연식">
                    <AgeRangePicker min={filters.ageMin} max={filters.ageMax} onChange={(ageMin, ageMax) => update({ ageMin, ageMax })} />
                  </LabeledRange>
                  <LabeledSelect label="1년 거래" value={filters.minTrades} onChange={(minTrades) => update({ minTrades })}>
                    <option value="">전체</option>
                    <option value="5">5건 이상</option>
                    <option value="10">10건 이상</option>
                    <option value="20">20건 이상</option>
                  </LabeledSelect>
                </div>
              }
            />
          </div>
          {(status || mineEntry) && (
            // 목록 창이 열려 있으면 오른쪽 끝으로 — 가운데에 두면 좁은 창에서 목록 머리를 덮는다
            <div className={`mt-2 flex flex-wrap items-center justify-center gap-1.5 ${focus ? 'sm:justify-end' : ''}`}>
              {status && (
                <p className="w-fit max-w-full truncate rounded-full bg-white/70 px-3 py-1 text-xs text-neutral-600 shadow-sm backdrop-blur-md dark:bg-neutral-900/70 dark:text-neutral-300" role="status">
                  {status}
                </p>
              )}
              {mineEntry && (
                <button
                  type="button"
                  onClick={() => enterMine(mineEntry)}
                  className="cursor-pointer rounded-full bg-orange-500 px-3 py-1 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-orange-600"
                >
                  내 {mineEntry === 'homes' ? '집' : '관심'} {my[mineEntry]?.length} 보기
                </button>
              )}
            </div>
          )}
          {regionsError != null && (
            <div className="mt-2">
              <ApiProblem error={regionsError} />
            </div>
          )}
        </div>
        {/* 손잡이 — 누르면 검색창이 내려오고, 다시 누르면 올라간다 (동 칸에 들어갔을 때만) */}
        {canFold && !mine && (
          <button
            type="button"
            onClick={() => setSearchPref(searchFolded)}
            aria-expanded={!searchFolded}
            aria-label={searchFolded ? '검색창 펼치기' : '검색창 접기'}
            title={searchFolded ? '검색창 펼치기' : '검색창 접기'}
            style={{ height: FOLD_HANDLE_H }}
            className="pointer-events-auto mx-auto -mt-2 flex cursor-pointer items-center gap-1 rounded-b-xl border border-t-0 border-white/50 bg-white/70 px-4 text-xs font-medium text-neutral-600 shadow-md backdrop-blur-md transition-colors hover:bg-white/90 hover:text-neutral-900 dark:border-neutral-700/50 dark:bg-neutral-900/70 dark:text-neutral-300 dark:hover:bg-neutral-900/90 dark:hover:text-neutral-50"
          >
            {searchFolded && <span>검색</span>}
            <svg viewBox="0 0 24 24" className={`size-4 transition-transform duration-300 ${searchFolded ? '' : 'rotate-180'}`} fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>
        )}
      </div>

      {/* 시군구 안에서 마우스를 올린 동 — 지도 아래 가운데 (구역 이름표 자리) */}
      {focus && hoverArea && areaIndex.info.get(hoverArea) && (() => {
        const hovered = areaIndex.info.get(hoverArea)
        // 같은 시의 다른 구 칸 — 그 구 단지는 아직 안 받아 단지 수 대신 구 이름을 앞에 붙인다
        const other = hovered && hovered.sgg !== focus.code ? regions.find((r) => r.code === hovered.sgg) : null
        return (
          <p className="pointer-events-none absolute bottom-3 left-1/2 z-40 -translate-x-1/2 rounded-lg bg-white/95 px-2.5 py-1.5 text-xs whitespace-nowrap shadow dark:bg-neutral-900/95">
            {other && <span className="mr-1 text-neutral-500 dark:text-neutral-400">{other.name}</span>}
            <span className="font-semibold text-neutral-900 dark:text-neutral-50">{hovered?.name}</span>
            {!other && (
              <span className="ml-1.5 font-semibold text-orange-600 dark:text-orange-400">{(hovered?.count ?? 0).toLocaleString()}단지</span>
            )}
            <span className="ml-1.5 text-neutral-500 dark:text-neutral-400">{hoverArea === area ? '· 보고 있는 구역' : '· 눌러서 보기'}</span>
          </p>
        )
      })()}

      {/* 지도 설정 — 검색창 밖 오른쪽 위, 검색창 버튼과 같은 높이. 누르면 2D·노선도가 아래로 (확대·축소는 없다) */}
      {/* 검색창을 접고 단지 창이 떠 있으면 숨긴다 — 단지 창이 손잡이 아래로 내려올 때 설정 단추 윗머리만 삐져나왔다 */}
      <div
        inert={searchFolded && picked?.open === true}
        className={`absolute top-[22px] right-3 z-50 rounded-lg shadow-lg transition-[opacity,translate] duration-500 ease-out sm:top-[26px] sm:right-4 ${searchFolded && picked?.open ? 'pointer-events-none -translate-y-14 opacity-0' : ''}`}
      >
        <MapToolsMenu controls={mapControls} zoom={false} rail={railShown} onRail={(on) => setRailPref(on === railAuto ? null : on)} onOpenChange={setToolsOpen} />
      </div>

      {/* 도는 지도 멈춤·다시 시작과 나침반 — 단지를 골랐을 때만. 단지 창을 위까지 펼치면 설정 단추처럼 위로 올라가 사라진다 */}
      {shownPick && <OrbitControls controls={mapControls} top={orbitTop} right={orbitRight} hidden={pickedId == null || raised || !orbitFits} />}

      {/* 고른 단지 — 오른쪽 창 (상세 화면 대신). 단지가 바뀌면 처음부터 */}
      {/* 휴대폰은 목록 창과 같은 아래 반에 오른쪽에서 들어오고(목록 창은 왼쪽으로 빠진다), 닫으면 반대로 */}
      {/* 내 목록이면 관심·내 집의 그것 — 시세를 아는 아파트는 같은 창, 나머지는 간단한 창. 옆으로 밀어 앞·다음 것으로 */}
      {shownPick && (() => {
        const c = mine ? mineItem?.complex : complexes.find((x) => x.id === shownPick)
        const panel = {
          top: panelTop,
          narrow,
          leaving: pickedId !== shownPick,
          pos: sheet?.id === shownPick ? sheet.pos : ('half' as const),
          onMove: (pos: SheetPos) => moveSheet(shownPick, pos),
          onClose: closeComplex,
          pager,
        }
        if (c) return <ComplexSidePanel key={shownPick} c={c} {...panel} snapshot={() => complexSnapshot(c)} />
        return mineItem ? <MyItemPanel key={shownPick} item={mineItem} {...panel} /> : null
      })()}

      {/* 왼쪽 내 목록 — 관심·내 집. 단지 창이 뜨면 좁은 화면에서는 시군구 목록처럼 비켜 준다 */}
      {my.member && (
        <MyPlacesPanel
          kind={mine ?? mineEntry ?? 'favorites'}
          items={mine ? mineItems : null}
          counts={{ favorites: my.favorites?.length ?? null, homes: my.homes?.length ?? null }}
          activeKey={openKey}
          shown={mine != null && !listYields}
          top={panelTop}
          onKind={enterMine}
          onPick={(item) => item.key !== openKey && openMine(item)}
          onHover={setHoverKey}
          onBrowse={() => {
            leaveMine()
            const last = readLastPlace()
            if (last) goPlace(last, false)
            else mapControls.current?.home()
          }}
        />
      )}

      {/* 왼쪽 목록 창 — 시군구를 고르면 왼쪽에서 스르륵. 많이 비치게. 휴대폰은 아래 반 */}
      <aside
        aria-label="고른 시군구 단지 목록"
        inert={!listShown}
        style={{ top: panelTop }}
        className={[
          'group/list absolute bottom-11 left-3 z-40 flex w-[calc(100%-24px)] flex-col rounded-2xl border border-white/50 bg-white/45 shadow-xl backdrop-blur-md transition-[translate,opacity,top] duration-500 ease-out max-sm:top-[50%]! sm:left-4 sm:w-(--list-w) dark:border-neutral-700/50 dark:bg-neutral-900/45',
          listShown ? 'translate-x-0 opacity-100' : 'pointer-events-none -translate-x-[110%] opacity-0',
        ].join(' ')}
      >
        {/* 지역 이름과 정렬·닫기를 한 줄에 — 정렬·닫기는 이름 줄 높이에 (창을 384px 로 넓혀 긴 이름도 한 줄에) */}
        <div className="flex items-end justify-between gap-2 px-4 pt-3 pb-2">
          <div className="min-w-0">
            <p className="truncate text-xs text-neutral-500 dark:text-neutral-400">{shownRegion?.sido}</p>
            <p className="flex items-baseline gap-2">
              <span className="truncate text-base font-bold">
                {shownRegion?.name}
                {area && <span className="text-neutral-500 dark:text-neutral-400"> › {areaIndex.info.get(area)?.name}</span>}
              </span>
              <span className="shrink-0 text-sm font-semibold text-orange-600 dark:text-orange-400">{loading ? '…' : `${sorted.length.toLocaleString()}건`}</span>
            </p>
          </div>
          {/* 목록 정렬 · 닫기 */}
          <div className="flex shrink-0 items-center gap-1">
          <select
            aria-label="정렬"
            value={sort}
            onChange={(e) => setSort(e.target.value as Sort)}
            className="h-7 shrink-0 cursor-pointer rounded-lg border border-neutral-300/70 bg-white/70 px-1.5 text-xs text-neutral-700 outline-none focus:border-orange-500 dark:border-neutral-600/70 dark:bg-neutral-800/70 dark:text-neutral-200"
          >
            {SORTS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={closeRegion}
            aria-label={area ? '구역 닫기 — 시군구 화면으로' : '목록 닫기 — 시도 화면으로'}
            title="닫기"
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-neutral-500 transition-colors hover:bg-neutral-500/15 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-100"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
          </div>
        </div>

        {/* TOP 10 과 그 기간(일간·주간·월간, 처음은 일간)을 한 줄에 — 기간 고르개는 오른쪽 */}
        <div className="flex items-center gap-1.5 border-y border-neutral-500/15 py-1 pr-2">
        {shownRegion && (
          <TopTenCell
            size="sm"
            period={period}
            onPeriod={setPeriod}
            popupAlign="left"
            className="flex-1"
            loadKey={shownRegion.code}
            load={(p, signal) => fetchPopularComplexes(shownRegion.code, p, signal)}
            toRows={(d) => ({
              range: popularRange(d, shownRegion.name),
              rows: d.items.map((p) => {
                const c = complexes.find((x) => x.id === p.complexId)
                return {
                  key: p.complexId,
                  rank: p.rank,
                  title: c?.aptNm ?? (loading ? '불러오는 중…' : '단지 정보 없음'),
                  sub: [c && `${c.umdNm} · ${formatManwon(c.stats.price)}`, scoreDetail(p)].filter(Boolean).join(' · '),
                  // 누르면 오른쪽 창에 그 단지
                  onClick: c ? () => openComplex(c.id) : undefined,
                  change: d.prevTo ? p.change : undefined,
                }
              }),
            })}
            empty="순위 정보 없음"
          />
        )}

          <select
            aria-label="TOP 10 기간"
            value={period}
            onChange={(e) => setPeriod(e.target.value as PopularPeriod)}
            className="h-7 shrink-0 cursor-pointer rounded-lg border border-neutral-300/70 bg-white/70 px-1.5 text-xs text-neutral-700 outline-none focus:border-orange-500 dark:border-neutral-600/70 dark:bg-neutral-800/70 dark:text-neutral-200"
          >
            {TOP_PERIODS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
        </div>

        {/* 목록 — 끌어 내리지 않고 쪽으로 넘긴다. 단지마다 구분선 */}
        <ul ref={listRef} className="min-h-0 flex-1 basis-0 divide-y divide-neutral-500/20 overflow-hidden px-2 max-sm:group-has-data-[news=full]/list:hidden">
          {loading && (
            <li className="px-2 py-6 text-center text-xs text-neutral-500">
              실거래가를 불러오는 중…
              <br />
              처음 여는 지역은 10초쯤 걸려요
            </li>
          )}
          {loadError != null && (
            <li className="px-1 py-2">
              <ApiProblem error={loadError} />
            </li>
          )}
          {!loading && loadError == null && sorted.length === 0 && (
            <li className="px-2 py-6 text-center text-xs text-neutral-500">{complexes.length > 0 || area ? '조건에 맞는 단지가 없어요' : '이 시군구에는 실거래 단지가 없어요'}</li>
          )}
          {pageItems.map((c) => (
            <ComplexRow key={c.id} c={c} active={c.id === mapHoverId || c.id === picked?.id} onHover={(on) => setHoverId(on ? c.id : null)} onPick={() => openComplex(c.id)} />
          ))}
        </ul>

        {pageCount > 1 && (
          <div className="max-sm:group-has-data-[news=full]/list:hidden">
            <Pager page={pageNow} count={pageCount} onPage={setPage} />
          </div>
        )}

        {places.length > 0 && <RegionNews places={places} open={newsOpen} onOpen={setNewsOpen} />}
      </aside>

    </div>
  )
}

/** 문자열 조건 → 슬라이더 칸 (빈 값은 empty 칸) */
const stepOf = (v: string, empty: number, last: number) => (v === '' ? empty : Math.min(last, Math.max(0, Number(v))))
/** ㎡ → 평 (소수 없이) */
const pyeong = (m2: number) => Math.round(m2 / 3.3058)

/** 대표 전용면적 (㎡) — 0 ~ 200㎡+. 칸마다 평도 같이 */
function AreaRangePicker({ min, max, onChange }: { min: string; max: string; onChange: (min: string, max: string) => void }) {
  /** ㎡ 값 → 가장 가까운 칸 */
  const indexOf = (v: string, empty: number) => {
    if (v === '') return empty
    const n = Number(v)
    let best = 0
    AREA_STEPS.forEach((s, i) => {
      if (Math.abs(s - n) < Math.abs(AREA_STEPS[best] - n)) best = i
    })
    return best
  }
  const m2 = (i: number) => AREA_STEPS[i]
  const label = (lo: number, hi: number) => {
    if (lo === 0 && hi >= AREA_LAST) return '전체'
    if (lo === 0) return `${m2(hi)}㎡(${pyeong(m2(hi))}평) 이하`
    if (hi >= AREA_LAST) return `${m2(lo)}㎡(${pyeong(m2(lo))}평) 이상`
    return `${m2(lo)}~${m2(hi)}㎡ (${pyeong(m2(lo))}~${pyeong(m2(hi))}평)`
  }
  return (
    <StepRangePicker
      title="전용면적 (대표 평형)"
      className="h-9"
      lo={indexOf(min, 0)}
      hi={indexOf(max, AREA_LAST)}
      last={AREA_LAST}
      ticks={[0, 3, 5, 8, AREA_LAST]}
      formatTick={(i) => (i >= AREA_LAST ? '200㎡+' : `${m2(i)}㎡`)}
      rangeLabel={label}
      minText={(lo) => (lo > 0 ? `최소 ${m2(lo)}㎡ (${pyeong(m2(lo))}평)` : '최소 없음')}
      maxText={(hi) => (hi < AREA_LAST ? `최대 ${m2(hi)}㎡ (${pyeong(m2(hi))}평)` : '최대 없음 (200㎡ 넘어도)')}
      labelMin="최소 면적"
      labelMax="최대 면적"
      onApply={(lo, hi) => onChange(lo > 0 ? String(m2(lo)) : '', hi < AREA_LAST ? String(m2(hi)) : '')}
    />
  )
}

/** 연식 (준공 후 햇수) — 0 ~ 30년+ (공매 건물 연식 슬라이더와 같다) */
function AgeRangePicker({ min, max, onChange }: { min: string; max: string; onChange: (min: string, max: string) => void }) {
  const label = (lo: number, hi: number) => {
    if (lo === 0 && hi >= AGE_LAST) return '전체'
    if (lo === 0) return `${hi}년 이내`
    if (hi >= AGE_LAST) return `${lo}년 이상`
    return lo === hi ? `${lo}년` : `${lo}~${hi}년`
  }
  return (
    <StepRangePicker
      title="연식 (준공 후)"
      className="h-9"
      lo={stepOf(min, 0, AGE_LAST)}
      hi={stepOf(max, AGE_LAST, AGE_LAST)}
      last={AGE_LAST}
      ticks={[0, 5, 10, 15, 20, 25, 30]}
      formatTick={(i) => (i >= AGE_LAST ? '30년+' : `${i}년`)}
      rangeLabel={label}
      minText={(lo) => (lo > 0 ? `최소 ${lo}년` : '최소 없음 (신축부터)')}
      maxText={(hi) => (hi < AGE_LAST ? `최대 ${hi}년` : '최대 없음 (30년 넘어도)')}
      labelMin="최소 연식"
      labelMax="최대 연식"
      onApply={(lo, hi) => onChange(lo > 0 ? String(lo) : '', hi < AGE_LAST ? String(hi) : '')}
    />
  )
}

/** 목록 한 줄 — 이름·시세, 동·준공, 최근 한 달 오름(빨강)·내림(파랑) */
/** active — 지도에서 이 단지 대지에 마우스를 올렸거나 고른 단지 (붉게 밝힌다). 누르면 onPick (오른쪽 창) */
function ComplexRow({ c, active, onHover, onPick }: { c: ComplexSummary; active: boolean; onHover: (on: boolean) => void; onPick: () => void }) {
  const m = c.stats.growth1mPct
  const change = m == null ? null : `${m > 0 ? '+' : ''}${m}%`
  return (
    // 하트는 줄 안에 나란히 — 마우스를 올리면 담은 수가 펼쳐져 넓어지는데, 위에 겹쳐 두면 시세 글자를 가렸다. 나란히 두면 글자 칸이 그만큼 줄어든다
    <li
      className={`flex items-center gap-1.5 rounded-lg pr-2 transition-colors ${active ? 'bg-red-500/15 ring-1 ring-red-500/60 ring-inset' : 'hover:bg-neutral-500/10'}`}
      style={{ height: `${ROW_H / 16}rem` }}
      onMouseEnter={() => onHover(true)}
      onMouseLeave={() => onHover(false)}
    >
      {/* 누르면 오른쪽 창에 그 단지 (상세 화면으로 넘어가지 않는다) */}
      <button type="button" onClick={onPick} className="flex h-full min-w-0 flex-1 cursor-pointer flex-col justify-center py-1.5 pl-2.5 text-left">
        <span className="flex items-baseline justify-between gap-2">
          <span className="truncate text-sm font-semibold">{c.aptNm}</span>
          <span className="shrink-0 text-sm font-bold text-orange-600 dark:text-orange-400">{formatManwon(c.stats.price)}</span>
        </span>
        <span className="mt-0.5 flex items-baseline justify-between gap-2 text-xs">
          <span className="truncate text-neutral-500 dark:text-neutral-400">
            {c.umdNm}
            {c.buildYear ? ` · ${c.buildYear}년` : ''}
          </span>
          {/* 오름(빨강)·내림(파랑) % — 마우스를 올리면 왼쪽에 "한 달 기준 +1.2%" (목록이 잘리지 않게 같은 줄 왼쪽으로) */}
          <span className={`group/m relative shrink-0 font-semibold ${m == null || m === 0 ? 'text-neutral-400' : m > 0 ? 'text-rose-500' : 'text-blue-500'}`}>
            {change ?? '—'}
            <span
              role="tooltip"
              className="pointer-events-none absolute top-1/2 right-full mr-1.5 -translate-y-1/2 rounded-md bg-neutral-900/90 px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap text-white opacity-0 transition-opacity group-hover/m:opacity-100 dark:bg-neutral-100/90 dark:text-neutral-900"
            >
              {change ? `한 달 기준 ${change}` : '한 달 기준 견줄 거래 없음'}
            </span>
          </span>
        </span>
      </button>
      <FavoriteButton type="COMPLEX" id={c.id} snapshot={() => complexSnapshot(c)} small />
    </li>
  )
}

/** 관심 탭 지도·목록에 쓸 단지 이름·주소·좌표 */
function complexSnapshot(c: ComplexSummary): FavoriteSnapshot {
  return {
    title: c.aptNm,
    subtitle: `전용 ${formatArea(c.stats.area, 0)} · 최근 실거래 중앙값 ${formatManwon(c.stats.price)}`,
    address: [c.sggName, c.umdNm, c.jibun].filter(Boolean).join(' '),
    lat: c.lat,
    lng: c.lng,
  }
}
