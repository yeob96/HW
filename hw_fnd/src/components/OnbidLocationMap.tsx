import { Map as MapLibreMap, Marker, NavigationControl } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { useEffect, useRef } from 'react'

const MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty'

/**
 * 공매 물건 위치 지도 — 핀 하나. 타일은 ComplexMap 과 같은 무료 OpenFreeMap (키 없음).
 * 휴대폰에서 페이지 스크롤이 지도에 걸리지 않게 두 손가락으로만 움직인다.
 */
export function OnbidLocationMap({ lat, lng, approx, className }: { lat: number; lng: number; approx?: boolean; className?: string }) {
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!containerRef.current) return
    const map = new MapLibreMap({
      container: containerRef.current,
      style: MAP_STYLE_URL,
      center: [lng, lat],
      // 읍면동 중심이면 조금 넓게
      zoom: approx ? 13 : 15.5,
      attributionControl: { compact: true },
      cooperativeGestures: true,
      locale: {
        'CooperativeGesturesHandler.WindowsHelpText': 'Ctrl 키를 누른 채 스크롤하면 확대·축소돼요',
        'CooperativeGesturesHandler.MacHelpText': '⌘ 키를 누른 채 스크롤하면 확대·축소돼요',
        'CooperativeGesturesHandler.MobileHelpText': '두 손가락으로 지도를 움직이세요',
      },
    })
    map.addControl(new NavigationControl({ showCompass: false }), 'top-right')
    new Marker({ color: approx ? '#a3a3a3' : '#ea580c' }).setLngLat([lng, lat]).addTo(map)
    return () => map.remove()
  }, [lat, lng, approx])

  return <div ref={containerRef} className={className ?? 'h-full w-full'} />
}
