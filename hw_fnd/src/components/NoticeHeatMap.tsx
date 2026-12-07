import { type Map as MapLibreMap, Marker } from 'maplibre-gl'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { NoticePoint } from '../api/client'
import { ISO_MAP_BG, type IsoMapHandle, createIsoMap } from './createIsoMap'
import { countByRegion } from './isoCounts'
import { IsoHoverTag } from './IsoHoverTag'
import type { IsoPick, IsoRegions } from './isoMap'
import { IsoSea } from './IsoSea'
import { MapScaleBar } from './MapScaleBar'

/** 목록 줄·요약 카드에 보일 것 — 부모가 공고에서 만든다 */
export interface NoticeRow {
  /** 상세 화면 (새 탭) — 없으면 링크 없이 */
  href: string | null
  /** 둘째 줄 (공고명 · 유형 · 접수 기간 …) */
  sub?: string
}

/** 점 하나 — 한 공고에 단지가 여럿이면 id 가 같은 점이 여럿이라 순번으로 구별한다 */
type Spot = NoticePoint & { key: string; code: string | null }

/**
 * 임대·분양 목록의 지도 — 공매 지도와 같은 흐름.
 * - 멀리서는 시 판을 공고 수만큼 짙은 주황으로(히트맵). 판에 마우스를 올리면 그 시(넓게 볼 때는 시도)의 건수.
 * - 구역을 누르면 그 구역이 화면에 꽉 차게 — 넓게 볼 때는 시도, 가까이서는 시군구. 시군구를 누르면 그 시군구 공고를 점으로 찍고
 *   옆 목록도 그 시군구로("○○의 단지 n곳"). 손으로 지도를 움직이면 풀려 다시 지도 범위 안의 것으로.
 * - 확대하면(축척 5km 이하) 숲·강을 칠하고 범위 안 공고를 모두 점으로.
 * - 점을 누르면 아래에 요약 카드(상세 보기 ↗), 목록 줄을 누르면 상세는 새 탭으로 열리고 지도는 그 시군구로.
 * 점은 목록의 검색 조건을 따른다 — 부모가 걸러서 넘긴다.
 */
