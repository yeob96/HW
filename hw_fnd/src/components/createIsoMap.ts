import { LngLat, Map as MapLibreMap, type MapOptions, type Marker, type PaddingOptions } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { collapseAttribution } from './collapseAttribution'
import { ISO_ATTRIBUTION, ISO_BEARING, type IsoPick, type IsoPlaceLabels, type IsoRegions, type IsoStreets, addIsoPlaceLabels, addIsoStreets, fitKorea, isFlatView, isoCamera, isoStyle, setupIsoRegions, slabPx, watchIsoView } from './isoMap'
import { isEmdMap, isNearMap, isStreetMap } from './mapScale'
import { RAIL_ATTRIBUTION } from './isoRail'
import { mountRailToggle } from './railToggle'
import { mountMapToolsDock } from './mapToolsDock'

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
  /** 그 마커만 잊는다 */
  untrack(marker: Marker): void
  /** 히트맵 — 좌표를 시마다 세어 많을수록 판 윗면을 짙은 주황으로 (공매 지도처럼). 확대해 숲·물을 칠할 때는 안 보인다 */
  setHeat(points: readonly [number, number][]): void
  /** 그 시군구가 화면에 꽉 차게 옮긴다 (고른 시군구로 삼지는 않는다) — 목록에서 고를 때 */
  fitRegion(code: string): boolean
  /** 철도 노선도 켜고 끄기 — externalControls 일 때 바깥 메뉴에서 */
  setRail(on: boolean): void
  /** 마우스를 올린 구역을 띄우지 않기 — 판 위에 따로 그린 칸(아파트 시세 동 구역)이 판 높이와 어긋나지 않게 */
  setNoLift(on: boolean): void
  /** 처음 연 화면처럼 전국이 꽉 차게 — 스르륵 (고른 시군구·시도도 푼다) */
  home(duration?: number): void
  /** 그 시도가 꽉 차게 — 스르륵. 고른 시군구는 푼다 (시도를 누른 화면으로 돌아가기) */
  fitSido(name: string, duration?: number): boolean
  /** 그 상자가 꽉 차게 — 스르륵, cityPadding 을 띄운다 (시군구 안의 동 하나로 들어갈 때). 고른 시군구는 그대로 */
  /** padding 을 주면 cityPadding 대신 그만큼 비운다 (아파트 시세 — 양옆 창 사이 가운데에 단지를 둘 때) */
  /** keepBearing 이면 돌던 방향 그대로 (돌던 단지를 자리만 옮길 때) */
  fitBox(box: [number, number, number, number], duration?: number, padding?: PaddingOptions, keepBearing?: boolean): void
  /**
   * 그 좌표를 가운데 두고 카메라가 빙 돈다 (드론 오빗 촬영처럼) — 지금 옮기는 중이면 다 옮긴 뒤에 돌기 시작.
   * 손으로 지도를 만지면(누르기·휠·키) 멈추고 pauseOrbit(false) 로 이어서 돈다. 다른 곳으로 옮기면 끝나고, 원래 방향으로 돌아온다.
   * 2D 보기에서는 돌지 않는다. 움직임 줄이기(prefers-reduced-motion)를 켠 사람에게는 멈춘 채로 시작한다.
   * keepPaused 면 사람이 멈춰 둔 것을 풀지 않는다 (같은 단지를 다시 맞출 때)
   */
  orbit(lng: number, lat: number, keepPaused?: boolean): void
  /** 배율을 더하고 뺀다 — 붙잡은 지도(held)는 보던 물건을 제자리에 둔 채 */
  zoomBy(delta: number): void
  /** 사람이 멈추고(true) 이어서 돌리기(false) */
  pauseOrbit(paused: boolean): void
  /** 돌기를 멈추고 북쪽이 위로 오게 스르륵 되돌린다 — 돌던 단지는 화면의 제자리에. 단추로 다시 돌리면 북쪽부터 돈다 */
  faceNorth(): void
  /** 지도가 가려지는 동안 잠깐 멈추기 — 풀면 이어서 돈다 (사람이 멈춰 둔 것은 그대로) */
  coverOrbit(covered: boolean): void
  /** 물건(at)을 빈 자리(padding) 가운데에 둔 채 이 점들이 다 보일 만큼만 멀어진다 — 돌기를 멈추고 북쪽이 위로 */
  frameAround(points: readonly [number, number][], at: [number, number], padding: PaddingOptions): void
  /** 돌기를 끝낸다 — restore 면 돌기 전 방향으로 스르륵 되돌린다 (다른 곳으로 옮기지 않을 때) */
  stopOrbit(restore?: boolean): void
  /** 그 좌표가 든 시군구를 누른 것처럼 맞춘다 — 스르륵, cityPadding 을 띄운다. onRegionClick 은 부르지 않는다 */
  fitCityAt(lng: number, lat: number, duration?: number): IsoPick | null
  /** 시 코드로 — 나머지는 fitCityAt 과 같다. padding 을 주면 cityPadding 대신 */
  fitCity(code: string, duration?: number, padding?: PaddingOptions): IsoPick | null
  /** 고른 시군구를 푼다 (onFocus(null)) — "범위 전체 보기" */
  clearFocus(): void
  /** 그 구역을 누른 것처럼 — 꽉 차게 옮기고, 시군구면 고른 시군구로 (focusOnClick 과 같다). 다른 시군구의 점을 눌렀을 때 등 */
  focusRegion(pick: IsoPick): void
  destroy(): void
}

