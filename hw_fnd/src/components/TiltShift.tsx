import { useState } from 'react'

/** 또렷하게 둘 자리 — 지도 상자 안의 타원 (px) */
export interface FocusSpot {
  x: number
  y: number
  rx: number
  ry: number
}

/**
 * 흐림을 겹친다 — 단지 둘레와 화면 가운데는 옅게(첫 겹만), 화면 위아래와 모서리는 진하게(edge 가 있는 겹).
 * from·to 는 타원 반지름의 몇 % 에서 시작해 다 흐려지는지: focus 는 단지를 둘러싼 타원, edge 는 화면에 맞춘 타원(100% 가 위 끝)
 */
const LAYERS = [
  { blur: 1, focus: [105, 160], edge: null },
  { blur: 4, focus: [105, 135], edge: [62, 90] },
  { blur: 8, focus: [105, 135], edge: [80, 106] },
]

const ring = (rx: number, ry: number, spot: FocusSpot, [from, to]: number[]) =>
  `radial-gradient(ellipse ${rx}px ${ry}px at ${spot.x}px ${spot.y}px, transparent ${from}%, #000 ${to}%)`

/**
 * 미니어처 사진(틸트 시프트)처럼 — 고른 단지는 또렷하고 화면 위아래·모서리로 갈수록 흐리게. 지도 바로 위에 덮고 마우스는 그대로 지나간다.
 * 투명도는 겹마다 준다: 감싼 상자에 주면 그 안의 backdrop-filter 는 지도를 못 보고 흐려지지 않는다
 */
export function TiltShift({ spot }: { spot: FocusSpot | null }) {
  // 사라지는 동안에도 마지막 자리에 남는다
  const [shown, setShown] = useState(spot)
  if (spot && spot !== shown) setShown(spot)
  if (!shown) return null
  return LAYERS.map((l) => {
    // 단지는 창에 가리지 않은 지도의 가운데에 있다 — 단지에서 위 끝까지를 세로 반지름으로 잡으면 보이는 지도의 위아래가 똑같이 흐려진다.
    // 가로는 1.5배라 좌우 끝 가운데는 옅고 모서리는 진하다
    const mask = [ring(shown.rx, shown.ry, shown, l.focus), ...(l.edge ? [ring(Math.max(shown.x * 1.5, 1), Math.max(shown.y, 1), shown, l.edge)] : [])].join(', ')
    return (
      <div
        key={l.blur}
        aria-hidden
        className={`pointer-events-none absolute inset-0 transition-opacity starting:opacity-0 ${spot ? 'opacity-100 duration-700' : 'opacity-0 duration-300'}`}
        style={{ backdropFilter: `blur(${l.blur}px)`, WebkitBackdropFilter: `blur(${l.blur}px)`, maskImage: mask, WebkitMaskImage: mask, maskComposite: 'intersect', visibility: spot ? undefined : 'hidden', transitionProperty: 'opacity, visibility' }}
      />
    )
  })
}
