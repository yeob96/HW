import { Map as MapLibreMap, Marker, MercatorCoordinate, NavigationControl } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { useEffect, useMemo, useRef, useState } from 'react'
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
import { LABEL_HIDE_SCALE_METERS, metersPerPx, scaleMeters } from './mapScale'
import { ISO_ATTRIBUTION, type IsoPick, type IsoRegions, SLAB_PX, isoCamera, isoStyle, setupIsoRegions, slabPx } from './isoMap'

/** 마지막으로 본 지도 위치 — 다시 지도 보기로 오면 그 자리에서 연다 */
const VIEW_KEY = 'hw-auction-map-view'
const DEFAULT_VIEW = { lng: 126.978, lat: 37.5665, zoom: 10 } // 서울시청
/** 이 줌 아래에서는 가까운 마커를 묶는다. 이 줌부터는 하나하나 가격으로 보인다 */
const CLUSTER_MAX_ZOOM = 14
/** 묶음 격자 한 칸 (화면 px) */
const CLUSTER_CELL_PX = 64
/** 그보다 확대해서도 라벨이 겹칠 만큼 붙어 있는 물건(한 건물의 여러 호실 등)을 한데 모으는 칸 (화면 px) */
const SPOT_CELL_PX = 28
/** 지도를 움직이다 멈추고 이만큼 지나야 다시 불러온다 */
const REFETCH_DELAY_MS = 300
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
}

/**
 * 공매 지도 — 지금 보이는 범위 안에서 검색 조건에 맞는 물건을 마커로 보여 준다 (노션 12/12–12/13).
 * 지도를 움직이면 그 범위로 다시 찾고(범위 검색), 마커를 누르면 요약 카드, 옆(모바일은 아래) 목록을 누르면 그 마커로 간다.
 * 물건이 많은 곳은 시 판의 히트맵(짙은 주황)으로, 홀로 떨어진 물건은 최저가 라벨로 보인다.
 * 지번을 못 찾아 읍면동 중심에 둔 물건은 점선(대략적 위치).
 *
 * 넓게 본 지도(축척 50km 이상)에서는 시도 단위로 고른다 — 마우스를 올리면 마커를 숨기고 시도가 통째로 떠오르며
 * 그 시도의 물건 수를 보이고, 누르면 시도 전체가 화면에 들어오게 옮긴다. 검색 조건은 바꾸지 않아 지도에 보이는 물건이 다 나온다.
 */
