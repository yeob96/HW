import { LngLatBounds, type Map as MapLibreMap, Marker } from 'maplibre-gl'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { FavoriteType } from '../api/client'
import { ISO_MAP_BG, type IsoMapHandle, createIsoMap } from './createIsoMap'
import { countByRegion } from './isoCounts'
import { IsoHoverTag } from './IsoHoverTag'
import type { IsoPick, IsoRegions } from './isoMap'
import { IsoSea } from './IsoSea'
import { MapScaleBar } from './MapScaleBar'
import { FAVORITE_COLOR, FAVORITE_LABEL } from '../utils/favoriteStyle'

export interface FavoritePin {
  key: string
  type: FavoriteType
  lat: number
  lng: number
  title: string
}

/**
 * 관심 탭 지도 — 아파트·경공매·임대·분양 관심 항목을 한 판에 종류별 색 핀으로.
 * 핀을 누르면 onSelect, 고른 핀은 크게 그리고 그쪽으로 옮긴다.
 */
export function FavoritesMap({
  pins,
  selected,
  onSelect,
  onUserMove,
  className,
}: {
  pins: FavoritePin[]
  selected: string | null
  onSelect: (key: string) => void
  /** 손으로 지도를 움직이기 시작할 때 — 고른 핀을 푼다 (공매 지도처럼) */
  onUserMove?: () => void
  className?: string
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const handleRef = useRef<IsoMapHandle | null>(null)
  const markersRef = useRef(new Map<string, { marker: Marker; el: HTMLButtonElement }>())
  const onSelectRef = useRef(onSelect)
  const onUserMoveRef = useRef(onUserMove)
  const [map, setMap] = useState<MapLibreMap | null>(null)
  const [sea, setSea] = useState(false)
  const [hover, setHover] = useState<IsoPick | null>(null)
  const [iso, setIso] = useState<IsoRegions | null>(null)

  useEffect(() => {
    onSelectRef.current = onSelect
    onUserMoveRef.current = onUserMove
  }, [onSelect, onUserMove])

  // 지도는 한 번만 만든다
  useEffect(() => {
    if (!containerRef.current) return
    const handle = createIsoMap(containerRef.current, { center: [127.8, 36.3], zoom: 6.3, zoomDetail: true, onSea: setSea, onHover: setHover, onReady: setIso, focusOnClick: true, onUserMove: () => onUserMoveRef.current?.() })
    handleRef.current = handle
    handle.map.once('load', () => setMap(handle.map))
    const markers = markersRef.current
    return () => {
      for (const { marker } of markers.values()) marker.remove()
      markers.clear()
      handle.destroy()
      handleRef.current = null
      setMap(null)
    }
  }, [])

  // 핀을 다시 꽂고 모두 보이게 맞춘다
  const pinKey = pins.map((p) => `${p.key}@${p.lat},${p.lng}`).join('|')
  // 판에 마우스를 올린 구역의 관심 수
  const counts = useMemo(() => countByRegion(iso, pins.map((p) => [p.lng, p.lat] as const)), [iso, pins])
  useEffect(() => {
    const handle = handleRef.current
    if (!handle || !map) return
    const markers = markersRef.current
    for (const { marker } of markers.values()) marker.remove()
    markers.clear()
    handle.untrackAll()
    // 멀리서는 공매 지도처럼 시 판을 관심 수만큼 짙게 (히트맵)
    handle.setHeat(pins.map((p) => [p.lng, p.lat]))
    for (const p of pins) {
      const el = document.createElement('button')
      el.type = 'button'
      el.title = `[${FAVORITE_LABEL[p.type]}] ${p.title}`
      el.setAttribute('aria-label', el.title)
      stylePin(el, p.type, false)
      el.addEventListener('click', (e) => {
        e.stopPropagation()
        onSelectRef.current(p.key)
      })
      const marker = new Marker({ element: el }).setLngLat([p.lng, p.lat]).addTo(handle.map)
      handle.track(marker, p.lng, p.lat)
      markers.set(p.key, { marker, el })
    }
    if (pins.length === 1) {
      map.jumpTo({ center: [pins[0].lng, pins[0].lat], zoom: 14 })
    } else if (pins.length > 1) {
      const bounds = new LngLatBounds()
      for (const p of pins) bounds.extend([p.lng, p.lat])
      map.fitBounds(bounds, { padding: 60, maxZoom: 15, duration: 0 })
    }
    // pins 는 pinKey 로 비교한다 (배열은 그릴 때마다 새로 만들어져 넣으면 핀을 매번 다시 꽂는다)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, pinKey])

  // 고른 핀 강조 + 그쪽으로
  useEffect(() => {
    for (const [key, { el }] of markersRef.current) {
      const pin = pins.find((p) => p.key === key)
      if (pin) stylePin(el, pin.type, key === selected)
      el.style.zIndex = key === selected ? '10' : '1'
    }
    const pin = pins.find((p) => p.key === selected)
    if (pin && map) map.easeTo({ center: [pin.lng, pin.lat], zoom: Math.max(map.getZoom(), 13), duration: 500 })
    // pins 는 pinKey 로 비교한다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, map, pinKey])

  return (
    <div className={`relative overflow-hidden ${ISO_MAP_BG} ${className ?? 'h-full w-full'}`}>
      <IsoSea show={sea} />
      {/* 넓게 볼 때 시도에 마우스를 올리면 핀을 숨긴다 (공매 지도처럼) */}
      <div className={`absolute inset-0 ${hover?.kind === 'sido' ? '[&_.maplibregl-marker]:invisible' : ''}`}>
        <div ref={containerRef} className="h-full w-full" />
      </div>
      <IsoHoverTag pick={hover} count={iso ? (counts.get(hover?.code ?? '') ?? 0) : null} unit="곳" className="absolute top-2 left-2 z-10" />
      {map && <MapScaleBar map={map} className="absolute bottom-2 left-2 z-10" />}
    </div>
  )
}

/** 핀 모양 — 값을 하나씩 바꾼다. style 을 통째로 덮으면 지도가 핀에 적어 둔 위치(transform)가 지워진다 */
function stylePin(el: HTMLElement, type: FavoriteType, active: boolean) {
  const size = active ? 22 : 16
  Object.assign(el.style, {
    width: `${size}px`,
    height: `${size}px`,
    borderRadius: '9999px',
    background: FAVORITE_COLOR[type],
    border: `${active ? 3 : 2}px solid #fff`,
    boxShadow: `0 1px 4px rgba(0,0,0,.35)${active ? `,0 0 0 4px ${FAVORITE_COLOR[type]}55` : ''}`,
    cursor: 'pointer',
    padding: '0',
  })
}
