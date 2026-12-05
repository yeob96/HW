import { type Map as MapLibreMap, Marker } from 'maplibre-gl'
import { useEffect, useRef, useState } from 'react'
import type { ComplexSummary } from '../api/client'
import { ISO_MAP_BG, type IsoMapHandle, createIsoMap } from './createIsoMap'
import { MapScaleBar } from './MapScaleBar'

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
  /** 처음에는 전국이 다 보이게 연다 — 이후 center 가 바뀔 때(지역·단지를 고를 때)만 그쪽으로 간다 */
  startWide?: boolean
}

/** 전국(제주·울릉·독도까지)이 다 들어오는 범위 */
const KOREA_BOUNDS: [[number, number], [number, number]] = [
  [124.5, 33.0],
  [131.0, 38.7],
]

/** 억 단위 짧은 가격 라벨 (예: 12.3억) */
function eokLabel(manwon: number): string {
  return `${(manwon / 10000).toFixed(1)}억`
}

/**
 * 단지 마커 지도 — 공매 지도와 같은 아이소메트릭 판 위에 가격 라벨을 띄운다 (createIsoMap).
 * 마커가 수백 개라 DOM 마커로 충분하다 — 수천 개가 되면 GeoJSON 레이어로 바꾼다.
 */
export function ComplexMap({ complexes, center, selectedId, onSelect, workplace, label, className, startWide }: ComplexMapProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const handleRef = useRef<IsoMapHandle | null>(null)
  const markersRef = useRef<Marker[]>([])
  const onSelectRef = useRef(onSelect)
  const [map, setMap] = useState<MapLibreMap | null>(null)
  // 전국으로 열었다면 처음 중심은 건너뛴다 — 사용자가 지역·단지를 고른 뒤부터 따라간다
  // (개발 모드 StrictMode 는 effect 를 두 번 돌리므로 한 번 쓰고 버리는 표시 대신 처음 중심과 비교한다)
  const initialCenter = useRef<string | null>(startWide ? `${center.lat},${center.lng}` : null)

  useEffect(() => {
    onSelectRef.current = onSelect
  }, [onSelect])

  useEffect(() => {
    if (!containerRef.current) return
    const handle = createIsoMap(
      containerRef.current,
      startWide ? { center: [127.8, 36.0], zoom: 6.3 } : { center: [center.lng, center.lat], zoom: 13 },
    )
    handleRef.current = handle
    // 지도 크기가 정해진 뒤(load)에 한 번 더 맞춘다 — 그 전에는 컨테이너 크기가 덜 잡혀 한쪽이 잘린다
    const fitKorea = () => handle.map.fitBounds(KOREA_BOUNDS, { padding: 30, duration: 0 })
    if (startWide) fitKorea()
    // 아직 전국 그대로인지 — 사용자가 지도를 움직이거나(originalEvent 가 있는 이동) 지역·단지를 고르면 끝
    const stillWide = () => startWide && initialCenter.current != null && !touched
    let touched = false
    const onUserMove = (e: { originalEvent?: unknown }) => {
      if (e.originalEvent) touched = true
    }
    handle.map.on('movestart', onUserMove)
    // 화면(창·패널) 크기가 바뀌면 지도는 줌을 그대로 둬 나라가 잘린다 — 전국 보기 중이면 다시 맞춘다
    handle.map.on('resize', () => {
      if (stillWide()) fitKorea()
    })
    handle.map.once('load', () => {
      if (stillWide()) {
        handle.map.resize()
        fitKorea()
      }
      setMap(handle.map)
    })
    return () => {
      handle.destroy()
      handleRef.current = null
      setMap(null)
    }
    // 지도는 한 번만 만든다. 중심 이동은 아래 effect 가 한다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const key = `${center.lat},${center.lng}`
    if (initialCenter.current === key) return
    initialCenter.current = null
    handleRef.current?.map.flyTo({ center: [center.lng, center.lat], zoom: 13, duration: 600 })
  }, [center.lat, center.lng])

  useEffect(() => {
    const handle = handleRef.current
    if (!handle) return
    markersRef.current.forEach((m) => m.remove())
    markersRef.current = []
    handle.untrackAll()

    const add = (el: HTMLElement, lng: number, lat: number) => {
      const marker = new Marker({ element: el }).setLngLat([lng, lat]).addTo(handle.map)
      handle.track(marker, lng, lat)
      markersRef.current.push(marker)
    }

    for (const c of complexes) {
      if (c.lat == null || c.lng == null) continue
      const el = document.createElement('button')
      const selected = c.id === selectedId
      el.type = 'button'
      el.title = `${c.aptNm} (${c.umdNm})`
      if (selected) el.style.zIndex = '30'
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

    if (workplace) {
      const el = document.createElement('div')
      el.style.zIndex = '20'
      el.className =
        'rounded-full bg-neutral-900 px-2 py-1 text-[11px] font-bold whitespace-nowrap text-white shadow dark:bg-white dark:text-neutral-900'
      el.textContent = `🏢 ${workplace.name}`
      add(el, workplace.lng, workplace.lat)
    }
  }, [complexes, selectedId, workplace, label, map])

  return (
    <div className={`relative overflow-hidden ${ISO_MAP_BG} ${className ?? 'h-full w-full'}`}>
      {/* maplibre 가 컨테이너에 position: relative 를 걸므로 한 겹 감싼다 */}
      <div className="absolute inset-0 [&_.maplibregl-ctrl-bottom-right]:z-40! [&_.maplibregl-ctrl-top-right]:z-40!">
        <div ref={containerRef} className="h-full w-full" />
      </div>
      {map && <MapScaleBar map={map} className="absolute bottom-3 left-3 z-40" />}
    </div>
  )
}
