import { type ReactNode, useState } from 'react'
import { fieldClass } from './RegionMultiPicker'

/**
 * 목록 화면 공통 틀 — 공매·경매(OnbidListPage)에서 가져온 모양. 분양·임대주택도 같은 틀을 쓴다.
 *   종류 탭(KindTabs) → 요약 줄(SummaryGrid) → 검색 칸(SearchPanel: 줄 하나 + 상세검색) → 결과 머리(ResultHeader: 건수·정렬·보기) → 카드/목록/지도
 * 상세검색 안의 칸은 Chip · LabeledSelect · LabeledRange 로 짠다.
 */

import type { View } from '../utils/useStoredView'

export type { View }

/** 화면 바탕 + 가운데 폭 */
export function ListPage({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-[calc(100vh-57px)] bg-white text-neutral-900 dark:bg-neutral-900 dark:text-neutral-100">
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 [&>:first-child]:mt-0">{children}</div>
    </div>
  )
}

/** 큰 글씨 종류 탭 (공매·경매, 민간·공공) — 오른쪽에 덧붙일 것(알림 종 등)은 aside */
export function KindTabs<K extends string>({
  label,
  tabs,
  value,
  onChange,
  aside,
}: {
  label: string
  tabs: readonly (readonly [K, string])[]
  value: K
  onChange: (k: K) => void
  aside?: ReactNode
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div role="tablist" aria-label={label} className="flex gap-6 border-b border-neutral-200 dark:border-neutral-800">
        {tabs.map(([k, text]) => (
          <button
            key={k}
            role="tab"
            aria-selected={value === k}
            onClick={() => onChange(k)}
            className={[
              '-mb-px cursor-pointer border-b-2 px-1 pb-2 text-lg font-bold transition-colors',
              value === k
                ? 'border-orange-600 text-neutral-900 dark:border-orange-400 dark:text-neutral-50'
                : 'border-transparent text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200',
            ].join(' ')}
          >
            {text}
          </button>
        ))}
      </div>
      {aside}
    </div>
  )
}

/**
 * 요약 줄 — 칸 두 개 (공매의 오늘 마감 · TOP 10 자리).
 * 칸 가르기는 divide 로 — TOP 10 목록(TopTenCell)이 칸 밖으로 열리도록 overflow-hidden 을 쓰지 않는다
 */
export function SummaryGrid({ children }: { children: ReactNode }) {
  return (
    <div className="mt-4 grid divide-y divide-neutral-200 rounded-xl border border-neutral-200 bg-white text-sm sm:grid-cols-2 sm:divide-x sm:divide-y-0 dark:divide-neutral-800 dark:border-neutral-800 dark:bg-neutral-900">
      {children}
    </div>
  )
}