/** 오빗 상태 — off 는 돌 단지가 없음, pause 는 멈춰 있음 (사람·가려짐·2D) */
export type OrbitState = 'off' | 'spin' | 'pause'

export interface IsoMapOptions {
  /** 오빗이 돌기 시작하거나 멈추면 */
  onOrbit?: (state: OrbitState) => void
  /** 크게 보던 물건을 확대·축소하기 시작할 때 (이어지는 동안 거듭) — 돌기는 멈추고 북쪽이 위로 온다 */
  onPickedZoom?: () => void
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
  /** 지명(시·읍·면·동·마을)을 한글로 — true 면 늘, 'near' 면 확대했을 때만(축척 2.5km/5km 이하 — 아파트 시세·상세 화면 위치 지도) */
  placeLabels?: boolean | 'near'
  /**
   * 읍면동 경계를 축척 2.5km/5km 이하부터 긋는다 (기본은 1km/2km 이하부터) — 아파트 시세: 숲·강을 칠하는 배율부터 동네 경계도 같이
   */
  emdNear?: boolean
  /**
   * 많이 확대했을 때(축척 500m 이하, 동 하나를 볼 만큼) 건물과 길을 판 위에 — 3D 는 건물을 높이만큼 세우고 2D 는 바닥 모양만 (아파트 시세).
   * zoomDetail 과 같이 쓴다
   */
  streets?: boolean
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
   * 지도 오른쪽 위 톱니(지도 설정 — 확대·축소·2D/3D·철도 노선도·모바일 나침반, mapToolsDock)를 두지 않는다 — 화면이 자기 메뉴에서
   * map.zoomIn/zoomOut · 지도 보기 store · {@link IsoMapHandle.setRail} 로 대신한다 (아파트 시세 전체 화면 지도)
   */
  externalControls?: boolean
  /** 지도 설정(톱니)에 '지도 크게 보기·작게 보기'를 넣는다 — 목록 화면(임대·분양·공매)의 지도 (useBigMapStore) */
  expandable?: boolean
  /**
   * 지도를 손으로 확대·축소·이동하지 못하게 — 휠·두 번 누르기·두 손가락·키보드 확대와 끌어 옮기기를 끈다 (아파트 시세).
   * 끌면 저항감 있게 조금 따라오다가 놓으면 튕기듯 제자리로 돌아온다. 휠을 아래로(축소) 굴리면 onWheelOut
   */
  locked?: boolean
  onWheelOut?: () => void
  /**
   * locked 와 함께 — 크게 보고 있는 물건(orbit 으로 도는 자리)을 화면의 그 자리에 붙잡아 둔 채 휠과 두 손가락으로 확대·축소만 한다
   * (추천 넘겨 보기). 휠을 아래로 굴려도 onWheelOut 을 부르지 않는다
   */
  held?: boolean
  /** 시군구를 눌러 맞출 때 띄울 여백 — 왼쪽에 목록 창이 열리는 화면(아파트 시세)은 그만큼 비운다. 기본 40px */
  cityPadding?: () => number | PaddingOptions
  /** 이미 고른 시군구 안을 눌렀을 때 (지도는 움직이지 않는다) — 아파트 시세는 그 자리의 동으로 한 단계 더 들어간다 */
  onInsideClick?: (at: LngLat) => void
  /**
   * 그 화면 좌표의 클릭을 위에 그린 다른 층이 맡는지 — 그러면 구역(시도·시군구) 클릭은 하지 않는다.
   * 아파트 시세의 동 칸: 판 높이만큼 아래를 보고 고르는 구역 클릭이 경계 근처에서 이웃 시를 집어 칸 클릭과 엇갈렸다
   */
  claimsClick?: (point: { x: number; y: number }) => boolean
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
    // MapLibre 6 은 타일의 최대 확대(OpenFreeMap 14)를 넘으면 타일을 잘게 쪼개는데, 건물·길 층을 숨긴 채 다가가며 쪼갠 타일에는
    // 나중에 층을 켜도 건물·길이 끝내 생기지 않았다 (단지를 고르면 대지와 동 번호만 덩그러니). 예전처럼 늘려 그린다
    zoomLevelsToOverscale: undefined,
    cooperativeGestures: options.cooperativeGestures ?? false,
    locale: options.cooperativeGestures ? COOPERATIVE_LOCALE : undefined,
    attributionControl: { compact: true, customAttribution: [ISO_ATTRIBUTION, RAIL_ATTRIBUTION] },
  })
  collapseAttribution(map)
  map.keyboard.disableRotation()
  const removeLock = options.locked ? lockMap(map, container, () => options.onWheelOut?.(), options.held ? (delta, ms) => zoomPicked(delta, ms) : undefined) : () => {}
  const external = options.externalControls ?? false
  let iso: IsoRegions | null = null
  // 철도 노선도 — 지도 설정 메뉴에서 켜고 끈다. 기본은 꺼짐
  // 판을 띄우지 않기 — 노선도를 켰을 때, 또는 화면이 따로 막을 때(setNoLift)
  let railFlat = false
  let noLift = false
  const applyFlat = () => iso?.setFlat(railFlat || noLift)
  const rail = mountRailToggle(container, map, isDarkTheme(), () => iso, (flat) => {
    railFlat = flat
    applyFlat()
  })
  // 지도 설정 — 오른쪽 위 톱니를 누르면 확대·축소·2D/3D·철도 노선도(모바일은 나침반까지)가 아래로 주르륵.
  // 2D/3D 를 바꾸면 기울기와 판 위 선·마커 높이는 watchIsoView 가 그 자리에서 다시 맞춘다
  const removeToggle = external ? () => {} : mountMapToolsDock(container, map, rail, options.expandable ?? false)

  let labels: IsoPlaceLabels | null = null
  let streets: IsoStreets | null = null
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
      // 건물·길은 판 경계를 받은 뒤에 (판 위로 올려 그린다) — 확대해 있으면 바로 보인다
      if (options.streets && !streets) {
        streets = addIsoStreets(map, isDarkTheme())
        streets.setVisible(isStreetMap(map))
      }
      if (map.getLayer('iso-place-label')) map.moveLayer('iso-place-label')
      options.onReady?.(regions)
    })
    iso = regions
    applyFlat()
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
        streets?.setVisible(isStreetMap(map))
        options.onSea?.(close)
      }
      detail()
      map.on('moveend', detail)
    }
  })

  // ── 오빗: 한 바퀴를 90°씩 끊어 돈다 (한 번에 360° 를 주면 maplibre 가 가까운 쪽으로 고쳐 제자리다) ──
  /** 돌 때 가운데 둘 좌표 — null 이면 돌 단지가 없다 */
  let orbitAt: LngLat | null = null
  /** 멈춰 둔 까닭 — 하나라도 있으면 안 돈다. 사람이 멈춤 · 지도가 가려짐 · 2D 보기 */
  const holds = new Set<'user' | 'cover' | 'flat'>()
  /** orbitTarget 까지 도는 중 */
  let spinning = false
  let orbitTarget = 0
  let orbitState: OrbitState = 'off'
  /** 돌기 전 방향 — 다음에 다른 곳으로 옮길 때 이 방향으로 돌려놓는다 */
  let restoreBearing: number | null = null
  /** 마지막으로 옮겨 가기 시작한 방향 — 옮기는 중에 돌기를 걸면 지금(옮기는 중간) 방향이 아니라 이 방향이 '돌기 전 방향'이다 */
  let movingToBearing: number | null = null
  const spin = () => {
    if (!orbitAt) return
    spinning = true
    orbitTarget = map.getBearing() + ORBIT_STEP_DEG
    // essential — 움직임 줄이기를 켠 사람도 스스로 다시 시작을 눌렀으면 돈다 (없으면 maplibre 가 순간이동시킨다)
    map.easeTo({ bearing: orbitTarget, around: orbitAt, duration: (ORBIT_STEP_DEG / ORBIT_DEG_PER_SEC) * 1000, easing: (t) => t, essential: true }, QUIET)
  }
  /** 돌거나 멈춘다 — orbitAt·holds 가 바뀔 때마다 */
  const updateOrbit = () => {
    const go = orbitAt != null && holds.size === 0
    // 옮기는 중이면 다 옮긴 뒤(moveend)에 돈다
    if (go && !spinning && !map.isMoving()) spin()
    if (!go && spinning) {
      spinning = false
      map.stop()
    }
    const next: OrbitState = orbitAt == null ? 'off' : go ? 'spin' : 'pause'
    if (next === orbitState) return
    orbitState = next
    options.onOrbit?.(next)
  }
  const hold = (why: 'user' | 'cover' | 'flat', on: boolean) => {
    if (on) holds.add(why)
    else holds.delete(why)
    updateOrbit()
  }
  const stopOrbit = () => {
    orbitAt = null
    updateOrbit()
  }
  map.on('moveend', () => {
    if (!orbitAt) return
    if (spinning) {
      spinning = false
      const off = ((((map.getBearing() - orbitTarget) % 360) + 540) % 360) - 180
      if (Math.abs(off) >= 0.5) {
        // 다른 움직임이 끊었다 — 그 움직임이 끝나면(다음 moveend) 이어서, 끊기만 했으면 바로 이어서 돈다
        setTimeout(updateOrbit, 0)
        return
      }
    }
    if (holds.size === 0) spin()
  })
  // 손으로 지도를 만지면 멈춘다 (마우스를 올리는 것만으로는 안 멈춘다). 붙잡은 지도의 휠은 zoomPicked 가 멈춘다
  const userTouch = () => {
    if (orbitAt) hold('user', true)
  }
  const touches = (['mousedown', 'wheel', 'touchstart', 'keydown'] as const).filter((type) => !options.held || type !== 'wheel')
  for (const type of touches) container.addEventListener(type, userTouch, { passive: true })

  // ── 보던 물건을 제자리에 둔 채 확대·축소 ──
  /** 굴리는 동안의 목표 배율 — 휠이 이어지면 여기에 더한다 */
  let zoomGoal: number | null = null
  map.on('moveend', () => {
    zoomGoal = null
  })
  /** 돌기를 멈추고 북쪽을 위로 하면서 — 돌아가는 지도를 확대·축소하면 어디가 어디인지 놓친다 */
  const zoomPicked = (delta: number, duration: number) => {
    if (!orbitAt) return
    hold('user', true)
    options.onPickedZoom?.()
    const now = map.getZoom()
    // 길을 다 보이려고 더 멀리 와 있을 수 있다 (frameAround) — 그때는 거기까지
    const [min, max] = options.held ? HELD_ZOOM : [map.getMinZoom(), map.getMaxZoom()]
    zoomGoal = Math.min(max, Math.max(Math.min(min, now), (zoomGoal ?? now) + delta))
    const turned = Math.abs(((((map.getBearing() - ISO_BEARING) % 360) + 540) % 360) - 180)
    // 같은 easeId 로 이어 붙이면 휠마다 moveend 가 나지 않는다 (그때마다 이름표·대지를 다시 맞추느라 끊긴다)
    map.easeTo({ zoom: zoomGoal, bearing: ISO_BEARING, around: orbitAt, duration: turned > 1 ? Math.max(duration, NORTH_MS) : duration, easing: (t) => 1 - (1 - t) ** 3, essential: true, easeId: 'held' }, QUIET)
  }

  const fit = (box: [number, number, number, number], duration: number, padding: number | PaddingOptions = 40, keepBearing = false) => {
    stopOrbit()
    const camera = isoCamera(map)
    if (restoreBearing != null) camera.bearing = restoreBearing
    if (keepBearing && typeof padding === 'object') {
      // 상자를 돌려 재면 방향마다 배율이 달라진다(건물이 안 나오는 배율까지 멀어진다) — 돌기 전 방향으로 잰 배율로, 상자 가운데를 빈 자리 가운데에
      const [w, s, e, n] = box
      const zoom = map.cameraForBounds([[w, s], [e, n]], { padding, bearing: camera.bearing })?.zoom
      const { top = 0, bottom = 0, left = 0, right = 0 } = padding
      movingToBearing = map.getBearing()
      map.easeTo({ center: [(w + e) / 2, (s + n) / 2], zoom, pitch: camera.pitch, bearing: movingToBearing, offset: [(left - right) / 2, (top - bottom) / 2], duration }, QUIET)
      return
    }
    restoreBearing = null
    movingToBearing = camera.bearing
    map.fitBounds(
      [
        [box[0], box[1]],
        [box[2], box[3]],
      ],
      { padding, duration, ...camera },
    )
  }
  const cityPadding = () => options.cityPadding?.() ?? 40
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
    fit(pick.bbox, 900, pick.kind === 'city' ? cityPadding() : 40)
    options.onHover?.(null)
    setFocus(pick.kind === 'city' ? pick : null)
    options.onRegionClick?.(pick, at)
  }
  if (options.focusOnClick) {
    map.on('click', (e) => {
      if ((e.originalEvent.target as HTMLElement | null)?.closest('.maplibregl-marker')) return
      if (options.claimsClick?.(e.point)) return
      let pick = iso?.pickAt(e.point.x, e.point.y) ?? null
      // 시도에 맞췄는데도 화면이 좁아 아직 넓게 보이면 같은 시도를 다시 눌러도 제자리다 — 그때는 누른 자리의 시군구로
      if (pick?.kind === 'sido' && pick.code === lastSido) {
        const code = iso?.regionAt(e.lngLat.lng, e.lngLat.lat)
        pick = (code && iso?.cityPick(code)) || pick
      }
      if (!pick) return
      if (pick.kind === 'city' && pick.code === focusCity) {
        options.onInsideClick?.(e.lngLat)
        return
      }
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
    streets?.applyView()
    for (const [marker, t] of tracked) place(marker, t.code)
    hold('flat', isFlatView())
    options.onViewChange?.()
  })

  const themeWatch = new MutationObserver(() => {
    iso?.setDark(isDarkTheme())
    rail.setDark(isDarkTheme())
    labels?.setDark(isDarkTheme())
    streets?.setDark(isDarkTheme())
  })
  themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })

  const fitCity = (code: string, duration = 900, padding?: PaddingOptions): IsoPick | null => {
    const pick = iso?.cityPick(code)
    if (!pick) return null
    lastSido = null
    options.onHover?.(null)
    fit(pick.bbox, duration, padding ?? cityPadding())
    setFocus(pick)
    return pick
  }

  return {
    map,
    iso: () => iso,
    track(marker, lng, lat) {
      const code = iso?.regionAt(lng, lat) ?? null
      tracked.set(marker, { lng, lat, code })
      place(marker, code)
    },
    untrackAll: () => tracked.clear(),
    untrack: (marker) => void tracked.delete(marker),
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
    zoomBy(delta) {
      if (options.held || orbitAt) zoomPicked(delta, 300)
      else map.zoomTo(map.getZoom() + delta)
    },
    setNoLift(on) {
      noLift = on
      applyFlat()
    },
    home(duration = 900) {
      stopOrbit()
      lastSido = null
      setFocus(null)
      options.onHover?.(null)
      // 전국 맞춤(fitKorea)은 바로 옮기므로 — 도착할 자리만 재고 되돌린 뒤 스르륵 옮긴다
      const from = { center: map.getCenter(), zoom: map.getZoom() }
      fitKorea(map)
      const to = { center: map.getCenter(), zoom: map.getZoom() }
      map.jumpTo(from)
      movingToBearing = restoreBearing ?? map.getBearing()
      map.easeTo({ ...to, bearing: movingToBearing, duration })
      restoreBearing = null
    },
    fitSido(name, duration = 900) {
      const box = iso?.boxOfAreas([name])
      if (!box) return false
      lastSido = null
      setFocus(null)
      options.onHover?.(null)
      fit(box, duration)
      return true
    },
    fitBox(box, duration = 900, padding, keepBearing) {
      options.onHover?.(null)
      fit(box, duration, padding ?? cityPadding(), keepBearing)
    },
    orbit(lng, lat, keepPaused) {
      // 다른 단지에서 돌다 넘어오면 fit 이 이미 돌기 전 방향으로 되돌리며 옮기는 중 — 그 방향을 기억한다
      restoreBearing ??= map.isMoving() && movingToBearing != null ? movingToBearing : map.getBearing()
      orbitAt = new LngLat(lng, lat)
      if (!keepPaused) {
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) holds.add('user')
        else holds.delete('user')
      }
      // 2D(위에서 내려다보기)에서는 돌아도 건물이 안 서 있어 지도만 빙글 돈다 — 돌지 않는다
      hold('flat', isFlatView())
    },
    pauseOrbit: (paused) => hold('user', paused),
    faceNorth() {
      if (orbitAt) hold('user', true)
      map.easeTo({ bearing: ISO_BEARING, ...(orbitAt && { around: orbitAt }), duration: 600, essential: true }, QUIET)
    },
    frameAround(points, at, padding) {
      if (orbitAt) hold('user', true)
      // 가운데 둔 물건에서 가장 먼 점까지를 사방으로 — 그 상자가 들어오면 다 보인다. 이미 다 보이면 배율은 그대로
      const dx = Math.max(...points.map((p) => Math.abs(p[0] - at[0])))
      const dy = Math.max(...points.map((p) => Math.abs(p[1] - at[1])))
      const { top = 0, bottom = 0, left = 0, right = 0 } = padding
      // 다니는 곳 이름표는 점 위로 솟아 있어 위를 더 비운다
      const room = { top: top + 64, bottom: bottom + 24, left: left + 32, right: right + 32 }
      const fits = map.cameraForBounds([[at[0] - dx, at[1] - dy], [at[0] + dx, at[1] + dy]], { padding: room, bearing: ISO_BEARING })?.zoom
      map.easeTo({ center: at, offset: [(left - right) / 2, (top - bottom) / 2], zoom: Math.min(map.getZoom(), fits ?? Infinity), pitch: isoCamera(map).pitch, bearing: ISO_BEARING, duration: 900, essential: true }, QUIET)
    },
    coverOrbit: (covered) => hold('cover', covered),
    stopOrbit(restore) {
      stopOrbit()
      if (!restore || restoreBearing == null) return
      map.easeTo({ bearing: restoreBearing, duration: 600 })
      restoreBearing = null
    },
    fitCityAt(lng, lat, duration) {
      const code = iso?.regionAt(lng, lat)
      return code ? fitCity(code, duration) : null
    },
    fitCity,
    clearFocus: () => setFocus(null),
    focusRegion(pick) {
      const [w, s, e, n] = pick.bbox
      focusRegion(pick, new LngLat((w + e) / 2, (s + n) / 2))
    },
    destroy() {
      orbitAt = null
      spinning = false
      for (const type of touches) container.removeEventListener(type, userTouch)
      removeLock()
      removeToggle()
      rail.destroy()
      themeWatch.disconnect()
      iso?.destroy()
      tracked.clear()
      map.remove()
    },
  }
}

