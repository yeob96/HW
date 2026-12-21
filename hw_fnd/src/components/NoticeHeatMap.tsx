import { type Map as MapLibreMap, Marker } from 'maplibre-gl'
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import type { NoticePoint } from '../api/client'
import { ISO_MAP_BG, type IsoMapHandle, createIsoMap } from './createIsoMap'
import { countByRegion } from './isoCounts'
import { IsoHoverTag } from './IsoHoverTag'
import type { IsoPick, IsoRegions } from './isoMap'
import { IsoSea } from './IsoSea'
import { MapScaleBar } from './MapScaleBar'
import { BIG_CARD, BIG_FRAME, BIG_LIST, BIG_HOVER_TAG } from './bigMapClasses'
import { useBigMapLayout } from '../utils/useBigMapLayout'
import { BigMapSearch } from './BigMapSearch'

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
  big = false,
  search,
}: {
  /**
   * 지도 크게 보기 — 위 메뉴 줄 아래를 지도가 다 쓰고(아파트 시세처럼) 검색창은 위 가운데에, 목록은 왼쪽에 띄운다.
   * 같은 자리(DOM)에서 모양만 바꿔 지도를 다시 만들지 않는다
   */
  big?: boolean
  /** 크게 볼 때 지도 위에 띄울 검색창 (화면의 SearchPanel floating) */
  search?: ReactNode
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
  // 크게 볼 때 자리 — 공고를 고르면(요약 카드) 검색창을 위로 접는다
  const { frameStyle, overlayRef, overlayH, panelTop, folded, toggleFold } = useBigMapLayout(big, selected)
  /** 마우스를 올린 점 — 목록 줄에 올렸든 지도의 점에 올렸든. 그 점에 이름 박스를 세우고 목록 줄을 칠한다 */
  const [active, setActive] = useState<string | null>(null)
  /** 지도의 점에 마우스를 올렸을 때만 목록을 그 줄까지 굴린다 (목록에서 올린 건 이미 보인다) */
  const activeFromMapRef = useRef(false)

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
      expandable: true,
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
      // 마커 바깥 칸은 maplibre 가 자리(transform)를 잡으므로 모양은 안쪽 버튼(점 + 이름 박스)에만 — 바깥 style 을 통째로 바꾸면 자리가 날아간다
      const wrap = document.createElement('div')
      const el = document.createElement('button')
      el.type = 'button'
      el.setAttribute('aria-label', p.label ?? noun)
      const dot = document.createElement('span')
      dot.setAttribute('aria-hidden', 'true')
      // 이름 박스 — 공매 지도의 핀처럼 점 위로 얇은 선과 라벨(이름만)
      const box = document.createElement('span')
      box.setAttribute('aria-hidden', 'true')
      box.innerHTML = `<span class="${PIN_LABEL}"></span><span class="${PIN_LINE}"></span>`
      box.firstElementChild!.textContent = p.label ?? noun
      el.append(dot, box)
      el.addEventListener('click', (e) => {
        e.stopPropagation()
        setSelected(p.key)
      })
      el.addEventListener('mouseenter', () => {
        activeFromMapRef.current = true
        setActive(p.key)
      })
      el.addEventListener('mouseleave', () => setActive((k) => (k === p.key ? null : k)))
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
      const [dot, box] = (el?.children ?? []) as unknown as [HTMLElement?, HTMLElement?]
      if (!wrap || !el || !dot || !box) continue
      const on = p.key === selected || p.key === active
      const show = on || near || (city != null && p.code === city.code)
      const size = on ? 18 : 12
      // 누르기·올리기 쉽게 점보다 조금 넓은 버튼
      el.style.cssText = 'position:relative;display:flex;align-items:center;justify-content:center;padding:4px;cursor:pointer;background:none;border:0'
      dot.style.cssText = `display:block;width:${size}px;height:${size}px;border-radius:9999px;background:${on ? PIN_COLOR : color};border:2px solid #fff;box-shadow:0 1px 3px rgba(0,0,0,.4);transition:width .12s,height .12s`
      // 이름 박스 — 마우스를 올렸거나(지도·목록) 고른 점만. 지도 위쪽 끝이면 아래로 뒤집는다
      box.className = `pointer-events-none absolute left-1/2 flex -translate-x-1/2 items-center ${on ? 'visible' : 'invisible'}`
      if (on) placePin(wrap, box)
      // 마우스를 올린 점이 고른 점보다도 위에 — 이름이 이웃 점에 가리지 않게
      wrap.style.zIndex = p.key === active ? '40' : on ? '30' : '1'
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
    scrollListTo(listRef.current, selected)
  }, [selected])

  // 지도의 점에 마우스를 올리면 목록의 그 줄도 보이게 (목록에서 올린 건 굴리지 않는다)
  useEffect(() => {
    if (!active || !activeFromMapRef.current) return
    activeFromMapRef.current = false
    scrollListTo(listRef.current, active)
  }, [active])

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
    <div className={big ? `${BIG_FRAME} ${ISO_MAP_BG}` : undefined} style={frameStyle}>
      {/* 크게 볼 때 — 위 가운데에 검색창, 아래 손잡이로 접었다 내린다 */}
      {big && search && <BigMapSearch search={search} overlayRef={overlayRef} overlayH={overlayH} folded={folded} onToggle={toggleFold} />}
      <p className={`mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-500 dark:text-neutral-400 ${big ? 'hidden' : ''}`} aria-live="polite">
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

      <div className={big ? 'absolute inset-0' : 'grid gap-3 lg:grid-cols-[minmax(0,1fr)_340px]'}>
        <div className={big ? `absolute inset-0 overflow-hidden ${ISO_MAP_BG}` : `relative h-[58vh] min-h-[320px] overflow-hidden rounded-xl border border-neutral-200 lg:h-[640px] dark:border-neutral-800 ${ISO_MAP_BG}`}>
          <IsoSea show={near} />
          <div className="absolute inset-0 [&_.maplibregl-ctrl-bottom-right]:z-40! [&_.maplibregl-ctrl-top-right]:z-40!">
            <div ref={containerRef} className="h-full w-full" />
          </div>
          <IsoHoverTag pick={hover} count={iso ? (counts.get(hover?.code ?? '') ?? 0) : null} unit="곳" className={big ? BIG_HOVER_TAG : undefined} />
          {!map && <p className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-neutral-400">지도를 여는 중…</p>}
          {/* 거리 축척 — 휴대폰에서만 카드가 그 자리를 쓴다 */}
          {map && <MapScaleBar map={map} className={`absolute bottom-3 left-3 z-40 ${card ? 'hidden sm:block' : ''}`} />}

          {/* 고른 공고 — 넓은 화면은 왼쪽 위, 휴대폰은 아래 (위는 지도 버튼 자리) */}
          {card && (
            <div
              style={big ? { top: panelTop } : undefined}
              className={
                big
                  ? `${BIG_CARD} p-3`
                  : 'absolute right-3 bottom-3 left-3 z-50 max-w-sm rounded-xl bg-white p-3 shadow-lg ring-1 ring-neutral-200 sm:top-3 sm:right-auto sm:bottom-auto sm:w-full dark:bg-neutral-900 dark:ring-neutral-700'
              }
            >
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
          style={big ? { top: panelTop } : undefined}
          className={big ? BIG_LIST : 'flex max-h-[45vh] min-h-0 flex-col overflow-hidden rounded-xl border border-neutral-200 lg:h-[640px] lg:max-h-none dark:border-neutral-800'}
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
                // 지도의 점에 마우스를 올린 줄 — 왼쪽에 주황 막대를 세워 어느 공고인지 보이게
                const hot = p.key === active
                const body = (
                  <>
                    <span className="block truncate text-sm font-semibold text-neutral-900 dark:text-neutral-50">{p.label}</span>
                    {row?.sub && <span className="mt-0.5 block truncate text-xs text-neutral-500 dark:text-neutral-400">{row.sub}</span>}
                  </>
                )
                const cls = `block w-full border-l-4 px-3 py-2.5 text-left transition-colors ${hot ? 'border-[#9F1239]' : 'border-transparent'} ${on ? 'bg-orange-50 dark:bg-orange-500/10' : hot ? 'bg-neutral-50 dark:bg-neutral-800/60' : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/60'}`
                return (
                  <li
                    key={p.key}
                    data-key={p.key}
                    onMouseEnter={() => {
                      activeFromMapRef.current = false
                      setActive(p.key)
                    }}
                    onMouseLeave={() => setActive(null)}
                  >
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

/**
 * 점 위 이름 박스 — 공매 지도(OnbidMap)의 핀과 같은 모양: 크림슨 라벨 + 얇은 세로선.
 * 색은 고정값(hex) — dark-palette.css 가 다크 모드에서 팔레트 눈금을 뒤집지 않게
 */
const PIN_COLOR = '#9F1239'
const PIN_LABEL =
  'max-w-[180px] truncate rounded-md bg-[#9F1239] px-1.5 py-0.5 text-[11px] leading-4 font-bold whitespace-nowrap text-[#fffbeb] shadow-md dark:ring-1 dark:ring-[#fffbeb]/50'
const PIN_LINE = 'h-5 w-px bg-[#9F1239]'
/** 박스(선 20px + 라벨 20px)가 지도 위쪽 끝에 잘리면 아래로 뒤집는 기준 (화면 px) */
const PIN_FLIP_PX = 48

/** 점이 지도 위쪽 끝 가까이면 박스를 아래로 뒤집는다 — 지도에 붙어 있을 때만 잰다 */
function placePin(wrap: HTMLElement, box: HTMLElement) {
  const mapEl = wrap.closest('.maplibregl-map')
  const flip = mapEl != null && wrap.getBoundingClientRect().top - mapEl.getBoundingClientRect().top < PIN_FLIP_PX
  box.classList.toggle('bottom-1/2', !flip)
  box.classList.toggle('flex-col', !flip)
  box.classList.toggle('top-1/2', flip)
  box.classList.toggle('flex-col-reverse', flip)
}

/**
 * 목록 안에서만 그 줄이 보이게 굴린다 — scrollIntoView 는 페이지까지 굴려(좁은 화면에선 목록이 지도 아래)
 * 마우스 밑의 지도가 밀려 나간다
 */
function scrollListTo(list: HTMLElement | null, key: string) {
  const row = list?.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`)
  if (!list || !row) return
  const top = row.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop
  const bottom = top + row.offsetHeight
  if (top < list.scrollTop) list.scrollTo({ top, behavior: 'smooth' })
  else if (bottom > list.scrollTop + list.clientHeight) list.scrollTo({ top: bottom - list.clientHeight, behavior: 'smooth' })
}
