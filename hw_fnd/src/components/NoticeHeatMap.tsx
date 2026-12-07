import { type Map as MapLibreMap, Marker } from 'maplibre-gl'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { NoticePoint } from '../api/client'
import { ISO_MAP_BG, type IsoMapHandle, createIsoMap } from './createIsoMap'
import type { IsoPick, IsoRegions } from './isoMap'
import { IsoSea } from './IsoSea'
import { MapScaleBar } from './MapScaleBar'

/**
 * 임대·분양 목록의 지도 — 공매 지도처럼 멀리서는 시 판을 공고 수만큼 짙은 주황으로(히트맵),
 * 확대하면(축척 5km 이하) 숲·강을 칠하고 공고 자리에 점을 찍는다. 점을 누르면 그 공고 상세가 새 탭으로.
 * 판에 마우스를 올리면 그 시(넓게 볼 때는 시도)의 공고 수.
 * 점은 목록의 검색 조건을 따른다 — 부모가 걸러서 넘긴다.
 */
export function NoticeHeatMap({
  points,
  hrefOf,
  noun = '공고',
  color = '#ea580c',
  loading,
}: {
  points: NoticePoint[]
  /** 점을 누르면 열 주소 — 없으면 누를 수 없는 점 */
  hrefOf: (id: string) => string | null
  /** 건수 앞에 붙일 이름 (공고 · 단지) */
  noun?: string
  color?: string
  /** 좌표를 받는 중 */
  loading?: boolean
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const handleRef = useRef<IsoMapHandle | null>(null)
  const markersRef = useRef<Marker[]>([])
  const hrefRef = useRef(hrefOf)
  const [map, setMap] = useState<MapLibreMap | null>(null)
  const [near, setNear] = useState(false)
  const [hover, setHover] = useState<IsoPick | null>(null)
  /** 경계를 받아 판을 다 올린 구역 — 건수를 시·시도로 셀 때 */
  const [iso, setIso] = useState<IsoRegions | null>(null)

  useEffect(() => {
    hrefRef.current = hrefOf
  }, [hrefOf])

  // 지도는 한 번만 — 대한민국 전체가 보이게
  useEffect(() => {
    if (!containerRef.current) return
    const handle = createIsoMap(containerRef.current, {
      center: [127.8, 36.0],
      zoom: 6.3,
      zoomDetail: true,
      onSea: setNear,
      onHover: setHover,
      onReady: setIso,
    })
    handleRef.current = handle
    handle.map.once('load', () => setMap(handle.map))
    return () => {
      for (const m of markersRef.current) m.remove()
      markersRef.current = []
      handle.destroy()
      handleRef.current = null
      setMap(null)
    }
  }, [])

  // 히트맵 + 점 (점은 확대했을 때만 보이게 — 아래 near 효과). 부모가 points 를 걸러 새로 줄 때만 다시 꽂는다
  useEffect(() => {
    const handle = handleRef.current
    if (!handle || !map) return
    handle.setHeat(points.map((p) => [p.lng, p.lat]))
    for (const m of markersRef.current) m.remove()
    handle.untrackAll()
    markersRef.current = points.map((p) => {
      const el = document.createElement('button')
      el.type = 'button'
      el.title = p.label ?? ''
      el.setAttribute('aria-label', p.label ?? noun)
      el.style.cssText = `width:12px;height:12px;border-radius:9999px;background:${color};border:2px solid #fff;box-shadow:0 1px 3px rgba(0,0,0,.4);cursor:pointer;padding:0`
      el.addEventListener('click', (e) => {
        e.stopPropagation()
        const href = hrefRef.current(p.id)
        if (href) window.open(href, '_blank', 'noopener')
      })
      const marker = new Marker({ element: el }).setLngLat([p.lng, p.lat]).addTo(handle.map)
      handle.track(marker, p.lng, p.lat)
      marker.getElement().style.visibility = 'hidden'
      return marker
    })
  }, [map, points, noun, color])

  useEffect(() => {
    for (const m of markersRef.current) m.getElement().style.visibility = near ? 'visible' : 'hidden'
  }, [near, points, map])

  // 판에 마우스를 올린 곳의 건수 — 시 코드(5자리)는 시도 코드(2자리)로 시작한다
  const counts = useMemo(() => {
    const c = new Map<string, number>()
    if (!iso) return c
    for (const p of points) {
      const code = iso.regionAt(p.lng, p.lat)
      if (!code) continue
      c.set(code, (c.get(code) ?? 0) + 1)
      c.set(code.slice(0, 2), (c.get(code.slice(0, 2)) ?? 0) + 1)
    }
    return c
  }, [points, iso])

  return (
    <div className={`relative h-[58vh] min-h-[320px] overflow-hidden rounded-xl border border-neutral-200 lg:h-[640px] dark:border-neutral-800 ${ISO_MAP_BG}`}>
      <IsoSea show={near} />
      <div className="absolute inset-0">
        <div ref={containerRef} className="h-full w-full" />
      </div>
      <div className="pointer-events-none absolute top-3 left-3 z-10 flex flex-col items-start gap-1.5">
        <span className="rounded-lg bg-white/90 px-2.5 py-1 text-xs text-neutral-700 shadow-sm dark:bg-neutral-900/90 dark:text-neutral-200">
          {loading ? '위치를 찾는 중…' : `지도에 ${noun} ${points.length.toLocaleString()}곳`}
          {!near && !loading && <span className="ml-1 text-neutral-400">· 확대하면 점으로</span>}
        </span>
        {hover && (
          <span className="rounded-lg bg-white/95 px-2.5 py-1 text-xs font-semibold text-neutral-900 shadow-sm dark:bg-neutral-900/95 dark:text-neutral-50">
            {hover.name} · {noun} {(counts.get(hover.code) ?? 0).toLocaleString()}곳
          </span>
        )}
      </div>
      {map && <MapScaleBar map={map} className="absolute bottom-2 left-2 z-10" />}
    </div>
  )
}
