import { Map as MapLibreMap, Marker, NavigationControl } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  type OnbidBounds,
  type OnbidMapMarker,
  type OnbidMapResult,
  type OnbidSearch,
  fetchOnbidMap,
  fetchOnbidPoints,
  fetchOnbidSidoCounts,
} from '../api/client'
import { formatWon } from '../utils/format'
import { ApiProblem } from './ApiProblem'
import { CautionBadges } from './CautionBadges'
import { MapScaleBar } from './MapScaleBar'
import { isEmdMap, isNearMap } from './mapScale'
import { RAIL_ATTRIBUTION, type IsoRail, type RailHover, setupIsoRail } from './isoRail'
import { ISO_ATTRIBUTION, ISO_SEA, type IsoPick, type IsoRegions, SLAB_PX, isoCamera, isoStyle, setupIsoRegions, slabPx } from './isoMap'

/**
 * 마지막으로 본 지도 위치 — 손으로 움직였으면 목록 ↔ 지도를 오갈 때 그 자리에서 다시 연다.
 * 페이지 메모리에만 두어 새로고침하면 비워지고, 그때(또는 안 움직였으면)는 대한민국 전체가 보이게 연다
 */
let lastView: { lng: number; lat: number; zoom: number } | null = null
/**
 * 처음 열 때 화면에 맞출 대한민국 끝점들 (본토 해안 끝, 서해 끝 섬, 제주, 울릉도) [경도, 위도].
 * 지도가 돌아가 있어(아이소메트릭) 네모 범위로 맞추면 모서리가 튀어나와 땅이 작아지므로, 실제 땅 끝으로 맞춘다
 */
const KOREA_EXTREMES: [number, number][] = [
  [124.65, 37.95], // 백령도
  [125.1, 34.07], // 가거도
  [130.9, 37.5], // 울릉도
  [126.1, 37.75], // 강화
  [127.3, 38.3], // 철원
  [128.4, 38.6], // 고성(강원 북단)
  [129.45, 37.2], // 삼척
  [129.6, 36.0], // 포항 호미곶
  [129.2, 35.1], // 부산
  [127.8, 34.5], // 여수·남해
  [126.3, 34.3], // 진도
  [126.1, 36.7], // 태안
  [126.15, 33.3], // 제주 서쪽
  [126.55, 33.15], // 제주 남쪽(서귀포)
  [126.95, 33.45], // 제주 동쪽(성산)
]
/** 땅 끝과 지도 테두리 사이 여백 — 지도 짧은 변의 이만큼 (위쪽 북단까지 여유 있게 보이게) */
const KOREA_FIT_PAD_RATIO = 0.08
/** 검색 조건(검색어 등)이 바뀌면 이만큼 기다렸다 부른다 — 칠 때마다 부르지 않게. 지도를 옮겼을 때는 기다리지 않는다 */
const SEARCH_DEBOUNCE_MS = 250
/** 한국에서 너무 멀리 벗어나지 않게 */
const MAX_BOUNDS: [[number, number], [number, number]] = [
  [118, 29],
  [138, 43],
]

interface Props {
  /** 목록과 같은 검색 조건 (page·size 는 쓰지 않는다) */
  search: OnbidSearch
  /** 검색줄에서 지역을 골라 둔 채 지도에서 시도·시군구를 누르면 — 지역 조건을 풀어 지도에 보이는 범위로 검색하게 */
  onClearAreas?: () => void
  /** 관심 물건(하트)에 담은 물건 번호 — 옆 목록의 하트를 채운다 */
  likedIds?: readonly string[]
  /** 하트를 누르면 (로그인하지 않았으면 부모가 로그인 창을 연다) */
  onLike?: (id: string) => void
  /**
   * 아직 데이터가 없는 화면(법원 경매) — 이 안내만 띄우고 물건·히트맵·시도 건수를 부르지 않는다. 지도·검색줄 조작은 그대로.
   * TODO(경매 데이터): 경매 지도 API 를 이으면 이걸 빼고 그 검색을 부르게
   */
  noData?: string
}

/**
 * 공매 지도 — 지금 보이는 범위 안에서 검색 조건에 맞는 물건을 마커로 보여 준다 (노션 12/12–12/13).
 * 지도를 움직이면 그 범위로 다시 찾고(범위 검색), 옆(모바일은 아래) 목록을 누르면 그 물건이 든 시군구로 간다.
 * 기본은 시 판의 히트맵(짙은 주황)과 목록뿐 — 지도에 가격 박스를 늘어놓지 않는다. 목록에 마우스를 올리면 그 자리에 최저가 핀.
 * 시군구를 누르면 그 시군구 물건을 모두 점으로 찍는다. 점이나 목록에 마우스를 올리면 그 점에 최저가 박스가 뜨고,
 * 점을 누르면 요약 카드(한 건물 여러 호실처럼 한 자리에 여럿이면 목록을 그 물건들로 좁힌다).
 * 지번을 못 찾아 읍면동 중심에 둔 물건은 흐린 점(대략적 위치).
 *
 * 넓게 본 지도(축척 50km 이상)에서는 시도 단위로 고른다 — 마우스를 올리면 마커를 숨기고 시도가 통째로 떠오르며
 * 그 시도의 물건 수를 보이고, 누르면 시도 전체가 화면에 들어오게 옮긴다. 검색 조건은 바꾸지 않아 지도에 보이는 물건이 다 나온다.
 */
