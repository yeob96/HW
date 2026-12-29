import { type ExpressionSpecification, type GeoJSONSource, type LngLat, type Map as MapLibreMap, Marker, type PaddingOptions } from 'maplibre-gl'
import { type Ref, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { ApiError, type ComplexSummary, fetchComplexDongs, fetchComplexParcels, fetchRoadTraffic, fetchRoute } from '../api/client'
import { formatMinutes } from '../utils/commute'
import { useLoad } from '../utils/useLoad'
import { ISO_MAP_BG, type IsoMapHandle, createIsoMap, type OrbitState } from './createIsoMap'
import { countByRegion } from './isoCounts'
import { IsoHoverTag } from './IsoHoverTag'
import { IsoSea } from './IsoSea'
import { isEmdMap, isLabelHiddenMap, isNearMap, metersPerPx } from './mapScale'
import { type DongLabels, addDongLabels } from './dongLabels'
import { type FocusSpot, TiltShift } from './TiltShift'
import { type StationPillars, addStationPillars } from './stationPillars'
import { showPickedBorder } from './pickedBorder'
import { borderOf, outerBorder } from '../utils/geoShape'
import { type Traffic, addTraffic } from './trafficLayer'
import { type WorkPin, createWorkPin, drawWorkRoute } from './workRoute'
import { MapScaleBar } from './MapScaleBar'
import { miniatureOn, useMapViewStore } from '../store/mapViewStore'
import { useEffectiveTheme } from '../store/themeStore'
import { ISO_PITCH, type IsoPick, type IsoRegions, fitKorea, slabShift, slabTopPx } from './isoMap'

/** 지금 보이는 범위 — 움직임이 멈출 때마다 (아파트 시세는 확대했을 때 보이는 시군구만 받는다) */
export interface MapViewport {
  /** [서, 남, 동, 북] */
  bounds: [number, number, number, number]
  center: { lat: number; lng: number }
  /** 축척 2.5km/5km 이하로 확대했는지 */
  near: boolean
}

/** 지도 위 버튼 대신 바깥 메뉴에서 쓸 조작 — externalControls 와 같이 (아파트 시세 설정 메뉴) */
export interface ComplexMapControls {
  zoomIn(): void
  zoomOut(): void
  setRail(on: boolean): void
  /** 전국 보기로 스르륵 */
  home(): void
  /** 그 시도가 꽉 차게 스르륵 (시도를 누른 화면) */
  showSido(name: string): void
  /** 그 좌표가 든 시군구를 누른 것처럼 스르륵 (cityPadding 만큼 비우고) */
  showCity(lng: number, lat: number): void
  /** 시 코드로 그 시군구 (IsoPick.code) — 나머지는 showCity 와 같다 */
  showRegion(code: string, padding?: PaddingOptions): void
  /** 그 상자가 꽉 차게 스르륵 (padding, 안 주면 cityPadding 만큼 비우고) — 시군구 안의 동 하나, 내 목록 전체 */
  showBox(box: [number, number, number, number], padding?: PaddingOptions): void
  /**
   * 단지 하나를 크게 — padding 으로 비운 자리(양옆 창 사이) 가운데에 둔다. orbit 이면 다 옮긴 뒤 단지를 가운데 두고 카메라가 빙 돈다.
   * id 를 주면 그 단지 대지(필지) 전체가 — 돌아도 — 다 보이게 맞춘다 (대지를 아직 안 받았으면 받아서 다시 맞춘다)
   */
  showComplex(lng: number, lat: number, padding: PaddingOptions, orbit?: boolean, id?: string): void
  /** 크게 보던 단지를 새로 비운 자리로 — 돌던 방향과 멈춰 둔 것은 그대로 (휴대폰에서 단지 창을 끝까지 내리고 올릴 때) */
  reframe(padding: PaddingOptions): void
  /** 돌던 카메라를 멈춘다 — restore 면 돌기 전 방향으로 되돌린다 */
  stopOrbit(restore?: boolean): void
  /** 도는 카메라를 사람이 멈추고(true) 이어서 돌리기(false) */
  pauseOrbit(paused: boolean): void
  /** 돌기를 멈추고 북쪽이 위로 오게 되돌린다 */
  faceNorth(): void
  /** 지도가 가려지는 동안(휴대폰에서 단지 창을 위까지 펼침) 잠깐 멈추기 */
  coverOrbit(covered: boolean): void
  /** 도는 카메라의 상태(꺼짐·도는 중·멈춤)를 지금 것부터 알린다. 돌려준 함수로 그만 듣는다 */
  onOrbit(listener: (state: OrbitState) => void): () => void
  /** 지도가 도는 동안 방향(도)을 계속 알린다 — 나침반. 돌려준 함수로 그만 듣는다 */
  onRotate(listener: (bearing: number) => void): () => void
}

/** 색 점 — 내 목록(관심·내 집)이나 공매 물건 자리 */
export interface MapPin {
  key: string
  lng: number
  lat: number
  label: string
  color: string
  /** 같은 자리에 겹친 수 — 둘 이상이면 점 안에 숫자를 적는다 */
  count?: number
  /** 어림한 자리 (읍면동 가운데) — 속이 빈 점 */
  approx?: boolean
}

interface ComplexMapProps {
  complexes: ComplexSummary[]
  center: { lat: number; lng: number }
  selectedId?: string | null
  onSelect?: (id: string) => void
  /** 다니는 곳 위치 — 누르면 고른 단지(place)에서 거기까지 자차 길과 걸리는 시간을 보인다 */
  workplace?: { name: string; lat: number; lng: number } | null
  /** 마커 위 숫자: 기본은 실거래 중앙가, JEV 는 점수 */
  label?: (c: ComplexSummary) => string
  className?: string
  /** 처음에는 전국이 다 보이게 연다 — 이후 center 가 바뀔 때(지역·단지를 고를 때)만 그쪽으로 간다 */
  startWide?: boolean
  /** center 가 바뀌면 이 배율로 날아간다 (기본 13 — 동네가 보이게). 아파트 시세는 단지를 고르면 16 (축척 0·50m·100m) */
  centerZoom?: number
  /** 손으로 지도를 움직이기 시작할 때 — 고른 단지를 풀어 요약 카드를 닫는다 (공매 지도처럼) */
  onUserMove?: () => void
  /** 히트맵·구역 단지 수에 쓸 좌표 — 주지 않으면 complexes. 아파트 시세는 전국 단지 좌표를 준다 (목록은 고른 시군구뿐) */
  heatPoints?: readonly [number, number][]
  /** 판을 단지 수만큼 주황으로 칠할지 (기본 true). 아파트 시세는 끈다 — 받아 둔 시군구가 적어 칠해도 듬성듬성. 구역 단지 수 이름표는 그대로 */
  heat?: boolean
  /** 구역을 눌렀을 때 (지도는 그 구역에 맞춰 옮긴 뒤) — 아파트 시세는 시군구를 누르면 그 시군구 단지로 바꾼다 */
  onRegionClick?: (pick: IsoPick, at: LngLat) => void
  /** 확대·축소·2D/3D·노선도 버튼을 지도 위에 두지 않는다 — ref 로 받은 ComplexMapControls 를 화면 메뉴가 쓴다 */
  externalControls?: boolean
  ref?: Ref<ComplexMapControls>
  /** 마우스를 올린 구역 이름표 자리 — 기본은 왼쪽 위. 지도 위에 검색창을 띄우면 그 아래로 */
  hoverTagClassName?: string
  /**
   * 확대했을 때(축척 2.5km/5km 이하) 동네까지 — 읍면동 경계를 긋고 지명(시·읍·면·동)을 한글로 (상세 화면 위치 지도처럼).
   * 기본은 경계는 1km/2km 이하부터, 지명은 없음
   */
  nearDetail?: boolean
  /** 움직임이 멈출 때마다 (처음 뜰 때도) 지금 보이는 범위 */
  onViewport?: (v: MapViewport) => void
  /** 손으로 확대·축소·이동하지 못하게 (끌면 튕겨 돌아온다) — createIsoMap locked. 휠을 아래로 굴리면 onWheelOut */
  locked?: boolean
  /** locked 와 함께 — 크게 보는 물건을 제자리에 붙잡아 둔 채 휠·두 손가락으로 확대·축소만 (추천 넘겨 보기) — createIsoMap held */
  held?: boolean
  onWheelOut?: () => void
  /** 시군구를 눌러 맞출 때 띄울 여백 (왼쪽 목록 창 자리) */
  cityPadding?: () => number | PaddingOptions
  /**
   * 가격 라벨을 지도에 늘어놓지 않는다 — 목록에 마우스를 올린 단지(previewId)와 고른 단지에만 공매 지도와 같은 핀
   * (점 · 얇은 세로선 · 위에 가격)을 꽂는다 (아파트 시세)
   */
  pinsOnly?: boolean
  previewId?: string | null
  /** 이미 고른 시군구 안을 눌렀을 때 그 자리 (아파트 시세: 그 동으로) */
  onInsideClick?: (at: LngLat) => void
  /** 마우스를 올린 구역 이름표 — 끄면 화면이 따로 띄운다 (아파트 시세: 시군구 안에서는 동 이름표). 기본 true */
  hoverTag?: boolean
  /**
   * 고른 시군구 안의 칸(행정동) — 시군구를 누를 때처럼 마우스를 올리면 칸이 주황으로 밝아지고, 누르면 onSubAreaClick.
   * 판 윗면 높이에 맞춰 그린다 (그동안 판은 띄우지 않는다). properties: code, name
   */
  subAreas?: GeoJSON.FeatureCollection | null
  /** 들어가 있는 칸 — 짙은 주황 테두리 */
  subAreaSelected?: string | null
  /** 고른 시도(이름)·시군구(코드) — 읍면동까지 셋 가운데 지금 고른 가장 좁은 곳 하나만 테두리를 짙게 긋는다 */
  pickedSido?: string | null
  pickedSgg?: string | null
  onSubAreaHover?: (code: string | null) => void
  onSubAreaClick?: (code: string) => void
  /**
   * 가까이 확대하면(축척 1km/2km 이하) 단지를 점 대신 대지 모양(필지 경계)으로 붉게 칠한다 — 아파트 시세.
   * 화면 안 단지의 필지를 서버(브이월드)에서 받아 온다. 고른 단지·목록에 마우스를 올린 단지는 더 진하게
   */
  parcels?: boolean
  /** 지도에서 단지 대지에 마우스를 올리거나 내릴 때 (아파트 시세: 왼쪽 목록에서 그 단지를 밝힌다) */
  onParcelHover?: (id: string | null) => void
  /** 단지 대지를 눌렀을 때 — 주면 그 자리의 동 칸·구역 클릭은 하지 않는다 */
  onParcelClick?: (id: string) => void
  /**
   * 지도가 움직이기 시작할 때 true, 움직임이 끝나면 false — 화면이 '불러오는 중'을 띄운다. 보던 단지를 도는 움직임은 알리지 않는다.
   * 다 그려질 때(idle)까지는 기다리지 않는다: 처음 가는 동네를 확대하면 숲·건물·길 타일을 해석하느라 몇 초 걸려
   * 막이 4~5초씩 떠 있었다. 숲·건물·길은 막을 걷은 뒤 채워진다
   */
  onBusy?: (busy: boolean) => void
  /** 지도와 구역 경계를 다 받아 옮기기(ComplexMapControls)를 부를 수 있을 때 한 번 */
  onReady?: (iso: IsoRegions) => void
  /** 늘 보이는 색 점 — 누르면 onPin. activePins 에 든 것은 이름표도 */
  pins?: MapPin[]
  activePins?: readonly (string | null)[]
  onPin?: (key: string) => void
  /** 핀에 마우스를 올리거나 내릴 때 */
  onPinHover?: (key: string | null) => void
  /** 구역 이름표의 건수 — 시군구·시도 코드마다. 안 주면 좌표(heatPoints·complexes)를 세어 쓴다 */
  regionCounts?: ReadonlyMap<string, number>
  /** 구역 이름표의 단위 */
  unit?: string
  /** 단지가 아닌 고른 곳 — 단지를 고른 것처럼 둘레를 흐리게 하고 차·역 기둥을 띄운다 */
  place?: { lng: number; lat: number } | null
  /** 지도를 눌러도 구역으로 옮기지 않고, 구역을 띄우지도 않는다 (내 목록의 물건을 보는 동안) */
  frozen?: boolean
}

/** 고른 시군구 안의 칸(행정동) 층 */
const SUB_SOURCE = 'apt-sub-area'
const SUB_FILL = 'apt-sub-area-fill'
const SUB_LINE = 'apt-sub-area-line'
const SUB_HI = 'apt-sub-area-hi'

/** 단지 대지(필지 경계) 층 */
const PARCEL_SOURCE = 'apt-parcel'
const PARCEL_FILL = 'apt-parcel-fill'
const PARCEL_LINE = 'apt-parcel-line'
const PARCEL_COLOR = '#dc2626'
/** 강조한 대지 — 고른 단지·목록에 마우스를 올린 단지·지도에서 마우스를 올린 대지 */
const PARCEL_STRONG = '#ef4444'
const PARCEL_STRONG_LINE = '#fecaca'
/** 받아 둔 단지 대지 — 지도를 다시 열어도 다시 묻지 않는다 (null: 칠할 필지가 없는 단지) */
const parcelCache = new Map<string, GeoJSON.Geometry | null>()

/**
 * 단지를 크게 볼 자리 — 대지(필지)가 있으면 대지 가운데를 중심으로, 대지 꼭짓점 중 가장 먼 점까지를 반지름으로 한 정사각형.
 * 카메라가 돌아도(어느 방향이든) 대지가 다 들어온다. 작은 단지는 예전처럼 둘레 약 150m 는 보이게, 대지가 없으면 그 150m 상자
 */
function complexView(lng: number, lat: number, geometry: GeoJSON.Geometry | null | undefined): { box: [number, number, number, number]; center: [number, number] } {
  const small: [number, number, number, number] = [lng - 0.0018, lat - 0.0014, lng + 0.0018, lat + 0.0014]
  const points: number[][] = []
  const walk = (c: unknown): void => {
    if (Array.isArray(c) && typeof c[0] === 'number') points.push(c as number[])
    else if (Array.isArray(c)) c.forEach(walk)
  }
  if (geometry && 'coordinates' in geometry) walk(geometry.coordinates)
  if (points.length === 0) return { box: small, center: [lng, lat] }
  const xs = points.map((p) => p[0])
  const ys = points.map((p) => p[1])
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2
  const kx = Math.cos((cy * Math.PI) / 180)
  // 가운데에서 가장 먼 꼭짓점까지 (경도는 위도만큼 줄여 위도 단위로) — 여유 8%
  const r = Math.max(...points.map((p) => Math.hypot((p[0] - cx) * kx, p[1] - cy))) * 1.08
  const box: [number, number, number, number] = [
    Math.min(cx - r / kx, small[0]),
    Math.min(cy - r, small[1]),
    Math.max(cx + r / kx, small[2]),
    Math.max(cy + r, small[3]),
  ]
  return { box, center: [cx, cy] }
}
/** 이 층들이 아래부터 차례로 붙어 있는지 — 이미 제자리면 옮기지 않는다 (옮기면 지도가 글자 자리까지 다시 잡는다) */
function stacked(m: MapLibreMap, ids: string[]): boolean {
  const order = m.getLayersOrder()
  const at = order.indexOf(ids[0])
  return at >= 0 && ids.every((id, i) => order[at + i] === id)
}
/** 붙잡은 지도에서 단지 둘레가 이보다 작으면(px) 멀리 본 것으로 친다 */
const HELD_NEAR_PX = 44
/** 다음 물건으로 옮기는 동안 가리는 시간 (ms) — 조각을 다 받으면 걷되 이만큼은 가리고, 늦어도 이만큼이면 걷는다 */
const VEIL_MIN_MS = 450
const VEIL_MAX_MS = 2500
/** 가린 동안 얼른 옮긴다 */
const HELD_MOVE_MS = 200
/** 또렷하게 둘 건물 높이 (m) — 아파트 30층쯤 */
const FOCUS_TALL_M = 90

/** 크게 보여 주는 단지가 화면에서 차지하는 타원 — 대지를 둘러싼 원이 기울어 보이는 모양에 건물 높이만큼 위로 늘린다 */
function focusSpot(map: MapLibreMap, view: { box: [number, number, number, number]; center: [number, number] }): FocusSpot | null {
  const perPx = metersPerPx(map)
  if (!perPx) return null
  const at = map.project(view.center)
  const r = ((view.box[3] - view.center[1]) * 110_990) / perPx
  const tilt = (ISO_PITCH * Math.PI) / 180
  const tall = (FOCUS_TALL_M / perPx) * Math.sin(tilt)
  return { x: Math.round(at.x), y: Math.round(at.y - slabTopPx() - tall / 2), rx: Math.round(r), ry: Math.round(r * Math.cos(tilt) + tall / 2) }
}
/** 서버에 브이월드 키가 없다는 답을 받았으면 이 접속 동안은 더 묻지 않는다 (받아 둔 것만 칠한다) */
let parcelsOff = false

/** 억 단위 짧은 가격 라벨 (예: 12.3억) */
function eokLabel(manwon: number): string {
  return `${(manwon / 10000).toFixed(1)}억`
}

/**
 * 단지 마커 지도 — 공매 지도와 같은 아이소메트릭 판 위에 가격 라벨을 띄운다 (createIsoMap).
 * 마커가 수백 개라 DOM 마커로 충분하다 — 수천 개가 되면 GeoJSON 레이어로 바꾼다.
 * 공매 지도처럼 멀리서는(축척 20km 이상) 가격 라벨 대신 시 판을 단지 수만큼 짙은 주황으로(히트맵) — 고른 단지·다니는 곳은 늘 보인다.
 * 확대하면(5km 이하) 숲·강을 칠하고 판 밖은 바다색.
 */
export function ComplexMap({ complexes, center, selectedId, onSelect, workplace, label, className, startWide, onRegionClick, centerZoom = 13, onUserMove, heatPoints, heat: paintHeat = true, externalControls, ref, hoverTagClassName, nearDetail, onViewport, locked, held = false, onWheelOut, cityPadding, pinsOnly, previewId, onInsideClick, hoverTag = true, subAreas, subAreaSelected, pickedSido, pickedSgg, onSubAreaHover, onSubAreaClick, parcels, onParcelHover, onParcelClick, onBusy, onReady, pins, activePins, onPin, onPinHover, regionCounts, unit = '단지', place, frozen = false }: ComplexMapProps) {
  const rootRef = useRef<HTMLDivElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const handleRef = useRef<IsoMapHandle | null>(null)
  const markersRef = useRef<Marker[]>([])
  const pinsRef = useRef(new Map<string, { marker: Marker; pin: MapPin }>())
  const onSelectRef = useRef(onSelect)
  const onRegionRef = useRef(onRegionClick)
  const centerZoomRef = useRef(centerZoom)
  const onUserMoveRef = useRef(onUserMove)
  const onViewportRef = useRef(onViewport)
  const onWheelOutRef = useRef(onWheelOut)
  const cityPaddingRef = useRef(cityPadding)
  const onInsideClickRef = useRef(onInsideClick)
  const onBusyRef = useRef(onBusy)
  const onReadyRef = useRef(onReady)
  const onPinRef = useRef(onPin)
  const onPinHoverRef = useRef(onPinHover)
  const frozenRef = useRef(frozen)
  const orbitRef = useRef({ state: 'off' as OrbitState, listeners: new Set<(state: OrbitState) => void>() })
  /** 그 화면 좌표에 고른 시군구의 칸(동)이 있는지 — 있으면 지도 판(시) 클릭은 칸에 맡긴다. 칸을 그린 뒤 채운다 */
  const subAtRef = useRef<((point: { x: number; y: number }) => boolean) | null>(null)
  /** 그 화면 좌표의 단지 대지 id — 대지를 그린 뒤 채운다 */
  const parcelAtRef = useRef<((point: { x: number; y: number }) => string | null) | null>(null)
  const onParcelClickRef = useRef(onParcelClick)
  const selectedRef = useRef(selectedId)
  /**
   * 손으로 움직여 고른 단지를 풀면 화면은 center 를 고른 단지에서 지역으로 되돌린다 — 그 한 번은 날아가지 않는다
   * (사용자가 옮긴 자리 그대로). 다시 단지를 고르면 그때는 날아간다
   */
  const holdCenterRef = useRef(false)
  /**
   * 처음 연 전국 보기에서 벗어났는지 — 손으로 옮기거나, 구역을 누르거나, 화면이 시도·시군구·동·단지로 옮기면 true, 전국(home)으로 돌아가면 false.
   * 창 크기가 바뀔 때 false 일 때만 나라를 다시 꽉 맞춘다 (예전에는 목록·지역 창으로 옮긴 것을 몰라 단지를 보다가도 전국으로 튀었다)
   */
  const touchedRef = useRef(false)
  const [hover, setHover] = useState<IsoPick | null>(null)
  const [iso, setIso] = useState<IsoRegions | null>(null)
  const [map, setMap] = useState<MapLibreMap | null>(null)
  /** 단지 대지를 칠할 만큼 확대했는지 (축척 1km/2km 이하) — 그때는 핀 대신 대지를 진하게 */
  const [parcelsShown, setParcelsShown] = useState(false)
  /** 대지를 새로 받을 때마다 올린다 — 핀을 다시 고른다 */
  const [parcelTick, setParcelTick] = useState(0)
  const [sea, setSea] = useState(false)
  /** 라벨을 숨길 만큼 넓게 봤는지 — 처음 전국으로 열면 숨긴 채로 */
  const [far, setFar] = useState(!!startWide)
  // 전국으로 열었다면 처음 중심은 건너뛴다 — 사용자가 지역·단지를 고른 뒤부터 따라간다
  // (개발 모드 StrictMode 는 effect 를 두 번 돌리므로 한 번 쓰고 버리는 표시 대신 처음 중심과 비교한다)
  const initialCenter = useRef<string | null>(startWide ? `${center.lat},${center.lng}` : null)

  /** 단지로 옮기기 번호 — 대지를 받는 동안 다른 곳으로 옮기면(닫기·다른 단지·시군구) 받은 뒤 다시 맞추지 않는다 */
  const showSeqRef = useRef(0)
  /** 지금 크게 보여 주는 단지를 다시 맞추는 일 — 2D/3D 를 바꾸면 기울기가 달라져 단지가 창 뒤로 밀리므로. 다른 곳으로 옮기면 비운다 */
  const refitRef = useRef<((padding?: PaddingOptions) => void) | null>(null)
  /** 창에 가리지 않는 자리 — 단지를 둔 곳 */
  const roomRef = useRef<PaddingOptions>({ top: 24, bottom: 24, left: 24, right: 24 })
  /** 다니는 곳까지 길을 보는 중이면 — 길이 다 보이게 맞춘다. 다시 맞출 일이 생기면 단지 대신 이것을 */
  const frameRouteRef = useRef<(() => void) | null>(null)
  const trafficRef = useRef<Traffic | null>(null)
  const pillarsRef = useRef<StationPillars | null>(null)
  /** 크게 보여 주는 단지의 자리 — 미니어처 효과가 이 둘레만 또렷하게 둔다 */
  const focusRef = useRef<ReturnType<typeof complexView> | null>(null)
  /** 화면에서 그 자리 — 단지에 다 오기 전과 떠난 뒤에는 null */
  const [spot, setSpot] = useState<FocusSpot | null>(null)
  /** 단지를 새 자리로 옮기는 중 — 그동안 흐림만 걷는다 (차·기둥은 그대로) */
  const [reframing, setReframing] = useState(false)
  /** held — 다음 물건으로 옮기는 동안 지도를 가린다. 지도 조각을 받기 전의 빈 바탕이 번쩍이지 않게 */
  const [veiled, setVeiled] = useState(false)
  const veilTimer = useRef<ReturnType<typeof setInterval>>(undefined)
  useEffect(() => () => clearInterval(veilTimer.current), [])
  const leaveComplex = () => {
    showSeqRef.current++
    refitRef.current = null
    focusRef.current = null
    setSpot(null)
    useMapViewStore.getState().setMiniatureAway(false)
  }
  useImperativeHandle(
    ref,
    () => ({
      zoomIn: () => handleRef.current?.zoomBy(1),
      zoomOut: () => handleRef.current?.zoomBy(-1),
      setRail: (on) => handleRef.current?.setRail(on),
      // 전국으로 돌아가면 다시 '전국 보기' — 창 크기가 바뀌면 나라를 다시 꽉 맞춘다
      home: () => {
        leaveComplex()
        touchedRef.current = false
        handleRef.current?.home()
      },
      // 시도·시군구·동·단지로 옮기면 '전국 보기'가 아니다 — 창 크기가 바뀌어도 전국으로 되돌리지 않는다
      showSido: (name) => {
        leaveComplex()
        touchedRef.current = true
        void handleRef.current?.fitSido(name)
      },
      showCity: (lng, lat) => {
        leaveComplex()
        touchedRef.current = true
        void handleRef.current?.fitCityAt(lng, lat)
      },
      showRegion: (code, padding) => {
        leaveComplex()
        touchedRef.current = true
        void handleRef.current?.fitCity(code, undefined, padding)
      },
      showBox: (box, padding) => {
        leaveComplex()
        touchedRef.current = true
        handleRef.current?.fitBox(box, 900, padding)
      },
      showComplex: (lng, lat, padding, orbit, id) => {
        const seq = ++showSeqRef.current
        touchedRef.current = true
        roomRef.current = padding
        // 앞 물건을 확대·축소하느라 걷어 둔 미니어처를 다시
        useMapViewStore.getState().setMiniatureAway(false)
        if (held) {
          setVeiled(true)
          clearInterval(veilTimer.current)
          const from = Date.now()
          veilTimer.current = setInterval(() => {
            const waited = Date.now() - from
            if ((waited < VEIL_MIN_MS || !handleRef.current?.map.areTilesLoaded()) && waited < VEIL_MAX_MS) return
            clearInterval(veilTimer.current)
            setVeiled(false)
          }, 60)
        }
        const go = (geometry: GeoJSON.Geometry | null | undefined, again = false, slide = false) => {
          const view = complexView(lng, lat, geometry)
          // 미니어처 효과는 이 단지에 다 와서 멈춘 뒤에 켠다 — 옮기기를 시작하며 앞 움직임이 끝났다고 알리는 것(moveend)은 듣지 않게, 자리는 시작한 뒤에 적는다
          focusRef.current = null
          if (!again) setSpot(null)
          handleRef.current?.fitBox(view.box, slide ? 700 : again ? 450 : held ? HELD_MOVE_MS : 900, roomRef.current, slide)
          if (orbit) handleRef.current?.orbit(view.center[0], view.center[1], again)
          focusRef.current = view
        }
        refitRef.current = (next) => {
          if (next) roomRef.current = next
          if (frameRouteRef.current) frameRouteRef.current()
          else go(id ? parcelCache.get(id) : null, true, next != null)
        }
        const cached = id ? parcelCache.get(id) : null
        go(cached)
        // 대지를 아직 안 받았으면 받아서 — 그동안 다른 곳으로 옮기지 않았으면 — 대지가 다 보이게 다시 맞춘다
        if (id && !parcelCache.has(id) && !parcelsOff) {
          fetchComplexParcels([id])
            .then((r) => {
              for (const p of r.parcels) parcelCache.set(p.id, p.geometry)
              const geometry = parcelCache.get(id)
              if (geometry && seq === showSeqRef.current) go(geometry, true)
            })
            .catch(() => {})
        }
      },
      reframe: (padding) => {
        if (!refitRef.current) return
        setReframing(true)
        refitRef.current(padding)
      },
      stopOrbit: (restore) => {
        leaveComplex()
        handleRef.current?.stopOrbit(restore)
      },
      pauseOrbit: (paused) => handleRef.current?.pauseOrbit(paused),
      faceNorth: () => handleRef.current?.faceNorth(),
      coverOrbit: (covered) => {
        handleRef.current?.coverOrbit(covered)
        trafficRef.current?.cover(covered)
      },
      onOrbit: (listener) => {
        const { state, listeners } = orbitRef.current
        listeners.add(listener)
        listener(state)
        return () => listeners.delete(listener)
      },
      onRotate: (listener) => {
        const m = handleRef.current?.map
        if (!m) return () => {}
        const tell = () => listener(m.getBearing())
        tell()
        m.on('rotate', tell)
        return () => m.off('rotate', tell)
      },
    }),
    [held],
  )

  useEffect(() => {
    onSelectRef.current = onSelect
    onRegionRef.current = onRegionClick
    centerZoomRef.current = centerZoom
    onUserMoveRef.current = onUserMove
    onViewportRef.current = onViewport
    onWheelOutRef.current = onWheelOut
    cityPaddingRef.current = cityPadding
    onInsideClickRef.current = onInsideClick
    onBusyRef.current = onBusy
    onReadyRef.current = onReady
    onPinRef.current = onPin
    onPinHoverRef.current = onPinHover
    frozenRef.current = frozen
    selectedRef.current = selectedId
    // 단지를 새로 고르면 날아가야 한다 — 남은 멈춤 표시는 지운다 (이 효과가 아래 center 효과보다 먼저 돈다)
    if (selectedId != null) holdCenterRef.current = false
  }, [onSelect, onRegionClick, centerZoom, onUserMove, onViewport, onWheelOut, cityPadding, onInsideClick, onBusy, onReady, onPin, onPinHover, frozen, selectedId])

  useEffect(() => {
    const pinMarkers = pinsRef.current
    if (!containerRef.current) return
    const handle = createIsoMap(
      containerRef.current,
      { ...(startWide ? { center: [127.8, 36.0] as [number, number], zoom: 6.3 } : { center: [center.lng, center.lat] as [number, number], zoom: 13 }), zoomDetail: true, externalControls, locked, held, onWheelOut: () => onWheelOutRef.current?.(), cityPadding: () => cityPaddingRef.current?.() ?? 40, onInsideClick: (at) => onInsideClickRef.current?.(at), ...(nearDetail ? { emdNear: true, placeLabels: 'near' as const, streets: true } : {}), onSea: setSea, onHover: setHover, onReady: setIso, focusOnClick: true, claimsClick: (point) => frozenRef.current || (subAtRef.current?.(point) ?? false) || (onParcelClickRef.current != null && parcelAtRef.current?.(point) != null), onRegionClick: (pick, at) => {
          // 구역을 눌러 옮겼으면 더는 "전국 보기"가 아니다 — 창 크기가 바뀌어도 전국으로 되돌리지 않는다
          touchedRef.current = true
          onRegionRef.current?.(pick, at)
        },
        onUserMove: () => {
          if (onUserMoveRef.current && selectedRef.current != null) holdCenterRef.current = true
          onUserMoveRef.current?.()
        },
        onOrbit: (state) => {
          orbitRef.current.state = state
          for (const listener of orbitRef.current.listeners) listener(state)
        },
        onPickedZoom: () => useMapViewStore.getState().setMiniatureAway(true),
        onViewChange: () => refitRef.current?.(),
      },
    )
    handleRef.current = handle
    const onMoveEnd = () => {
      setFar(isLabelHiddenMap(handle.map))
      const b = handle.map.getBounds()
      const c = handle.map.getCenter()
      onViewportRef.current?.({ bounds: [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()], center: { lat: c.lat, lng: c.lng }, near: isNearMap(handle.map) })
    }
    handle.map.on('moveend', onMoveEnd)
    // 공매 지도와 같은 기준 — 네모 범위 대신 실제 땅 끝점으로 맞춰 나라가 화면을 꽉 채운다.
    // 지도 크기가 정해진 뒤(load)에 한 번 더 맞춘다 — 그 전에는 컨테이너 크기가 덜 잡혀 한쪽이 잘린다
    const fitWide = () => fitKorea(handle.map)
    if (startWide) fitWide()
    // 아직 전국 그대로인지 — 사용자가 지도를 움직이거나(originalEvent 가 있는 이동) 지역·단지를 고르면 끝
    const stillWide = () => startWide && initialCenter.current != null && !touchedRef.current
    touchedRef.current = false
    const onUserMove = (e: { originalEvent?: unknown }) => {
      if (e.originalEvent) touchedRef.current = true
    }
    handle.map.on('movestart', onUserMove)
    // 움직이는 동안만 — 다 그려질 때(idle)까지 기다리지 않는다 (onBusy 설명)
    handle.map.on('movestart', (e) => {
      if (!('quiet' in e)) onBusyRef.current?.(true)
    })
    handle.map.on('moveend', () => onBusyRef.current?.(false))
    // 화면(창·패널) 크기가 바뀌면 지도는 줌을 그대로 둬 나라가 잘린다 — 전국 보기 중이면 다시 맞춘다
    handle.map.on('resize', () => {
      if (stillWide()) fitWide()
    })
    handle.map.once('load', () => {
      if (stillWide()) {
        handle.map.resize()
        fitWide()
      }
      setMap(handle.map)
      onMoveEnd()
    })
    return () => {
      handle.destroy()
      useMapViewStore.getState().setMiniatureAway(false)
      pinMarkers.clear()
      handleRef.current = null
      setMap(null)
    }
    // 지도는 한 번만 만든다. 중심 이동은 아래 effect 가 한다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (map && iso) onReadyRef.current?.(iso)
  }, [map, iso])

  useEffect(() => {
    const key = `${center.lat},${center.lng}`
    if (initialCenter.current === key) return
    initialCenter.current = null
    if (holdCenterRef.current) {
      holdCenterRef.current = false
      return
    }
    handleRef.current?.map.flyTo({ center: [center.lng, center.lat], zoom: centerZoomRef.current, duration: 700 })
  }, [center.lat, center.lng])

  useEffect(() => {
    const handle = handleRef.current
    if (!handle) return
    for (const m of markersRef.current) {
      handle.untrack(m)
      m.remove()
    }
    markersRef.current = []

    const add = (el: HTMLElement, lng: number, lat: number) => {
      const marker = new Marker({ element: el }).setLngLat([lng, lat]).addTo(handle.map)
      handle.track(marker, lng, lat)
      markersRef.current.push(marker)
    }

    for (const c of complexes) {
      if (c.lat == null || c.lng == null) continue
      if (pinsOnly) {
        // 핀만 — 마우스를 올린 단지·고른 단지. 대지를 칠해 보이는 단지는 핀 대신 대지를 진하게 (아래 단지 대지)
        if (c.id !== previewId && c.id !== selectedId) continue
        if (parcelsShown && parcelCache.get(c.id)) continue
        const pin = createPin(label ? label(c) : eokLabel(c.stats.price), `${c.aptNm} ${formatManwonShort(c.stats.price)}`)
        pin.style.zIndex = c.id === previewId ? '45' : '40'
        add(pin, c.lng, c.lat)
        continue
      }
      const el = document.createElement('button')
      const selected = c.id === selectedId
      el.type = 'button'
      el.title = `${c.aptNm} (${c.umdNm})`
      if (selected) el.style.zIndex = '30'
      else el.dataset.price = '1' // 넓게 볼 때 숨길 라벨
      el.className = [
        'cursor-pointer rounded-md px-1.5 py-0.5 text-[11px] leading-4 font-semibold whitespace-nowrap shadow-sm transition-colors',
        selected
          ? 'bg-orange-600 text-white ring-2 ring-orange-700 dark:bg-orange-500 dark:ring-orange-400'
          : c.approximateLocation
            ? 'border border-dashed border-neutral-400 bg-white/80 text-neutral-500 hover:bg-white dark:border-neutral-500 dark:bg-neutral-800/80 dark:text-neutral-300'
            : 'bg-white text-neutral-800 ring-1 ring-neutral-300 hover:bg-orange-50 dark:bg-neutral-800 dark:text-neutral-100 dark:ring-neutral-600 dark:hover:bg-neutral-700',
      ].join(' ')
      el.textContent = label ? label(c) : eokLabel(c.stats.price)
      el.addEventListener('click', (e) => {
        e.stopPropagation()
        onSelectRef.current?.(c.id)
      })
      add(el, c.lng, c.lat)
    }
  }, [complexes, selectedId, label, map, pinsOnly, previewId, parcelsShown, parcelTick])

  // 색 점 — 바뀐 것만 새로 꽂는다 (수백 개라 마우스를 올릴 때마다 다 다시 만들면 끊긴다)
  useEffect(() => {
    const handle = handleRef.current
    if (!handle) return
    const have = pinsRef.current
    const next = new Map((pins ?? []).map((p) => [p.key, p]))
    for (const [key, { marker, pin }] of have) {
      const p = next.get(key)
      if (p && samePin(p, pin)) continue
      handle.untrack(marker)
      marker.remove()
      have.delete(key)
    }
    for (const [key, pin] of next) {
      if (have.has(key)) continue
      const el = createDot(pin)
      el.addEventListener('click', (e) => {
        e.stopPropagation()
        onPinRef.current?.(key)
      })
      el.addEventListener('mouseenter', () => onPinHoverRef.current?.(key))
      el.addEventListener('mouseleave', () => onPinHoverRef.current?.(null))
      const marker = new Marker({ element: el }).setLngLat([pin.lng, pin.lat]).addTo(handle.map)
      handle.track(marker, pin.lng, pin.lat)
      have.set(key, { marker, pin })
    }
  }, [pins, map])
  // 고르거나 목록에서 마우스를 올린 점은 크게, 이름표와 함께
  useEffect(() => {
    for (const [key, { marker }] of pinsRef.current) {
      const el = marker.getElement()
      const active = activePins?.includes(key) ?? false
      el.toggleAttribute('data-active', active)
      el.style.zIndex = active ? '46' : '42'
    }
  }, [activePins, pins, map])

  // 넓게 보면 가격 라벨은 숨기고 히트맵만 (고른 단지는 그대로)
  useEffect(() => {
    for (const m of markersRef.current) {
      const el = m.getElement()
      if (el.dataset.price) el.style.visibility = far ? 'hidden' : 'visible'
    }
  }, [far, complexes, selectedId, label, map])

  // 히트맵 점 — 따로 주면 그것(전국), 아니면 지도에 띄운 단지
  const heat = useMemo(
    () => heatPoints ?? complexes.flatMap((c) => (c.lat != null && c.lng != null ? [[c.lng, c.lat] as [number, number]] : [])),
    [heatPoints, complexes],
  )
  useEffect(() => {
    handleRef.current?.setHeat(paintHeat ? (heat as [number, number][]) : [])
  }, [heat, paintHeat, map])

  useEffect(() => {
    if (map && iso) handleRef.current?.setNoLift(!!subAreas || frozen)
  }, [map, iso, subAreas, frozen])

  // 고른 시군구 안의 칸 — 판 윗면 높이에 맞춘 채움(마우스 찾기·밝히기)·테두리·강조 테두리. 칸이 있는 동안은 판을 띄우지 않는다
  const subHoverRef = useRef<string | null>(null)
  const subSelectedRef = useRef<string | null>(null)
  const onSubHoverRef = useRef(onSubAreaHover)
  const onSubClickRef = useRef(onSubAreaClick)
  useEffect(() => {
    onSubHoverRef.current = onSubAreaHover
    onSubClickRef.current = onSubAreaClick
  }, [onSubAreaHover, onSubAreaClick])
  const paintSub = (m: MapLibreMap) => {
    if (!m.getLayer(SUB_FILL)) return
    const hover = subHoverRef.current ?? ''
    const selected = subSelectedRef.current ?? ''
    const is = (code: string): ExpressionSpecification => ['==', ['get', 'code'], code]
    m.setPaintProperty(SUB_FILL, 'fill-opacity', ['case', is(hover), 0.24, is(selected), 0.1, 0])
    // 고른 칸의 테두리는 pickedBorders 가 더 짙게 긋는다
    m.setFilter(SUB_HI, is(hover))
  }
  useEffect(() => {
    const m = map
    if (!m || !iso) return
    const data = subAreas ?? { type: 'FeatureCollection', features: [] }
    const source = m.getSource(SUB_SOURCE) as GeoJSONSource | undefined
    if (source) {
      source.setData(data)
      return
    }
    const translate = { 'line-translate': slabShift(), 'line-translate-anchor': 'viewport' as const }
    m.addSource(SUB_SOURCE, { type: 'geojson', data })
    // 시 경계선 바로 아래에 — 시 경계가 그 위로 보이게
    const before = m.getLayer('iso-line') ? 'iso-line' : undefined
    m.addLayer({ id: SUB_FILL, type: 'fill', source: SUB_SOURCE, paint: { 'fill-color': '#f97316', 'fill-opacity': 0, 'fill-translate': slabShift(), 'fill-translate-anchor': 'viewport' } }, before)
    m.addLayer({ id: SUB_LINE, type: 'line', source: SUB_SOURCE, paint: { 'line-color': '#a8a29e', 'line-opacity': 0.7, 'line-width': 1, ...translate } }, before)
    m.addLayer({ id: SUB_HI, type: 'line', source: SUB_SOURCE, filter: ['==', ['get', 'code'], ''], paint: { 'line-color': '#f97316', 'line-width': 2.5, ...translate } })
    // 숲·풀밭·물(땅 덮개)은 가까이 확대할 때 나중에 시 경계선 아래로 끼어 들어와 칸 채움을 덮는다(산지 위에서 주황이 안 보였다) —
    // 움직임이 끝나 다 그려지면 칸 채움·구분선을 다시 시 경계선 바로 아래(땅 덮개 위)로 올린다
    const raise = () => {
      if (!m.getLayer(SUB_FILL) || !m.getLayer('iso-line')) return
      // 대지 칠이 있으면 그 바로 아래가 제자리
      if (stacked(m, [SUB_FILL, SUB_LINE, PARCEL_FILL, PARCEL_LINE, 'iso-line'].filter((id) => m.getLayer(id)))) return
      m.moveLayer(SUB_FILL, 'iso-line')
      m.moveLayer(SUB_LINE, 'iso-line')
    }
    raise()
    m.on('moveend', () => m.once('idle', raise))
    const at = (point: { x: number; y: number }) => {
      const f = m.queryRenderedFeatures([point.x, point.y], { layers: [SUB_FILL] })[0]
      return (f?.properties?.code as string | undefined) ?? null
    }
    // 칸 위를 누른 건 칸이 맡는다 — 지도 판(시) 클릭이 같이 돌아 이웃 시로 옮겨 가지 않게
    subAtRef.current = (point) => at(point) != null
    const setHover = (code: string | null) => {
      if (code === subHoverRef.current) return
      subHoverRef.current = code
      m.getCanvas().style.cursor = code ? 'pointer' : ''
      paintSub(m)
      onSubHoverRef.current?.(code)
    }
    m.on('mousemove', (e) => setHover(at(e.point)))
    m.on('mouseout', () => setHover(null))
    m.on('click', (e) => {
      // 단지 대지 위를 누른 건 대지가 맡는다 (그 단지 상세로)
      if (onParcelClickRef.current && parcelAtRef.current?.(e.point)) return
      const code = at(e.point)
      if (code) onSubClickRef.current?.(code)
    })
    paintSub(m)
  }, [map, iso, subAreas])
  useEffect(() => {
    subSelectedRef.current = subAreaSelected ?? null
    if (map) paintSub(map)
  }, [map, subAreaSelected])

  // 단지 대지 — 가까이 확대하면 화면 안 단지의 필지 경계를 받아 붉은 반투명으로. 판 윗면 높이에 맞춰 (2D/3D 를 바꾸면 watchIsoView 가 다시 맞춘다)
  /** 진하게 칠할 단지 — 고른 단지·목록에 마우스를 올린 단지, 지도에서 마우스를 올린 대지 */
  const parcelStrongRef = useRef<{ list: string[]; hover: string | null }>({ list: [], hover: null })
  const onParcelHoverRef = useRef(onParcelHover)
  useEffect(() => {
    onParcelHoverRef.current = onParcelHover
    onParcelClickRef.current = onParcelClick
  }, [onParcelHover, onParcelClick])
  const paintParcels = (m: MapLibreMap) => {
    if (!m.getLayer(PARCEL_FILL)) return
    const { list, hover } = parcelStrongRef.current
    const ids = hover ? [...list, hover] : list
    const isStrong: ExpressionSpecification = ['in', ['get', 'id'], ['literal', ids]]
    m.setPaintProperty(PARCEL_FILL, 'fill-color', ['case', isStrong, PARCEL_STRONG, PARCEL_COLOR])
    m.setPaintProperty(PARCEL_FILL, 'fill-opacity', ['case', isStrong, 0.7, 0.25])
    m.setPaintProperty(PARCEL_LINE, 'line-color', ['case', isStrong, PARCEL_STRONG_LINE, PARCEL_COLOR])
    m.setPaintProperty(PARCEL_LINE, 'line-width', ['case', isStrong, 2.5, 1])
  }
  useEffect(() => {
    parcelStrongRef.current.list = [selectedId, previewId].filter((v): v is string => v != null)
    if (map) paintParcels(map)
  }, [map, selectedId, previewId])

  useEffect(() => {
    const m = map
    if (!m || !parcels) return
    let alive = true
    let busy = false
    // 판 윗면·땅 덮개 위, 시 경계선 바로 아래로 — 맨 위에 두면 판 윗면(입체)이 그 위에 그려져 가렸다. 건물(입체)은 시 경계선보다 위라 칠 위로 선다.
    // 땅 덮개는 가까이 확대할 때 시 경계선 아래로 끼어 들어오므로 움직임이 끝날 때마다 다시 올린다 (동 칸 다음에 — 칸 채움보다 위)
    const raise = () => {
      if (!m.getLayer(PARCEL_FILL) || !m.getLayer('iso-line') || stacked(m, [PARCEL_FILL, PARCEL_LINE, 'iso-line'])) return
      m.moveLayer(PARCEL_FILL, 'iso-line')
      m.moveLayer(PARCEL_LINE, 'iso-line')
    }
    // 움직임이 끝나면 바로 한 번, 다 그린 뒤(idle) 또 한 번 — 오빗으로 계속 도는 동안은 idle 이 오지 않아
    // 바로 올리지 않으면 대지 칠이 판 밑에 깔린 채로 안 보였다
    const raiseLater = () => {
      raise()
      m.once('idle', raise)
    }
    let drawn = -1
    const draw = () => {
      const features: GeoJSON.Feature[] = []
      for (const c of complexes) {
        const geometry = parcelCache.get(c.id)
        if (geometry) features.push({ type: 'Feature', geometry, properties: { id: c.id } })
      }
      const data: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features }
      const source = m.getSource(PARCEL_SOURCE) as GeoJSONSource | undefined
      // 받아 둔 대지는 늘기만 하므로 수가 같으면 그대로다 — 오빗이 한 구간 돌 때마다 다시 올리면 그때마다 끊긴다
      const changed = features.length !== drawn
      drawn = features.length
      if (source) {
        if (changed) source.setData(data)
      } else {
        m.addSource(PARCEL_SOURCE, { type: 'geojson', data })
        m.addLayer({ id: PARCEL_FILL, type: 'fill', source: PARCEL_SOURCE, paint: { 'fill-color': PARCEL_COLOR, 'fill-opacity': 0.25, 'fill-translate': slabShift(), 'fill-translate-anchor': 'viewport' } })
        m.addLayer({ id: PARCEL_LINE, type: 'line', source: PARCEL_SOURCE, paint: { 'line-color': PARCEL_COLOR, 'line-opacity': 0.9, 'line-width': 1, 'line-translate': slabShift(), 'line-translate-anchor': 'viewport' } })
        raise()
        paintParcels(m)
      }
      const shown = isEmdMap(m)
      m.setLayoutProperty(PARCEL_FILL, 'visibility', shown ? 'visible' : 'none')
      m.setLayoutProperty(PARCEL_LINE, 'visibility', shown ? 'visible' : 'none')
      setParcelsShown(shown)
    }
    /** 화면 안에서 아직 안 물어본 단지 — 좌표를 동 가운데로 어림한 단지는 엉뚱한 필지를 칠하므로 빼고 */
    const pending = () => {
      const b = m.getBounds()
      return complexes
        .filter((c) => c.lat != null && c.lng != null && !c.approximateLocation && !parcelCache.has(c.id) && b.contains([c.lng, c.lat]))
        .map((c) => c.id)
        .slice(0, 200)
    }
    // 서버는 처음 묻는 단지를 한 번에 25개까지만 받아 오므로 남은 단지가 없을 때까지 이어서 묻는다 (화면을 옮기면 그 자리부터)
    const load = async () => {
      draw()
      if (busy) return
      busy = true
      try {
        for (let round = 0; round < 10 && alive && !parcelsOff && isEmdMap(m); round++) {
          const ids = pending()
          if (ids.length === 0) break
          const r = await fetchComplexParcels(ids)
          if (!r.configured) parcelsOff = true
          for (const p of r.parcels) parcelCache.set(p.id, p.geometry)
          if (!alive) break
          draw()
          setParcelTick((n) => n + 1)
          if (r.parcels.length === 0) break
        }
      } catch {
        // 못 받으면 점으로만 — 다음에 지도를 옮길 때 다시
      } finally {
        busy = false
      }
    }
    void load()
    m.on('moveend', load)
    m.on('moveend', raiseLater)
    return () => {
      alive = false
      m.off('moveend', load)
      m.off('moveend', raiseLater)
    }
  }, [map, parcels, complexes])

  const theme = useEffectiveTheme()
  // 고른 곳의 테두리 — 시군구는 지도 판(시)에서, 구가 나뉜 시의 구는 판이 없어 그 구의 칸들을 합쳐서
  useEffect(() => {
    if (!map || !iso) return
    const cells = subAreas?.features ?? []
    const area = () => (subAreaSelected ? borderOf(cells.find((f) => String(f.properties?.code) === subAreaSelected)?.geometry) : null)
    const sgg = () => (pickedSgg ? (iso.borderOf('city', pickedSgg) ?? outerBorder(cells.filter((f) => String(f.properties?.sgg) === pickedSgg).map((f) => f.geometry))) : null)
    const sido = () => (pickedSido && !pickedSgg ? iso.borderOf('sido', pickedSido) : null)
    showPickedBorder(map, area() ?? sgg() ?? sido(), theme === 'dark')
  }, [map, iso, theme, subAreas, subAreaSelected, pickedSido, pickedSgg])

  // 고른 단지의 건물마다 동 번호 (dongLabels) — 단지를 고르면 받아서 띄우고, 풀면 지운다
  const themeRef = useRef(theme)
  const dongRef = useRef<DongLabels | null>(null)
  useEffect(() => {
    if (!map || !parcels) return
    const labels = addDongLabels(map, themeRef.current === 'dark')
    dongRef.current = labels
    return () => {
      dongRef.current = null
      labels.destroy()
    }
  }, [map, parcels])
  useEffect(() => {
    themeRef.current = theme
    dongRef.current?.setDark(theme === 'dark')
    trafficRef.current?.setDark(theme === 'dark')
    pillarsRef.current?.setDark(theme === 'dark')
  }, [theme])
  useEffect(() => {
    if (!map || !parcels || !selectedId) return
    const controller = new AbortController()
    fetchComplexDongs(selectedId, controller.signal)
      .then((dongs) => {
        if (!controller.signal.aborted) dongRef.current?.show(dongs)
      })
      .catch(() => {}) // 못 받으면 번호 없이
    return () => {
      controller.abort()
      dongRef.current?.show([])
    }
  }, [map, parcels, selectedId])

  // 미니어처 — 단지를 골라 상세 창을 연 3D 화면에서만, 지도가 그 단지에 다 온 뒤에 둘레를 흐리게 하고 길에 차를 띄운다. 2D 는 건물이 서 있지 않아 하지 않고, 움직임 줄이기를 켠 사람에게는 차를 띄우지 않는다
  const standing = useMapViewStore((s) => s.view === '3d')
  const miniature = useMapViewStore(miniatureOn) && standing
  useEffect(() => {
    if (!map || !parcels) return
    // 도는 동안(오빗)에도 단지는 제자리라 멈출 때마다 재면 된다
    const place = () => {
      if (!focusRef.current) return
      setReframing(false)
      const at = focusSpot(map, focusRef.current)
      // 붙잡은 지도를 멀리 빼면 단지가 점만 해진다 — 동네가 보이게 흐림·차·기둥을 걷는다
      const next = held && at && at.rx < HELD_NEAR_PX ? null : at
      setSpot((old) => (old && next && Math.abs(old.x - next.x) + Math.abs(old.y - next.y) + Math.abs(old.rx - next.rx) + Math.abs(old.ry - next.ry) < 6 ? old : next))
    }
    map.on('moveend', place)
    return () => {
      map.off('moveend', place)
    }
  }, [map, parcels, held])
  useEffect(() => {
    if (!map || !parcels) return
    const traffic = addTraffic(map, themeRef.current === 'dark')
    const pillars = addStationPillars(map, themeRef.current === 'dark', rootRef.current)
    trafficRef.current = traffic
    pillarsRef.current = pillars
    return () => {
      trafficRef.current = null
      pillarsRef.current = null
      traffic.destroy()
      pillars.destroy()
    }
  }, [map, parcels])
  const selected = selectedId ? complexes.find((c) => c.id === selectedId) : undefined
  const target = selected ?? place
  const arrived = miniature && spot != null
  const carsLng = arrived ? target?.lng : null
  const carsLat = arrived ? target?.lat : null
  useEffect(() => {
    if (!map || carsLng == null || carsLat == null || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    trafficRef.current?.show(carsLng, carsLat)
    return () => trafficRef.current?.hide()
  }, [map, carsLng, carsLat])
  // 도로가 막히는 만큼 차를 늘리고 늦춘다 — 서버에서 꺼 두면(기본) 빈 목록이 와서 평소대로 다닌다
  const flowId = carsLng == null ? null : selectedId
  const [flowAt, setFlowAt] = useState<{ id: string; at: string } | null>(null)
  useEffect(() => {
    if (!map || !flowId || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const controller = new AbortController()
    fetchRoadTraffic(flowId, controller.signal)
      .then((r) => {
        if (controller.signal.aborted || !r.observedAt || r.roads.length === 0) return
        trafficRef.current?.setFlow(r.roads)
        setFlowAt({ id: flowId, at: r.observedAt })
      })
      .catch(() => {}) // 못 받으면 평소대로
    return () => controller.abort()
  }, [map, flowId])

  // 단지에 다 오면 둘레 지하철역마다 역 안내 기둥을 세운다 (역 이름은 마우스를 올리면) — 미니어처를 꺼도 3D 면 그대로
  const nearLng = standing && spot ? target?.lng : null
  const nearLat = standing && spot ? target?.lat : null
  useEffect(() => {
    if (!map || nearLng == null || nearLat == null) return
    pillarsRef.current?.show(nearLng, nearLat)
    return () => pillarsRef.current?.hide()
  }, [map, nearLng, nearLat])

  // ── 다니는 곳 — 이름표에서 실제 자리까지 선을 내려 세우고, 누르면 고른 곳에서 거기까지 자차 길 ──
  const fromLng = target?.lng ?? null
  const fromLat = target?.lat ?? null
  const routeKey = workplace && fromLng != null && fromLat != null ? `${fromLat},${fromLng}|${workplace.lat},${workplace.lng}` : null
  /** 길을 펼쳐 둔 곳 — 다른 물건으로 넘어가면 저절로 접힌다 */
  const [routeFor, setRouteFor] = useState<string | null>(null)
  const routeOpen = routeKey != null && routeFor === routeKey
  const car = useLoad(routeOpen ? routeKey : null, (signal) => fetchRoute({ lat: fromLat!, lng: fromLng! }, workplace!, 'CAR', signal))
  const route = routeOpen && !car.loading && !car.error ? (car.data ?? null) : null
  const workPinRef = useRef<WorkPin | null>(null)
  const toggleRouteRef = useRef(() => {})
  useEffect(() => {
    toggleRouteRef.current = () => setRouteFor(routeOpen ? null : routeKey)
  }, [routeOpen, routeKey])
  const [workName, workLng, workLat] = [workplace?.name, workplace?.lng, workplace?.lat]
  useEffect(() => {
    const handle = handleRef.current
    if (!map || !handle || workName == null || workLng == null || workLat == null) return
    const pin = createWorkPin(workName, () => toggleRouteRef.current())
    const marker = new Marker({ element: pin.el, anchor: 'bottom' }).setLngLat([workLng, workLat]).addTo(map)
    handle.track(marker, workLng, workLat)
    workPinRef.current = pin
    return () => {
      workPinRef.current = null
      handle.untrack(marker)
      marker.remove()
    }
  }, [map, workName, workLng, workLat])
  const routeNote = !routeOpen ? null : car.loading ? '재는 중…' : route ? `자차 ${formatMinutes(route.minutes)}` : car.error instanceof ApiError && car.error.status === 404 ? '길을 못 찾았어요' : '지금은 못 재요'
  useEffect(() => {
    const pin = workPinRef.current
    if (!pin) return
    pin.setOpen(routeOpen)
    pin.setNote(routeNote)
    pin.setEnabled(routeKey != null)
  }, [routeKey, routeOpen, routeNote, map, workName, workLng, workLat])
  useEffect(() => {
    const root = rootRef.current
    if (!map || !root || !route || fromLng == null || fromLat == null || workLng == null || workLat == null) return
    // 흐린 둘레로 길이 지나가므로 미니어처는 걷는다
    useMapViewStore.getState().setMiniatureAway(true)
    const frame = () => {
      const { center } = complexView(fromLng, fromLat, selectedId ? parcelCache.get(selectedId) : null)
      handleRef.current?.frameAround([...route.path, [workLng, workLat]], center, roomRef.current)
    }
    frameRouteRef.current = frame
    frame()
    const erase = drawWorkRoute(map, route.path, `자차로 ${formatMinutes(route.minutes)}`, root)
    return () => {
      frameRouteRef.current = null
      erase()
    }
  }, [map, route, fromLng, fromLat, workLng, workLat, selectedId])

  // 대지에 마우스를 올리면 그 대지를 진하게 하고 화면에 알린다(목록에서 그 단지를 밝힌다). 누르면 onParcelClick
  useEffect(() => {
    const m = map
    if (!m || !parcels) return
    const at = (point: { x: number; y: number }) => {
      if (!m.getLayer(PARCEL_FILL) || m.getLayoutProperty(PARCEL_FILL, 'visibility') === 'none') return null
      return (m.queryRenderedFeatures([point.x, point.y], { layers: [PARCEL_FILL] })[0]?.properties?.id as string | undefined) ?? null
    }
    parcelAtRef.current = at
    const setHover = (id: string | null) => {
      if (id === parcelStrongRef.current.hover) return
      parcelStrongRef.current.hover = id
      if (id) m.getCanvas().style.cursor = 'pointer'
      paintParcels(m)
      onParcelHoverRef.current?.(id)
    }
    const onMove = (e: { point: { x: number; y: number } }) => setHover(at(e.point))
    const onOut = () => setHover(null)
    const onClick = (e: { point: { x: number; y: number } }) => {
      const id = at(e.point)
      if (id) onParcelClickRef.current?.(id)
    }
    m.on('mousemove', onMove)
    m.on('mouseout', onOut)
    m.on('click', onClick)
    return () => {
      m.off('mousemove', onMove)
      m.off('mouseout', onOut)
      m.off('click', onClick)
      parcelAtRef.current = null
    }
  }, [map, parcels])

  // 판에 마우스를 올린 구역의 단지 수
  const counts = useMemo(() => regionCounts ?? countByRegion(iso, heat), [regionCounts, iso, heat])

  return (
    <div ref={rootRef} className={`relative overflow-hidden ${ISO_MAP_BG} ${className ?? 'h-full w-full'}`}>
      <IsoSea show={sea} />
      {/* maplibre 가 컨테이너에 position: relative 를 걸므로 한 겹 감싼다. 넓게 볼 때 시도에 마우스를 올리면 마커를 숨긴다 (공매 지도처럼) */}
      <div
        className={`absolute inset-0 [&_.maplibregl-ctrl-bottom-right]:z-40! [&_.maplibregl-ctrl-top-right]:z-40! ${hover?.kind === 'sido' && !pins?.length ? '[&_.maplibregl-marker]:invisible' : ''}`}
      >
        <div ref={containerRef} className="h-full w-full" />
      </div>
      <TiltShift spot={miniature && (selectedId || place) && !reframing ? spot : null} />
      <div aria-hidden className={`pointer-events-none absolute inset-0 z-30 bg-[#faf9f7]/85 backdrop-blur-lg transition-opacity dark:bg-[#1c1b1a]/85 ${veiled ? 'opacity-100 duration-150' : 'opacity-0 duration-500'} ${held ? '' : 'hidden'}`} />
      <IsoHoverTag pick={hoverTag ? hover : null} count={iso ? (counts.get(hover?.code ?? '') ?? 0) : null} unit={unit} className={hoverTagClassName} />
      {map && <MapScaleBar map={map} className="map-scale absolute bottom-3 left-3 z-40" />}
      {flowAt && flowAt.id === flowId && (
        <p className="map-scale pointer-events-none absolute bottom-10 left-3 z-40 text-[10px] font-medium text-neutral-700 dark:text-neutral-200">
          차량 수: {new Date(flowAt.at).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false })} 도로 소통 기준 · 카카오모빌리티
        </p>
      )}
    </div>
  )
}

