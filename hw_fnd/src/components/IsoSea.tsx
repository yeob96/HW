import type { CSSProperties } from 'react'
import { ISO_SEA } from './isoMap'

/**
 * 아이소메트릭 지도 뒤 바다 — 숲·강을 칠할 만큼 확대하면(createIsoMap zoomDetail 의 onSea) 판 밖을 바다색으로.
 * 지도의 바다 가리개(isoMap iso-sea-mask)와 같은 단색이어야 이음매가 안 보인다. 지도 컨테이너보다 앞(아래)에 둔다
 */
export function IsoSea({ show }: { show: boolean }) {
  return (
    <div
      aria-hidden
      style={{ '--sea-light': ISO_SEA.light, '--sea-dark': ISO_SEA.dark } as CSSProperties}
      className={`pointer-events-none absolute inset-0 bg-(--sea-light) dark:bg-(--sea-dark) ${show ? '' : 'hidden'}`}
    />
  )
}
