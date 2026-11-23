import { Map as MapLibreMap, Marker, NavigationControl } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { useEffect, useRef } from 'react'
import type { ComplexSummary } from '../api/client'

const MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty'

interface ComplexMapProps {
  complexes: ComplexSummary[]
  center: { lat: number; lng: number }
  selectedId?: string | null
  onSelect?: (id: string) => void
  /** 직장 위치 (JEV 검색) */
  workplace?: { name: string; lat: number; lng: number } | null
  /** 마커 위 숫자: 기본은 실거래 중앙가, JEV 는 점수 */
  label?: (c: ComplexSummary) => string
  className?: string
}

/** 억 단위 짧은 가격 라벨 (예: 12.3억) */
export function eokLabel(manwon: number): string {
  return `${(manwon / 10000).toFixed(1)}억`
}

/**
 * 단지 마커 지도 (호갱노노처럼 가격 라벨을 띄운다). 타일은 무료 OpenFreeMap.
 * 마커가 수백 개라 DOM 마커로 충분하다 — 수천 개가 되면 GeoJSON 레이어로 바꾼다.
 */
export function ComplexMap({ complexes, center, selectedId, onSelect, workplace, label, className }: ComplexMapProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const markersRef = useRef<Marker[]>([])
  const onSelectRef = useRef(onSelect)
  onSelectRef.current = onSelect

  useEffect(() => {
    if (!containerRef.current) return
    const map = new MapLibreMap({
      container: containerRef.current,
      style: MAP_STYLE_URL,
      center: [center.lng, center.lat],
      zoom: 13,
      attributionControl: { compact: true },
    })
    map.addControl(new NavigationControl({ showCompass: false }), 'top-right')
    mapRef.current = map
    return () => {
      map.remove()
      mapRef.current = null
    }
    // 지도는 한 번만 만든다. 중심 이동은 아래 effect 가 한다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    mapRef.current?.flyTo({ center: [center.lng, center.lat], zoom: 13, duration: 600 })
  }, [center.lat, center.lng])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    markersRef.current.forEach((m) => m.remove())
    markersRef.current = []

    for (const c of complexes) {
      if (c.lat == null || c.lng == null) continue
      const el = document.createElement('button')
      const selected = c.id === selectedId
      el.type = 'button'
      el.title = `${c.aptNm} (${c.umdNm})`
      el.className = [
        'cursor-pointer rounded-md px-1.5 py-0.5 text-[11px] font-semibold shadow-sm ring-1 transition',
        selected
          ? 'z-10 bg-emerald-600 text-white ring-emerald-700'
          : c.approximateLocation
            ? 'bg-white/80 text-slate-500 ring-slate-200'
            : 'bg-white text-slate-800 ring-slate-300 hover:bg-emerald-50',
      ].join(' ')
      el.textContent = label ? label(c) : eokLabel(c.stats.price)
      el.addEventListener('click', (e) => {
        e.stopPropagation()
        onSelectRef.current?.(c.id)
      })
      markersRef.current.push(new Marker({ element: el }).setLngLat([c.lng, c.lat]).addTo(map))
    }

    if (workplace) {
      const el = document.createElement('div')
      el.className = 'rounded-full bg-rose-600 px-2 py-1 text-[11px] font-bold text-white shadow'
      el.textContent = `🏢 ${workplace.name}`
      markersRef.current.push(new Marker({ element: el }).setLngLat([workplace.lng, workplace.lat]).addTo(map))
    }
  }, [complexes, selectedId, workplace, label])

  return <div ref={containerRef} className={className ?? 'h-full w-full'} />
}