export function OnbidMap({ search, onClearAreas, likedIds, onLike, noData }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const itemsRef = useRef(new Map<number, OnbidMapMarker>())
  /**
   * 지도에 찍는 점 — 한 자리(같은 좌표)에 하나. 한 건물의 여러 호실은 한 점에 묶인다.
   * dim: 시군구를 눌렀을 때 그 시군구 밖(주변) 물건 — 흐리게
   */
  const dotsRef = useRef(new Map<string, { marker: Marker; members: OnbidMapMarker[]; dim: boolean }>())
  /** 물건 → 그 물건이 든 점의 키 (목록에 마우스를 올리면 그 점에 핀을 세운다) */
  const dotOfRef = useRef(new Map<number, string>())
  const syncRef = useRef<() => void>(() => {})
  /** 점들의 강조(선택·목록 마우스)만 다시 그린다 */
  const paintDotsRef = useRef<() => void>(() => {})
  const selectedRef = useRef<number | null>(null)
  /** 목록에 마우스를 올린 물건 — 시군구 점 모드에서는 그 점에 가격 박스를 띄운다 */
  const activeRef = useRef<number | null>(null)
  /** 지금 점을 찍는 시군구 (지도 효과 안에서 지금 값을 보려고 ref 로도 둔다) */
  const cityFocusRef = useRef<IsoPick | null>(null)
  const isoRef = useRef<IsoRegions | null>(null)
  /** 철도 노선도 — 축척 1km/2km 이하에서만 보인다 */
  const railRef = useRef<IsoRail | null>(null)
  /** 물건 → 든 구역 코드 (판이 떠오르면 그 안의 마커도 같이 올린다) */
  const regionOfRef = useRef(new Map<number, string | null>())
  /** 히트맵 좌표 — 지도가 늦게 뜨면 뜬 뒤에 칠한다 */
  const heatRef = useRef<[number, number][] | null>(null)
  /** 목록에 마우스를 올린 물건의 자리 표시 (점 + 선 + 최저가) — 기본 모드에서만 */
  const previewPinRef = useRef<Marker | null>(null)
  // 지도 클릭 처리(한 번만 만드는 효과 안)에서 지금 값을 보도록 — 그 효과보다 먼저 선언한다
  const areasRef = useRef(search.areas ?? '')
  const onClearAreasRef = useRef(onClearAreas)

  /** 스타일까지 읽힌 지도 (축척 막대 등 렌더에서 쓰려고 상태로 둔다) */
  const [mapInstance, setMapInstance] = useState<MapLibreMap | null>(null)
  const mapReady = mapInstance != null
  const [mapFailed, setMapFailed] = useState(false)
  const [bounds, setBounds] = useState<OnbidBounds | null>(null)
  const [result, setResult] = useState<OnbidMapResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [selectedId, setSelectedId] = useState<number | null>(null)
  /** 이곳(한 건물의 여러 호실 등) 묶음을 눌렀을 때 — 목록을 그 물건들로 좁힌다 */
  const [spotIds, setSpotIds] = useState<number[] | null>(null)
  /** 마우스를 올린 구역 (넓게 볼 때는 시도) */
  const [hoverRegion, setHoverRegion] = useState<IsoPick | null>(null)
  /** 마우스를 올린 철도 노선·역 */
  const [railHover, setRailHover] = useState<RailHover | null>(null)
  /** 철도 노선도 켜기 — 오른쪽 위 지하철 버튼. 기본은 꺼짐, 새로고침하면 다시 꺼진다 */
  const [railOn, setRailOn] = useState(false)
  /** 축척 2.5km/5km 이하 — 숲·강을 칠하므로 판 밖 바다 자리를 남색으로 */
  const [sea, setSea] = useState(false)
  const railOnRef = useRef(false)
  /** 시도별 물건 수 — 시도에 마우스를 올리면 보인다 */
  const [sidoCounts, setSidoCounts] = useState<Record<string, number> | null>(null)
  /**
   * 눌러서 옮겨 간 시군구 — 그 시군구 물건을 모두 점으로 찍고 목록도 그 물건으로 좁힌다 (시군구 범위로 따로 불러온다).
   * 휠·끌기로 지도를 손으로 움직이거나 "범위 전체 보기"를 누르면 풀려 다시 지도 범위 안의 물건으로 검색한다
   */
  const [cityFocus, setCityFocus] = useState<IsoPick | null>(null)
  /** 화면 안에 보이는 물건 (지도를 옮기거나 물건을 새로 받으면 다시 잰다) */
  const [visibleIds, setVisibleIds] = useState<ReadonlySet<number> | null>(null)

  // 지도는 한 번만 만든다
  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    // 같은 페이지에서 다시 열면 보던 자리, 새로고침했으면 대한민국 전체 (만든 뒤 fitKorea 로 꽉 차게 맞춘다)
    const start = lastView ?? { lng: 127.8, lat: 35.9, zoom: 6.5 }
    let map: MapLibreMap
    try {
      map = new MapLibreMap({
        container,
        // 아이소메트릭 — 건물·도로 없이 시 단위 판만 (components/isoMap.ts)
        style: isoStyle(),
        center: [start.lng, start.lat],
        zoom: start.zoom,
        ...isoCamera(),
        // 좁은 화면에서도 대한민국 전체가 들어오도록 조금 더 멀리까지
        minZoom: 5,
        maxBounds: MAX_BOUNDS,
        // 각도는 고정 — 돌리거나 눕히지 않는다
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
        attributionControl: { compact: true, customAttribution: [ISO_ATTRIBUTION, RAIL_ATTRIBUTION] },
      })
    } catch {
      // WebGL 을 못 쓰는 브라우저 등
      setMapFailed(true)
      return
    }
    map.touchZoomRotate.disableRotation()
    map.keyboard.disableRotation()
    // 새로고침했으면 대한민국 전체로. 만든 직후엔 지도 칸 크기가 아직 덜 잡혀 있을 수 있어 다 뜬 뒤(load) 한 번 더 맞춘다
    // — 그 사이 손으로 움직였으면 그대로 둔다
    const fitOnLoad = !lastView
    let touched = false
    if (fitOnLoad) fitKorea(map)
    map.addControl(new NavigationControl({ showCompass: false }), 'top-right')
    mapRef.current = map
    const dots = dotsRef.current

    /** 그 마커가 선 구역이 떠오른 만큼 마커도 올린다 */
    const regionOf = (id: number, lng: number, lat: number) => {
      const cache = regionOfRef.current
      if (!cache.has(id)) cache.set(id, isoRef.current?.regionAt(lng, lat) ?? null)
      return cache.get(id) ?? null
    }
    const offsetFor = (code: string | null): [number, number] => [0, -slabPx(isoRef.current?.liftOf(code) ?? 0)]

    const paintDots = () => {
      for (const { marker, members, dim } of dots.values()) {
        renderDot(marker.getElement(), members, selectedRef.current, activeRef.current, dim)
      }
    }
    paintDotsRef.current = paintDots

    /**
     * 받은 물건을 점으로 맞춘다 — 시군구를 눌렀거나, 축척 5km(0 · 2.5km · 5km) 이하로 확대했을 때 받은 물건을 모두.
     * 시군구를 눌렀을 때는 그 시군구 밖(주변) 물건도 흐린 점으로 남긴다 (목록은 그 시군구 물건만).
     * 같은 자리(약 1m 안, 한 건물의 여러 호실 등)는 한 점에 묶고 건수를 적는다. 그보다 넓게 보면 점 없이 히트맵과 목록만
     */
    const sync = () => {
      const focus = cityFocusRef.current
      const groups = new Map<string, OnbidMapMarker[]>()
      const dotOf = new Map<number, string>()
      if (focus || isNearMap(map)) {
        for (const item of itemsRef.current.values()) {
          const key = `${item.lat.toFixed(5)},${item.lng.toFixed(5)}`
          dotOf.set(item.onbidCltrno, key)
          const group = groups.get(key)
          if (group) group.push(item)
          else groups.set(key, [item])
        }
      }
      dotOfRef.current = dotOf
      for (const [key, members] of groups) {
        let entry = dots.get(key)
        if (!entry) {
          const el = createDot(() => {
            const current = dots.get(key)?.members ?? members
            // 시군구를 보던 중 다른 시군구의 (흐린) 점을 누르면 — 그 시군구를 누른 것처럼 옮기고 목록도 그 시군구로
            const focus = cityFocusRef.current
            const here = regionOf(current[0].onbidCltrno, current[0].lng, current[0].lat)
            if (focus && here && here !== focus.code) {
              const pick = isoRef.current?.cityPick(here)
              if (pick) focusRegion(pick)
            }
            if (current.length === 1) {
              setSpotIds(null)
              setSelectedId(current[0].onbidCltrno)
            } else {
              // 한 자리에 여럿 — 목록을 그 물건들로 좁힌다
              setSpotIds(current.map((i) => i.onbidCltrno))
              setSelectedId(null)
            }
          })
          const first = members[0]
          const offset = offsetFor(regionOf(first.onbidCltrno, first.lng, first.lat))
          entry = { marker: new Marker({ element: el, offset }).setLngLat([first.lng, first.lat]).addTo(map), members, dim: false }
          dots.set(key, entry)
        }
        entry.members = members
        // 시군구를 눌렀으면 그 시군구 밖 점은 흐리게 — 주변 물건도 자리는 보이되 고른 시군구가 먼저 눈에 띄게
        const first = members[0]
        entry.dim = focus != null && regionOf(first.onbidCltrno, first.lng, first.lat) !== focus.code
        renderDot(entry.marker.getElement(), members, selectedRef.current, activeRef.current, entry.dim)
      }
      for (const [key, entry] of dots) {
        if (!groups.has(key)) {
          entry.marker.remove()
          dots.delete(key)
        }
      }

      // 화면에 실제로 보이는 물건 — 기울어진 지도의 범위(경계 상자)는 화면보다 넓어(아래 양 모서리) 목록은 이것만 쓴다
      const { clientWidth: w, clientHeight: h } = map.getContainer()
      const visible = new Set<number>()
      for (const item of itemsRef.current.values()) {
        const p = map.project([item.lng, item.lat])
        const y = p.y - SLAB_PX // 판 윗면에 그려진다
        if (p.x >= 0 && p.x <= w && y >= 0 && y <= h) visible.add(item.onbidCltrno)
      }
      setVisibleIds(visible)
    }
    syncRef.current = sync

    const boundsNow = (): OnbidBounds => {
      const b = map.getBounds()
      return {
        swLat: clamp(b.getSouth(), -90, 90),
        swLng: clamp(b.getWest(), -180, 180),
        neLat: clamp(b.getNorth(), -90, 90),
        neLng: clamp(b.getEast(), -180, 180),
      }
    }
    /** 마지막으로 검색에 넘긴 범위 — 같은 범위면 다시 넘기지 않는다(검색도 다시 안 하므로 "불러오는 중"도 띄우지 않는다) */
    let lastBoundsKey = ''
    const readBounds = () => {
      const next = boundsNow()
      const key = JSON.stringify(next)
      if (key !== lastBoundsKey) {
        lastBoundsKey = key
        setBounds(next)
      }
      // 손으로 움직인 뒤에만 기억한다 — 안 움직였으면 다음에 열 때도 대한민국 전체로
      // (개발 모드는 효과를 두 번 돌려 지도를 두 번 만드는데, 첫 지도의 자리를 기억하면 둘째 지도가 맞추기를 건너뛴다)
      if (touched) {
        const c = map.getCenter()
        lastView = { lng: c.lng, lat: c.lat, zoom: map.getZoom() }
      }
    }

    let styleLoaded = false
    // 스타일(지도 바탕)부터 못 받으면 지도를 못 그린다. 타일 몇 장 실패는 지나간다
    map.on('error', (e) => {
      if (import.meta.env.DEV) console.warn('[map]', e.error)
      if (!styleLoaded) setMapFailed(true)
    })
    map.once('style.load', () => {
      styleLoaded = true
      setMapInstance(map)
    })
    map.once('load', () => {
      // 경계를 받기 전에 만든 마커는 구역을 모른다 — 받으면 다시 맞춘다
      const iso = setupIsoRegions(map, isDark(), setHoverRegion, () => {
        regionOfRef.current.clear()
        sync()
        // 노선도는 판을 다 올린 뒤에 그려야 판 위에 보인다 — 그 전에 켰으면 지금 그린다
        railRef.current?.setVisible(railOnRef.current)
        isoRef.current?.setFlat(railOnRef.current)
      })
      railRef.current = setupIsoRail(map, isDark(), setRailHover)
      isoRef.current = iso
      if (heatRef.current) iso.setHeat(heatRef.current)
      // 축척 1km/2km 이하로 가까이 보면 읍면동 경계를 긋고 시군구 경계를 진하게
      iso.setNear(isEmdMap(map))
      // 축척 2.5km/5km 이하면 주황 히트맵 대신 숲·풀밭·강·호수
      iso.setNature(isNearMap(map))
      setSea(isNearMap(map))
      // 아이소메트릭 설정이 시야각(FOV)을 바꿔 화면에 찍히는 자리가 달라진다 — 그 뒤에 대한민국 전체로 다시 맞춘다
      if (fitOnLoad && !touched) {
        map.resize()
        fitKorea(map)
      }
      // 판이 오르내리면 그 구역 안의 점도 같이
      iso.onLift((moving) => {
        for (const { marker, members } of dots.values()) {
          const first = members[0]
          const code = regionOf(first.onbidCltrno, first.lng, first.lat)
          if (code && moving.has(code)) marker.setOffset(offsetFor(code))
        }
      })
    })
    map.on('moveend', () => {
      isoRef.current?.setNear(isEmdMap(map))
      isoRef.current?.setNature(isNearMap(map))
      // 숲·강을 칠할 때는 판 밖(바다)도 남색으로
      setSea(isNearMap(map))
      sync()
      // 확대·이동이 멈추면 기다리지 않고 바로 그 범위로 찾는다 (moveend 는 움직임이 끝날 때 한 번 — 연달아 오면 앞 요청은 취소된다).
      // 시군구 점 모드는 시군구 범위로 불러와 두었으므로 지도를 옮겨도 다시 부르지 않는다. 범위가 그대로여도(제자리 맞추기 등) 안 부른다
      readBounds()
    })
    // 지도를 손으로 움직이면(끌기·휠·두 손가락·두 번 눌러 확대) — 요약 카드는 스르륵 닫고,
    // 시군구를 눌러 점을 찍고 있었으면 풀어서 다시 지도 범위 안의 물건으로 검색한다.
    // 코드가 옮기는 것(시군구에 맞추기, 목록에서 골라 그 시군구로 가기)은 originalEvent 가 없어 건드리지 않는다
    const onUserMove = () => {
      touched = true
      setSelectedId(null)
      if (cityFocusRef.current) {
        cityFocusRef.current = null
        setCityFocus(null)
        setSpotIds(null)
      }
    }
    map.on('dragstart', onUserMove)
    map.on('wheel', onUserMove)
    map.on('zoomstart', (e) => {
      if (e.originalEvent) onUserMove()
    })
    /**
     * 구역을 고른다 — 그 구역이 화면 가운데에 꽉 차게 옮기고, 시군구면 그 물건을 점으로 찍고 목록도 그 물건으로("○○의 물건 n건"),
     * 시도면 범위 전체로. 지도 빈 곳을 누를 때와, 시군구를 보던 중 다른 시군구의 점을 누를 때 쓴다
     */
    const focusRegion = (pick: IsoPick) => {
      touched = true
      const [w, s, east, n] = pick.bbox
      map.fitBounds(
        [
          [w, s],
          [east, n],
        ],
        { padding: 40, duration: 900, ...isoCamera() },
      )
      setHoverRegion(null)
      // 옮기기(fitBounds) 끝의 moveend 가 ref 를 보므로 먼저 바꿔 둔다
      const next = pick.kind === 'city' ? pick : null
      cityFocusRef.current = next
      setCityFocus(next)
      // 검색줄에서 지역을 골라 두었으면 풀어서 지도에 보이는 범위로 검색한다
      if (areasRef.current) onClearAreasRef.current?.()
    }

    map.on('click', (e) => {
      // 빈 곳을 누르면 선택을 푼다 (마커를 누른 건 마커가 처리)
      if (!(e.originalEvent.target as HTMLElement | null)?.closest('.maplibregl-marker')) {
        setSelectedId(null)
        setSpotIds(null)
        // 구역을 누르면 그 구역이 화면 가운데에 꽉 차게 옮긴다 — 넓게 볼 때는 시도, 그보다 가까이서는 시군구.
        // 배율은 누른 구역에 맞춰 다시 잡는다 (더 확대해 보고 있었어도). 검색 조건은 그대로라 지도에 보이는 물건이 다 나온다.
        // 지금 점을 찍고 있는 시군구 안을 누른 건(빈 곳을 눌러 선택을 풀 때 등) 움직이지 않는다 — 확대해 둔 그대로
        const pick = isoRef.current?.pickAt(e.point.x, e.point.y)
        if (pick && !(pick.kind === 'city' && pick.code === cityFocusRef.current?.code)) focusRegion(pick)
      }
    })
    // 범위는 바탕 타일을 기다리지 않고 바로 읽어 첫 검색을 시작한다
    readBounds()

    // 다크 모드는 <html class="dark"> — 바뀌면 판 색을 바꾼다
    const themeWatch = new MutationObserver(() => {
      isoRef.current?.setDark(isDark())
      railRef.current?.setDark(isDark())
    })
    themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })

    return () => {
      themeWatch.disconnect()
      isoRef.current?.destroy()
      isoRef.current = null
      railRef.current?.destroy()
      railRef.current = null
      map.remove()
      mapRef.current = null
      syncRef.current = () => {}
      paintDotsRef.current = () => {}
      dots.clear()
      setMapInstance(null)
    }
  }, [])

  // 검색 조건이 바뀌거나 지도를 옮기면 다시 찾는다. 지도를 옮겼을 때는 기다리지 않고 바로,
  // 검색 조건이 바뀌었을 때만(검색어를 칠 때마다 부르지 않게) 잠깐 기다린다.
  // 시군구 점 모드는 지도 범위 대신 그 시군구의 경계 상자로 — 확대·이동해도 그 시군구 물건이 다 남는다
  const queryKey = useMemo(() => JSON.stringify({ ...search, page: undefined, size: undefined }), [search])
  const fetchKey = JSON.stringify(
    cityFocus
      ? { swLng: cityFocus.bbox[0], swLat: cityFocus.bbox[1], neLng: cityFocus.bbox[2], neLat: cityFocus.bbox[3] }
      : bounds,
  )
  /** 마지막으로 검색한 조건 — 이번 검색이 조건 변경 때문인지(그러면 잠깐 기다린다) 가른다 */
  const lastQueryRef = useRef(queryKey)
  useEffect(() => {
    const fetchBounds = JSON.parse(fetchKey) as OnbidBounds | null
    if (!fetchBounds || noData) return
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    const queryChanged = lastQueryRef.current !== queryKey
    lastQueryRef.current = queryKey
    const run = () =>
      fetchOnbidMap(JSON.parse(queryKey) as OnbidSearch, fetchBounds, controller.signal)
        .then(setResult)
        .catch((err) => !controller.signal.aborted && setError(err))
        .finally(() => !controller.signal.aborted && setLoading(false))
    const timer = queryChanged ? setTimeout(run, SEARCH_DEBOUNCE_MS) : undefined
    if (!queryChanged) run()
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [fetchKey, queryKey, noData])

  // 시군구를 고르거나 풀면 점을 다시 찍는다 (목록 마우스 강조는 새 모드에서 처음부터)
  useEffect(() => {
    cityFocusRef.current = cityFocus
    activeRef.current = null
    syncRef.current()
  }, [cityFocus])

  // 검색줄에서 지역을 고르면 그 지역으로 옮긴다 — 여러 곳이면 다 보이게. 지역을 비우면(전국) 지도는 그대로 둔다.
  // 처음 열 때는 옮기지 않는다 (마지막으로 본 자리에서 연다)
  const areas = search.areas ?? ''
  const prevAreasRef = useRef(areas)
  useEffect(() => {
    areasRef.current = areas
    onClearAreasRef.current = onClearAreas
  }, [areas, onClearAreas])
  useEffect(() => {
    if (areas === prevAreasRef.current) return
    prevAreasRef.current = areas
    const map = mapRef.current
    const box = areas ? isoRef.current?.boxOfAreas(areas.split(',')) : null
    if (!map || !box) return
    cityFocusRef.current = null
    setCityFocus(null)
    map.fitBounds(
      [
        [box[0], box[1]],
        [box[2], box[3]],
      ],
      { padding: 40, duration: 900, ...isoCamera() },
    )
  }, [areas])

  // 시도별 물건 수 — 조건이 바뀔 때만 (지도를 옮겨도 그대로다)
  useEffect(() => {
    if (noData) return
    const controller = new AbortController()
    setSidoCounts(null)
    fetchOnbidSidoCounts(JSON.parse(queryKey) as OnbidSearch, controller.signal)
      .then(setSidoCounts)
      .catch(() => {
        // 못 받으면 건수 없이 시도 이름만
      })
    return () => controller.abort()
  }, [queryKey, noData])

  // 히트맵 — 조건에 맞는 물건 좌표 전부 (지도를 옮겨도 그대로, 조건이 바뀔 때만)
  useEffect(() => {
    if (noData) return
    const controller = new AbortController()
    fetchOnbidPoints(JSON.parse(queryKey) as OnbidSearch, controller.signal)
      .then(({ points }) => {
        heatRef.current = points
        isoRef.current?.setHeat(points)
      })
      .catch(() => {
        // 못 받으면 히트맵 없이 — 판은 빈 땅 색
      })
    return () => controller.abort()
  }, [queryKey, noData])

  // 시군구를 눌렀을 때 지도 화면 범위의 물건도 따로 받는다 — 시군구 밖 주변 물건을 흐린 점으로 남기려고.
  // 시군구 범위와 한 번에 받으면 500건 상한에서 시군구 물건이 잘릴 수 있어 나눠 받는다
  const [around, setAround] = useState<OnbidMapMarker[]>([])
  const aroundKey = cityFocus && bounds ? JSON.stringify(bounds) : ''
  useEffect(() => {
    if (!aroundKey || noData) return
    const controller = new AbortController()
    fetchOnbidMap(JSON.parse(queryKey) as OnbidSearch, JSON.parse(aroundKey) as OnbidBounds, controller.signal)
      .then((r) => setAround(r.items))
      .catch(() => {
        // 주변 물건을 못 받으면 시군구 물건만
      })
    return () => controller.abort()
  }, [aroundKey, queryKey, noData])

  // 받은 물건을 지도 데이터로 (시군구를 눌렀으면 주변 물건을 겹치지 않게 덧붙인다)
  const items = useMemo(() => {
    const base = result?.items ?? []
    if (!cityFocus || around.length === 0) return base
    const ids = new Set(base.map((i) => i.onbidCltrno))
    return [...base, ...around.filter((i) => !ids.has(i.onbidCltrno))]
  }, [result, around, cityFocus])
  useEffect(() => {
    itemsRef.current = new Map(items.map((i) => [i.onbidCltrno, i]))
    syncRef.current()
  }, [items])

  // 선택한 점 강조 + 목록에서 그 줄이 보이게
  useEffect(() => {
    selectedRef.current = selectedId
    paintDotsRef.current()
    const list = listRef.current
    const row = selectedId == null ? null : list?.querySelector<HTMLElement>(`[data-id="${selectedId}"]`)
    if (list && row && (row.offsetTop < list.scrollTop || row.offsetTop + row.offsetHeight > list.scrollTop + list.clientHeight)) {
      list.scrollTo({ top: row.offsetTop - list.clientHeight / 3, behavior: 'smooth' })
    }
  }, [selectedId, items])

  /** 물건이 든 시군구 코드 (한 번 찾으면 기억) */
  const regionOfItem = (i: OnbidMapMarker) => {
    const cache = regionOfRef.current
    if (!cache.has(i.onbidCltrno)) cache.set(i.onbidCltrno, isoRef.current?.regionAt(i.lng, i.lat) ?? null)
    return cache.get(i.onbidCltrno) ?? null
  }

  const selected = selectedId == null ? null : (items.find((i) => i.onbidCltrno === selectedId) ?? null)
  // 요약 카드는 닫힐 때 스르륵 사라지도록 마지막 물건을 잠시 더 들고 있다 (사라지는 효과가 끝나면 비운다)
  const [cardItem, setCardItem] = useState<OnbidMapMarker | null>(null)
  if (selected && selected !== cardItem) setCardItem(selected)
  const clearCard = useCallback(() => setCardItem(null), [])
  // 이곳 묶음을 골랐으면 목록을 그 물건들로 (다시 불러와 하나도 안 남으면 전체)
  const spotItems = spotIds == null ? [] : items.filter((i) => spotIds.includes(i.onbidCltrno))
  // 목록은 화면에 보이는 물건만 — 마우스를 올리면 지도에 자리를 찍어 줄 수 있게 (아직 못 쟀으면 받은 것 전부)
  const onScreen = visibleIds ? items.filter((i) => visibleIds.has(i.onbidCltrno)) : items
  // 시군구를 눌렀으면 목록을 그 시군구 물건 전부로 — 지도에 찍은 점과 같다 (확대해 화면 밖으로 나간 점도 목록엔 남는다)
  const cityItems = cityFocus ? items.filter((i) => regionOfItem(i) === cityFocus.code) : null
  const listItems = spotItems.length > 0 ? spotItems : (cityItems ?? onScreen)

  /**
   * 목록에 마우스를 올린 물건 — 시군구 점 모드면 그 점에 최저가 박스를 띄우고,
   * 기본 모드(점 없음)면 지도의 그 자리에 작은 점을 찍고 얇은 선 위에 최저입찰가를 띄운다.
   * 핀 하나를 만들어 두고 옮겨 쓴다. 판이 떠 있으면 그만큼 올린다
   */
  const preview = (item: OnbidMapMarker | null) => {
    const map = mapRef.current
    if (!map) return
    let pin = previewPinRef.current
    // 지도에 그 물건의 점이 찍혀 있으면(시군구를 눌렀거나 가까이 확대) 그 점에 핀을, 없으면 따로 핀을 꽂는다
    const hasDot = item != null && dotOfRef.current.has(item.onbidCltrno)
    activeRef.current = hasDot ? item.onbidCltrno : null
    paintDotsRef.current()
    if (!item || hasDot) {
      pin?.remove()
      return
    }
    if (!pin) {
      pin = new Marker({ element: createPreviewPin(), anchor: 'center' })
      previewPinRef.current = pin
    }
    const el = pin.getElement()
    for (const label of el.querySelectorAll<HTMLElement>('[data-price]')) label.textContent = shortWon(item.lowstBidPrc)
    el.setAttribute('aria-label', `${item.cltrNm ?? '물건'} 최저입찰가 ${formatWon(item.lowstBidPrc)}`)
    const lift = slabPx(isoRef.current?.liftOf(regionOfItem(item)) ?? 0)
    // 지도 위쪽 끝이라 라벨(선 28px + 라벨 20px)이 잘리면 아래로 뒤집고, 양옆 끝이면 라벨만 안쪽으로 민다
    const at = map.project([item.lng, item.lat])
    el.toggleAttribute('data-flip', at.y - lift < 56)
    pin.setLngLat([item.lng, item.lat]).setOffset([0, -lift]).addTo(map)
    // 라벨 폭은 지도에 붙인 뒤에야 잰다
    const width = map.getContainer().clientWidth
    for (const label of el.querySelectorAll<HTMLElement>('[data-price]')) {
      const half = label.offsetWidth / 2 + 6
      const dx = at.x < half ? half - at.x : at.x > width - half ? width - half - at.x : 0
      label.style.transform = dx ? `translateX(${Math.round(dx)}px)` : ''
    }
  }

  /**
   * 목록에서 고르면 — 상세는 새 탭으로 열리고(목록 줄이 링크), 이 지도는 그 물건이 든 시군구가 꽉 차게만 옮겨 강조한다.
   * 더 크게 확대하지 않는다 (돌아왔을 때 주변을 그대로 볼 수 있게). 이미 그 시군구 점을 보고 있으면 확대해 둔 그대로 둔다
   */
  const focus = (item: OnbidMapMarker) => {
    setSelectedId(item.onbidCltrno)
    const map = mapRef.current
    if (!map) return
    const code = regionOfItem(item)
    if (cityFocus && code === cityFocus.code) return
    const box = isoRef.current?.fitBoxOf(code ?? '')
    if (box) {
      map.fitBounds(
        [
          [box[0], box[1]],
          [box[2], box[3]],
        ],
        { padding: 40, duration: 700, ...isoCamera() },
      )
    } else {
      map.easeTo({ center: [item.lng, item.lat], duration: 500 })
    }
  }

  const empty = !loading && error == null && result != null && items.length === 0

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-500 dark:text-neutral-400" aria-live="polite">
        {/* 시군구 점 모드는 시군구 경계 상자로 불러와 이 수가 시군구 건수와 다르다 — 옆 목록 머리가 대신 센다 */}
        {result && !cityFocus && (
          <span>
            지도 범위 안 <span className="font-semibold text-neutral-900 dark:text-neutral-100">{result.total.toLocaleString()}</span>건
          </span>
        )}
        {result?.truncated && (
          <span className="rounded-md bg-orange-50 px-2 py-0.5 font-medium text-orange-700 dark:bg-orange-500/10 dark:text-orange-400">
            많아서 {result.limit.toLocaleString()}건만 보여요{cityFocus ? '' : ' · 확대하면 더 보여요'}
          </span>
        )}
        {loading && <span>불러오는 중…</span>}
        <span className="ml-auto">
          좌표를 찾은 물건만 나와요 · 시군구를 누르면 물건을 점으로 · 흐린 점은 대략적 위치
        </span>
      </div>

      {error != null && (
        <div className="mb-2">
          <ApiProblem error={error} />
        </div>
      )}

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="relative h-[58vh] min-h-[320px] overflow-hidden rounded-xl border border-neutral-200 bg-[radial-gradient(ellipse_at_50%_40%,#e7e5e4_0%,#c9c6c3_70%,#b5b1ad_100%)] lg:h-[640px] dark:border-neutral-800 dark:bg-[radial-gradient(ellipse_at_50%_40%,#2a2826_0%,#1c1b1a_70%,#141312_100%)]">
          {/* 바다 — 숲·강을 칠할 만큼 확대하면 판 밖 빈 곳을 바다색으로: 라이트는 밝은 하늘빛, 다크는 남색.
              지도의 바다 가리개(isoMap iso-sea-mask)와 같은 단색이어야 이음매가 안 보여 그라데이션·서서히 바꾸기 없이 */}
          <div
            aria-hidden
            style={{ '--sea-light': ISO_SEA.light, '--sea-dark': ISO_SEA.dark } as React.CSSProperties}
            className={`pointer-events-none absolute inset-0 bg-(--sea-light) dark:bg-(--sea-dark) ${sea ? '' : 'hidden'}`}
          />
          {/* maplibre 가 컨테이너에 position: relative 를 걸므로 한 겹 감싼다. 확대 버튼·출처는 마커보다 위로 */}
          {/* 넓게 볼 때 시도에 마우스를 올리면 점·핀을 숨긴다 */}
          <div
            className={`absolute inset-0 [&_.maplibregl-ctrl-bottom-right]:z-40! [&_.maplibregl-ctrl-top-right]:z-40! ${
              hoverRegion?.kind === 'sido' ? '[&_.maplibregl-marker]:invisible' : ''
            }`}
          >
            <div ref={containerRef} className="h-full w-full" />
          </div>

          {mapFailed && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-neutral-50 p-6 text-center dark:bg-neutral-900">
              <p className="text-sm font-semibold text-neutral-700 dark:text-neutral-200">지도를 불러오지 못했어요</p>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                인터넷 연결이나 브라우저의 WebGL 설정을 확인해 주세요. 카드·목록 보기는 그대로 쓸 수 있어요.
              </p>
            </div>
          )}

          {!mapFailed && !mapReady && (
            <p className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-neutral-400">지도를 여는 중…</p>
          )}

          {/* 불러오는 중 — 지도를 옅은 회색으로 덮고 가운데에 주황 링. 지도 조작은 막지 않는다 */}
          {mapReady && !mapFailed && <MapLoading show={loading} />}

          {(empty || noData) && !mapFailed && (
            <p className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 rounded-full bg-white/95 px-3 py-1.5 text-xs font-medium whitespace-nowrap text-neutral-600 shadow dark:bg-neutral-800/95 dark:text-neutral-300">
              {noData ?? '이 범위에 물건이 없어요'}
            </p>
          )}

          {hoverRegion?.kind === 'sido' && (
            <p className="pointer-events-none absolute top-3 left-3 z-40 rounded-lg bg-white/95 px-2.5 py-1.5 text-xs shadow dark:bg-neutral-900/95">
              <span className="font-semibold text-neutral-900 dark:text-neutral-50">{hoverRegion.name}</span>
              <span className="ml-1.5 font-semibold text-orange-600 dark:text-orange-400">
                {sidoCounts ? `${(sidoCounts[hoverRegion.name] ?? 0).toLocaleString()}건` : '…'}
              </span>
              <span className="ml-1.5 text-neutral-400">· 눌러서 확대</span>
            </p>
          )}
          {hoverRegion?.kind === 'city' && (
            <p className="pointer-events-none absolute top-3 left-3 z-40 rounded-lg bg-white/95 px-2.5 py-1.5 text-xs shadow dark:bg-neutral-900/95">
              <span className="text-neutral-500 dark:text-neutral-400">{hoverRegion.sido} </span>
              <span className="font-semibold text-neutral-900 dark:text-neutral-50">{hoverRegion.name}</span>
              <span className="ml-1.5 font-semibold text-orange-600 dark:text-orange-400">
                {(isoRef.current?.countOf(hoverRegion.code) ?? 0).toLocaleString()}건
              </span>
            </p>
          )}

          {/* 철도 — 마우스를 올린 노선(역이면 역 이름과 지나는 노선들). 커서 옆에, 오른쪽 끝 가까이면 왼쪽에 */}
          {railHover && (
            <div
              className="pointer-events-none absolute z-40 max-w-60 rounded-lg bg-white/95 px-2.5 py-1.5 text-xs shadow dark:bg-neutral-900/95"
              style={
                railHover.flip
                  ? { right: `calc(100% - ${railHover.x - 14}px)`, top: railHover.y + 14 }
                  : { left: railHover.x + 14, top: railHover.y + 14 }
              }
            >
              {railHover.station && (
                <p className="mb-1 font-semibold text-neutral-900 dark:text-neutral-50">
                  {railHover.station.endsWith('역') ? railHover.station : `${railHover.station}역`}
                </p>
              )}
              <ul className="flex flex-wrap gap-1">
                {railHover.lines.map((l) => (
                  <li key={l.name} className="flex items-center gap-1 whitespace-nowrap text-neutral-700 dark:text-neutral-200">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: l.color }} />
                    {l.name}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* 철도 노선도 켜고 끄기 — 확대·축소 버튼 왼쪽. 기본은 꺼짐 */}
          {mapReady && !mapFailed && (
            <button
              type="button"
              onClick={() => {
                const next = !railOn
                railOnRef.current = next
                setRailOn(next)
                // 판을 다 올렸으면 바로, 아직이면 판을 올릴 때(onReady) 켠다
                if (mapInstance.getLayer('iso-top')) railRef.current?.setVisible(next)
                isoRef.current?.setFlat(next)
              }}
              aria-pressed={railOn}
              aria-label={railOn ? '철도 노선도 끄기' : '철도 노선도 켜기'}
              title={railOn ? '철도 노선도 끄기' : '철도 노선도 켜기'}
              className={`absolute top-[10px] right-[45px] z-40 flex h-[29px] w-[29px] cursor-pointer items-center justify-center rounded-[4px] shadow-[0_0_0_2px_rgba(0,0,0,0.1)] transition-colors ${
                railOn ? 'bg-orange-500 text-white hover:bg-orange-600' : 'bg-white text-neutral-700 hover:bg-neutral-100'
              }`}
            >
              <SubwayIcon />
            </button>
          )}

          {/* 거리 축척 — 물건 카드가 열리면 그 자리를 내준다 */}
          {mapReady && !mapFailed && !cardItem && <MapScaleBar map={mapInstance} className="absolute bottom-3 left-3 z-40" />}

          {cardItem && (
            <SelectedCard item={cardItem} open={selected != null} onClose={() => setSelectedId(null)} onClosed={clearCard} />
          )}
        </div>

        <aside
          aria-label="지도 범위 안 물건"
          className="flex max-h-[45vh] min-h-0 flex-col overflow-hidden rounded-xl border border-neutral-200 lg:h-[640px] lg:max-h-none dark:border-neutral-800"
        >
          {spotItems.length > 0 ? (
            <p className="flex items-center justify-between gap-2 border-b border-neutral-200 px-3 py-2 text-xs font-semibold text-neutral-600 dark:border-neutral-800 dark:text-neutral-300">
              이곳 물건 {spotItems.length.toLocaleString()}건
              <button
                type="button"
                onClick={() => setSpotIds(null)}
                className="cursor-pointer font-medium text-orange-600 hover:underline dark:text-orange-400"
              >
                범위 전체 보기
              </button>
            </p>
          ) : cityFocus ? (
            <p className="flex items-center justify-between gap-2 border-b border-neutral-200 px-3 py-2 text-xs font-semibold text-neutral-600 dark:border-neutral-800 dark:text-neutral-300">
              <span className="min-w-0 truncate">
                <span className="font-bold text-orange-600 dark:text-orange-400">{cityFocus.name}</span>의 물건{' '}
                {(cityItems?.length ?? 0).toLocaleString()}건
              </span>
              <button
                type="button"
                onClick={() => {
                  cityFocusRef.current = null
                  setCityFocus(null)
                  setSpotIds(null)
                }}
                className="shrink-0 cursor-pointer font-medium text-orange-600 hover:underline dark:text-orange-400"
              >
                범위 전체 보기
              </button>
            </p>
          ) : (
            <p className="border-b border-neutral-200 px-3 py-2 text-xs font-semibold text-neutral-600 dark:border-neutral-800 dark:text-neutral-300">
              {/* 화면에 보이는 것만 센다 (많아서 일부만 받았으면 위 안내줄이 알린다) */}
              이 범위 물건 {onScreen.length.toLocaleString()}건
            </p>
          )}
          {listItems.length === 0 ? (
            <p className="px-3 py-10 text-center text-sm text-neutral-400">
              {noData ??
                (loading || !result ? '불러오는 중…' : cityFocus ? `${cityFocus.name}에 물건이 없어요` : '이 범위에 물건이 없어요')}
            </p>
          ) : (
            <ul ref={listRef} className="relative min-h-0 flex-1 divide-y divide-neutral-100 overflow-y-auto dark:divide-neutral-800">
              {listItems.map((i) => (
                <ListRow
                  key={i.onbidCltrno}
                  item={i}
                  active={i.onbidCltrno === selectedId}
                  onClick={() => {
                    preview(null)
                    focus(i)
                  }}
                  onPreview={preview}
                  liked={likedIds?.includes(String(i.onbidCltrno)) ?? false}
                  onLike={onLike}
                />
              ))}
            </ul>
          )}
        </aside>
      </div>
    </div>
  )
}

