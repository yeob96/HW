import { type Map as MapLibreMap, Marker } from 'maplibre-gl'
import { useEffect, useRef, useState } from 'react'
import type { Route } from '../api/client'
import { ISO_MAP_BG, type IsoMapHandle, createIsoMap } from './createIsoMap'
import { IsoSea } from './IsoSea'
import { isoCamera, slabShift } from './isoMap'
import { MapScaleBar } from './MapScaleBar'
import { clearRoute, drawRoute, formatMinutes, raiseRoute } from './routeLayer'

/**
 * 공매 물건 위치 지도 — 공매 지도와 같은 아이소메트릭 판 위에 핀 하나 (createIsoMap).
 * 보기는 아파트 시세 지도와 같다 — 확대하면 회색 판 대신 숲·풀밭·강·호수와 동네 경계·한글 지명, 판 밖은 바다색, 더 확대하면 건물·길.
 * 작은 지도(large 아님)는 휴대폰에서 페이지 스크롤이 지도에 걸리지 않게 두 손가락(PC 는 Ctrl+휠)으로만 움직이고,
 * onClick 을 주면 지도를 (끌지 않고) 눌렀을 때 부른다 — 크게 보기 창을 여는 데 쓴다.
 * route 를 주면 출퇴근 경로를 판 윗면에 그리고 경로가 다 보이게 맞춘다 (workplace 에 '직장' 핀). 빼면 다시 물건 위치로.
 */