export function SummaryCell({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-4 py-3">{children}</div>
}

/** 요약 칸 머리 배지 — 꽉 찬 주황(오늘) 또는 테두리만 */
export function SummaryBadge({ children, solid }: { children: ReactNode; solid?: boolean }) {
  return solid ? (
    <span className="rounded-full bg-orange-600 px-2 py-0.5 text-xs font-semibold text-white">{children}</span>
  ) : (
    <span className="rounded-full border border-neutral-300 px-2 py-0.5 text-xs font-semibold text-neutral-600 dark:border-neutral-600 dark:text-neutral-300">
      {children}
    </span>
  )
}

/**
 * 검색 칸 — 첫 줄(지역·두 번째 칸·검색어·상세검색·초기화)과 펼친 상세검색.
 * second 는 공매의 가격 자리 (분양은 청약 상태, 임대는 공고 상태 …)
 */
export function SearchPanel({
  label = '검색',
  region,
  second,
  query,
  onQuery,
  placeholder,
  detailCount,
  detailOpen,
  onDetailToggle,
  onReset,
  detail,
  always,
  tools,
  floating,
}: {
  label?: string
  region: ReactNode
  second: ReactNode
  query: string
  onQuery: (q: string) => void
  placeholder: string
  /** 상세검색에 걸린 조건 수 — 접혀 있어도 배지로 */
  detailCount: number
  detailOpen: boolean
  onDetailToggle: () => void
  onReset: () => void
  /** 펼친 상세검색 내용 */
  detail: ReactNode
  /** 첫 줄 아래 늘 보이는 줄 (임대의 공급 유형 체크박스 …) */
  always?: ReactNode
  /** 초기화 오른쪽에 덧붙일 버튼 (아파트 시세의 지도 설정) */
  tools?: ReactNode
  /**
   * 지도 위에 띄우는 반투명 검색창 — 아파트 시세 전체 화면 지도. 휴대폰은 두 줄(시군구·가격 / 검색어·버튼),
   * 상세검색은 아래로 스르륵 펼쳐진다
   */
  floating?: boolean
}) {
  // 상세검색이 다 펼쳐진 뒤에는 잘라내기를 푼다 — 안의 슬라이더 창(가격·면적·연식)이 칸 밖으로 열리게 (접는 동안은 다시 자른다)
  const [settled, setSettled] = useState(false)
  const [wasOpen, setWasOpen] = useState(detailOpen)
  if (detailOpen !== wasOpen) {
    setWasOpen(detailOpen)
    setSettled(false)
  }
  const search = (
    <div className={floating ? 'relative min-w-0 flex-1' : 'relative'}>
      <input className={`${fieldClass} w-full pr-2 pl-9 max-[380px]:placeholder:text-xs`} placeholder={placeholder} value={query} onChange={(e) => onQuery(e.target.value)} aria-label="검색어" />
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="absolute top-1/2 left-3 -translate-y-1/2 text-neutral-400" aria-hidden>
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.5-3.5" />
      </svg>
    </div>
  )
  const buttons = (
    <div className="flex shrink-0 gap-2">
      <DetailButton count={detailCount} open={detailOpen} onClick={onDetailToggle} />
      <ResetButton onClick={onReset} />
      {tools}
    </div>
  )
  if (floating) {
    return (
      <section
        aria-label={label}
        className="relative z-10 rounded-2xl border border-white/60 bg-white/60 p-2.5 shadow-lg backdrop-blur-md dark:border-neutral-700/60 dark:bg-neutral-900/60"
      >
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1.15fr)_minmax(0,3.2fr)]">
          {region}
          {second}
          <div className="col-span-2 flex gap-2 lg:col-span-1">
            {search}
            {buttons}
          </div>
        </div>
        {always && <div className="mt-2.5">{always}</div>}
        {/* 상세검색 — 높이 0 에서 내용 높이까지 스르륵 (닫힌 동안은 inert 로 탭·읽기에서 빠진다) */}
        <div
          inert={!detailOpen}
          onTransitionEnd={(e) => {
            if (e.target === e.currentTarget && detailOpen) setSettled(true)
          }}
          className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out ${detailOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}
        >
          <div className={`min-h-0 ${settled && detailOpen ? 'overflow-visible' : 'overflow-hidden'}`}>
            <div className="mt-2.5 border-t border-neutral-200/70 px-0.5 pt-3 pb-0.5 dark:border-neutral-700/70">{detail}</div>
          </div>
        </div>
      </section>
    )
  }
  return (
    <section aria-label={label} className="mt-4 rounded-xl border border-neutral-200 bg-neutral-50 p-3 dark:border-neutral-800 dark:bg-neutral-800/40">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-2 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,3.4fr)_auto]">
        {region}
        {second}
        {search}
        {buttons}
      </div>
      {always && <div className="mt-2.5">{always}</div>}
      {detailOpen && <div className="mt-3 border-t border-neutral-200 pt-3 dark:border-neutral-700">{detail}</div>}
    </section>
  )
}

/** 상세검색 아이콘 버튼 — 걸린 조건 수는 오른쪽 위 배지 */
export function DetailButton({ count, open, onClick }: { count: number; open: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={open}
      aria-label={count > 0 ? `상세검색 (${count}개 적용됨)` : '상세검색'}
      title="상세검색"
      className={[
        fieldClass,
        'relative flex w-10 cursor-pointer items-center justify-center px-0',
        open || count > 0 ? 'border-orange-500 text-orange-600 dark:border-orange-400 dark:text-orange-400' : 'text-neutral-500 dark:text-neutral-400',
      ].join(' ')}
    >
      {/* 조절 슬라이더 아이콘 */}
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
        <path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1" />
        <circle cx="15" cy="6" r="2" />
        <circle cx="9" cy="12" r="2" />
        <circle cx="17" cy="18" r="2" />
      </svg>
      {count > 0 && (
        <span className="absolute -top-1.5 -right-1.5 min-w-4 rounded-full bg-orange-600 px-1 text-center text-[10px] leading-4 font-semibold text-white">
          {count}
        </span>
      )}
    </button>
  )
}

/** 검색 조건 초기화 아이콘 버튼 */
export function ResetButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="검색 조건 초기화"
      title="초기화"
      className={`${fieldClass} flex w-10 cursor-pointer items-center justify-center px-0 text-neutral-500 dark:text-neutral-400`}
    >
      {/* 되돌리기(반시계) 아이콘 */}
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
        <path d="M3 3v5h5" />
      </svg>
    </button>
  )
}

