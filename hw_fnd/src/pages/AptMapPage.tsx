import type { LngLat, PaddingOptions } from 'maplibre-gl'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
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
import { ComplexMap, type ComplexMapControls } from '../components/ComplexMap'
import { FavoriteButton } from '../components/FavoriteButton'
import { LabeledRange, LabeledSelect, SearchPanel } from '../components/ListTemplate'
import { MapLoading } from '../components/MapLoading'
import { MapToolsMenu } from '../components/MapToolsMenu'
import { TopTenCell } from '../components/PopularPanel'
import { PriceRangePicker } from '../components/PriceRangePicker'
import { RegionMultiPicker } from '../components/RegionMultiPicker'
import { StepRangePicker } from '../components/StepRangePicker'
import { ISO_MAP_BG } from '../components/createIsoMap'
import { GEO_VERSION, type IsoPick } from '../components/isoMap'
import { formatManwon } from '../utils/format'
import { boxOf, containsPoint } from '../utils/geoShape'
import { formatArea } from '../utils/area'
import { popularRange, scoreDetail } from '../utils/popular'
import { useLoad } from '../utils/useLoad'

/**
 * 아파트 시세 — 지도가 화면을 가득 채우고, 그 위 가운데에 반투명 검색창(지역·가격 슬라이더·단지명 + 상세검색·초기화), 오른쪽 위에 지도 설정.
 *
 * 지도는 손으로 확대·축소·이동하지 않는다 (끌면 튕겨 돌아온다). 대신 누르는 대로 스르륵 옮긴다:
 * 전국 → 시도를 누르면 그 시도 → 시군구를 누르면 그 시군구 + 왼쪽 목록 창. 목록 창을 닫으면 그 시도로,
 * 휠을 아래로 굴리면 처음 연 화면(전국)으로. 검색창의 지역 창에서 시군구를 고르면 그 시군구로 바로 간다.
 * 단지는 고른 시군구 것만 지도에 띄운다 (다른 지역은 지도만). 데이터는 국토교통부 실거래가 API 에서 시군구 단위로 받는다.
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
/** 왼쪽 목록 창 너비 (px, 넓은 화면) */
const PANEL_W = 384
/** 목록 한 줄 높이 (px) — 창 높이에 들어가는 만큼 한 쪽에 담는다 */
const ROW_H = 60
/** 칸으로 들어갈 때 화면에 담을 가장 작은 범위(도, 약 800m) — 아주 작은 칸도 동네가 보이게 */
const AREA_MIN_DEG = 0.008
/** 시군구 안의 칸(행정동) — scripts/build-emd-areas.mjs (서울·인천·경기). 시군구를 처음 고를 때 한 번 받는다 */
const EMD_AREAS_URL = `/geo/korea-emd-areas.geojson?v=${GEO_VERSION}`
/** 지도는 늘 같은 자리에서 연다 (전국) — 옮기기는 지도 조작(ComplexMapControls)이 맡는다 */
const KOREA_CENTER = { lat: 36.0, lng: 127.8 }

