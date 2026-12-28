import { type Map as MapLibreMap, Marker } from 'maplibre-gl'
import { useEffect, useRef, useState } from 'react'
import { ISO_MAP_BG, createIsoMap } from './createIsoMap'
import { IsoSea } from './IsoSea'
import { MapScaleBar } from './MapScaleBar'

/**
 * 공매 물건 위치 지도 — 공매 지도와 같은 아이소메트릭 판 위에 핀 하나 (createIsoMap).
 * 보기는 아파트 시세 지도와 같다 — 확대하면 회색 판 대신 숲·풀밭·강·호수와 동네 경계·한글 지명, 판 밖은 바다색, 더 확대하면 건물·길.
 * 작은 지도(large 아님)는 휴대폰에서 페이지 스크롤이 지도에 걸리지 않게 두 손가락(PC 는 Ctrl+휠)으로만 움직이고,
 * onClick 을 주면 지도를 (끌지 않고) 눌렀을 때 부른다 — 크게 보기 창을 여는 데 쓴다.
 */
export function OnbidLocationMap({
  lat,
  lng,
  approx,
  className,
  large,
  onClick,
  bare,
}: {
  lat: number
  lng: number
  approx?: boolean
  className?: string
  /** 크게 보기 창 — 휠로 바로 확대, 한 단계 더 가까이 */
  large?: boolean
  onClick?: () => void
  /** 썸네일 — 축척·지도 설정 단추·'Ctrl+휠' 안내 없이 핀만 (아파트 시세 단지 창의 작은 지도) */
  bare?: boolean
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [map, setMap] = useState<MapLibreMap | null>(null)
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
    })
    const marker = new Marker({ color: approx ? '#a3a3a3' : '#ea580c' }).setLngLat([lng, lat]).addTo(handle.map)
    handle.track(marker, lng, lat)
    // 끌지 않고 누른 것만 (확대 버튼은 지도 click 이 아니다)
    handle.map.on('click', () => clickRef.current?.())
    handle.map.once('load', () => {
      setMap(handle.map)
    })
    return () => {
      handle.destroy()
      setMap(null)
    }
  }, [lat, lng, approx, large, bare])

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
