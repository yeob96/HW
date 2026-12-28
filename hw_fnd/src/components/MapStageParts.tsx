import type { ReactNode, RefObject } from 'react'
import type { PopularPeriod } from '../api/client'
import { FOLD_HANDLE_H, type MapStage } from '../utils/useMapStage'
import type { ComplexMapControls } from './ComplexMap'
import { type MapTool, MapToolsMenu } from './MapToolsMenu'
import { OrbitControls } from './OrbitControls'
import { ISO_MAP_BG } from './createIsoMap'

/** 지도가 화면을 가득 채우는 화면의 조각들 — 아파트 시세와 공매·경매가 같은 모습이게 (자리 셈은 utils/useMapStage) */

/**
 * 화면 가득 — 위 메뉴 줄을 뺀 나머지가 모두 지도 (높이는 useMapStage 가 잰다. 재기 전에는 57px 로).
 * 물건 창이 떠 있으면(covered) 지도 오른쪽 아래 정보(i) 단추를 숨긴다 — 넓은 화면은 창 모서리 밖으로 반쯤 삐져나와 보였다 (닫으면 다시).
 * 좁은 화면은 물건 창이 아래 끝까지 덮으므로 왼쪽 아래 축척도 숨긴다 (비치는 창 뒤로 어른거리지 않게)
 */
export function MapStagePage({ stage, title, covered, children }: { stage: MapStage; title: string; covered: boolean; children: ReactNode }) {
  const { pageRef, narrow } = stage
  return (
    <div
      ref={pageRef}
      className={`relative h-[calc(100dvh-57px)] overflow-hidden text-neutral-900 dark:text-neutral-100 ${ISO_MAP_BG} ${covered ? '[&_.maplibregl-ctrl-bottom-right]:invisible' : ''} ${covered && narrow ? '[&_.map-scale]:invisible' : ''}`}
    >
      <h1 className="sr-only">{title}</h1>
      {children}
    </div>
  )
}

/**
 * 지도 위 — 가운데 검색창과 그 아래 한 줄(안내·단추). 빈 자리는 지도를 그대로 누를 수 있게.
 * 동 칸에 들어가거나 물건 창이 뜨면 위로 접힌다 — 손잡이만 위 메뉴 줄 바로 아래에 남는다 (내 목록은 손잡이도 없이)
 */
export function MapSearchOverlay({ stage, search, below, listOpen }: { stage: MapStage; search: ReactNode; below: ReactNode; /** 목록 창이 열려 있는지 */ listOpen: boolean }) {
  const { searchRef, overlayRef, overlayH, searchFolded, canFold, bare, toggleSearch } = stage
  return (
    <div
      ref={overlayRef}
      style={{ transform: searchFolded ? `translateY(-${Math.max(overlayH - (bare ? 0 : FOLD_HANDLE_H), 0)}px)` : undefined }}
      className={`pointer-events-none absolute inset-x-0 top-0 z-[70] flex flex-col gap-2 p-3 pr-16 transition-transform duration-500 ease-out sm:p-4 sm:pr-[72px] min-[1040px]:pr-4 ${canFold ? 'pb-0!' : ''}`}
    >
      <div className={`pointer-events-auto mx-auto w-full max-w-(--search-w) transition-opacity duration-500 ${searchFolded ? 'pointer-events-none! opacity-0' : ''}`} inert={searchFolded}>
        <div ref={searchRef}>{search}</div>
        {below && (
          // 목록 창이 열려 있으면 오른쪽 끝으로 — 가운데에 두면 좁은 창에서 목록 머리를 덮는다
          <div className={`mt-2 flex flex-wrap items-center justify-center gap-1.5 ${listOpen ? 'sm:justify-end' : ''}`}>{below}</div>
        )}
      </div>
      {/* 손잡이 — 누르면 검색창이 내려오고, 다시 누르면 올라간다 */}
      {canFold && !bare && (
        <button
          type="button"
          onClick={toggleSearch}
          aria-expanded={!searchFolded}
          aria-label={searchFolded ? '검색창 펼치기' : '검색창 접기'}
          title={searchFolded ? '검색창 펼치기' : '검색창 접기'}
          style={{ height: FOLD_HANDLE_H }}
          className="pointer-events-auto mx-auto -mt-2 flex cursor-pointer items-center gap-1 rounded-b-xl border border-t-0 border-white/50 bg-white/70 px-4 text-xs font-medium text-neutral-600 shadow-md backdrop-blur-md transition-colors hover:bg-white/90 hover:text-neutral-900 dark:border-neutral-700/50 dark:bg-neutral-900/70 dark:text-neutral-300 dark:hover:bg-neutral-900/90 dark:hover:text-neutral-50"
        >
          {searchFolded && <span>검색</span>}
          <svg viewBox="0 0 24 24" className={`size-4 transition-transform duration-300 ${searchFolded ? '' : 'rotate-180'}`} fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
      )}
    </div>
  )
}