const pathOf = (r: Sigungu) => `${r.sido}>${r.name}`
const isWide = () => window.matchMedia('(min-width: 640px)').matches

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
  /**
   * 동(읍·면) 칸에 들어가면 검색창·상세검색을 위로 스르륵 접는다 — 지도를 넓게. 위 메뉴 줄 바로 아래 손잡이를 누르면 내려오고 다시 누르면 올라간다.
   * null 이면 저절로(칸에 들어가면 접힘), 손잡이를 누르면 그 뜻대로. 다른 칸으로 옮기면 다시 저절로
   */
  const [searchPref, setSearchPref] = useState<boolean | null>(null)
  const [prevArea, setPrevArea] = useState(area)
  if (area !== prevArea) {
    setPrevArea(area)
    setSearchPref(null)
  }
  const canFold = area != null
  const searchFolded = canFold && (searchPref == null ? true : !searchPref)
  const [sort, setSort] = useState<Sort>('popular')
  const [period, setPeriod] = useState<PopularPeriod>('day')
  const navigate = useNavigate()
  /** 왼쪽 목록에서 마우스를 올린 단지 — 지도의 그 자리에 핀 */
  const [hoverId, setHoverId] = useState<string | null>(null)
  /** 지도에서 마우스를 올린 단지 대지 — 왼쪽 목록에서 그 단지를 밝힌다 */
  const [mapHoverId, setMapHoverId] = useState<string | null>(null)
  /** 지도가 움직이는 중 (다 그려질 때까지는 기다리지 않는다 — ComplexMap onBusy) */
  const [mapBusy, setMapBusy] = useState(false)
  /**
   * 지도에서 누른 단지 — 공매 지도처럼 요약 카드를 띄우고, 카드를 누르면 상세로 (왼쪽 목록을 누르면 바로 상세).
   * open 이 false 가 되면 사라지는 효과 뒤에 치운다. 시군구·칸을 옮기면 닫는다
   */
  const [picked, setPicked] = useState<{ id: string; open: boolean } | null>(null)
  const closePicked = () => setPicked((p) => (p ? { ...p, open: false } : null))
  const mapControls = useRef<ComplexMapControls>(null)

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
    if (isWide()) return { top, left: PANEL_W + 40, right: 72, bottom: 56 }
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

  /** 시군구를 고른다 — fly 면 지도도 그 시군구로 (지역 창에서 고를 때. 지도에서 누르면 지도가 이미 옮겼다) */
  const openRegion = (r: Sigungu, fly: boolean) => {
    setFocus(r)
    setSido(r.sido)
    setOutside(null)
    setArea(null)
    if (fly) mapControls.current?.showCity(r.lng, r.lat)
  }
  /** 목록 창 닫기 — 동을 보고 있으면 그 시군구로, 아니면 시도를 누른 화면으로 (한 단계씩 위로) */
  const closeRegion = () => {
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
   * 휠을 아래로 — 시군구·동(면·읍·동)까지 들어가 있으면 그 시도를 누른 화면으로, 시도 화면에서 한 번 더 굴리면 전국으로.
   * (예전에는 동까지 확대해 있어도 한 칸에 전국으로 튀어 나갔다)
   */
  const wheelOut = () => {
    const back = focus?.sido ?? sido
    if (back && (focus || area || outside)) {
      setArea(null)
      setFocus(null)
      setOutside(null)
      setSido(back)
      mapControls.current?.showSido(back)
      return
    }
    goHome()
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
    const [w, s, e, n] = a.box
    const padX = Math.max((AREA_MIN_DEG - (e - w)) / 2, 0)
    const padY = Math.max((AREA_MIN_DEG - (n - s)) / 2, 0)
    mapControls.current?.showBox([w - padX, s - padY, e + padX, n + padY])
  }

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
  // 시군구·칸을 옮기면 누른 단지 카드를 닫는다
  const [prevPlace, setPrevPlace] = useState(`${focusCode}|${area}`)
  if (`${focusCode}|${area}` !== prevPlace) {
    setPrevPlace(`${focusCode}|${area}`)
    if (picked?.open) setPicked({ ...picked, open: false })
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
  const [pageSize, setPageSize] = useState(8)
  useLayoutEffect(() => {
    const el = listRef.current
    if (!el) return
    const measure = () => setPageSize(Math.max(1, Math.floor(el.clientHeight / ROW_H)))
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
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
  const panelOpen = focus != null

  // 검색창 아래 한 줄 안내 — 목록 창이 열려 있으면 창 안에서 알린다
  const status = focus
    ? null
    : outside
      ? `${outside}은(는) 아직 아파트 실거래를 보여 주지 않아요 (서울·경기·인천만)`
      : sido
        ? '시군구를 누르면 그 지역 단지 목록이 열려요 · 휠을 아래로 굴리면 전국 보기'
        : '시도를 누르고, 시군구를 누르면 그 지역 단지가 보여요'

  // 불러오는 중 — 시도·시군구를 눌러 지도가 옮겨 가는 동안, 시군구 단지·동 칸·지역 목록을 받는 동안.
  // 그동안은 마우스를 올려도 판·칸이 늦게 반응하므로 지도에 '불러오는 중'을 띄운다 (지도 조작은 막지 않는다)
  const busy = mapBusy || loading || (focus != null && areasData.loading) || (regions.length === 0 && regionsError == null)

  /** 목록 창·누른 단지 카드의 위 끝 — 검색창 아래 (접었으면 손잡이 아래) */
  const panelTop = canFold ? (searchFolded ? FOLD_HANDLE_H + 8 : overlayH + 8) : searchBottom + 8

  return (
    // 화면 가득 — 위 메뉴 줄을 뺀 나머지가 모두 지도 (높이는 위에서 잰다. 재기 전에는 57px 로)
    <div ref={pageRef} className={`relative h-[calc(100dvh-57px)] overflow-hidden text-neutral-900 dark:text-neutral-100 ${ISO_MAP_BG}`}>
      <h1 className="sr-only">아파트 시세</h1>
      <ComplexMap
        ref={mapControls}
        externalControls
        locked
        onWheelOut={wheelOut}
        cityPadding={cityPadding}
        nearDetail
        complexes={items}
        heatPoints={heatPoints}
        heat={false}
        pinsOnly
        previewId={hoverId}
        center={KOREA_CENTER}
        startWide
        onRegionClick={pickRegion}
        onInsideClick={insideClick}
        subAreas={subAreas}
        subAreaSelected={area}
        parcels
        onParcelHover={setMapHoverId}
        onBusy={setMapBusy}
        onParcelClick={(id) => setPicked({ id, open: true })}
        selectedId={picked?.open ? picked.id : null}
        onSubAreaHover={setHoverArea}
        onSubAreaClick={enterArea}
        // 시군구를 고른 뒤에는 구역 이름표 대신 동 이름표 (아래)
        hoverTag={!focus}
        // 왼쪽은 목록 창 자리 — 구역 이름표는 아래 가운데
        hoverTagClassName="absolute bottom-3 left-1/2 z-40 -translate-x-1/2"
      />

      <MapLoading show={busy} />

      {/* 지도 위 — 가운데 검색창과 그 아래 안내 한 줄. 빈 자리는 지도를 그대로 누를 수 있게 */}
      {/* 동 칸에 들어가면 위로 접힌다 — 손잡이만 위 메뉴 줄 바로 아래에 남는다 */}
      <div
        ref={overlayRef}
        style={{ transform: searchFolded ? `translateY(-${Math.max(overlayH - FOLD_HANDLE_H, 0)}px)` : undefined }}
        className={`pointer-events-none absolute inset-x-0 top-0 z-50 flex flex-col gap-2 p-3 pr-16 transition-transform duration-500 ease-out sm:p-4 sm:pr-[72px] min-[1040px]:pr-4 ${canFold ? 'pb-0!' : ''}`}
      >
        <div className={`pointer-events-auto mx-auto w-full max-w-4xl transition-opacity duration-500 ${searchFolded ? 'pointer-events-none! opacity-0' : ''}`} inert={searchFolded}>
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
          {status && (
            <p className="mx-auto mt-2 w-fit max-w-full truncate rounded-full bg-white/70 px-3 py-1 text-xs text-neutral-600 shadow-sm backdrop-blur-md dark:bg-neutral-900/70 dark:text-neutral-300" role="status">
              {status}
            </p>
          )}
          {regionsError != null && (
            <div className="mt-2">
              <ApiProblem error={regionsError} />
            </div>
          )}
        </div>
        {/* 손잡이 — 누르면 검색창이 내려오고, 다시 누르면 올라간다 (동 칸에 들어갔을 때만) */}
        {canFold && (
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
      <div className="absolute top-[22px] right-3 z-50 rounded-lg shadow-lg sm:top-[26px] sm:right-4">
        <MapToolsMenu controls={mapControls} zoom={false} />
      </div>

      {/* 지도에서 누른 단지 — 목록 창 오른쪽 위에 요약 카드 (공매 지도처럼). 누르면 상세로 */}
      {picked && items.find((c) => c.id === picked.id) && (
        <PickedCard
          key={picked.id}
          c={items.find((c) => c.id === picked.id)!}
          open={picked.open}
          top={panelTop}
          onClose={closePicked}
          onClosed={() => setPicked((p) => (p && !p.open ? null : p))}
        />
      )}

      {/* 왼쪽 목록 창 — 시군구를 고르면 왼쪽에서 스르륵. 많이 비치게. 휴대폰은 아래 반 */}
      <aside
        aria-label="고른 시군구 단지 목록"
        inert={!panelOpen}
        style={{ top: panelTop }}
        className={[
          'absolute bottom-11 left-3 z-40 flex w-[calc(100%-24px)] flex-col rounded-2xl border border-white/50 bg-white/45 shadow-xl backdrop-blur-md transition-[translate,opacity,top] duration-500 ease-out max-sm:top-[50%]! sm:left-4 sm:w-96 dark:border-neutral-700/50 dark:bg-neutral-900/45',
          panelOpen ? 'translate-x-0 opacity-100' : 'pointer-events-none -translate-x-[110%] opacity-0',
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
                  // 누르면 그 단지 상세 화면으로
                  onClick: c ? () => navigate(`/apt/${c.id}`) : undefined,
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
        <ul ref={listRef} className="min-h-0 flex-1 divide-y divide-neutral-500/20 overflow-hidden px-2">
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
            <ComplexRow key={c.id} c={c} active={c.id === mapHoverId} onHover={(on) => setHoverId(on ? c.id : null)} />
          ))}
        </ul>

        {pageCount > 1 && <Pager page={pageNow} count={pageCount} onPage={setPage} />}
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
/**
 * 지도에서 누른 단지 요약 카드 — 공매 지도의 물건 카드와 같은 모양. 카드 전체가 상세로 가는 링크, 오른쪽 위 닫기.
 * 넓은 화면은 목록 창 오른쪽, 휴대폰은 위 (목록 창이 아래 반). open 이 false 가 되면 사라지는 효과 뒤 onClosed
 */
function PickedCard({ c, open, top, onClose, onClosed }: { c: ComplexSummary; open: boolean; top: number; onClose: () => void; onClosed: () => void }) {
  // 사라지는 효과(300ms)가 끝나면 치운다 — 탭이 뒤에 있으면 transitionend 가 안 올 수 있어 시간으로
  useEffect(() => {
    if (open) return
    const timer = setTimeout(onClosed, 320)
    return () => clearTimeout(timer)
  }, [open, onClosed])
  // Esc 로 닫기
  useEffect(() => {
    if (!open) return
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [open, onClose])
  const m = c.stats.growth1mPct
  return (
    <div
      role="dialog"
      aria-label="선택한 단지"
      aria-hidden={!open}
      style={{ top, ['--panel-w' as string]: `${PANEL_W}px` }}
      className={[
        'absolute right-3 left-3 z-50 rounded-xl border-2 border-orange-500/80 bg-white/50 shadow-lg backdrop-blur-md transition-[opacity,translate] duration-300 ease-out sm:right-auto sm:left-[calc(var(--panel-w)+28px)] sm:w-[22rem] dark:bg-neutral-900/50',
        'starting:-translate-y-2 starting:opacity-0',
        open ? 'translate-y-0 opacity-100' : 'pointer-events-none -translate-y-2 opacity-0',
      ].join(' ')}
    >
      <Link
        to={`/apt/${c.id}`}
        title={`${c.aptNm}\n눌러서 상세 보기`}
        aria-label={`${c.aptNm} 상세 보기`}
        className="group block rounded-[10px] px-3 py-2 transition-[background-color,scale] duration-150 hover:bg-white/45 active:scale-[0.98] dark:hover:bg-neutral-900/45"
      >
        {/* 위 — 단지 이름·동·준공·1년 거래 (닫기 자리를 비운다) */}
        <p className="truncate pr-5 text-sm leading-5 font-semibold">
          {c.aptNm}
          <span className="ml-1.5 text-[11px] font-normal text-neutral-500 dark:text-neutral-400">
            {c.umdNm}
            {c.buildYear ? ` · ${c.buildYear}년` : ''} · 1년 거래 {c.stats.tradeCount12m.toLocaleString()}건
          </span>
        </p>
        <div className="mt-0.5 flex items-end justify-between gap-3">
          {/* 왼쪽 — 실거래 중앙값 */}
          <div className="min-w-0">
            <p className="text-[11px] leading-4 text-neutral-500 dark:text-neutral-400">최근 실거래 중앙값</p>
            <p className="text-lg leading-6 font-bold">{formatManwon(c.stats.price)}</p>
          </div>
          {/* 오른쪽 — 한 달 오름·내림, 상세 보기 */}
          <div className="flex shrink-0 flex-col items-end gap-1.5">
            <span
              title="최근 한 달 ㎡당가 — 그 앞 한 달 대비"
              className={[
                'rounded-md px-1.5 py-0.5 text-xs leading-4 font-bold',
                m == null || m === 0
                  ? 'bg-neutral-500/15 text-neutral-600 dark:text-neutral-300'
                  : m > 0
                    ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                    : 'bg-blue-500/15 text-blue-600 dark:text-blue-400',
              ].join(' ')}
            >
              {m == null ? '한 달 —' : `한 달 ${m > 0 ? '+' : ''}${m}%`}
            </span>
            <span className="text-[11px] leading-4 font-semibold text-orange-600 transition-colors group-hover:text-orange-500 dark:text-orange-400">상세 보기 ›</span>
          </div>
        </div>
      </Link>
      <button
        type="button"
        onClick={onClose}
        aria-label="닫기"
        className="absolute top-1.5 right-1.5 cursor-pointer rounded-md p-0.5 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
          <path d="M6 6l12 12M18 6 6 18" />
        </svg>
      </button>
    </div>
  )
}

/** active — 지도에서 이 단지 대지에 마우스를 올렸다 (붉게 밝힌다) */
function ComplexRow({ c, active, onHover }: { c: ComplexSummary; active: boolean; onHover: (on: boolean) => void }) {
  const m = c.stats.growth1mPct
  const change = m == null ? null : `${m > 0 ? '+' : ''}${m}%`
  return (
    // 하트는 줄 안에 나란히 — 마우스를 올리면 담은 수가 펼쳐져 넓어지는데, 위에 겹쳐 두면 시세 글자를 가렸다. 나란히 두면 글자 칸이 그만큼 줄어든다
    <li
      className={`flex items-center gap-1.5 rounded-lg pr-2 transition-colors ${active ? 'bg-red-500/15 ring-1 ring-red-500/60 ring-inset' : 'hover:bg-neutral-500/10'}`}
      style={{ height: ROW_H }}
      onMouseEnter={() => onHover(true)}
      onMouseLeave={() => onHover(false)}
    >
      {/* 누르면 바로 그 단지 상세 화면으로 */}
      <Link to={`/apt/${c.id}`} className="flex h-full min-w-0 flex-1 cursor-pointer flex-col justify-center py-1.5 pl-2.5 text-left">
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
      </Link>
      <FavoriteButton type="COMPLEX" id={c.id} snapshot={() => complexSnapshot(c)} small />
    </li>
  )
}

/** 쪽 넘기기 — ‹ 1 2 3 4 5 › (가운데 쪽을 중심으로 다섯 개) */
function Pager({ page, count, onPage }: { page: number; count: number; onPage: (p: number) => void }) {
  const from = Math.max(0, Math.min(page - 2, count - 5))
  const pages = Array.from({ length: Math.min(5, count) }, (_, i) => from + i)
  const btn = 'flex h-7 min-w-7 cursor-pointer items-center justify-center rounded-md px-1.5 text-xs transition-colors disabled:cursor-default disabled:opacity-30'
  return (
    <nav aria-label="목록 쪽" className="flex items-center justify-center gap-1 border-t border-neutral-500/15 px-2 py-2">
      <button type="button" className={`${btn} hover:bg-neutral-500/15`} disabled={page === 0} onClick={() => onPage(page - 1)} aria-label="앞 쪽">
        ‹
      </button>
      {pages.map((p) => (
        <button
          key={p}
          type="button"
          onClick={() => onPage(p)}
          aria-current={p === page ? 'page' : undefined}
          className={`${btn} ${p === page ? 'bg-orange-500 font-semibold text-white' : 'hover:bg-neutral-500/15'}`}
        >
          {p + 1}
        </button>
      ))}
      <button type="button" className={`${btn} hover:bg-neutral-500/15`} disabled={page >= count - 1} onClick={() => onPage(page + 1)} aria-label="다음 쪽">
        ›
      </button>
    </nav>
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
