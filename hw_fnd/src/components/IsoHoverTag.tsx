import type { IsoPick } from './isoMap'

/**
 * 지도에 마우스를 올린 구역과 그 건수 — 공매 지도와 같은 모양.
 * 넓게 볼 때(시도)는 "경기도 12곳 · 눌러서 확대", 가까이서(시군구)는 "경기도 성남시 3곳" (누르면 그 구역으로 — createIsoMap focusOnClick)
 */
export function IsoHoverTag({ pick, count, unit = '건', className = 'absolute top-3 left-3 z-40' }: { pick: IsoPick | null; count: number | null; unit?: string; className?: string }) {
  if (!pick) return null
  return (
    <p className={`pointer-events-none rounded-lg bg-white/95 px-2.5 py-1.5 text-xs shadow dark:bg-neutral-900/95 ${className}`}>
      {pick.kind === 'city' && <span className="text-neutral-500 dark:text-neutral-400">{pick.sido} </span>}
      <span className="font-semibold text-neutral-900 dark:text-neutral-50">{pick.name}</span>
      <span className="ml-1.5 font-semibold text-orange-600 dark:text-orange-400">{count == null ? '…' : `${count.toLocaleString()}${unit}`}</span>
      {pick.kind === 'sido' && <span className="ml-1.5 text-neutral-400">· 눌러서 확대</span>}
    </p>
  )
}