/** 검색창 아래 한 줄 안내 */
export function MapStatus({ children }: { children: ReactNode }) {
  return (
    // 좁은 화면에서는 두 줄로 — 말줄임표로 자르면 '눌러 보세요' 같은 할 일이 사라진다
    <p className="w-fit max-w-full rounded-2xl bg-white/70 px-3 py-1 text-xs break-keep text-neutral-600 shadow-sm backdrop-blur-md dark:bg-neutral-900/70 dark:text-neutral-300" role="status">
      {children}
    </p>
  )
}

/** 검색창 아래 줄 맨 앞의 종류 고르기 — 공매 | 경매 */
export function MapKindSwitch<K extends string>({ label, kinds, value, onChange }: { label: string; kinds: readonly (readonly [K, string])[]; value: K; onChange: (kind: K) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-full bg-white/70 p-0.5 shadow-sm backdrop-blur-md dark:bg-neutral-900/70">
      {kinds.map(([k, text]) => (
        <button
          key={k}
          type="button"
          role="radio"
          aria-checked={k === value}
          onClick={() => k !== value && onChange(k)}
          className={`cursor-pointer rounded-full px-3 py-0.5 text-xs font-semibold transition-colors ${k === value ? 'bg-orange-500 text-white' : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-300 dark:hover:text-neutral-50'}`}
        >
          {text}
        </button>
      ))}
    </div>
  )
}

/** 내 목록으로 돌아가는 단추 — '내 관심 3 보기' */
export function MineEntryButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="cursor-pointer rounded-full bg-orange-500 px-3 py-1 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-orange-600">
      {children}
    </button>
  )
}

/**
 * 오른쪽 위 지도 설정(톱니)과, 물건을 골랐을 때의 도는 지도 멈춤·다시 시작·나침반.
 * 설정은 검색창을 접고 물건 창이 떠 있으면 숨긴다 — 물건 창이 손잡이 아래로 내려올 때 설정 단추 윗머리만 삐져나왔다.
 * 멈춤 단추는 물건 창을 위까지 펼치면 설정 단추처럼 위로 올라가 사라진다
 */
export function MapCorner({
  stage,
  controls,
  picked,
  shown,
  rail,
  onRail,
  extra,
}: {
  stage: MapStage
  controls: RefObject<ComplexMapControls | null>
  /** 물건 창이 떠 있는지 */
  picked: boolean
  /** 물건 창이 (닫히는 중이라도) 그려져 있는지 */
  shown: boolean
  rail: boolean
  onRail: (on: boolean) => void
  extra?: MapTool[]
}) {
  const hidden = stage.searchFolded && picked
  return (
    <>
      <div
        inert={hidden}
        className={`absolute top-[22px] right-3 z-50 rounded-lg shadow-lg transition-[opacity,translate] duration-500 ease-out sm:top-[26px] sm:right-4 ${hidden ? 'pointer-events-none -translate-y-14 opacity-0' : ''}`}
      >
        <MapToolsMenu controls={controls} zoom={false} rail={rail} onRail={onRail} extra={extra} onOpenChange={stage.setToolsOpen} />
      </div>
      {shown && <OrbitControls controls={controls} {...stage.orbit} />}
    </>
  )
}

/** 시군구 안에서 마우스를 올린 동 — 지도 아래 가운데 (구역 이름표 자리) */
export function AreaTag({ city, name, count, unit, current }: { /** 같은 시의 다른 구면 그 구 이름 */ city?: string | null; name: string; count: number | null; unit: string; current: boolean }) {
  return (
    <p className="pointer-events-none absolute bottom-3 left-1/2 z-40 -translate-x-1/2 rounded-lg bg-white/95 px-2.5 py-1.5 text-xs whitespace-nowrap shadow dark:bg-neutral-900/95">
      {city && <span className="mr-1 text-neutral-500 dark:text-neutral-400">{city}</span>}
      <span className="font-semibold text-neutral-900 dark:text-neutral-50">{name}</span>
      {count != null && (
        <span className="ml-1.5 font-semibold text-orange-600 dark:text-orange-400">
          {count.toLocaleString()}
          {unit}
        </span>
      )}
      <span className="ml-1.5 text-neutral-500 dark:text-neutral-400">{current ? '· 보고 있는 구역' : '· 눌러서 보기'}</span>
    </p>
  )
}

