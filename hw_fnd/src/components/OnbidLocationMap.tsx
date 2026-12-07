import { type Map as MapLibreMap, Marker } from 'maplibre-gl'
import { type CSSProperties, useEffect, useRef, useState } from 'react'
import { ISO_MAP_BG, createIsoMap } from './createIsoMap'
import { ISO_SEA } from './isoMap'
import { MapScaleBar } from './MapScaleBar'

/**
 * 공매 물건 위치 지도 — 공매 지도와 같은 아이소메트릭 판 위에 핀 하나 (createIsoMap).
 * 공매 지도처럼 확대하면 회색 판 대신 숲·풀밭·강·호수, 판 밖은 바다색 (zoomDetail). 지명은 한글로 (placeLabels — 이 지도에만).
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
}: {
  lat: number
  lng: number
  approx?: boolean
  className?: string
  /** 크게 보기 창 — 휠로 바로 확대, 한 단계 더 가까이 */
  large?: boolean
  onClick?: () => void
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
    // 동네가 보이게 조금 넓게 (읍면동 중심이면 더 넓게). 크게 보기는 한 단계 가까이
    const zoom = (approx ? 11 : 13) + (large ? 1 : 0)
    const handle = createIsoMap(containerRef.current, { center: [lng, lat], zoom, cooperativeGestures: !large, zoomDetail: true, onSea: setSea, placeLabels: true })
    const marker = new Marker({ color: approx ? '#a3a3a3' : '#ea580c' }).setLngLat([lng, lat]).addTo(handle.map)
    handle.track(marker, lng, lat)
    // 끌지 않고 누른 것만 (확대 버튼은 지도 click 이 아니다)
    handle.map.on('click', () => clickRef.current?.())
    handle.map.once('load', () => {
      // 작은 지도에서는 출처 상자가 펼쳐진 채로 핀을 가린다 — ⓘ 로 접어 둔다
      if (!large) containerRef.current?.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show')
      setMap(handle.map)
    })
    return () => {
      handle.destroy()
      setMap(null)
    }
  }, [lat, lng, approx, large])

  return (
    <div className={`relative overflow-hidden ${ISO_MAP_BG} ${className ?? 'h-full w-full'} ${onClick ? '[&_canvas]:cursor-zoom-in!' : ''}`}>
      {/* 바다 — 숲·강을 칠할 만큼 확대하면 판 밖을 바다색으로 (공매 지도와 같은 단색) */}
      <div
        aria-hidden
        style={{ '--sea-light': ISO_SEA.light, '--sea-dark': ISO_SEA.dark } as CSSProperties}
        className={`pointer-events-none absolute inset-0 bg-(--sea-light) dark:bg-(--sea-dark) ${sea ? '' : 'hidden'}`}
      />
      <div className="absolute inset-0">
        <div ref={containerRef} className="h-full w-full" />
      </div>
      {map && <MapScaleBar map={map} className="absolute bottom-2 left-2 z-10" />}
    </div>
  )
}