/** 공매 지도 핀과 같은 색 — 크림슨 점·선, 크림색 글자 */
const PIN_LABEL =
  'rounded-md bg-[#9F1239] px-1.5 py-0.5 text-[11px] leading-4 font-bold whitespace-nowrap text-[#fffbeb] shadow-md dark:ring-1 dark:ring-[#fffbeb]/50'
const PIN_LINE = 'h-7 w-px bg-[#9F1239]'

/**
 * 공매 지도의 목록 미리보기 핀과 같은 모양 — 좌표에 작은 점, 그 위로 얇은 세로선, 맨 위에 가격.
 * 점이 가운데에 오도록 아래에도 같은 크기의 빈 칸을 둔다 (마커는 가운데 기준 — 판 높이만큼 올리는 track 이 offset 을 쓴다)
 */
function createPin(price: string, label: string): HTMLElement {
  const wrap = document.createElement('div')
  wrap.setAttribute('role', 'img')
  wrap.setAttribute('aria-label', label)
  wrap.className = 'pointer-events-none'
  wrap.innerHTML = `
    <div class="flex flex-col items-center">
      <span class="flex flex-col items-center"><span data-price class="${PIN_LABEL}"></span><span class="${PIN_LINE}"></span></span>
      <span class="size-3 rounded-full bg-[#9F1239] ring-2 ring-[#fffbeb]/80"></span>
      <span class="invisible flex flex-col items-center"><span class="${PIN_LINE}"></span><span class="${PIN_LABEL}">&nbsp;</span></span>
    </div>`
  const priceEl = wrap.querySelector<HTMLElement>('[data-price]')
  if (priceEl) priceEl.textContent = price
  return wrap
}

