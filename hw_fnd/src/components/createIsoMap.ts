import { LngLat, Map as MapLibreMap, type MapOptions, type Marker, NavigationControl } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { collapseAttribution } from './collapseAttribution'
import { MobileCompass } from './mapCompass'
import { ISO_ATTRIBUTION, type IsoPick, type IsoPlaceLabels, type IsoRegions, addIsoPlaceLabels, isoCamera, isoStyle, setupIsoRegions, slabPx, watchIsoView } from './isoMap'
import { mountMapViewToggle } from './mapViewToggle'
import { isEmdMap, isNearMap } from './mapScale'
import { RAIL_ATTRIBUTION } from './isoRail'
import { mountRailToggle } from './railToggle'

/**
 * 사이트 공통 지도 — 공매 지도(OnbidMap)와 같은 아이소메트릭 판(시 단위, 건물·도로 없음, 마우스를 올린 구역이 떠오름).
 * 단지 지도·공매 위치 지도처럼 마커만 올리는 지도는 이걸로 만든다.
 *
 * 마커는 바닥 좌표에 찍히는데 판 윗면은 떠 있으므로 {@link IsoMapHandle.track} 로 등록하면 판 높이(구역이 떠오르면 그만큼 더)만큼 올린다.
 * 다크 모드(<html class="dark">)가 바뀌면 판 색도 바꾼다.
 */
export interface IsoMapHandle {
  map: MapLibreMap
  /** 경계를 받아 판을 올린 뒤에야 생긴다 */
  iso(): IsoRegions | null
  /** 판 높이에 맞춰 올릴 마커 */
  track(marker: Marker, lng: number, lat: number): void
  /** 등록한 마커를 모두 잊는다 (마커를 다시 만들기 전에) */
  untrackAll(): void
  /** 히트맵 — 좌표를 시마다 세어 많을수록 판 윗면을 짙은 주황으로 (공매 지도처럼). 확대해 숲·물을 칠할 때는 안 보인다 */
  setHeat(points: readonly [number, number][]): void
  /** 그 시군구가 화면에 꽉 차게 옮긴다 (고른 시군구로 삼지는 않는다) — 목록에서 고를 때 */
  fitRegion(code: string): boolean
  /** 철도 노선도 켜고 끄기 — externalControls 일 때 바깥 메뉴에서 */
  setRail(on: boolean): void
  /** 고른 시군구를 푼다 (onFocus(null)) — "범위 전체 보기" */
  clearFocus(): void
  /** 그 구역을 누른 것처럼 — 꽉 차게 옮기고, 시군구면 고른 시군구로 (focusOnClick 과 같다). 다른 시군구의 점을 눌렀을 때 등 */
  focusRegion(pick: IsoPick): void
  destroy(): void
}

export interface IsoMapOptions {
  center: [number, number]
  zoom: number
  minZoom?: number
  maxBounds?: MapOptions['maxBounds']
  /** 휴대폰 페이지 스크롤이 지도에 걸리지 않게 두 손가락·Ctrl+휠로만 움직이기 */
  cooperativeGestures?: boolean
  onHover?: (pick: IsoPick | null) => void
  onReady?: (iso: IsoRegions) => void
  /**
   * 공매 지도처럼 확대하면 자세히 — 축척 1km/2km 이하면 읍면동 경계, 2.5km/5km 이하면 회색 판 대신 숲·풀밭·강·호수.
   * 그때 판 밖을 바다색으로 칠하라고 onSea(true) 를 부른다 (컨테이너 배경은 지도 쪽 화면이 맡는다)
   */
  zoomDetail?: boolean
  onSea?: (sea: boolean) => void
  /** 지명(시·읍·면·동·마을)을 한글로 — 상세 화면 위치 지도는 늘(true), 아파트 시세는 확대했을 때만('near': 축척 2.5km/5km 이하) */
  placeLabels?: boolean | 'near'
  /**
   * 읍면동 경계를 축척 2.5km/5km 이하부터 긋는다 (기본은 1km/2km 이하부터) — 아파트 시세: 숲·강을 칠하는 배율부터 동네 경계도 같이
   */
  emdNear?: boolean
  /**
   * 공매 지도처럼 구역을 누르면 그 구역이 화면 가운데에 꽉 차게 옮긴다 — 넓게 볼 때는 시도, 그보다 가까이서는 시군구.
   * 시군구를 누르면 그 시군구를 "고른 시군구"로 삼아 onFocus 로 알리고, 손으로 지도를 움직이면(끌기·휠·두 손가락) 풀어 onFocus(null).
   * 고른 시군구 안을 다시 누르면 움직이지 않는다. 마커를 누른 건 마커가 처리한다
   */
  focusOnClick?: boolean
  onFocus?: (city: IsoPick | null) => void
  /** 구역을 눌러 옮길 때 — 누른 자리(바닥 좌표)도 같이 */
  onRegionClick?: (pick: IsoPick, at: LngLat) => void
  /**
   * 손으로 지도를 움직이기 시작할 때(끌기·휠·두 손가락·두 번 눌러 확대) — 공매 지도처럼 고른 것을 풀고 요약 카드를 닫는 데 쓴다.
   * 코드가 옮기는 것(고른 단지로 날아가기·구역 맞추기)은 originalEvent 가 없어 부르지 않는다
   */
  onUserMove?: () => void
  /** 2D/3D 를 바꿔 기울기와 판 높이를 다시 맞춘 뒤 — 등록한 마커(track)는 알아서 맞추므로 그 밖의 것만 */
  onViewChange?: () => void
  /**
   * 확대·축소·2D/3D·철도 노선도 버튼을 지도 위에 두지 않는다 — 화면이 자기 메뉴에서
   * map.zoomIn/zoomOut · 지도 보기 store · {@link IsoMapHandle.setRail} 로 대신한다 (아파트 시세 전체 화면 지도)
   */
  externalControls?: boolean
}