export function OnbidLocationMap({
  lat,
  lng,
  approx,
  className,
  large,
  onClick,
  route,
  workplace,
  bare,
}: {
  lat: number
  lng: number
  approx?: boolean
  className?: string
  /** 크게 보기 창 — 휠로 바로 확대, 한 단계 더 가까이 */
  large?: boolean
  onClick?: () => void
  /** 지도에 그릴 출퇴근 경로 (routeLayer) */
  route?: Route | null
  /** 경로의 도착지 — '직장' 핀 */
  workplace?: { lat: number; lng: number; name?: string | null } | null
  /** 썸네일 — 축척·지도 설정 단추·'Ctrl+휠' 안내 없이 핀만 (아파트 시세 단지 창의 작은 지도) */
  bare?: boolean
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const handleRef = useRef<IsoMapHandle | null>(null)
  const [map, setMap] = useState<MapLibreMap | null>(null)
  /** 경계를 받아 판을 다 쌓은 횟수 — 그때 경로를 판 위로 다시 올린다 */
  const [ready, setReady] = useState(0)
  const [sea, setSea] = useState(false)
  const clickRef = useRef(onClick)
  useEffect(() => {
    clickRef.current = onClick
  }, [onClick])

  useEffect(() => {
    if (!containerRef.current) return
    const zoom = baseZoom(approx, large)
    const handle = createIsoMap(containerRef.current, {
      center: [lng, lat],
      zoom,
      cooperativeGestures: !large && !bare,
      externalControls: bare,
      zoomDetail: true,
      onSea: setSea,
      // 아파트 시세 지도와 같은 보기 — 숲·강을 칠하는 배율부터 동네 경계·지명, 축척 500m 이하면 건물·길
      emdNear: true,
      placeLabels: 'near',
      streets: true,
      onReady: () => setReady((n) => n + 1),
    })
    handleRef.current = handle
    const marker = new Marker({ color: approx ? '#a3a3a3' : '#ea580c' }).setLngLat([lng, lat]).addTo(handle.map)
    handle.track(marker, lng, lat)
    // 끌지 않고 누른 것만 (확대 버튼은 지도 click 이 아니다)
    handle.map.on('click', () => clickRef.current?.())
    handle.map.once('load', () => {
      setMap(handle.map)
    })
    return () => {
      handleRef.current = null
      handle.destroy()
      setMap(null)
    }
  }, [lat, lng, approx, large, bare])

  // 출퇴근 경로 — 판 두께만큼 올려 그리고, 다 보이게 맞춘다. 빼면 물건 위치로 돌아온다
  const wpLat = workplace?.lat
  const wpLng = workplace?.lng
  const wpName = workplace?.name
  useEffect(() => {
    const handle = handleRef.current
    if (!map || !handle || !route) return
    // 핀·'직장' 이름표는 위로 솟고 오른쪽 위에는 확대 단추가 있다 — 그만큼 여백을 더 둔다
    const padding = large ? { top: 144, bottom: 56, left: 120, right: 120 } : { top: 56, bottom: 40, left: 44, right: 56 }
    drawRoute(map, route, { translate: slabShift(), fitOptions: { ...isoCamera(map), padding } })
    let pin: Marker | null = null
    if (wpLat != null && wpLng != null) {
      const eta = large ? `${route.mode === 'CAR' ? '자차' : '대중교통'} 예상 ${formatMinutes(route.minutes)}` : null
      pin = new Marker({ element: workplacePin(large ? wpName : null, eta), anchor: 'bottom', offset: [0, 5] }).setLngLat([wpLng, wpLat]).addTo(map)
      handle.track(pin, wpLng, wpLat)
    }
    return () => {
      pin?.remove()
      // 지도가 이미 없어졌으면(물건을 바꿔 새 지도) 할 일이 없다
      if (handleRef.current?.map !== map) return
      clearRoute(map)
      map.easeTo({ center: [lng, lat], zoom: baseZoom(approx, large), duration: 500, ...isoCamera(map) })
    }
  }, [map, route, wpLat, wpLng, wpName, lat, lng, approx, large])

  // 경계를 받고 판을 쌓으면 경로가 그 아래 깔린다 — 다시 위로
  useEffect(() => {
    if (map && ready > 0) raiseRoute(map)
  }, [map, ready])

  return (
    <div className={`relative overflow-hidden ${ISO_MAP_BG} ${className ?? 'h-full w-full'} ${onClick ? '[&_canvas]:cursor-zoom-in!' : ''}`}>
      {/* 바다 — 숲·강을 칠할 만큼 확대하면 판 밖을 바다색으로 (공매 지도와 같은 단색) */}
      <IsoSea show={sea} />
      <div className="absolute inset-0">
        <div ref={containerRef} className="h-full w-full" />
      </div>
      {map && !bare && <MapScaleBar map={map} className="absolute bottom-2 left-2 z-10" />}
    </div>
  )
}

/** 동네가 보이게 조금 넓게 (읍면동 중심이면 더 넓게). 크게 보기는 한 단계 가까이 */
function baseZoom(approx: boolean | undefined, large: boolean | undefined): number {
  return (approx ? 11 : 13) + (large ? 1 : 0)
}

/**
 * '직장' 핀 — 공매·경매와 같은 붉은 이름표. 크게 보기는 두 줄: 위는 '직장 · 이름', 아래는 예상 시간.
 * 도착점을 가리지 않게 긴 막대 위에 띄우고 반투명으로, 끝의 점이 정확한 자리. 작은 지도는 좁아서 '직장'만
 */
function workplacePin(name: string | null | undefined, eta: string | null): HTMLElement {
  const el = document.createElement('div')
  el.className = 'pointer-events-none flex flex-col items-center'
  const label = document.createElement('div')
  label.className =
    'flex max-w-[10rem] flex-col items-center rounded-lg bg-red-600/55 px-2 py-0.5 text-white shadow-md [text-shadow:0_1px_2px_rgb(0_0_0/0.45)] ring-1 ring-white/60 backdrop-blur-[1px] dark:ring-neutral-900/60'
  const title = document.createElement('div')
  title.className = 'max-w-full truncate text-[11px] font-semibold whitespace-nowrap'
  title.textContent = name ? `직장 · ${name}` : '직장'
  label.append(title)
  if (eta) {
    const time = document.createElement('div')
    time.className = 'text-[12px] font-bold whitespace-nowrap'
    time.textContent = eta
    label.append(time)
  }
  const stem = document.createElement('div')
  stem.className = 'h-7 w-0.5 bg-red-600/55'
  const dot = document.createElement('div')
  dot.className = 'size-2.5 rounded-full bg-red-600 ring-2 ring-white dark:ring-neutral-900'
  el.append(label, stem, dot)
  return el
}
