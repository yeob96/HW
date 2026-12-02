import type { Map as MapLibreMap } from 'maplibre-gl'
import { useEffect, useState } from 'react'

/** 막대가 차지할 수 있는 가장 긴 길이 (px) */
const MAX_PX = 120

interface Scale {
  px: number
  meters: number
}

/**
 * 거리 축척 — 지도 가운데에서 화면 가로 1px 이 몇 m 인지 재어, 1·2·5 단위의 딱 떨어지는 거리를
 * 긴 가로선과 양 끝·가운데 세로 눈금으로 보인다 (라이트는 검은 선, 다크는 흰 선).
 * 지도를 움직일 때마다 바뀌므로 지도 컴포넌트(목록 포함)를 다시 그리지 않게 따로 상태를 가진다.
 * 아이소메트릭 지도는 시야각이 좁아 원근이 거의 없어, 가운데에서 잰 값이 화면 전체에서 거의 같다.
 */
export function MapScaleBar({ map, className = '' }: { map: MapLibreMap | null; className?: string }) {
  const [scale, setScale] = useState<Scale | null>(null)

  useEffect(() => {
    if (!map) return
    let frame = 0
    const measure = () => {
      frame = 0
      const { clientWidth: w, clientHeight: h } = map.getContainer()
      if (w === 0) return
      const a = map.unproject([w / 2 - 50, h / 2])
      const b = map.unproject([w / 2 + 50, h / 2])
      const perPx = a.distanceTo(b) / 100
      if (!Number.isFinite(perPx) || perPx <= 0) return
      const meters = niceDistance(perPx * MAX_PX)
      setScale({ px: Math.round(meters / perPx), meters })
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure)
    }
    measure()
    map.on('move', schedule)
    map.on('resize', schedule)
    return () => {
      cancelAnimationFrame(frame)
      map.off('move', schedule)
      map.off('resize', schedule)
    }
  }, [map])

  if (!scale) return null
  const half = formatDistance(scale.meters / 2)
  return (
    <div
      role="img"
      aria-label={`축척 — 막대 길이 ${formatDistance(scale.meters)}`}
      className={`pointer-events-none px-1 text-neutral-900 dark:text-white ${className}`}
    >
      {/* 거리 — 양 끝·가운데 눈금 위에 */}
      <div className="relative h-3.5 text-[10px] leading-3.5 font-semibold tabular-nums" style={{ width: scale.px }}>
        <span className="absolute left-0 -translate-x-1/2">0</span>
        <span className="absolute left-1/2 -translate-x-1/2">{half}</span>
        <span className="absolute left-full -translate-x-1/2 whitespace-nowrap">{formatDistance(scale.meters)}</span>
      </div>
      {/* 긴 가로선 + 양 끝·가운데 세로 눈금 (라이트는 검은 선, 다크는 흰 선 — currentColor) */}
      <div className="relative mt-0.5 h-2 border-b-[1.5px] border-current" style={{ width: scale.px }}>
        <span className="absolute bottom-0 left-0 h-2 w-[1.5px] -translate-x-1/2 bg-current" />
        <span className="absolute bottom-0 left-1/2 h-1.5 w-[1.5px] -translate-x-1/2 bg-current" />
        <span className="absolute bottom-0 left-full h-2 w-[1.5px] -translate-x-1/2 bg-current" />
      </div>
    </div>
  )
}

/** max 이하에서 가장 긴 1·2·5 × 10ⁿ m */
function niceDistance(max: number): number {
  const pow = 10 ** Math.floor(Math.log10(max))
  const lead = max / pow
  return (lead >= 5 ? 5 : lead >= 2 ? 2 : 1) * pow
}

/** 500m · 1km · 2.5km */
function formatDistance(m: number): string {
  if (m >= 1000) {
    const km = m / 1000
    return `${Number.isInteger(km) ? km : km.toFixed(1)}km`
  }
  return `${Math.round(m)}m`
}