/** 오빗 속도 — 한 바퀴 48초 */
const ORBIT_DEG_PER_SEC = 7.5
/** 보던 단지를 돌리거나 자리만 옮기는 움직임의 표시 — movestart 에 실려 간다. 새로 불러올 것이 없어 '불러오는 중'을 띄우지 않는다 */
const QUIET = { quiet: true }
/** 오빗을 끊어 도는 한 토막 */
const ORBIT_STEP_DEG = 90
/** 붙잡은 지도의 배율 — 동네 몇 개가 보일 만큼 멀리 ~ 건물 하나 */
const HELD_ZOOM = [11.5, 18.5] as const
/** 확대·축소를 시작하며 북쪽이 위로 오기까지 (ms) */
const NORTH_MS = 500
/** 휠 100px(마우스 한 칸)에 바뀌는 배율 */
const HELD_WHEEL = 0.45

/** 끌어도 이만큼(px)까지만 따라온다 — 멀리 끌수록 덜 따라와 저항감 */
const RUBBER_MAX_PX = 56
/**
 * 휠 한 번(손가락 한 번 굴림)은 한 단계만 — 휠이 이 시간(ms) 동안 멎은 뒤의 휠만 새로 센다.
 * 예전에는 받아들인 휠부터 700ms 만 무시해, 길게 굴리거나 터치패드 관성으로 휠이 이어지면 한 번에 두 단계(시도 → 전국)씩 나갔다
 */