const samePin = (a: MapPin, b: MapPin) => a === b || (a.lng === b.lng && a.lat === b.lat && a.label === b.label && a.color === b.color && a.count === b.count && a.approx === b.approx)

/** 색 점 — 누를 수 있다. 마우스를 올리거나 고르면(data-active) 위에 이름표 (점이 좌표 한가운데에 오게 이름표는 띄워 둔다) */
function createDot(pin: MapPin): HTMLButtonElement {
  const many = (pin.count ?? 1) > 1
  const el = document.createElement('button')
  el.type = 'button'
  el.setAttribute('aria-label', pin.label)
  el.className = 'group flex size-7 cursor-pointer items-center justify-center'
  el.innerHTML = `
    <span data-dot class="flex items-center justify-center rounded-full text-[10px] leading-none font-bold text-white shadow-md transition-transform group-hover:scale-125 group-data-active:scale-125 ${many ? 'h-5 min-w-5 px-1' : 'size-3.5'} ${pin.approx ? 'border-2 border-dashed bg-white/80 dark:bg-neutral-900/80' : 'ring-2 ring-white'}"></span>
    <span data-name class="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 max-w-48 truncate rounded-md px-1.5 py-0.5 text-[11px] leading-4 font-bold text-white opacity-0 shadow-md transition-opacity group-hover:opacity-100 group-data-active:opacity-100"></span>`
  const dot = el.querySelector<HTMLElement>('[data-dot]')
  if (dot) {
    if (many) dot.textContent = String(pin.count)
    if (pin.approx) dot.style.borderColor = dot.style.color = pin.color
    else dot.style.background = pin.color
  }
  const name = el.querySelector<HTMLElement>('[data-name]')
  if (name) {
    name.textContent = pin.label
    name.style.background = pin.color
  }
  return el
}

/** 핀 설명용 — 12.3억 */
function formatManwonShort(manwon: number): string {
  return `${(manwon / 10000).toFixed(1)}억`
}