export const miniSelect =
  'h-7 shrink-0 cursor-pointer rounded-lg border border-neutral-300/70 bg-white/70 px-1.5 text-xs text-neutral-700 outline-none focus:border-orange-500 dark:border-neutral-600/70 dark:bg-neutral-800/70 dark:text-neutral-200'

/** 왼쪽 목록 창 — 시군구를 고르면 왼쪽에서 스르륵. 많이 비치게. 휴대폰은 아래 반 */
export function MapListPanel<S extends string>({
  label,
  shown,
  top,
  eyebrow,
  eyebrowTitle,
  title,
  area,
  count,
  sort,
  sorts,
  onSort,
  onClose,
  closeLabel,
  children,
}: {
  /** 창 이름 (스크린 리더) */
  label: string
  shown: boolean
  top: number
  /** 이름 위 작은 글자 (시도) */
  eyebrow?: string
  eyebrowTitle?: string
  title?: string
  /** 들어가 있는 동 */
  area?: string | null
  /** '116건' */
  count: string
  sort: S
  sorts: readonly { value: S; label: string }[]
  onSort: (sort: S) => void
  onClose: () => void
  closeLabel: string
  children: ReactNode
}) {
  return (
    <aside
      aria-label={label}
      inert={!shown}
      style={{ top }}
      className={[
        'group/list absolute bottom-11 left-3 z-40 flex w-[calc(100%-24px)] flex-col rounded-2xl border border-white/50 bg-white/45 shadow-xl backdrop-blur-md transition-[translate,opacity,top] duration-500 ease-out max-sm:top-[50%]! max-sm:[@media(max-height:700px)]:top-[44%]! sm:left-4 sm:w-(--list-w) dark:border-neutral-700/50 dark:bg-neutral-900/45',
        shown ? 'translate-x-0 opacity-100' : 'pointer-events-none -translate-x-[110%] opacity-0',
      ].join(' ')}
    >
      {/* 지역 이름과 정렬·닫기를 한 줄에 — 정렬·닫기는 이름 줄 높이에 (창을 384px 로 넓혀 긴 이름도 한 줄에) */}
      <div className="flex items-end justify-between gap-2 px-4 pt-3 pb-2">
        <div className="min-w-0">
          <p title={eyebrowTitle ?? eyebrow} className="truncate text-xs text-neutral-500 max-sm:[@media(max-height:700px)]:hidden [@media(max-height:540px)]:hidden dark:text-neutral-400">
            {eyebrow}
          </p>
          <p className="flex items-baseline gap-2">
            <span className="truncate text-base font-bold">
              {title}
              {area && <span className="text-neutral-500 dark:text-neutral-400"> › {area}</span>}
            </span>
            <span className="shrink-0 text-sm font-semibold text-orange-600 dark:text-orange-400">{count}</span>
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <select aria-label="정렬" value={sort} onChange={(e) => onSort(e.target.value as S)} className={miniSelect}>
            {sorts.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={onClose}
            aria-label={closeLabel}
            title="닫기"
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-neutral-500 transition-colors hover:bg-neutral-500/15 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-100"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </div>
      </div>
      {children}
    </aside>
  )
}

const TOP_PERIODS: { value: PopularPeriod; label: string }[] = [
  { value: 'day', label: '일간' },
  { value: 'week', label: '주간' },
  { value: 'month', label: '월간' },
]

/** 목록 창의 TOP 10 줄 — 순위와 그 기간(일간·주간·월간) 고르개를 한 줄에 */
export function TopTenRow({ period, onPeriod, children }: { period: PopularPeriod; onPeriod: (period: PopularPeriod) => void; children: ReactNode }) {
  return (
    <div className="flex items-center gap-1.5 border-y border-neutral-500/15 py-1 pr-2">
      {children}
      <select aria-label="TOP 10 기간" value={period} onChange={(e) => onPeriod(e.target.value as PopularPeriod)} className={miniSelect}>
        {TOP_PERIODS.map((p) => (
          <option key={p.value} value={p.value}>
            {p.label}
          </option>
        ))}
      </select>
    </div>
  )
}