const WHEEL_GAP_MS = 350

/**
 * 손으로 옮기지 못하는 지도 — 확대·축소(휠·두 번 누르기·두 손가락·키보드·네모 확대)와 끌어 옮기기를 끈다.
 * 대신 끌면 지도 전체가 저항감 있게 조금 따라오다가(멀리 끌수록 덜), 놓으면 살짝 튕기며 제자리로 돌아온다 (CSS transform — 카메라는 그대로).
 * 휠을 아래로 굴리면(축소) onWheelOut 을 한 번 부른다. onZoom 을 주면 대신 휠과 두 손가락으로 벌린 만큼을 알린다(배율, 옮길 시간 ms).
 * 돌려준 함수로 떼어 낸다
 */
function lockMap(map: MapLibreMap, container: HTMLElement, onWheelOut: () => void, onZoom?: (delta: number, duration: number) => void): () => void {
  map.scrollZoom.disable()
  map.dragPan.disable()
  map.doubleClickZoom.disable()
  map.touchZoomRotate.disable()
  map.boxZoom.disable()
  map.keyboard.disable()

  /** 마지막 휠 — 무시한 휠도 센다 (이어지는 휠은 한 번으로 본다) */
  let lastWheel = -Infinity
  const onWheel = (e: WheelEvent) => {
    e.preventDefault()
    if (onZoom) {
      // 줄 단위로 알리는 휠(파이어폭스)은 px 로 어림한다
      const px = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? e.deltaY * 33 : e.deltaY
      onZoom((-Math.max(-200, Math.min(200, px)) / 100) * HELD_WHEEL, 260)
      return
    }
    const now = performance.now()
    const quiet = now - lastWheel
    lastWheel = now
    if (e.deltaY <= 0 || quiet < WHEEL_GAP_MS) return
    onWheelOut()
  }

  const damp = (d: number) => RUBBER_MAX_PX * Math.tanh(d / (RUBBER_MAX_PX * 4))
  let start: { x: number; y: number; id: number } | null = null
  // 두 손가락 — 벌어진 거리의 비로 배율을 바꾼다. 둘째 손가락이 닿으면 끌던 것은 제자리로
  let spread = 0
  const between = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY)
  const onPinch = (e: TouchEvent) => {
    if (e.touches.length !== 2) {
      spread = 0
      return
    }
    e.preventDefault()
    if (start) settle()
    const next = between(e.touches)
    if (spread > 0 && next > 0) onZoom?.(Math.log2(next / spread), 60)
    spread = next
  }
  const onDown = (e: PointerEvent) => {
    if (e.button !== 0 || start || spread > 0) return
    start = { x: e.clientX, y: e.clientY, id: e.pointerId }
    container.style.transition = 'none'
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
  }
  const onMove = (e: PointerEvent) => {
    if (!start || e.pointerId !== start.id) return
    container.style.transform = `translate(${damp(e.clientX - start.x)}px, ${damp(e.clientY - start.y)}px)`
  }
  const onUp = (e: PointerEvent) => {
    if (start && e.pointerId === start.id) settle()
  }
  const settle = () => {
    start = null
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', onUp)
    // 띠용 — 제자리를 살짝 지나쳤다가 돌아온다
    container.style.transition = 'transform 520ms cubic-bezier(0.34, 1.56, 0.64, 1)'
    container.style.transform = ''
  }
  container.addEventListener('wheel', onWheel, { passive: false })
  container.addEventListener('pointerdown', onDown)
  if (onZoom) {
    // 브라우저가 화면을 확대하지 않게
    container.style.touchAction = 'none'
    for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel'] as const) container.addEventListener(type, onPinch, { passive: false })
  }
  return () => {
    for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel'] as const) container.removeEventListener(type, onPinch)
    container.removeEventListener('wheel', onWheel)
    container.removeEventListener('pointerdown', onDown)
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', onUp)
  }
}