/** 결과 머리 — 왼쪽 건수, 오른쪽 정렬과 보기 방식 */
export function ResultHeader<S extends string>({
  count,
  sorts,
  sort,
  onSort,
  view,
  onView,
  views = ['card', 'list', 'map'],
}: {
  count: ReactNode
  sorts: readonly { value: S; label: string }[]
  sort: S
  onSort: (s: S) => void
  view: View
  onView: (v: View) => void
  views?: readonly View[]
}) {
  return (
    <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
      <p className="text-sm text-neutral-500 dark:text-neutral-400">{count}</p>
      <div className="flex items-center gap-2">
        <select className={`${fieldClass} h-9`} value={sort} onChange={(e) => onSort(e.target.value as S)} aria-label="정렬">
          {sorts.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
        <ViewToggle view={view} onView={onView} views={views} />
      </div>
    </div>
  )
}

/** 카드 · 목록 · 지도 보기 버튼 묶음 */
export function ViewToggle({ view, onView, views = ['card', 'list', 'map'] }: { view: View; onView: (v: View) => void; views?: readonly View[] }) {
  return (
    <div className="flex rounded-lg border border-neutral-200 p-0.5 dark:border-neutral-700" role="group" aria-label="보기 방식">
      {views.includes('card') && (
        <ViewButton active={view === 'card'} label="카드로 보기" onClick={() => onView('card')}>
          <path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z" />
        </ViewButton>
      )}
      {views.includes('calendar') && (
        <ViewButton active={view === 'calendar'} label="갤러리로 보기 (달력)" onClick={() => onView('calendar')}>
          <path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M8 14h2M14 14h2M8 17h2" />
        </ViewButton>
      )}
      {views.includes('list') && (
        <ViewButton active={view === 'list'} label="목록으로 보기" onClick={() => onView('list')}>
          <path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" />
        </ViewButton>
      )}
      {views.includes('map') && (
        <ViewButton active={view === 'map'} label="지도로 보기" onClick={() => onView('map')}>
          <path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14" />
        </ViewButton>
      )}
    </div>
  )
}

export function ViewButton({ active, label, onClick, children }: { active: boolean; label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={active}
      title={label}
      className={[
        'cursor-pointer rounded-md p-1.5',
        active ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900' : 'text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200',
      ].join(' ')}
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
        {children}
      </svg>
    </button>
  )
}

/** 상세검색의 고르기 칩 */
export function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={[
        'cursor-pointer rounded-full border px-3 py-1 text-xs',
        active
          ? 'btn-accent border-transparent font-semibold'
          : 'border-neutral-200 bg-white text-neutral-600 transition-colors hover:border-neutral-400 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:border-neutral-500',
      ].join(' ')}
    >
      {children}
    </button>
  )
}

/** 상세검색 칸 — 위에 이름, 아래에 드롭다운 (inline 이면 옆에) */
export function LabeledSelect({
  label,
  value,
  onChange,
  inline,
  children,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  inline?: boolean
  children: ReactNode
}) {
  return (
    <label className={inline ? 'flex items-center gap-2' : 'flex min-w-0 flex-col gap-1'}>
      <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">{label}</span>
      <select className={`${fieldClass} h-9 min-w-0 ${inline ? '' : 'w-full'}`} value={value} onChange={(e) => onChange(e.target.value)}>
        {children}
      </select>
    </label>
  )
}

/** 상세검색 칸 — 위에 이름, 아래에 범위 버튼 등 (LabeledSelect 와 같은 모양) */
export function LabeledRange({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">{label}</span>
      {children}
    </div>
  )
}

/** 상세검색의 칩 묶음 — 위에 이름 */
export function ChipGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <p className="mb-2 text-xs font-semibold text-neutral-500 dark:text-neutral-400">{label}</p>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </div>
  )
}

/** 상세검색의 체크 하나 */
export function CheckOption({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className="flex cursor-pointer items-center gap-1.5 text-sm text-neutral-700 dark:text-neutral-200">
      <input type="checkbox" className="check" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {children}
    </label>
  )
}

/** 데이터를 잇기 전 결과 자리 (경매·민간임대 …) */
export function NotReadyNotice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mt-3 rounded-xl border border-dashed border-neutral-300 bg-neutral-50 px-6 py-12 text-center dark:border-neutral-700 dark:bg-neutral-800/40">
      <p className="text-base font-semibold">{title}</p>
      <p className="mt-2 text-sm text-neutral-500 dark:text-neutral-400">{children}</p>
    </div>
  )
}

/** 결과가 없을 때 */
export function EmptyResult({ children }: { children: ReactNode }) {
  return <p className="py-14 text-center text-sm text-neutral-400">{children}</p>
}

/**
 * 요약 줄의 건수 — 누르면 검색을 그 건수에 맞게 새로 짜고 목록으로 보여 준다 (onClick 은 화면마다).
 * 글자와 숫자를 통째로 감싸 어디를 눌러도 되게, 마우스를 올리면 밑줄로 누를 수 있다는 걸 알린다.
 * 밑줄은 글자 꾸밈(underline)이 아니라 버튼 아래 테두리 — 글자·숫자 사이 틈에서 끊기지 않고 한 줄로 이어진다.
 */
export function SummaryJump({ onClick, label, disabled, children }: { onClick: () => void; label: string; disabled?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={`${label} — 목록으로 보기`}
      className="inline-flex cursor-pointer items-baseline gap-x-1.5 border-b-2 border-transparent pb-0.5 whitespace-nowrap transition-colors hover:border-orange-500/70 focus-visible:border-orange-500/70 focus-visible:outline-none disabled:cursor-default disabled:hover:border-transparent"
    >
      {children}
    </button>
  )
}
