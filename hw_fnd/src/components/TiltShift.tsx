import { useState } from 'react'
import { MAX_PILLARS } from '../utils/stationPillar'

/** 또렷하게 둘 자리 — 지도 상자 안의 타원 (px) */
export interface FocusSpot {
  x: number
  y: number
  rx: number
  ry: number
}

/** 흐림을 겹쳐 가운데에서 멀수록 더 흐리게 — from·to 는 타원 반지름의 몇 % 에서 시작해 다 흐려지는지 */
const LAYERS = [
  { blur: 1.5, from: 96, to: 122 },
  { blur: 4, from: 120, to: 165 },
  { blur: 8, from: 160, to: 230 },
]

/** 역 안내 기둥 자리는 흐리지 않게 비운다 — 자리는 stationPillars 가 지도 상자에 CSS 변수로 적는다 (기둥이 없으면 화면 밖) */
const HOLES = Array.from({ length: MAX_PILLARS }, (_, i) =>
  `radial-gradient(ellipse var(--pillar-rx, 1px) var(--pillar-ry, 1px) at var(--pillar-x${i}, -999px) var(--pillar-y${i}, -999px), transparent 70%, #000 100%)`)

/**
 * 미니어처 사진(틸트 시프트)처럼 — 고른 단지 둘레만 또렷하고 멀어질수록 흐리게. 지도 바로 위에 덮고 마우스는 그대로 지나간다.
 * 투명도는 겹마다 준다: 감싼 상자에 주면 그 안의 backdrop-filter 는 지도를 못 보고 흐려지지 않는다
 */
export function TiltShift({ spot }: { spot: FocusSpot | null }) {
  // 사라지는 동안에도 마지막 자리에 남는다
  const [shown, setShown] = useState(spot)
  if (spot && spot !== shown) setShown(spot)
  if (!shown) return null
  return LAYERS.map((l) => {
    const mask = [`radial-gradient(ellipse ${shown.rx}px ${shown.ry}px at ${shown.x}px ${shown.y}px, transparent ${l.from}%, #000 ${l.to}%)`, ...HOLES].join(', ')
    return (
      <div
        key={l.blur}
        aria-hidden
        className={`pointer-events-none absolute inset-0 transition-opacity duration-700 starting:opacity-0 ${spot ? 'opacity-100' : 'opacity-0'}`}
        style={{ backdropFilter: `blur(${l.blur}px)`, WebkitBackdropFilter: `blur(${l.blur}px)`, maskImage: mask, WebkitMaskImage: mask, maskComposite: 'intersect', visibility: spot ? undefined : 'hidden', transitionProperty: 'opacity, visibility' }}
      />
    )
  })
}