function ListRow({
  item: i,
  active,
  onClick,
  onPreview,
  liked,
  onLike,
}: {
  item: OnbidMapMarker
  active: boolean
  onClick: () => void
  /** 마우스를 올리거나(키보드로 고르면) 지도에 그 자리를 핀으로 — 떠나면 null */
  onPreview: (item: OnbidMapMarker | null) => void
  liked: boolean
  onLike?: (id: string) => void
}) {
  // 상세로 가는 링크 — 새 탭에서 열고, 이 탭의 지도는 그 시군구로 옮긴다(onClick).
  // 하트는 링크 안에 둘 수 없어(버튼 안 버튼) 줄 오른쪽에 겹쳐 띄운다. 핀은 줄(li)에 마우스를 올린 동안 — 하트 위에서도 남는다
  return (
    <li data-id={i.onbidCltrno} className="relative" onMouseEnter={() => onPreview(i)} onMouseLeave={() => onPreview(null)}>
      <Link
        to={`/auction/${i.onbidCltrno}`}
        target="_blank"
        rel="noopener"
        onClick={onClick}
        onFocus={() => onPreview(i)}
        onBlur={() => onPreview(null)}
        aria-current={active ? 'true' : undefined}
        title="새 탭에서 상세 보기"
        className={[
          'block w-full cursor-pointer py-2.5 pl-3 text-left transition-colors',
          onLike ? 'pr-11' : 'pr-3',
          active ? 'bg-orange-50 dark:bg-orange-500/10' : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/60',
        ].join(' ')}
      >
        <span className="flex items-center gap-1.5">
          {i.caution && <CautionBadges cautions={i.cautions} size={16} />}
          <span className={`min-w-0 flex-1 truncate text-sm font-medium ${active ? 'text-orange-700 dark:text-orange-400' : ''}`}>
            {i.cltrNm ?? '물건'}
          </span>
        </span>
        <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-neutral-500 dark:text-neutral-400">
          <span className="font-semibold text-neutral-900 dark:text-neutral-100">{formatWon(i.lowstBidPrc)}</span>
          {i.lowstRatio != null && <span className={ratioTone(i.lowstRatio)}>{i.lowstRatio}%</span>}
          <span>{i.usbdNft ? `유찰 ${i.usbdNft}회` : '신건'}</span>
          {i.usgSclsNm && <span>{i.usgSclsNm}</span>}
          {i.geoStatus === 'APPROX' && <ApproxTag />}
        </span>
      </Link>
      {onLike && (
        <button
          type="button"
          onClick={() => onLike(String(i.onbidCltrno))}
          aria-label={liked ? '관심 물건에서 빼기' : '관심 물건에 담기'}
          aria-pressed={liked}
          title={liked ? '관심 물건에서 빼기' : '관심 물건에 담기'}
          className={[
            'absolute top-1/2 right-2 flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg transition-colors',
            liked
              ? 'text-orange-600 hover:bg-orange-50 dark:text-orange-400 dark:hover:bg-orange-500/10'
              : 'text-neutral-400 hover:bg-neutral-100 hover:text-orange-500 dark:text-neutral-500 dark:hover:bg-neutral-800 dark:hover:text-orange-400',
          ].join(' ')}
        >
          <svg width="17" height="17" viewBox="0 0 24 24" fill={liked ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden>
            <path d="M12 20s-7-4.4-9.2-9A5 5 0 0 1 12 6a5 5 0 0 1 9.2 5c-2.2 4.6-9.2 9-9.2 9z" />
          </svg>
        </button>
      )}
    </li>
  )
}

/**
 * 점을 누르면 뜨는 요약 카드 — 나타날 때·닫힐 때 살짝 아래로 미끄러지며 흐려진다.
 * open 이 false 가 되면 사라지는 효과를 보여 준 뒤 onClosed 로 부모가 치운다
 */
function SelectedCard({
  item: i,
  open,
  onClose,
  onClosed,
}: {
  item: OnbidMapMarker
  open: boolean
  onClose: () => void
  onClosed: () => void
}) {
  // 사라지는 효과(300ms)가 끝나면 치운다 — 탭이 뒤에 있거나 애니메이션을 끈 환경에서는 transitionend 가 안 올 수 있어 시간으로
  useEffect(() => {
    if (open) return
    const timer = setTimeout(onClosed, 320)
    return () => clearTimeout(timer)
  }, [open, onClosed])
  return (
    <div
      role="dialog"
      aria-label="선택한 물건"
      aria-hidden={!open}
      className={[
        // 배경은 반투명 — 뒤의 지도가 비쳐 보이게
        'absolute right-2 bottom-2 left-2 z-50 rounded-xl border border-neutral-200/70 bg-white/50 shadow-lg transition-[opacity,translate] duration-300 ease-out sm:right-auto sm:bottom-3 sm:left-3 sm:w-auto sm:max-w-80 dark:border-neutral-700/70 dark:bg-neutral-900/50',
        'starting:translate-y-2 starting:opacity-0', // 처음 나타날 때도 스르륵
        open ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-2 opacity-0',
      ].join(' ')}
    >
      {/* 카드 전체가 상세로 가는 링크 — 마우스를 올리면 짙어지고 주황 테두리, 누르면 살짝 눌린다. 주소는 툴팁으로 */}
      <Link
        to={`/auction/${i.onbidCltrno}`}
        target="_blank"
        rel="noopener"
        title={`${i.cltrNm ?? '물건'}\n눌러서 상세 보기 (새 탭)`}
        aria-label={`${i.cltrNm ?? '물건'} 상세 보기`}
        className="group flex items-stretch justify-between gap-3 rounded-xl px-3 py-2 ring-orange-500/70 transition-[background-color,box-shadow,scale] duration-150 hover:bg-white/45 hover:ring-2 active:scale-[0.98] dark:hover:bg-neutral-900/45"
      >
        {/* 왼쪽 — 최저입찰가·감정가 */}
        <div className="min-w-0">
          <p className="text-[11px] leading-4 text-neutral-500 dark:text-neutral-400">최저입찰가</p>
          <p className="text-lg leading-6 font-bold">{formatWon(i.lowstBidPrc)}</p>
          {i.apslEvlAmt != null && (
            <p className="text-[11px] leading-4 text-neutral-500 dark:text-neutral-400">감정가 {formatWon(i.apslEvlAmt)}</p>
          )}
        </div>
        {/* 오른쪽 — 위: 용도·마감(닫기 자리를 비운다), 가운데: 감정가 대비, 아래: 상세 보기.
            유찰·경고/주의·주소는 상세 화면과 옆 목록이 보여 준다 (주소는 툴팁) */}
        <div className="flex shrink-0 flex-col items-end justify-between gap-1">
          <p className="flex items-center gap-1 pr-5 text-[11px] leading-4 whitespace-nowrap text-neutral-500 dark:text-neutral-400">
            {i.usgSclsNm ?? i.usgMclsNm}
            {i.bidEndDt && <span>· {formatEnd(i.bidEndDt)} 마감</span>}
            {i.geoStatus === 'APPROX' && <ApproxTag />}
          </p>
          {i.lowstRatio != null && (
            <span
              title="감정가 대비 최저입찰가"
              className={[
                'rounded-md px-1.5 py-0.5 text-xs leading-4 font-bold',
                i.lowstRatio <= 70
                  ? 'bg-orange-600 text-white dark:bg-orange-500'
                  : 'bg-neutral-100 text-neutral-700 dark:bg-neutral-700 dark:text-neutral-200',
              ].join(' ')}
            >
              {i.lowstRatio}%
            </span>
          )}
          <span className="text-[11px] leading-4 font-semibold text-neutral-500 transition-colors group-hover:text-orange-600 dark:text-neutral-400 dark:group-hover:text-orange-400">
            상세 보기 ›
          </span>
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

/**
 * 지도 로딩 — 회색 막을 살짝 씌우고 가운데에 주황 링이 돈다.
 * 늘 그려 두고 투명도만 바꿔 부드럽게 나타나고 사라진다. 빨리 끝나는 요청에 깜박이지 않게 나타날 때만 조금 늦게 시작한다.
 */
function MapLoading({ show }: { show: boolean }) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-hidden={!show}
      className={[
        'pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-neutral-500/15 backdrop-blur-[1px] transition-opacity dark:bg-neutral-950/35',
        show ? 'opacity-100 delay-150 duration-200' : 'opacity-0 duration-300',
      ].join(' ')}
    >
      <span className="flex items-center gap-2.5 rounded-full bg-white/90 py-2 pr-4 pl-2.5 shadow-sm ring-1 ring-neutral-200/80 dark:bg-neutral-900/85 dark:ring-neutral-700/80">
        <span aria-hidden className="relative size-5">
          <span className="absolute inset-0 rounded-full border-2 border-orange-500/20" />
          <span className="absolute inset-0 animate-spin rounded-full border-2 border-transparent border-t-orange-500 border-r-orange-500/60" />
        </span>
        <span className="text-xs font-medium text-neutral-600 dark:text-neutral-300">불러오는 중</span>
      </span>
    </div>
  )
}

function ApproxTag() {
  return (
    <span
      title="대략적 위치 — 지번을 못 찾아 읍면동 중심에 표시했어요"
      className="rounded border border-dashed border-neutral-400 px-1 text-[11px] text-neutral-500 dark:border-neutral-500 dark:text-neutral-400"
    >
      대략적 위치
    </span>
  )
}

// ───────────────────────── 마커 (지도 라이브러리가 다루는 DOM) ─────────────────────────
// 바깥 요소는 maplibre 가 클래스·위치를 붙이므로 건드리지 않고, 안쪽 버튼만 꾸민다

const WARNING_SVG =
  '<svg width="13" height="13" viewBox="0 0 24 24"><path d="M12 2.5 23 21.5H1Z" fill="#dc2626" stroke="white" stroke-width="1.5" stroke-linejoin="round"/><path d="M12 9v5.5" stroke="white" stroke-width="3" stroke-linecap="round"/><circle cx="12" cy="18" r="1.6" fill="white"/></svg>'
const CAUTION_SVG =
  '<svg width="12" height="12" viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="#f97316" stroke="white" stroke-width="1.5"/><path d="M12 6.5v6.5" stroke="white" stroke-width="2.6" stroke-linecap="round"/><circle cx="12" cy="17" r="1.5" fill="white"/></svg>'

/**
 * 마우스를 올렸을 때 점 위로 세우는 핀 — 크림슨 최저가 라벨과 그 아래 얇은 세로선 (지도 점·목록 모두 같은 모양).
 * 물건 많은 시군구는 판이 주황이라 핀까지 주황이면 묻힌다 — 주황 위에서도 또렷한 깊은 장미빛 크림슨(#9F1239)으로, 라이트·다크 같은 색.
 * 다크 모드는 어두운 판에서도 라벨이 보이게 옅은 테두리를 두른다.
 * 색은 고정값(hex)으로 쓴다 — dark-palette.css 가 다크 모드에서 팔레트 눈금(amber 등)을 뒤집어 색이 바뀐다
 */
const PIN_LABEL =
  'flex items-center gap-1 rounded-md bg-[#9F1239] px-1.5 py-0.5 text-[11px] leading-4 font-bold whitespace-nowrap text-[#fffbeb] shadow-md dark:ring-1 dark:ring-[#fffbeb]/50'
const PIN_LINE = 'h-7 w-px bg-[#9F1239]'
/** 핀이 선 점 */
const PIN_DOT = 'bg-[#9F1239] text-[#fffbeb]'
/** 핀(선 28px + 라벨 20px)이 지도 위쪽 끝에 잘리면 아래로 뒤집는 기준 (화면 px) */
const PIN_FLIP_PX = 56

/** 점이 지도 위쪽 끝 가까이면 핀을 아래로 뒤집는다 — 지도에 붙어 있을 때만 잰다 */
function placePin(wrap: HTMLElement) {
  const box = wrap.firstElementChild?.lastElementChild as HTMLElement | null | undefined
  const mapEl = wrap.closest('.maplibregl-map')
  if (!box || !mapEl) return
  const flip = wrap.getBoundingClientRect().top - mapEl.getBoundingClientRect().top < PIN_FLIP_PX
  box.classList.toggle('bottom-1/2', !flip)
  box.classList.toggle('flex-col', !flip)
  box.classList.toggle('top-1/2', flip)
  box.classList.toggle('flex-col-reverse', flip)
}

/**
 * 시군구 물건 점 — 작은 동그라미. 마우스를 올리면(또는 목록에서 그 물건에 마우스를 올리거나 골랐으면)
 * 점이 크림슨이 되고 위로 얇은 세로선과 최저가 라벨(PIN_*)이 선다.
 * 바깥 요소는 maplibre 가 클래스·위치를 붙이므로 z-index 만 바꾸고, 안쪽 버튼(점 + 핀)을 꾸민다
 */
function createDot(onClick: () => void): HTMLElement {
  const wrap = document.createElement('div')
  const button = document.createElement('button')
  button.type = 'button'
  const dot = document.createElement('span')
  dot.setAttribute('aria-hidden', 'true')
  const box = document.createElement('span')
  box.setAttribute('aria-hidden', 'true')
  button.append(dot, box)
  button.addEventListener('click', (e) => {
    e.stopPropagation()
    onClick()
  })
  // 마우스를 올린 점의 핀이 이웃 점에 가리지 않게 맨 위로, 위쪽 끝이면 아래로 뒤집어
  button.addEventListener('mouseenter', () => {
    wrap.style.zIndex = '40'
    placePin(wrap)
  })
  button.addEventListener('mouseleave', () => (wrap.style.zIndex = wrap.dataset.z ?? '2'))
  wrap.append(button)
  return wrap
}

function renderDot(
  wrap: HTMLElement,
  members: OnbidMapMarker[],
  selectedId: number | null,
  activeId: number | null,
  /** 고른 시군구 밖(주변) 점 — 흐리게, 고른 시군구 점보다 아래에 */
  dim: boolean,
) {
  const button = wrap.firstElementChild as HTMLButtonElement | null
  if (!button) return
  const [dot, box] = button.children as unknown as [HTMLElement, HTMLElement]
  const count = members.length
  const selected = selectedId != null && members.some((i) => i.onbidCltrno === selectedId)
  const active = activeId == null ? null : (members.find((i) => i.onbidCltrno === activeId) ?? null)
  const approx = members.every((i) => i.geoStatus === 'APPROX')
  const warning = members.some((i) => i.cautions.some((c) => c.level === 'WARNING'))
  const caution = members.some((i) => i.caution)
  const lowest = Math.min(...members.map((i) => i.lowstBidPrc ?? Infinity))
  const single = count === 1 ? members[0] : null

  const z = selected ? '30' : dim ? '0' : count > 1 ? '3' : approx ? '1' : '2'
  wrap.dataset.z = z
  wrap.style.zIndex = active ? '35' : z

  button.className = 'group relative flex cursor-pointer items-center justify-center p-1.5' // 누르기 쉽게 점보다 넓게
  dot.className = [
    'flex items-center justify-center rounded-full transition-transform group-hover:scale-125', // 테두리 없이 점만
    count > 1 ? 'h-4 min-w-4 px-1 text-[9px] leading-none font-bold' : 'size-3', // 세 자리 건수도 들어가게 옆으로 늘어난다
    selected || active
      ? `scale-125 ${PIN_DOT}`
      : // 평소 점 — 라이트는 회색 판 위에서 무겁지 않게 밝은 은회색, 다크는 흰 점
        'bg-[#8f8a86] text-white group-hover:bg-[#9F1239] group-hover:text-[#fffbeb] dark:bg-white dark:text-neutral-900 dark:group-hover:bg-[#9F1239] dark:group-hover:text-[#fffbeb]',
    // 주변 점은 흐리게(마우스를 올리거나 고르면 또렷이), 대략적 위치는 조금 흐리게
    dim && !(selected || active) ? 'opacity-40 group-hover:opacity-100' : approx ? 'opacity-60' : '',
  ].join(' ')
  dot.textContent = count > 1 ? String(count) : ''

  // 핀(세로선 + 최저가 라벨) — 점 가운데에서 위로 선다. 평소엔 숨기고, 마우스·목록 강조·선택일 때만.
  // 위쪽 끝이면 placePin 이 아래로 뒤집는다 (bottom-1/2·flex-col ↔ top-1/2·flex-col-reverse)
  box.className = [
    'pointer-events-none absolute bottom-1/2 left-1/2 flex -translate-x-1/2 flex-col items-center',
    active || selected ? 'visible' : 'invisible group-hover:visible',
  ].join(' ')
  const shown = active ?? single
  const price = shown ? shortWon(shown.lowstBidPrc) : `${count}건 · ${shortWon(Number.isFinite(lowest) ? lowest : null)}~`
  // 경고가 있으면 빨간 삼각형, 주의만 있으면 주황 동그라미
  const flagOf = (i: OnbidMapMarker | null) =>
    i ? (i.cautions.some((c) => c.level === 'WARNING') ? WARNING_SVG : i.caution ? CAUTION_SVG : '') : warning ? WARNING_SVG : caution ? CAUTION_SVG : ''
  box.innerHTML = `<span class="${PIN_LABEL}">${flagOf(shown)}<span></span></span><span class="${PIN_LINE}"></span>`
  const priceEl = box.firstElementChild?.lastElementChild
  if (priceEl) priceEl.textContent = price
  if (active || selected) placePin(wrap)

  const where = approx ? '\n대략적 위치 — 지번을 못 찾아 읍면동 중심에 표시했어요' : ''
  if (single) {
    const ratio = single.lowstRatio != null ? ` (감정가 대비 ${single.lowstRatio}%)` : ''
    button.title = `${single.cltrNm ?? '물건'}\n최저가 ${formatWon(single.lowstBidPrc)}${ratio}${warning ? '\n경고 물건' : caution ? '\n주의 물건' : ''}${where}`
    button.setAttribute('aria-label', `${single.cltrNm ?? '물건'} 최저가 ${formatWon(single.lowstBidPrc)}${approx ? ', 대략적 위치' : ''}`)
  } else {
    const label = `이곳 물건 ${count}건 — 눌러서 목록 보기`
    button.title = `${label}${where}`
    button.setAttribute('aria-label', `${label}${approx ? ' (대략적 위치)' : ''}`)
  }
  button.setAttribute('aria-pressed', String(selected))
}

/**
 * 목록 미리보기 핀 (기본 모드 — 지도에 점이 없을 때) — 점 모드의 핀과 같은 모양: 크림슨 점, 얇은 세로선, 최저가 라벨.
 * 누를 수 없고(목록 줄을 누르면 된다) 마커들보다 위. 점이 가운데에 오도록 위·아래에 같은 크기의 칸(라벨+선)을 두고
 * 한쪽만 보인다 — 보통은 위, 지도 위쪽 끝이라 라벨이 잘리면 아래(data-flip). 그래서 마커는 가운데 기준(anchor center)이다
 */
function createPreviewPin(): HTMLElement {
  const wrap = document.createElement('div')
  wrap.setAttribute('role', 'img')
  wrap.style.zIndex = '45'
  wrap.className = 'group pointer-events-none'
  wrap.dataset.preview = ''
  wrap.innerHTML = `
    <div class="flex flex-col items-center">
      <span class="flex flex-col items-center group-data-flip:invisible">
        <span data-price class="${PIN_LABEL}"></span><span class="${PIN_LINE}"></span>
      </span>
      <span class="size-3 rounded-full ${PIN_DOT}"></span>
      <span class="invisible flex flex-col items-center group-data-flip:visible">
        <span class="${PIN_LINE}"></span><span data-price class="${PIN_LABEL}"></span>
      </span>
    </div>`
  return wrap
}

// ───────────────────────── 도우미 ─────────────────────────

/**
 * 대한민국 땅 끝점들이 지도에 여백을 두고 다 들어오게 — 화면에 찍힌 끝점들의 폭·높이를 재서 배율과 가운데를 맞춘다.
 * 기울어진 지도라 한 번에 딱 맞지 않아 세 번 잰다(두 번째부터 거의 그대로). 판이 떠 있는 높이만큼 위쪽 여백을 더 둔다
 */
function fitKorea(map: MapLibreMap) {
  const { clientWidth: w, clientHeight: h } = map.getContainer()
  if (w === 0 || h === 0) return
  const pad = Math.max(16, Math.round(Math.min(w, h) * KOREA_FIT_PAD_RATIO))
  for (let pass = 0; pass < 3; pass++) {
    const pts = KOREA_EXTREMES.map((p) => map.project(p))
    const minX = Math.min(...pts.map((p) => p.x))
    const maxX = Math.max(...pts.map((p) => p.x))
    const minY = Math.min(...pts.map((p) => p.y)) - SLAB_PX
    const maxY = Math.max(...pts.map((p) => p.y))
    const scale = Math.min((w - 2 * pad) / (maxX - minX), (h - 2 * pad) / (maxY - minY))
    const mid = map.unproject([(minX + maxX) / 2, (minY + maxY) / 2])
    map.jumpTo({ center: mid, zoom: map.getZoom() + Math.log2(scale) })
  }
}

/** 지하철 — 앞에서 본 전동차 */
function SubwayIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="5" y="3" width="14" height="14" rx="3" />
      <path d="M5 10h14" />
      <path d="M9 14h.01M15 14h.01" />
      <path d="m8 21 1.5-4M16 21l-1.5-4" />
    </svg>
  )
}

function isDark(): boolean {
  return document.documentElement.classList.contains('dark')
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v))
}

/** 마커 라벨용 짧은 금액 — 3.8억 · 4,500만 */
function shortWon(won: number | null): string {
  if (won == null) return '-'
  if (won >= 100_000_000) {
    const eok = won / 100_000_000
    return `${eok >= 10 ? Math.round(eok) : Math.round(eok * 10) / 10}억`
  }
  return `${Math.max(1, Math.round(won / 10_000)).toLocaleString()}만`
}

function ratioTone(ratio: number) {
  return ratio <= 70 ? 'font-semibold text-orange-600 dark:text-orange-400' : 'text-neutral-500 dark:text-neutral-400'
}

/** yyyyMMddHHmm → 12.05 */
function formatEnd(v: string): string {
  return v.length >= 8 ? `${v.slice(4, 6)}.${v.slice(6, 8)}` : v
}