export function OnbidMap({ search, onClearAreas }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const itemsRef = useRef(new Map<number, OnbidMapMarker>())
  const pointsRef = useRef(new Map<number, { marker: Marker; item: OnbidMapMarker }>())
  const clustersRef = useRef(new Map<string, { marker: Marker; members: OnbidMapMarker[] }>())
  const syncRef = useRef<() => void>(() => {})
  const selectedRef = useRef<number | null>(null)
  const isoRef = useRef<IsoRegions | null>(null)
  /** 물건 → 든 구역 코드 (판이 떠오르면 그 안의 마커도 같이 올린다) */
  const regionOfRef = useRef(new Map<number, string | null>())
  /** 히트맵 좌표 — 지도가 늦게 뜨면 뜬 뒤에 칠한다 */
  const heatRef = useRef<[number, number][] | null>(null)
  /** 목록에 마우스를 올린 물건의 자리 표시 (점 + 선 + 최저가) */
  const previewPinRef = useRef<Marker | null>(null)
  /** 지금 움직임이 코드가 옮기는 것(시군구에 맞추기)인지 — 손으로 바꾼 배율과 가른다 */
  const autoMoveRef = useRef(false)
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
  /** 시도별 물건 수 — 시도에 마우스를 올리면 보인다 */
  const [sidoCounts, setSidoCounts] = useState<Record<string, number> | null>(null)
  /** 눌러서 옮겨 간 시군구 — 목록을 그 시군구 물건으로 좁힌다. 지도를 손으로 끌면 풀린다 */
  const [cityFocus, setCityFocus] = useState<IsoPick | null>(null)
  /** 화면 안에 보이는 물건 (지도를 옮기거나 물건을 새로 받으면 다시 잰다) */
  const [visibleIds, setVisibleIds] = useState<ReadonlySet<number> | null>(null)
  /** 목록에 마우스를 올려 핀을 보이는 중 — 그동안 지도의 다른 가격 라벨은 숨긴다 */
  const [previewing, setPreviewing] = useState(false)

  // 지도는 한 번만 만든다
  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const view = loadView()
    let map: MapLibreMap
    try {
      map = new MapLibreMap({
        container,
        // 아이소메트릭 — 건물·도로 없이 시 단위 판만 (components/isoMap.ts)
        style: isoStyle(),
        center: [view.lng, view.lat],
        zoom: view.zoom,
        ...isoCamera(),
        minZoom: 6,
        maxBounds: MAX_BOUNDS,
        // 각도는 고정 — 돌리거나 눕히지 않는다
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
        attributionControl: { compact: true, customAttribution: ISO_ATTRIBUTION },
      })
    } catch {
      // WebGL 을 못 쓰는 브라우저 등
      setMapFailed(true)
      return
    }
    map.touchZoomRotate.disableRotation()
    map.keyboard.disableRotation()
    map.addControl(new NavigationControl({ showCompass: false }), 'top-right')
    mapRef.current = map
    const points = pointsRef.current
    const clusters = clustersRef.current

    /** 그 마커가 선 구역이 떠오른 만큼 마커도 올린다 */
    const regionOf = (id: number, lng: number, lat: number) => {
      const cache = regionOfRef.current
      if (!cache.has(id)) cache.set(id, isoRef.current?.regionAt(lng, lat) ?? null)
      return cache.get(id) ?? null
    }
    const offsetFor = (code: string | null): [number, number] => [0, -slabPx(isoRef.current?.liftOf(code) ?? 0)]

    /**
     * 받은 물건을 DOM 마커로 맞춘다 — 묶을 줌이면 화면에서 가까운 것끼리 격자로 묶고, 아니면 하나하나 가격 라벨.
     * 묶인 곳(가까운 물건 여럿)은 숫자 동그라미 대신 시 판의 히트맵(많을수록 짙은 주황)이 보여 주므로 마커를 두지 않고,
     * 홀로 떨어진 물건만 가격 라벨로 보인다. 격자는 그 줌의 세계 좌표 기준이라 지도를 옮겨도 흔들리지 않는다.
     * 확대해도 라벨이 겹치는 물건(한 건물의 여러 호실, 읍면동 중심에 둔 대략적 위치)은 "이곳" 묶음(s…)으로 모은다.
     */
    const sync = () => {
      const zoom = Math.floor(map.getZoom())
      const groups = new Map<string, OnbidMapMarker[]>()
      // 축척 20km(0 · 10km · 20km) 이상으로 넓게 보면 가격 라벨을 지도에 두지 않는다 — 히트맵과 옆 목록만
      const perPx = metersPerPx(map)
      const hideLabels = perPx != null && scaleMeters(perPx) >= LABEL_HIDE_SCALE_METERS
      for (const item of hideLabels ? [] : itemsRef.current.values()) {
        const world = MercatorCoordinate.fromLngLat([item.lng, item.lat])
        const scale = 512 * 2 ** zoom
        const cell = zoom < CLUSTER_MAX_ZOOM ? CLUSTER_CELL_PX : SPOT_CELL_PX
        const key = `${zoom < CLUSTER_MAX_ZOOM ? 'c' : 's'}${zoom}:${Math.floor((world.x * scale) / cell)}:${Math.floor((world.y * scale) / cell)}`
        const group = groups.get(key)
        if (group) group.push(item)
        else groups.set(key, [item])
      }

      const seenPoints = new Set<number>()
      const seenClusters = new Set<string>()
      for (const [key, members] of groups) {
        if (members.length === 1) {
          const item = members[0]
          const id = item.onbidCltrno
          seenPoints.add(id)
          const entry = points.get(id)
          if (!entry) {
            const el = createPoint(() => setSelectedId(id))
            renderPoint(el, item, selectedRef.current === id)
            const offset = offsetFor(regionOf(id, item.lng, item.lat))
            points.set(id, { marker: new Marker({ element: el, offset }).setLngLat([item.lng, item.lat]).addTo(map), item })
          } else if (entry.item !== item) {
            entry.item = item
            entry.marker.setLngLat([item.lng, item.lat])
            renderPoint(entry.marker.getElement(), item, selectedRef.current === id)
          }
          continue
        }
        if (key.startsWith('c')) continue // 묶음 — 히트맵이 대신한다
        seenClusters.add(key)
        const lng = members.reduce((s, i) => s + i.lng, 0) / members.length
        const lat = members.reduce((s, i) => s + i.lat, 0) / members.length
        let entry = clusters.get(key)
        if (!entry) {
          // 라벨이 겹칠 만큼 붙어 있는 이곳 묶음 — 누르면 목록을 그 물건들로 좁힌다
          const el = createCluster(() => {
            const current = clusters.get(key)?.members ?? members
            setSpotIds(current.map((i) => i.onbidCltrno))
            setSelectedId(null)
          })
          const offset = offsetFor(isoRef.current?.regionAt(lng, lat) ?? null)
          entry = { marker: new Marker({ element: el, offset }).setLngLat([lng, lat]).addTo(map), members }
          clusters.set(key, entry)
        }
        entry.members = members
        entry.marker.setLngLat([lng, lat])
        renderCluster(entry.marker.getElement(), members, selectedRef.current)
      }
      for (const [id, entry] of points) {
        if (!seenPoints.has(id)) {
          entry.marker.remove()
          points.delete(id)
        }
      }
      for (const [key, entry] of clusters) {
        if (!seenClusters.has(key)) {
          entry.marker.remove()
          clusters.delete(key)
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

    let timer: ReturnType<typeof setTimeout> | undefined
    const readBounds = () => {
      const b = map.getBounds()
      setBounds({
        swLat: clamp(b.getSouth(), -90, 90),
        swLng: clamp(b.getWest(), -180, 180),
        neLat: clamp(b.getNorth(), -90, 90),
        neLng: clamp(b.getEast(), -180, 180),
      })
      const c = map.getCenter()
      try {
        localStorage.setItem(VIEW_KEY, JSON.stringify({ lng: c.lng, lat: c.lat, zoom: map.getZoom() }))
      } catch {
        // 저장이 막혀 있으면 다음에 기본 위치에서 연다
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
      })
      isoRef.current = iso
      if (heatRef.current) iso.setHeat(heatRef.current)
      // 판이 오르내리면 그 구역 안의 마커·묶음도 같이
      iso.onLift((moving) => {
        for (const { marker, item } of points.values()) {
          const code = regionOf(item.onbidCltrno, item.lng, item.lat)
          if (code && moving.has(code)) marker.setOffset(offsetFor(code))
        }
        for (const { marker } of clusters.values()) {
          const at = marker.getLngLat()
          const code = iso.regionAt(at.lng, at.lat)
          if (code && moving.has(code)) marker.setOffset(offsetFor(code))
        }
      })
    })
    map.on('moveend', () => {
      autoMoveRef.current = false
      sync()
      // 확대·이동이 멈추면 바로 로딩을 띄운다 — 실제 요청은 잠깐 기다렸다 보내므로 그 사이도 "불러오는 중"
      setLoading(true)
      clearTimeout(timer)
      timer = setTimeout(readBounds, REFETCH_DELAY_MS)
    })
    /** 마지막으로 눌러 가운데 둔 시군구 */
    let focusedCity: string | null = null
    // 손으로 끌어 옮기면 "가운데 둔 시군구" 를 잊고 목록도 범위 전체로 — 같은 시군구를 다시 눌러도 다시 가운데로 온다
    map.on('dragstart', () => {
      focusedCity = null
      setCityFocus(null)
    })
    // 휠·확대 버튼·두 손가락으로 배율을 바꾸면 시군구 목록을 풀고 범위 전체로.
    // 코드가 옮기는 것(시군구에 맞추기)은 autoMoveRef 로 가린다 — 휠 확대는 originalEvent 를 안 실어 그걸로는 못 가른다
    map.on('zoomstart', () => {
      if (autoMoveRef.current) return
      focusedCity = null
      setCityFocus(null)
    })
    map.on('click', (e) => {
      // 빈 곳을 누르면 선택을 푼다 (마커를 누른 건 마커가 처리)
      if (!(e.originalEvent.target as HTMLElement | null)?.closest('.maplibregl-marker')) {
        setSelectedId(null)
        setSpotIds(null)
        // 구역을 누르면 그 구역이 화면 가운데에 꽉 차게 옮긴다 — 넓게 볼 때는 시도, 그보다 가까이서는 시군구.
        // 배율은 누른 구역에 맞춰 다시 잡는다 (더 확대해 보고 있었어도). 검색 조건은 그대로라 지도에 보이는 물건이 다 나온다.
        // 방금 가운데 둔 시군구를 다시 누른 건(빈 곳을 눌러 선택을 풀 때 등) 움직이지 않는다
        const pick = isoRef.current?.pickAt(e.point.x, e.point.y)
        if (pick && !(pick.kind === 'city' && pick.code === focusedCity)) {
          const [w, s, east, n] = pick.bbox
          autoMoveRef.current = true
          map.fitBounds(
            [
              [w, s],
              [east, n],
            ],
            { padding: 40, duration: 900, ...isoCamera() },
          )
          setHoverRegion(null)
          focusedCity = pick.kind === 'city' ? pick.code : null
          // 시군구면 목록을 그 시군구 물건으로, 시도면 범위 전체로
          setCityFocus(pick.kind === 'city' ? pick : null)
          // 검색줄에서 지역을 골라 두었으면 풀어서 지도에 보이는 범위로 검색한다
          if (areasRef.current) onClearAreasRef.current?.()
        }
      }
    })
    // 범위는 바탕 타일을 기다리지 않고 바로 읽어 첫 검색을 시작한다
    readBounds()

    // 다크 모드는 <html class="dark"> — 바뀌면 판 색을 바꾼다
    const themeWatch = new MutationObserver(() => isoRef.current?.setDark(isDark()))
    themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })

    return () => {
      clearTimeout(timer)
      themeWatch.disconnect()
      isoRef.current?.destroy()
      isoRef.current = null
      map.remove()
      mapRef.current = null
      syncRef.current = () => {}
      points.clear()
      clusters.clear()
      setMapInstance(null)
    }
  }, [])

  // 검색 조건이 바뀌거나 지도를 옮기면 다시 찾는다. 검색어를 칠 때마다 부르지 않게 잠깐 기다린다
  const queryKey = useMemo(() => JSON.stringify({ ...search, page: undefined, size: undefined }), [search])
  useEffect(() => {
    if (!bounds) return
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    const timer = setTimeout(() => {
      fetchOnbidMap(JSON.parse(queryKey) as OnbidSearch, bounds, controller.signal)
        .then(setResult)
        .catch((err) => !controller.signal.aborted && setError(err))
        .finally(() => !controller.signal.aborted && setLoading(false))
    }, 250)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [bounds, queryKey])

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
    setCityFocus(null)
    autoMoveRef.current = true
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
    const controller = new AbortController()
    setSidoCounts(null)
    fetchOnbidSidoCounts(JSON.parse(queryKey) as OnbidSearch, controller.signal)
      .then(setSidoCounts)
      .catch(() => {
        // 못 받으면 건수 없이 시도 이름만
      })
    return () => controller.abort()
  }, [queryKey])

  // 히트맵 — 조건에 맞는 물건 좌표 전부 (지도를 옮겨도 그대로, 조건이 바뀔 때만)
  useEffect(() => {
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
  }, [queryKey])

  // 받은 물건을 지도 데이터로
  const items = useMemo(() => result?.items ?? [], [result])
  useEffect(() => {
    itemsRef.current = new Map(items.map((i) => [i.onbidCltrno, i]))
    syncRef.current()
  }, [items])

  // 선택한 마커 강조 + 목록에서 그 줄이 보이게
  useEffect(() => {
    selectedRef.current = selectedId
    for (const [id, { marker, item }] of pointsRef.current) renderPoint(marker.getElement(), item, id === selectedId)
    for (const { marker, members } of clustersRef.current.values()) {
      renderCluster(marker.getElement(), members, selectedId)
    }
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
  // 이곳 묶음을 골랐으면 목록을 그 물건들로 (다시 불러와 하나도 안 남으면 전체)
  const spotItems = spotIds == null ? [] : items.filter((i) => spotIds.includes(i.onbidCltrno))
  // 목록은 화면에 보이는 물건만 — 마우스를 올리면 지도에 자리를 찍어 줄 수 있게 (아직 못 쟀으면 받은 것 전부)
  const onScreen = visibleIds ? items.filter((i) => visibleIds.has(i.onbidCltrno)) : items
  // 시군구를 눌러 옮겼으면 목록을 그 시군구 물건으로 (기울어진 지도라 화면 위쪽엔 이웃 시군구도 보인다)
  const cityItems = cityFocus ? onScreen.filter((i) => regionOfItem(i) === cityFocus.code) : null
  const listItems = spotItems.length > 0 ? spotItems : (cityItems ?? onScreen)

  /**
   * 목록에 마우스를 올린 물건 — 지도의 그 자리에 작은 점을 찍고, 얇은 선 위에 최저입찰가를 띄운다.
   * 핀 하나를 만들어 두고 옮겨 쓴다. 판이 떠 있으면 그만큼 올린다
   */
  const preview = (item: OnbidMapMarker | null) => {
    setPreviewing(item != null)
    const map = mapRef.current
    if (!map) return
    let pin = previewPinRef.current
    if (!item) {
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
   * 더 크게 확대하지 않는다 (돌아왔을 때 주변을 그대로 볼 수 있게)
   */
  const focus = (item: OnbidMapMarker) => {
    setSelectedId(item.onbidCltrno)
    const map = mapRef.current
    if (!map) return
    const box = isoRef.current?.fitBoxOf(regionOfItem(item) ?? '')
    if (box) {
      autoMoveRef.current = true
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
        {result && (
          <span>
            지도 범위 안 <span className="font-semibold text-neutral-900 dark:text-neutral-100">{result.total.toLocaleString()}</span>건
          </span>
        )}
        {result?.truncated && (
          <span className="rounded-md bg-orange-50 px-2 py-0.5 font-medium text-orange-700 dark:bg-orange-500/10 dark:text-orange-400">
            많아서 {result.limit.toLocaleString()}건만 보여요 · 확대하면 더 보여요
          </span>
        )}
        {loading && <span>불러오는 중…</span>}
        <span className="ml-auto">
          좌표를 찾은 물건만 나와요 ·{' '}
          <span className="rounded border border-dashed border-neutral-400 px-1 dark:border-neutral-500">점선</span> 은 대략적 위치
        </span>
      </div>

      {error != null && (
        <div className="mb-2">
          <ApiProblem error={error} />
        </div>
      )}

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="relative h-[58vh] min-h-[320px] overflow-hidden rounded-xl border border-neutral-200 bg-[radial-gradient(ellipse_at_50%_40%,#e7e5e4_0%,#c9c6c3_70%,#b5b1ad_100%)] lg:h-[640px] dark:border-neutral-800 dark:bg-[radial-gradient(ellipse_at_50%_40%,#2a2826_0%,#1c1b1a_70%,#141312_100%)]">
          {/* maplibre 가 컨테이너에 position: relative 를 걸므로 한 겹 감싼다. 확대 버튼·출처는 마커보다 위로 */}
          {/* 넓게 볼 때 시도에 마우스를 올리면 가격·묶음 마커를 숨긴다 */}
          <div
            className={`absolute inset-0 [&_.maplibregl-ctrl-bottom-right]:z-40! [&_.maplibregl-ctrl-top-right]:z-40! ${
              hoverRegion?.kind === 'sido'
                ? '[&_.maplibregl-marker]:invisible'
                : previewing
                  ? '[&_.maplibregl-marker:not([data-preview])]:invisible' // 목록 핀만 남기고 다른 가격 라벨은 숨긴다
                  : ''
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

          {empty && !mapFailed && (
            <p className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 rounded-full bg-white/95 px-3 py-1.5 text-xs font-medium whitespace-nowrap text-neutral-600 shadow dark:bg-neutral-800/95 dark:text-neutral-300">
              이 범위에 물건이 없어요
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

          {/* 거리 축척 — 물건 카드가 열리면 그 자리를 내준다 */}
          {mapReady && !mapFailed && !selected && <MapScaleBar map={mapInstance} className="absolute bottom-3 left-3 z-40" />}

          {selected && <SelectedCard item={selected} onClose={() => setSelectedId(null)} />}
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
                onClick={() => setCityFocus(null)}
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
              {loading || !result ? '불러오는 중…' : cityFocus ? `${cityFocus.name}에 물건이 없어요` : '이 범위에 물건이 없어요'}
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
}: {
  item: OnbidMapMarker
  active: boolean
  onClick: () => void
  /** 마우스를 올리거나(키보드로 고르면) 지도에 그 자리를 핀으로 — 떠나면 null */
  onPreview: (item: OnbidMapMarker | null) => void
}) {
  // 상세로 가는 링크 — 새 탭에서 열고, 이 탭의 지도는 그 시군구로 옮긴다(onClick)
  return (
    <li data-id={i.onbidCltrno}>
      <Link
        to={`/auction/${i.onbidCltrno}`}
        target="_blank"
        rel="noopener"
        onClick={onClick}
        onMouseEnter={() => onPreview(i)}
        onMouseLeave={() => onPreview(null)}
        onFocus={() => onPreview(i)}
        onBlur={() => onPreview(null)}
        aria-current={active ? 'true' : undefined}
        title="새 탭에서 상세 보기"
        className={[
          'block w-full cursor-pointer px-3 py-2.5 text-left transition-colors',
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
    </li>
  )
}

/** 마커를 누르면 뜨는 요약 카드 */
function SelectedCard({ item: i, onClose }: { item: OnbidMapMarker; onClose: () => void }) {
  return (
    <div
      role="dialog"
      aria-label="선택한 물건"
      className="absolute right-2 bottom-2 left-2 z-50 rounded-xl border border-neutral-200 bg-white p-3 shadow-lg sm:right-auto sm:bottom-3 sm:left-3 sm:w-80 dark:border-neutral-700 dark:bg-neutral-900"
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400">
            {i.usgSclsNm ?? i.usgMclsNm}
            {i.bidEndDt && <span>· {formatEnd(i.bidEndDt)} 마감</span>}
            {i.geoStatus === 'APPROX' && <ApproxTag />}
          </p>
          <Link to={`/auction/${i.onbidCltrno}`} target="_blank" rel="noopener" className="mt-0.5 line-clamp-2 text-sm font-semibold text-neutral-900 hover:underline dark:text-neutral-50">
            {i.cltrNm ?? '물건'}
          </Link>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="닫기"
          className="-mt-1 -mr-1 cursor-pointer rounded-md p-1 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </div>

      <div className="mt-2 flex items-end justify-between gap-2">
        <div>
          <p className="text-xs text-neutral-400">최저입찰가</p>
          <p className="text-lg leading-tight font-bold">{formatWon(i.lowstBidPrc)}</p>
          {i.apslEvlAmt != null && <p className="text-xs text-neutral-500 dark:text-neutral-400">감정가 {formatWon(i.apslEvlAmt)}</p>}
        </div>
        {i.lowstRatio != null && (
          <span className="flex flex-col items-end gap-1" title="최저입찰가 ÷ 감정가">
            <span className="text-xs text-neutral-400">감정가 대비</span>
            <span
              className={[
                'rounded-md px-2 py-1 text-sm leading-none font-bold',
                i.lowstRatio <= 70
                  ? 'bg-orange-600 text-white dark:bg-orange-500'
                  : 'bg-neutral-100 text-neutral-700 dark:bg-neutral-700 dark:text-neutral-200',
              ].join(' ')}
            >
              {i.lowstRatio}%
            </span>
          </span>
        )}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {i.usbdNft ? (
          <span className="inline-block rounded-md border border-orange-300 px-1.5 py-0.5 text-xs font-medium text-orange-700 dark:border-orange-500/50 dark:text-orange-400">
            유찰 {i.usbdNft}회
          </span>
        ) : (
          <span className="inline-block rounded-md border border-neutral-200 px-1.5 py-0.5 text-xs text-neutral-500 dark:border-neutral-700 dark:text-neutral-400">
            신건
          </span>
        )}
        {i.caution && (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-neutral-600 dark:text-neutral-300">
            <CautionBadges cautions={i.cautions} size={16} /> 입찰 전에 확인하세요
          </span>
        )}
      </div>
      {i.caution && (
        <ul className="mt-1.5 space-y-0.5 text-xs text-neutral-600 dark:text-neutral-300">
          {/* 경고 먼저 */}
          {[...i.cautions]
            .sort((a, b) => (a.level === b.level ? 0 : a.level === 'WARNING' ? -1 : 1))
            .slice(0, 3)
            .map((c) => (
              <li key={c.code + c.message} className="flex gap-1.5">
                <span className={c.level === 'WARNING' ? 'font-bold text-red-500' : 'text-orange-500'}>•</span>
                <span className={c.level === 'WARNING' ? 'font-medium text-neutral-800 dark:text-neutral-100' : ''}>{c.message}</span>
              </li>
            ))}
        </ul>
      )}

      <Link to={`/auction/${i.onbidCltrno}`} target="_blank" rel="noopener" className="btn-accent mt-3 block rounded-lg px-3 py-2 text-center text-sm font-semibold">
        상세 보기
      </Link>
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

function createPoint(onClick: () => void): HTMLElement {
  const wrap = document.createElement('div')
  const button = document.createElement('button')
  button.type = 'button'
  const label = document.createElement('span')
  const dot = document.createElement('span')
  dot.setAttribute('aria-hidden', 'true')
  dot.className = 'absolute -top-2 -right-2 inline-flex'
  button.append(label, dot)
  button.addEventListener('click', (e) => {
    e.stopPropagation()
    onClick()
  })
  wrap.append(button)
  return wrap
}

function renderPoint(wrap: HTMLElement, item: OnbidMapMarker, selected: boolean) {
  const button = wrap.firstElementChild as HTMLButtonElement | null
  if (!button) return
  const [label, dot] = button.children as unknown as [HTMLElement, HTMLElement]
  const approx = item.geoStatus === 'APPROX'
  const cheap = item.lowstRatio != null && item.lowstRatio <= 70
  wrap.style.zIndex = selected ? '30' : approx ? '1' : '2'
  button.className = [
    'relative block cursor-pointer rounded-md px-1.5 py-0.5 text-[11px] leading-4 font-semibold whitespace-nowrap shadow-sm transition-transform',
    selected
      ? 'scale-115 bg-orange-600 text-white ring-2 ring-orange-700 dark:bg-orange-500 dark:ring-orange-400'
      : approx
        ? 'border border-dashed border-neutral-400 bg-white/80 text-neutral-500 hover:bg-white dark:border-neutral-500 dark:bg-neutral-800/80 dark:text-neutral-300'
        : cheap
          ? 'bg-white text-orange-700 ring-1 ring-orange-400 hover:bg-orange-50 dark:bg-neutral-800 dark:text-orange-400 dark:ring-orange-500/60 dark:hover:bg-neutral-700'
          : 'bg-white text-neutral-800 ring-1 ring-neutral-300 hover:bg-orange-50 dark:bg-neutral-800 dark:text-neutral-100 dark:ring-neutral-600 dark:hover:bg-neutral-700',
  ].join(' ')
  label.textContent = shortWon(item.lowstBidPrc)
  // 경고가 있으면 빨간 삼각형, 주의만 있으면 주황 동그라미
  const warning = item.cautions.some((c) => c.level === 'WARNING')
  dot.hidden = !item.caution
  dot.innerHTML = !item.caution
    ? ''
    : warning
      ? '<svg width="15" height="15" viewBox="0 0 24 24"><path d="M12 2.5 23 21.5H1Z" fill="#dc2626" stroke="white" stroke-width="1.5" stroke-linejoin="round"/><path d="M12 9v5.5" stroke="white" stroke-width="3" stroke-linecap="round"/><circle cx="12" cy="18" r="1.6" fill="white"/></svg>'
      : '<svg width="14" height="14" viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="#f97316" stroke="white" stroke-width="1.5"/><path d="M12 6.5v6.5" stroke="white" stroke-width="2.6" stroke-linecap="round"/><circle cx="12" cy="17" r="1.5" fill="white"/></svg>'
  const where = approx ? '\n대략적 위치 — 지번을 못 찾아 읍면동 중심에 표시했어요' : ''
  const ratio = item.lowstRatio != null ? ` (감정가 대비 ${item.lowstRatio}%)` : ''
  button.title = `${item.cltrNm ?? '물건'}\n최저가 ${formatWon(item.lowstBidPrc)}${ratio}${warning ? '\n경고 물건' : item.caution ? '\n주의 물건' : ''}${where}`
  button.setAttribute('aria-label', `${item.cltrNm ?? '물건'} 최저가 ${formatWon(item.lowstBidPrc)}${approx ? ', 대략적 위치' : ''}`)
  button.setAttribute('aria-pressed', String(selected))
}

/**
 * 목록 미리보기 핀 — 최저가 라벨, 얇은 세로선, 작은 점. 누를 수 없고(목록 줄을 누르면 된다) 마커들보다 위.
 * 점이 가운데에 오도록 위·아래에 같은 크기의 칸(라벨+선)을 두고 한쪽만 보인다 — 보통은 위, 지도 위쪽 끝이라
 * 라벨이 잘리면 아래(data-flip). 그래서 마커는 가운데 기준(anchor center)이다
 */
function createPreviewPin(): HTMLElement {
  const wrap = document.createElement('div')
  wrap.setAttribute('role', 'img')
  wrap.style.zIndex = '45'
  wrap.className = 'group pointer-events-none'
  wrap.dataset.preview = ''
  const label =
    'rounded-md bg-orange-600 px-1.5 py-0.5 text-[11px] leading-4 font-bold whitespace-nowrap text-white shadow-md dark:bg-orange-500'
  const line = 'h-7 w-px bg-neutral-900 dark:bg-white'
  wrap.innerHTML = `
    <div class="flex flex-col items-center">
      <span class="flex flex-col items-center group-data-flip:invisible">
        <span data-price class="${label}"></span><span class="${line}"></span>
      </span>
      <span class="size-2 rounded-full bg-neutral-900 dark:bg-white"></span>
      <span class="invisible flex flex-col items-center group-data-flip:visible">
        <span class="${line}"></span><span data-price class="${label}"></span>
      </span>
    </div>`
  return wrap
}

function createCluster(onClick: () => void): HTMLElement {
  const wrap = document.createElement('div')
  const button = document.createElement('button')
  button.type = 'button'
  button.addEventListener('click', (e) => {
    e.stopPropagation()
    onClick()
  })
  wrap.append(button)
  return wrap
}

/**
 * 이곳 묶음 — 확대해도 라벨이 겹칠 만큼 붙은 물건(한 건물의 여러 호실 등). 누르면 목록을 그 물건들로 좁힌다.
 * 선택한 물건이 들어 있으면 테두리로 알린다. (멀리서 본 가까운 물건 묶음은 히트맵이 대신한다)
 */
function renderCluster(wrap: HTMLElement, members: OnbidMapMarker[], selectedId: number | null) {
  const button = wrap.firstElementChild as HTMLButtonElement | null
  if (!button) return
  const count = members.length
  const selected = selectedId != null && members.some((i) => i.onbidCltrno === selectedId)
  wrap.style.zIndex = selected ? '30' : '3'
  const approx = members.every((i) => i.geoStatus === 'APPROX')
  const lowest = Math.min(...members.map((i) => i.lowstBidPrc ?? Infinity))
  button.className = [
    'cursor-pointer rounded-md px-1.5 py-0.5 text-[11px] leading-4 font-semibold whitespace-nowrap shadow-sm',
    selected
      ? 'bg-orange-600 text-white ring-2 ring-orange-700 dark:bg-orange-500 dark:ring-orange-400'
      : approx
        ? 'border border-dashed border-orange-400 bg-white/85 text-orange-700 hover:bg-white dark:bg-neutral-800/85 dark:text-orange-400'
        : 'bg-white text-orange-700 ring-2 ring-orange-500 hover:bg-orange-50 dark:bg-neutral-800 dark:text-orange-400 dark:hover:bg-neutral-700',
  ].join(' ')
  button.textContent = `${count}건 · ${shortWon(Number.isFinite(lowest) ? lowest : null)}~`
  const label = `이곳 물건 ${count}건${approx ? ' (대략적 위치)' : ''} — 눌러서 목록 보기`
  button.setAttribute('aria-label', label)
  button.title = approx ? `${label}\n대략적 위치 — 지번을 못 찾아 읍면동 중심에 표시했어요` : label
}

// ───────────────────────── 도우미 ─────────────────────────

function loadView(): { lng: number; lat: number; zoom: number } {
  try {
    const v = JSON.parse(localStorage.getItem(VIEW_KEY) ?? 'null') as { lng?: unknown; lat?: unknown; zoom?: unknown } | null
    if (v && typeof v.lng === 'number' && typeof v.lat === 'number' && typeof v.zoom === 'number') {
      return { lng: v.lng, lat: v.lat, zoom: v.zoom }
    }
  } catch {
    // 저장된 게 없거나 읽을 수 없으면 기본 위치
  }
  return DEFAULT_VIEW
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
