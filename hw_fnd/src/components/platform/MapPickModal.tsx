import { Map as MapLibreMap, Marker, NavigationControl } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { fetchRegions, locateAddress } from '../../api/client'
import { type Spot, spotAt } from '../../api/platform'
import { readLastPlace } from '../../utils/startPlace'
import { collapseAttribution } from '../collapseAttribution'
import { SpotSearch } from './SpotSearch'
import { mutedText, plainButton, primaryButton } from './styles'

/** 건물 이름·길 이름·가게가 보이는 평면 지도 — 집 자리를 눌러 고르기 좋게 */
const STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty'
/** 적은 주소도 보던 곳도 없을 때 — 서울시청 */
const DEFAULT_CENTER: [number, number] = [126.978, 37.5665]
const NEAR_ZOOM = 17

/**
 * 지도에서 고르기 — 지도를 누르면 그 자리의 주소를 보여 주고, '이 자리로 고르기'를 누르면 돌려준다.
 * 위의 검색으로 동네를 찾아간 뒤 정확한 자리를 누를 수 있다. 처음에는 적어 둔 주소 → 보던 지역 → 서울에서 연다
 */
export function MapPickModal({ start, onPick, onClose }: { start: string | null; onPick: (spot: Spot) => void; onClose: () => void }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const showRef = useRef<((spot: Spot) => void) | null>(null)
  const [spot, setSpot] = useState<Spot | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [query, setQuery] = useState<string | null>(null)

  useEffect(() => {
    if (!containerRef.current) return
    const map = new MapLibreMap({
      container: containerRef.current,
      style: STYLE_URL,
      center: DEFAULT_CENTER,
      zoom: 11,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      attributionControl: { compact: true },
    })
    collapseAttribution(map)
    map.touchZoomRotate.disableRotation()
    map.addControl(new NavigationControl({ showCompass: false }), 'top-right')
    map.once('style.load', () => koreanLabels(map))

    const marker = new Marker({ color: '#ea580c' })
    let alive = true
    let asked = 0
    /** 사용자가 지도를 만졌으면 뒤늦게 온 처음 위치로 옮기지 않는다 */
    let touched = false
    map.on('dragstart', () => (touched = true))

    map.on('click', (e) => {
      const { lat, lng } = e.lngLat
      const turn = ++asked
      touched = true
      marker.setLngLat([lng, lat]).addTo(map)
      setSpot(null)
      setNote('주소를 찾는 중…')
      spotAt(lat, lng)
        .then((found) => {
          if (!alive || turn !== asked) return
          setSpot(found)
          setNote(null)
        })
        .catch(() => alive && turn === asked && setNote('이 자리의 주소를 찾지 못했어요. 가까운 건물을 눌러 보세요.'))
    })

    showRef.current = (found) => {
      asked++
      touched = true
      marker.setLngLat([found.lng, found.lat]).addTo(map)
      map.jumpTo({ center: [found.lng, found.lat], zoom: NEAR_ZOOM })
      setSpot(found)
      setNote(null)
    }

    const move = (lng: number, lat: number, zoom: number) => {
      if (alive && !touched) map.jumpTo({ center: [lng, lat], zoom })
    }
    const lastCode = readLastPlace()?.code
    if (start) {
      locateAddress(start, null)
        .then((p) => move(p.lng, p.lat, NEAR_ZOOM))
        .catch(() => {})
    } else if (lastCode) {
      fetchRegions()
        .then((regions) => {
          const r = regions.find((x) => x.code === lastCode)
          if (r) move(r.lng, r.lat, 14)
        })
        .catch(() => {})
    }

    return () => {
      alive = false
      showRef.current = null
      map.remove()
    }
    // 처음 위치는 창을 열 때 한 번만 본다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
    }
  }, [onClose])

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="지도에서 고르기" className="fixed inset-0 z-[900] flex items-center justify-center bg-black/60 p-3 sm:p-6" onClick={onClose}>
      <div
        className="flex h-full max-h-[860px] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-neutral-200 bg-white text-neutral-900 shadow-2xl dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 px-4 pt-3">
          <p className="text-sm font-semibold">지도에서 고르기</p>
          <button type="button" className={plainButton} onClick={onClose}>
            닫기
          </button>
        </div>
        <div className="flex px-4 py-2">
          <SpotSearch
            label="동네나 건물 찾기"
            value={query}
            onType={setQuery}
            onPick={(found) => {
              setQuery(null)
              showRef.current?.(found)
            }}
          />
        </div>
        <div className="relative min-h-0 flex-1">
          <div ref={containerRef} className="h-full w-full" />
        </div>
        <div className="flex flex-wrap items-center gap-3 border-t border-neutral-200 px-4 py-3 dark:border-neutral-800">
          <div className="min-w-0 flex-1" aria-live="polite">
            {spot ? (
              <>
                <p className="text-sm font-semibold break-keep">
                  {spot.road ?? spot.jibun}
                  {spot.name ? ` (${spot.name})` : ''}
                </p>
                {spot.road && spot.jibun && <p className={mutedText}>지번 {spot.jibun}</p>}
              </>
            ) : (
              <p className={mutedText}>{note ?? '지도를 눌러 집 자리를 고르세요.'}</p>
            )}
          </div>
          <button type="button" className={primaryButton} disabled={!spot} onClick={() => spot && onPick(spot)}>
            이 자리로 고르기
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}

/** 영어가 먼저 나오는 기본 지명을 한글로 */
function koreanLabels(map: MapLibreMap) {
  for (const layer of map.getStyle().layers) {
    if (layer.type !== 'symbol') continue
    const text = JSON.stringify(layer.layout?.['text-field'] ?? '')
    if (text.includes('name')) map.setLayoutProperty(layer.id, 'text-field', ['coalesce', ['get', 'name:ko'], ['get', 'name']])
  }
}
