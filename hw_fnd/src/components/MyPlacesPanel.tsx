import { useRef, useState } from 'react'
import { kindLabel } from '../utils/favoriteStyle'
import { type MyItem, dueText } from '../utils/myPlaces'
import type { MineKind } from '../utils/startPlace'
import { ROW_H, usePageSize } from '../utils/usePageSize'
import { Pager } from './ListPager'
import { MyItemIcon } from './MyItemIcon'

const TABS: { kind: MineKind; label: string; empty: string }[] = [
  { kind: 'favorites', label: '관심', empty: '하트를 누른 것이 여기에 모여요' },
  { kind: 'homes', label: '내 집', empty: '내 집·자산에 집을 등록하면 여기에 보여요' },
]

/**
 * 시세 지도의 왼쪽 창 — 내 목록. 은행 앱의 계좌 목록처럼 관심(아파트·매물·경공매·임대·분양)과 내 집을 한 줄씩.
 * 줄을 누르면 지도가 그곳으로 가고 오른쪽(휴대폰은 아래) 창이 뜬다. '지역 둘러보기'를 누르면 시도·시군구 지도로.
 */
export function MyPlacesPanel({
  kinds = ['favorites', 'homes'],
  kind,
  items,
  counts,
  activeKey,
  shown,
  top,
  onKind,
  onPick,
  onHover,
  onBrowse,
}: {
  /** 보여 줄 목록 — 공매·경매에는 내 집이 없다 */
  kinds?: readonly MineKind[]
  kind: MineKind
  /** 아직 받는 중이면 null */
  items: MyItem[] | null
  counts: Partial<Record<MineKind, number | null>>
  activeKey: string | null
  shown: boolean
  /** 창 위 끝 (px) — 휴대폰은 아래 반 */
  top: number
  onKind: (kind: MineKind) => void
  onPick: (item: MyItem) => void
  onHover: (key: string | null) => void
  onBrowse: () => void
}) {
  const listRef = useRef<HTMLUListElement>(null)
  const pageSize = usePageSize(listRef)
  const list = items ?? []
  const count = Math.max(1, Math.ceil(list.length / pageSize))
  const [page, setPage] = useState(0)
  // 다른 목록으로 바꾸면 첫 쪽, 옆으로 넘겨 다른 쪽의 것을 보면 그 쪽으로 (그리는 중에 바로 맞춘다)
  const place = `${kind}|${activeKey}`
  const [prevPlace, setPrevPlace] = useState(place)
  if (place !== prevPlace) {
    setPrevPlace(place)
    const at = list.findIndex((i) => i.key === activeKey)
    if (at >= 0) setPage(Math.floor(at / pageSize))
    else if (!prevPlace.startsWith(`${kind}|`)) setPage(0)
  }
  const pageNow = Math.min(page, count - 1)

  return (
    <aside
      aria-label="내 목록"
      inert={!shown}
      style={{ top }}
      className={[
        'absolute bottom-11 left-3 z-40 flex w-[calc(100%-24px)] flex-col rounded-2xl border border-white/50 bg-white/45 shadow-xl backdrop-blur-md transition-[translate,opacity,top] duration-500 ease-out max-sm:top-[50%]! max-sm:[@media(max-height:700px)]:top-[44%]! sm:left-4 sm:w-(--list-w) dark:border-neutral-700/50 dark:bg-neutral-900/45',
        shown ? 'translate-x-0 opacity-100' : 'pointer-events-none -translate-x-[110%] opacity-0',
      ].join(' ')}
    >
      <div className="flex items-center justify-between gap-2 border-b border-neutral-500/15 pt-1.5 pr-3 pl-2">
        <div role="tablist" aria-label="내 목록 고르기" className="flex">
          {TABS.filter((t) => kinds.includes(t.kind)).map((t) => (
            <button
              key={t.kind}
              type="button"
              role="tab"
              aria-selected={t.kind === kind}
              onClick={() => t.kind !== kind && onKind(t.kind)}
              className={`-mb-px cursor-pointer border-b-2 px-3 py-2 text-base transition-colors ${t.kind === kind ? 'border-neutral-900 font-bold dark:border-neutral-50' : 'border-transparent text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-100'}`}
            >
              {t.label}
              {counts[t.kind] != null && <span className={`ml-1 text-sm font-semibold ${t.kind === kind ? 'text-orange-600 dark:text-orange-400' : ''}`}>{counts[t.kind]}</span>}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={onBrowse}
          title="시도·시군구를 눌러 다른 지역을 봐요"
          className="flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-full bg-neutral-500/10 px-3 text-xs font-medium text-neutral-600 transition-colors hover:bg-neutral-500/20 hover:text-neutral-900 dark:text-neutral-300 dark:hover:text-neutral-50"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15" />
          </svg>
          지역 둘러보기
        </button>
      </div>

      <ul ref={listRef} className="flex min-h-0 flex-1 basis-0 flex-col divide-y divide-neutral-500/15 overflow-hidden px-2">
        {items == null && <li className="px-2 py-6 text-center text-xs text-neutral-500">불러오는 중…</li>}
        {items?.length === 0 && <li className="px-2 py-6 text-center text-xs text-neutral-500">{TABS.find((t) => t.kind === kind)?.empty}</li>}
        {list.slice(pageNow * pageSize, (pageNow + 1) * pageSize).map((i) => (
          <MyRow key={i.key} item={i} active={i.key === activeKey} onPick={() => onPick(i)} onHover={(on) => onHover(on ? i.key : null)} />
        ))}
      </ul>
      {count > 1 && <Pager page={pageNow} count={count} onPage={setPage} />}
    </aside>
  )
}

/** 한 줄 — 종류 그림 · 이름과 한 줄 설명 · 시세와 한 달 오름내림(없으면 마감) */
function MyRow({ item: i, active, onPick, onHover }: { item: MyItem; active: boolean; onPick: () => void; onHover: (on: boolean) => void }) {
  const due = dueText(i.dueDate)
  const m = i.change
  return (
    <li
      className={`rounded-lg transition-colors ${active ? 'bg-orange-500/15 ring-1 ring-orange-500/50 ring-inset' : 'hover:bg-neutral-500/10'}`}
      style={{ height: `${ROW_H / 16}rem` }}
      onMouseEnter={() => onHover(true)}
      onMouseLeave={() => onHover(false)}
    >
      <button type="button" onClick={onPick} aria-current={active ? 'true' : undefined} className="flex h-full w-full cursor-pointer items-center gap-3 px-2 text-left">
        <MyItemIcon kind={i.kind} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">{i.title}</span>
          <span className="block truncate text-xs text-neutral-500 dark:text-neutral-400">{[i.kind !== 'HOME' && !i.sub.startsWith(kindLabel(i.kind)) && kindLabel(i.kind), i.sub].filter(Boolean).join(' · ')}</span>
        </span>
        <span className="shrink-0 text-right">
          {i.price && <span className="block text-sm font-bold">{i.price}</span>}
          {i.price ? (
            <span className={`block text-xs font-semibold ${m == null || m === 0 ? 'text-neutral-400' : m > 0 ? 'text-rose-500' : 'text-blue-500'}`} title={i.changeTitle ?? '최근 한 달 오르내림'}>
              {m == null ? '—' : `${m > 0 ? '+' : ''}${m}%`}
            </span>
          ) : (
            due && <span className={`block text-xs font-semibold ${due === '마감' ? 'text-neutral-400' : 'text-orange-600 dark:text-orange-400'}`}>{due}</span>
          )}
        </span>
      </button>
    </li>
  )
}