export function NoticeHeatMap({
  points,
  rowOf,
  noun = '공고',
  color = '#ea580c',
  loading,
}: {
  points: NoticePoint[]
  rowOf: (id: string) => NoticeRow | null
  /** 건수 앞에 붙일 이름 (공고 · 단지) */
  noun?: string
  color?: string
  /** 좌표를 받는 중 */
  loading?: boolean
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const handleRef = useRef<IsoMapHandle | null>(null)
  const markersRef = useRef(new Map<string, Marker>())
  const listRef = useRef<HTMLUListElement>(null)
  const [map, setMap] = useState<MapLibreMap | null>(null)
  const [near, setNear] = useState(false)
  const [hover, setHover] = useState<IsoPick | null>(null)
  /** 경계를 받아 판을 다 올린 구역 — 점이 든 시군구를 알 때 */
  const [iso, setIso] = useState<IsoRegions | null>(null)
  /** 눌러서 고른 시군구 — 그 시군구 공고를 점으로, 목록도 그 시군구로 */
  const [city, setCity] = useState<IsoPick | null>(null)
  /** 지금 지도에 보이는 범위 [서, 남, 동, 북] */
  const [view, setView] = useState<[number, number, number, number] | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  /** 목록 줄에 마우스를 올린 점 */
  const [active, setActive] = useState<string | null>(null)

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
      focusOnClick: true,
      onFocus: setCity,
      // 손으로 움직이면(끌기·휠·확대) 요약 카드를 닫는다 (공매 지도처럼)
      onUserMove: () => setSelected(null),
    })
    handleRef.current = handle
    const readView = () => {
      const b = handle.map.getBounds()
      setView([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()])
    }
    handle.map.on('moveend', readView)
    // 빈 곳을 누르면 요약 카드를 닫는다 (점을 누른 건 점이 처리)
    handle.map.on('click', (e) => {
      if (!(e.originalEvent.target as HTMLElement | null)?.closest('.maplibregl-marker')) setSelected(null)
    })
    handle.map.once('load', () => {
      readView()
      setMap(handle.map)
    })
    const markers = markersRef.current
    return () => {
      for (const m of markers.values()) m.remove()
      markers.clear()
      handle.destroy()
      handleRef.current = null
      setMap(null)
    }
  }, [])

  const spots = useMemo<Spot[]>(
    () => points.map((p, i) => ({ ...p, key: `${p.id}#${i}`, code: iso?.regionAt(p.lng, p.lat) ?? null })),
    [points, iso],
  )
  const counts = useMemo(() => countByRegion(iso, points.map((p) => [p.lng, p.lat] as const)), [points, iso])

  // 히트맵 + 점 (점은 보일 때만 — 아래 효과). 부모가 points 를 걸러 새로 줄 때만 다시 꽂는다
  useEffect(() => {
    const handle = handleRef.current
    if (!handle || !map) return
    handle.setHeat(spots.map((p) => [p.lng, p.lat]))
    const markers = markersRef.current
    for (const m of markers.values()) m.remove()
    markers.clear()
    handle.untrackAll()
    for (const p of spots) {
      // 마커 바깥 칸은 maplibre 가 자리(transform)를 잡으므로 모양은 안쪽 버튼에만 — 바깥 style 을 통째로 바꾸면 자리가 날아간다
      const wrap = document.createElement('div')
      const el = document.createElement('button')
      el.type = 'button'
      el.title = p.label ?? ''
      el.setAttribute('aria-label', p.label ?? noun)
      el.addEventListener('click', (e) => {
        e.stopPropagation()
        setSelected(p.key)
      })
      wrap.append(el)
      const marker = new Marker({ element: wrap }).setLngLat([p.lng, p.lat]).addTo(handle.map)
      handle.track(marker, p.lng, p.lat)
      markers.set(p.key, marker)
    }
  }, [map, spots, noun])

  // 점 모양 — 확대했으면 다, 시군구를 골랐으면 그 시군구 것만, 고른 점·목록에서 짚은 점은 늘. 넓게 볼 때 시도에 마우스를 올리면 숨긴다
  useEffect(() => {
    for (const p of spots) {
      const wrap = markersRef.current.get(p.key)?.getElement()
      const el = wrap?.firstElementChild as HTMLElement | null | undefined
      if (!wrap || !el) continue
      const on = p.key === selected || p.key === active
      const show = on || near || (city != null && p.code === city.code)
      const size = on ? 18 : 12
      el.style.cssText = `display:block;width:${size}px;height:${size}px;border-radius:9999px;background:${color};border:2px solid #fff;box-shadow:0 1px 3px rgba(0,0,0,.4);cursor:pointer;padding:0`
      wrap.style.zIndex = on ? '30' : '1'
      wrap.style.visibility = show && hover?.kind !== 'sido' ? 'visible' : 'hidden'
    }
  }, [spots, near, city, selected, active, color, hover, map])

  // 옆 목록 — 시군구를 골랐으면 그 시군구, 아니면 지도에 보이는 범위 안
  const listed = useMemo(() => {
    if (city) return spots.filter((p) => p.code === city.code)
    if (!view) return []
    const [w, s, e, n] = view
    return spots.filter((p) => p.lng >= w && p.lng <= e && p.lat >= s && p.lat <= n)
  }, [spots, city, view])

  // 점을 고르면 목록의 그 줄이 보이게
  useEffect(() => {
    if (!selected) return
    listRef.current?.querySelector(`[data-key="${CSS.escape(selected)}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [selected])

  /** 목록에서 고르면 — 상세는 새 탭으로(줄이 링크), 지도는 그 점이 든 시군구가 꽉 차게만. 이미 그 시군구를 보고 있으면 그대로 */
  const focus = (p: Spot) => {
    setSelected(p.key)
    const handle = handleRef.current
    if (!handle || (city && p.code === city.code)) return
    if (!p.code || !handle.fitRegion(p.code)) handle.map.easeTo({ center: [p.lng, p.lat], duration: 500 })
  }

  const card = spots.find((p) => p.key === selected) ?? null
  const cardRow = card ? rowOf(card.id) : null

  return (
    <div>
      <p className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-500 dark:text-neutral-400" aria-live="polite">
        <span>
          {loading ? (
            '위치를 찾는 중…'
          ) : (
            <>
              지도에 {noun} <span className="font-semibold text-neutral-900 dark:text-neutral-100">{points.length.toLocaleString()}</span>곳
            </>
          )}
        </span>
        <span className="ml-auto">좌표를 찾은 {noun}만 나와요 · 시군구를 누르면 그곳 {noun}을 점으로</span>
      </p>

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className={`relative h-[58vh] min-h-[320px] overflow-hidden rounded-xl border border-neutral-200 lg:h-[640px] dark:border-neutral-800 ${ISO_MAP_BG}`}>
          <IsoSea show={near} />
          <div className="absolute inset-0 [&_.maplibregl-ctrl-bottom-right]:z-40! [&_.maplibregl-ctrl-top-right]:z-40!">
            <div ref={containerRef} className="h-full w-full" />
          </div>
          <IsoHoverTag pick={hover} count={iso ? (counts.get(hover?.code ?? '') ?? 0) : null} unit="곳" />
          {!map && <p className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-neutral-400">지도를 여는 중…</p>}
          {map && !card && <MapScaleBar map={map} className="absolute bottom-3 left-3 z-40" />}

          {card && (
            <div className="absolute right-3 bottom-3 left-3 z-40 max-w-sm rounded-xl bg-white p-3 shadow-lg ring-1 ring-neutral-200 dark:bg-neutral-900 dark:ring-neutral-700">
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-neutral-900 dark:text-neutral-50">{card.label}</p>
                  {cardRow?.sub && <p className="mt-0.5 line-clamp-2 text-xs text-neutral-500 dark:text-neutral-400">{cardRow.sub}</p>}
                </div>
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  aria-label="닫기"
                  className="-mt-1 -mr-1 cursor-pointer rounded p-1 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200"
                >
                  ✕
                </button>
              </div>
              {cardRow?.href && (
                <a
                  href={cardRow.href}
                  target="_blank"
                  rel="noopener"
                  className="btn-accent mt-2 flex h-8 items-center justify-center rounded-lg text-xs font-semibold"
                >
                  상세 보기 ↗
                </a>
              )}
            </div>
          )}
        </div>

        <aside
          aria-label={`지도 범위 안 ${noun}`}
          className="flex max-h-[45vh] min-h-0 flex-col overflow-hidden rounded-xl border border-neutral-200 lg:h-[640px] lg:max-h-none dark:border-neutral-800"
        >
          {city ? (
            <p className="flex items-center justify-between gap-2 border-b border-neutral-200 px-3 py-2 text-xs font-semibold text-neutral-600 dark:border-neutral-800 dark:text-neutral-300">
              <span className="min-w-0 truncate">
                <span className="font-bold text-orange-600 dark:text-orange-400">{city.name}</span>의 {noun} {listed.length.toLocaleString()}곳
              </span>
              <button
                type="button"
                onClick={() => handleRef.current?.clearFocus()}
                className="shrink-0 cursor-pointer font-medium text-orange-600 hover:underline dark:text-orange-400"
              >
                범위 전체 보기
              </button>
            </p>
          ) : (
            <p className="border-b border-neutral-200 px-3 py-2 text-xs font-semibold text-neutral-600 dark:border-neutral-800 dark:text-neutral-300">
              이 범위 {noun} {listed.length.toLocaleString()}곳
            </p>
          )}
          {listed.length === 0 ? (
            <p className="px-3 py-10 text-center text-sm text-neutral-400">
              {loading ? '위치를 찾는 중…' : city ? `${city.name}에 ${noun}이 없어요` : `이 범위에 ${noun}이 없어요`}
            </p>
          ) : (
            <ul ref={listRef} className="min-h-0 flex-1 divide-y divide-neutral-100 overflow-y-auto dark:divide-neutral-800">
              {listed.map((p) => {
                const row = rowOf(p.id)
                const on = p.key === selected
                const body = (
                  <>
                    <span className="block truncate text-sm font-semibold text-neutral-900 dark:text-neutral-50">{p.label}</span>
                    {row?.sub && <span className="mt-0.5 block truncate text-xs text-neutral-500 dark:text-neutral-400">{row.sub}</span>}
                  </>
                )
                const cls = `block w-full px-3 py-2.5 text-left transition-colors ${on ? 'bg-orange-50 dark:bg-orange-500/10' : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/60'}`
                return (
                  <li key={p.key} data-key={p.key} onMouseEnter={() => setActive(p.key)} onMouseLeave={() => setActive(null)}>
                    {row?.href ? (
                      <a href={row.href} target="_blank" rel="noopener" onClick={() => focus(p)} className={cls}>
                        {body}
                      </a>
                    ) : (
                      <button type="button" onClick={() => focus(p)} className={`${cls} cursor-pointer`}>
                        {body}
                      </button>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </aside>
      </div>
    </div>
  )
}
