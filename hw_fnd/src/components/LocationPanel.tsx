import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { locateAddress } from '../api/client'
import type { PropertyType } from '../api/platform'
import { useUiStore } from '../store/uiStore'
import { outsideLinks } from '../utils/outsideLinks'
import { useLoad } from '../utils/useLoad'
import { BrandMark } from './BrandMark'
import { CommuteBox } from './CommuteBox'
import { OnbidLocationMap } from './OnbidLocationMap'

interface Point {
  lat: number
  lng: number
  approximate: boolean
}

/**
 * 상세 화면의 '위치' 상자 — 핀 하나 찍은 지도(누르면 크게), 주소, 호갱노노에서 보기, 다니는 곳까지 걸리는 시간.
 * 실거래·임대·분양·공매·매물 상세가 모두 이 상자를 쓴다. 좌표가 없으면 주소로 한 번 찾는다
 */
export function LocationPanel({
  name,
  address,
  lat,
  lng,
  approx,
  note,
  hogangQuery,
  type,
}: {
  /** 핀·외부 지도에 붙일 이름 */
  name: string
  address: string | null
  lat?: number | null
  lng?: number | null
  /** 읍면동 중심처럼 어림한 위치 */
  approx?: boolean
  /** 주소 아래 덧붙일 말 */
  note?: string | null
  /** 호갱노노 검색어 — 아파트는 단지명이 주소보다 잘 찾는다 */
  hogangQuery?: string
  /** 물건 종류 — 크게 보기 창의 직방·다방이 그 종류의 지도로 열린다 */
  type?: PropertyType
}) {
  const [big, setBig] = useState(false)
  const known = lat != null && lng != null
  // 좌표가 없으면 주소(안 되면 이름)로 한 번 찾는다
  const located = useLoad(known || (!address && !name) ? null : `${address ?? ''}|${name}`, (signal) => locateAddress(address, name, signal))
  const point: Point | null = known ? { lat: lat!, lng: lng!, approximate: !!approx } : located.data ? { lat: located.data.lat, lng: located.data.lng, approximate: located.data.approximate } : null

  return (
    <section aria-label="위치" className="rounded-xl border border-neutral-200 bg-white p-4 sm:p-5 dark:border-neutral-800 dark:bg-neutral-800/40">
      <div className="mb-3 flex items-center gap-2">
        <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-50">위치</h2>
        <HogangLink query={hogangQuery || address || name} className="ml-auto" />
      </div>
      {point ? (
        <div className="relative mb-3 h-56 overflow-hidden rounded-lg border border-neutral-200 dark:border-neutral-800">
          <OnbidLocationMap lat={point.lat} lng={point.lng} approx={point.approximate} onClick={() => setBig(true)} />
          <button
            type="button"
            onClick={() => setBig(true)}
            aria-label="지도 크게 보기"
            title="지도 크게 보기"
            className="absolute top-2 left-2 z-10 flex h-7 w-7 cursor-pointer items-center justify-center rounded-md bg-white/90 text-neutral-700 shadow-sm hover:bg-white dark:bg-neutral-900/90 dark:text-neutral-200 dark:hover:bg-neutral-900"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
            </svg>
          </button>
        </div>
      ) : (
        <div className="mb-3 flex h-56 items-center justify-center rounded-lg border border-dashed border-neutral-300 px-4 text-center text-xs text-neutral-400 dark:border-neutral-700">
          {located.loading ? '위치를 찾는 중…' : '주소로 위치를 찾지 못해 지도에 표시하지 못했어요.'}
        </div>
      )}
      <p className="text-sm text-neutral-700 dark:text-neutral-200">{address || '주소 미상'}</p>
      {point?.approximate && <p className="mt-1 text-xs text-neutral-400">정확한 주소로 찾지 못해 근처 위치에 표시했어요.</p>}
      {note && <p className="mt-1 text-xs text-neutral-400">{note}</p>}
      {point && <CommuteBox name={name} point={point} approximate={point.approximate} className="mt-3 border-t border-neutral-500/15 pt-3" />}
      {big && point && <LocationMapModal name={name} address={address} lat={point.lat} lng={point.lng} approx={point.approximate} hogangQuery={hogangQuery} type={type} onClose={() => setBig(false)} />}
    </section>
  )
}

function HogangLink({ query, className = '' }: { query: string; className?: string }) {
  return (
    <a
      href={`https://hogangnono.com/search?q=${encodeURIComponent(query)}`}
      target="_blank"
      rel="noopener noreferrer"
      className={`flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-neutral-200 px-2.5 text-xs font-medium text-neutral-700 transition-colors hover:border-neutral-400 dark:border-neutral-700 dark:text-neutral-200 dark:hover:border-neutral-500 ${className}`}
    >
      <BrandMark brand="hogang" />
      호갱노노에서 보기
    </a>
  )
}

/** 위치 지도 크게 보기 창 — Esc · 닫기 · 바깥을 누르면 닫힌다. 휠로 바로 확대. 머리에 다른 부동산·지도 서비스에서 보기 */
export function LocationMapModal({
  name,
  address,
  lat,
  lng,
  approx,
  hogangQuery,
  type,
  onClose,
}: {
  name: string
  address: string | null
  lat: number
  lng: number
  approx?: boolean
  hogangQuery?: string
  type?: PropertyType
  onClose: () => void
}) {
  useEffect(() => {
    // 위에 로그인 창이 떠 있으면 그 창이 먼저 — 크게 보기는 닫지 않는다
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !useUiStore.getState().authModalOpen && onClose()
    window.addEventListener('keydown', onKey)
    // 뒤 화면이 같이 스크롤되지 않게
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
    }
  }, [onClose])
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={`${name} 위치 지도`} className="fixed inset-0 z-[900] flex items-center justify-center bg-black/60 p-3 sm:p-6" onClick={onClose}>
      <div className="flex h-full max-h-[860px] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-2xl dark:border-neutral-800 dark:bg-neutral-900" onClick={(e) => e.stopPropagation()}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2.5 border-b border-neutral-200 px-4 py-3 dark:border-neutral-800">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-neutral-900 dark:text-neutral-50">{name}</p>
            <p className="truncate text-xs text-neutral-500 dark:text-neutral-400">
              {address || '주소 미상'}
              {approx && ' · 근처 위치'}
            </p>
          </div>
          {/* 좁으면 제목 아랫줄로 */}
          <ul aria-label="다른 곳에서 보기" className="order-last flex w-full flex-wrap gap-1.5">
            {outsideLinks({ query: hogangQuery || address || name, address, lat, lng, type }).map((l) => (
              <li key={l.brand}>
                <a
                  href={l.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`${l.name}에서 보기`}
                  className="flex h-8 items-center gap-1.5 rounded-lg border border-neutral-200 px-2.5 text-xs font-medium whitespace-nowrap text-neutral-700 transition-colors hover:border-neutral-400 dark:border-neutral-700 dark:text-neutral-200 dark:hover:border-neutral-500"
                >
                  <BrandMark brand={l.brand} />
                  <span>
                    {l.name}
                    <span className="max-sm:hidden">에서 보기</span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            autoFocus
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div className="relative min-h-0 flex-1">
          <OnbidLocationMap lat={lat} lng={lng} approx={approx} large />
        </div>
      </div>
    </div>,
    document.body,
  )
}
