import { type ReactNode, type RefObject, useState } from 'react'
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

/** 왼쪽 위 카드의 모양 — 검색 카드와 추천의 조건 카드가 같은 자리에 같은 모습으로 */
export const COLUMN_CARD = 'rounded-2xl border border-white/60 bg-white/75 p-2.5 shadow-lg backdrop-blur-md dark:border-neutral-700/60 dark:bg-neutral-900/75'

/**
 * 왼쪽 기둥의 맨 위 카드 — 보는 방법(추천·지도) → 종류 → 지역·가격·검색어 → 안내. 위에서 아래로 읽으며 고르고, 바로 아래 목록으로 이어진다.
 * 휴대폰은 지역을 고르면 검색 칸을 접어 한 줄만 남기고(compact), 좁은 화면에서 물건 창이 뜨면 카드를 통째로 올려 손잡이만 남긴다
 */
export function MapSearchOverlay({ stage, views, lead, search, below }: { stage: MapStage; /** 보는 방법 — 늘 첫 줄 */ views: ReactNode; /** 종류 고르기 (공매·경매, 매매·전세·월세) */ lead?: ReactNode; search: ReactNode; /** 안내와 단추 */ below: ReactNode }) {
  const { searchRef, overlayRef, overlayH, searchFolded, canFold, canCompact, compact, toggleSearch } = stage
  // 접었다 펴는 동안에는 자르고, 다 펴진 뒤에는 고르는 창(지역·가격)이 카드 밖으로 열리게
  const [settled, setSettled] = useState(!compact)
  const [was, setWas] = useState(compact)
  if (compact !== was) {
    setWas(compact)
    setSettled(false)
  }
  return (
    <div
      ref={overlayRef}
      style={{ transform: searchFolded ? `translateY(-${Math.max(overlayH - FOLD_HANDLE_H, 0)}px)` : undefined }}
      // 휴대폰은 오른쪽에 지도 설정 단추 자리를 비우고, 넓은 화면은 목록 창과 같은 너비의 왼쪽 기둥
      className={`pointer-events-none absolute top-0 left-0 z-[70] flex w-full flex-col p-3 pr-16 transition-transform duration-500 ease-out sm:w-[calc(var(--list-w)+2rem)] sm:p-4 ${canFold ? 'pb-0!' : ''}`}
    >
      <section
        ref={searchRef}
        inert={searchFolded}
        className={`pointer-events-auto ${COLUMN_CARD} transition-opacity duration-500 ${searchFolded ? 'pointer-events-none! opacity-0' : ''}`}
      >
        <div className="flex items-center gap-2">
          {views}
          {canCompact && (
            <button
              type="button"
              onClick={toggleSearch}
              aria-expanded={!compact}
              className="flex h-9 shrink-0 cursor-pointer items-center gap-1 rounded-xl px-2.5 text-xs font-semibold text-neutral-600 hover:bg-neutral-500/12 dark:text-neutral-300"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                {compact ? <path d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14m9 16-4-4" /> : <path d="m6 15 6-6 6 6" />}
              </svg>
              <span>{compact ? '검색' : '접기'}</span>
            </button>
          )}
        </div>
        <div
          inert={compact}
          onTransitionEnd={(e) => {
            if (e.target === e.currentTarget && !compact) setSettled(true)
          }}
          className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out ${compact ? 'grid-rows-[0fr] opacity-0' : 'grid-rows-[1fr] opacity-100'}`}
        >
          <div className={`min-h-0 ${settled && !compact ? 'overflow-visible' : 'overflow-hidden'}`}>
            <div className="space-y-2 pt-2">
              {lead}
              {search}
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 empty:hidden">{below}</div>
            </div>
          </div>
        </div>
      </section>
      {/* 손잡이 — 누르면 검색 카드가 내려오고, 다시 누르면 올라간다 */}
      {canFold && (
        <button
          type="button"
          onClick={toggleSearch}
          aria-expanded={!searchFolded}
          aria-label={searchFolded ? '검색창 펼치기' : '검색창 접기'}
          title={searchFolded ? '검색창 펼치기' : '검색창 접기'}
          style={{ height: FOLD_HANDLE_H }}
          className="pointer-events-auto mx-auto flex cursor-pointer items-center gap-1 rounded-b-xl border border-t-0 border-white/50 bg-white/70 px-4 text-xs font-medium text-neutral-600 shadow-md backdrop-blur-md transition-colors hover:bg-white/90 hover:text-neutral-900 dark:border-neutral-700/50 dark:bg-neutral-900/70 dark:text-neutral-300 dark:hover:bg-neutral-900/90 dark:hover:text-neutral-50"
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

/** 검색 칸 아래 한 줄 안내 — 다음에 무엇을 누르면 되는지 */
export function MapStatus({ children }: { children: ReactNode }) {
  return (
    // 좁은 화면에서는 두 줄로 — 말줄임표로 자르면 '눌러 보세요' 같은 할 일이 사라진다
    <p className="w-full px-1 text-xs leading-relaxed break-keep text-neutral-600 dark:text-neutral-300" role="status">
      {children}
    </p>
  )
}

/** 종류 고르기 — 공매 | 경매, 매매 | 전세 | 월세. 보는 방법 바로 아래, 검색 칸 위 */
export function MapKindSwitch<K extends string>({ label, kinds, value, onChange }: { label: string; kinds: readonly (readonly [K, string])[]; value: K; onChange: (kind: K) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
      {kinds.map(([k, text]) => (
        <button
          key={k}
          type="button"
          role="radio"
          aria-checked={k === value}
          onClick={() => k !== value && onChange(k)}
          className={`cursor-pointer rounded-full border px-3 py-1 text-xs whitespace-nowrap transition-colors ${
            k === value
              ? 'border-orange-500 bg-orange-500/10 font-bold text-orange-700 dark:border-orange-400 dark:text-orange-400'
              : 'border-neutral-300/80 font-medium text-neutral-600 hover:border-neutral-500 hover:text-neutral-900 dark:border-neutral-600/80 dark:text-neutral-300 dark:hover:text-neutral-50'
          }`}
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
 * 설정은 물건 창이 그 자리를 덮으면 숨긴다 (좁은 화면에서 검색 카드를 다시 내리면 돌아온다).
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
  const hidden = picked && (stage.searchFolded || !stage.narrow)
  return (
    <>
      <div
        inert={hidden}
        className={`absolute top-3 right-3 z-50 rounded-lg shadow-lg transition-[opacity,translate] duration-500 ease-out sm:top-4 sm:right-4 ${hidden ? 'pointer-events-none -translate-y-14 opacity-0' : ''}`}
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

/** 왼쪽 목록 창 — 시군구를 고르면 검색 카드 아래로 왼쪽에서 스르륵. 많이 비치게. 휴대폰은 아래 반 */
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
