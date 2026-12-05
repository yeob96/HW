import { type Map as MapLibreMap, Marker } from 'maplibre-gl'
import { useEffect, useRef, useState } from 'react'
import { ISO_MAP_BG, createIsoMap } from './createIsoMap'
import { MapScaleBar } from './MapScaleBar'

/**
 * 공매 물건 위치 지도 — 공매 지도와 같은 아이소메트릭 판 위에 핀 하나 (createIsoMap).
 * 휴대폰에서 페이지 스크롤이 지도에 걸리지 않게 두 손가락(PC 는 Ctrl+휠)으로만 움직인다.
 */
export function OnbidLocationMap({ lat, lng, approx, className }: { lat: number; lng: number; approx?: boolean; className?: string }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [map, setMap] = useState<MapLibreMap | null>(null)

  useEffect(() => {
    if (!containerRef.current) return
    // 읍면동 중심이면 조금 넓게
    const handle = createIsoMap(containerRef.current, { center: [lng, lat], zoom: approx ? 13 : 15, cooperativeGestures: true })
    const marker = new Marker({ color: approx ? '#a3a3a3' : '#ea580c' }).setLngLat([lng, lat]).addTo(handle.map)
    handle.track(marker, lng, lat)
    handle.map.once('load', () => {
      // 작은 지도에서는 출처 상자가 펼쳐진 채로 핀을 가린다 — ⓘ 로 접어 둔다
      containerRef.current?.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show')
      setMap(handle.map)
    })
    return () => {
      handle.destroy()
      setMap(null)
    }
  }, [lat, lng, approx])

  return (
    <div className={`relative overflow-hidden ${ISO_MAP_BG} ${className ?? 'h-full w-full'}`}>
      <div className="absolute inset-0">
        <div ref={containerRef} className="h-full w-full" />
      </div>
      {map && <MapScaleBar map={map} className="absolute bottom-2 left-2 z-10" />}
    </div>
  )
}