const COOPERATIVE_LOCALE = {
  'CooperativeGesturesHandler.WindowsHelpText': 'Ctrl 키를 누른 채 스크롤하면 확대·축소돼요',
  'CooperativeGesturesHandler.MacHelpText': '⌘ 키를 누른 채 스크롤하면 확대·축소돼요',
  'CooperativeGesturesHandler.MobileHelpText': '두 손가락으로 지도를 움직이세요',
}

/** 지도 컨테이너 뒤 배경 — 바다 자리. 공매 지도와 같다 */
export const ISO_MAP_BG =
  'bg-[radial-gradient(ellipse_at_50%_40%,#e7e5e4_0%,#c9c6c3_70%,#b5b1ad_100%)] dark:bg-[radial-gradient(ellipse_at_50%_40%,#2a2826_0%,#1c1b1a_70%,#141312_100%)]'

export function isDarkTheme(): boolean {
  return document.documentElement.classList.contains('dark')
}

export function createIsoMap(container: HTMLElement, options: IsoMapOptions): IsoMapHandle {
  const map = new MapLibreMap({
    container,
    style: isoStyle(),
    center: options.center,
    zoom: options.zoom,
    ...isoCamera(),
    minZoom: options.minZoom ?? 6,
    maxBounds: options.maxBounds ?? [
      [118, 29],
      [138, 43],
    ],
    // 각도는 고정 — 돌리거나 눕히지 않는다
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
    cooperativeGestures: options.cooperativeGestures ?? false,
    locale: options.cooperativeGestures ? COOPERATIVE_LOCALE : undefined,
    attributionControl: { compact: true, customAttribution: [ISO_ATTRIBUTION, RAIL_ATTRIBUTION] },
  })
  collapseAttribution(map)
  map.keyboard.disableRotation()
  const external = options.externalControls ?? false
  if (!external) {
    map.addControl(new NavigationControl({ showCompass: false }), 'top-right')
    // 모바일에서만 두 손가락 회전 + 그 아래 주황 나침반
    map.addControl(new MobileCompass(), 'top-right')
  }
  let iso: IsoRegions | null = null
  // 철도 노선도 — 확대·축소 버튼 바로 왼쪽 (공매 지도와 같다). 기본은 꺼짐
  const rail = mountRailToggle(container, map, isDarkTheme(), () => iso, !external)
  // 2D/3D 보기 — 철도 노선도 버튼 왼쪽. 바꾸면 기울기와 판 위 선·마커 높이를 그 자리에서 다시 맞춘다
  const removeToggle = external ? () => {} : mountMapViewToggle(container, 80)

  let labels: IsoPlaceLabels | null = null
  /** 지도가 뜨기 전에 받은 히트맵 좌표 */
  let heat: readonly [number, number][] | null = null
  const tracked = new Map<Marker, { lng: number; lat: number; code: string | null }>()
  const place = (marker: Marker, code: string | null) => marker.setOffset([0, -slabPx(iso?.liftOf(code) ?? 0)])

  map.once('load', () => {
    const regions = setupIsoRegions(map, isDarkTheme(), options.onHover ?? (() => {}), () => {
      // 경계를 받은 뒤에야 마커가 든 구역을 안다
      for (const [marker, t] of tracked) {
        t.code = regions.regionAt(t.lng, t.lat)
        place(marker, t.code)
      }
      // 판·경계는 경계를 받은 뒤에 쌓이므로 지명을 다시 맨 위로
      // 노선도는 판을 다 올린 뒤에 그려야 판 위에 보인다 — 그 전에 켰으면 지금 그린다
      rail.onReady(regions)
      if (map.getLayer('iso-place-label')) map.moveLayer('iso-place-label')
      options.onReady?.(regions)
    })
    iso = regions
    if (heat) regions.setHeat(heat)
    regions.onLift((moving) => {
      for (const [marker, t] of tracked) if (t.code && moving.has(t.code)) place(marker, t.code)
    })
    // 지명은 맨 위에 — 판·숲·경계는 그 아래에 끼워 넣는다
    if (options.placeLabels) labels = addIsoPlaceLabels(map, isDarkTheme(), options.placeLabels === true || isNearMap(map))
    if (options.zoomDetail) {
      const detail = () => {
        const close = isNearMap(map)
        regions.setNear(options.emdNear ? close : isEmdMap(map))
        regions.setNature(close)
        if (options.placeLabels === 'near') labels?.setShown(close)
        options.onSea?.(close)
      }
      detail()
      map.on('moveend', detail)
    }
  })

  const fit = (box: [number, number, number, number], duration: number) =>
    map.fitBounds(
      [
        [box[0], box[1]],
        [box[2], box[3]],
      ],
      { padding: 40, duration, ...isoCamera(map) },
    )
  let focusCity: string | null = null
  /** 마지막으로 눌러 맞춘 시도 */
  let lastSido: string | null = null
  const setFocus = (city: IsoPick | null) => {
    if ((city?.code ?? null) === focusCity) return
    focusCity = city?.code ?? null
    options.onFocus?.(city)
  }
  const focusRegion = (pick: IsoPick, at: LngLat) => {
    lastSido = pick.kind === 'sido' ? pick.code : null
    fit(pick.bbox, 900)
    options.onHover?.(null)
    setFocus(pick.kind === 'city' ? pick : null)
    options.onRegionClick?.(pick, at)
  }
  if (options.focusOnClick) {
    map.on('click', (e) => {
      if ((e.originalEvent.target as HTMLElement | null)?.closest('.maplibregl-marker')) return
      let pick = iso?.pickAt(e.point.x, e.point.y) ?? null
      // 시도에 맞췄는데도 화면이 좁아 아직 넓게 보이면 같은 시도를 다시 눌러도 제자리다 — 그때는 누른 자리의 시군구로
      if (pick?.kind === 'sido' && pick.code === lastSido) {
        const code = iso?.regionAt(e.lngLat.lng, e.lngLat.lat)
        pick = (code && iso?.cityPick(code)) || pick
      }
      if (!pick || (pick.kind === 'city' && pick.code === focusCity)) return
      focusRegion(pick, e.lngLat)
    })
  }
  // 손으로 움직이면 — 고른 시군구를 풀고(focusOnClick) 화면에도 알린다. 코드가 옮기는 것(구역 맞추기·목록에서 고르기)은 originalEvent 가 없어 건드리지 않는다
  const onUserMove = () => {
    lastSido = null
    setFocus(null)
    options.onUserMove?.()
  }
  map.on('dragstart', onUserMove)
  map.on('wheel', onUserMove)
  map.on('zoomstart', (e) => {
    if (e.originalEvent) onUserMove()
  })

  watchIsoView(map, () => {
    for (const [marker, t] of tracked) place(marker, t.code)
    options.onViewChange?.()
  })

  const themeWatch = new MutationObserver(() => {
    iso?.setDark(isDarkTheme())
    rail.setDark(isDarkTheme())
    labels?.setDark(isDarkTheme())
  })
  themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })

  return {
    map,
    iso: () => iso,
    track(marker, lng, lat) {
      const code = iso?.regionAt(lng, lat) ?? null
      tracked.set(marker, { lng, lat, code })
      place(marker, code)
    },
    untrackAll: () => tracked.clear(),
    setHeat(points) {
      heat = points
      iso?.setHeat(points)
    },
    fitRegion(code) {
      const box = iso?.fitBoxOf(code)
      if (box) fit(box, 700)
      return box != null
    },
    setRail: (on) => rail.setOn(on),
    clearFocus: () => setFocus(null),
    focusRegion(pick) {
      const [w, s, e, n] = pick.bbox
      focusRegion(pick, new LngLat((w + e) / 2, (s + n) / 2))
    },
    destroy() {
      removeToggle()
      rail.destroy()
      themeWatch.disconnect()
      iso?.destroy()
      tracked.clear()
      map.remove()
    },
  }
}
