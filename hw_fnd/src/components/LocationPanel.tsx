import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { locateAddress } from '../api/client'
import { useAuthStore } from '../store/authStore'
import { useUiStore } from '../store/uiStore'
import { useCommute } from '../utils/useCommute'
import { useLoad } from '../utils/useLoad'
import { CommuteCard, WorkplaceModal } from './CommuteCard'
import { OnbidLocationMap } from './OnbidLocationMap'

/**
 * 상세 화면의 '위치' 상자 — 두 장짜리:
 *  1) 우리 지도에 핀 하나 (좌표가 없으면 주소로 찾아서)
 *  2) 네이버지도 · 카카오맵 · 호갱노노에서 보기
 * 지도를 눌러 여는 크게 보기 창에 '직장까지 거리 계산하기' — 실거래·임대·분양·공매 상세가 모두 이 상자를 쓰므로 네 탭에 같이 붙는다.
 * 아래 점 두 개가 지금 몇 번째 장인지 보여 주고, 제목 옆 > 로 넘긴다. 지도를 누르면 크게 보기 창.
 */
export function LocationPanel({
  name,
  address,
  lat,
  lng,
  approx,
  note,
  hogangQuery,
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
}) {
  const [page, setPage] = useState(0)
  const [big, setBig] = useState(false)
  const known = lat != null && lng != null
  // 좌표가 없으면 주소(안 되면 이름)로 한 번 찾는다
  const located = useLoad(
    known || (!address && !name) ? null : `${address ?? ''}|${name}`,
    (signal) => locateAddress(address, name, signal),
  )
  const point = known
    ? { lat: lat!, lng: lng!, approximate: !!approx }
    : located.data
      ? { lat: located.data.lat, lng: located.data.lng, approximate: located.data.approximate }
      : null
  const links = mapLinks(name, address, point, hogangQuery)

  return (
    <section aria-label="위치" className="rounded-xl border border-neutral-200 bg-white p-4 sm:p-5 dark:border-neutral-800 dark:bg-neutral-800/40">
      <div className="mb-3 flex items-center gap-2">
        <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-50">{page === 0 ? '위치' : '다른 지도에서 보기'}</h2>
        <button
          type="button"
          onClick={() => setPage((p) => (p === 0 ? 1 : 0))}
          aria-label={page === 0 ? '다른 지도에서 보기' : '위치 지도로 돌아가기'}
          title={page === 0 ? '네이버지도·카카오맵·호갱노노에서 보기' : '위치 지도로'}
          className="ml-auto flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-700 dark:hover:text-neutral-100"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={page === 1 ? 'rotate-180' : ''}>
            <path d="m9 6 6 6-6 6" />
          </svg>
        </button>
      </div>

      {/* clip — hidden 이면 안의 칸(직장 검색·체크박스)에 포커스가 갈 때 브라우저가 가로로 밀어 두 장이 어긋난다 */}
      <div className="overflow-clip">
        <div className="flex w-[200%] transition-transform duration-300 ease-out" style={{ transform: `translateX(-${page * 50}%)` }}>
          {/* 1장: 우리 지도 */}
          <div className="w-1/2 shrink-0" aria-hidden={page !== 0} inert={page !== 0}>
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
                {located.loading ? '위치를 찾는 중…' : '지도에서 위치를 찾지 못했어요. > 를 눌러 다른 지도에서 찾아보세요.'}
              </div>
            )}
            <p className="text-sm text-neutral-700 dark:text-neutral-200">{address || '주소 미상'}</p>
            {point?.approximate && <p className="mt-1 text-xs text-neutral-400">정확한 주소로 찾지 못해 근처 위치에 표시했어요.</p>}
            {note && <p className="mt-1 text-xs text-neutral-400">{note}</p>}
          </div>

          {/* 2장: 외부 지도 */}
          <div className="w-1/2 shrink-0" aria-hidden={page !== 1} inert={page !== 1}>
            <ul className="grid h-56 grid-cols-3 content-center gap-3">
              {links.map((l) => (
                <li key={l.key}>
                  <a
                    href={l.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`${l.label}에서 보기`}
                    className="flex flex-col items-center gap-1.5 rounded-xl border border-neutral-200 px-1 py-4 text-xs font-medium text-neutral-700 transition-colors hover:border-neutral-400 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-200 dark:hover:border-neutral-500 dark:hover:bg-neutral-800"
                  >
                    <BrandMark {...l.brand} />
                    <span className="mt-0.5 whitespace-nowrap">{l.label}</span>
                    <span className="text-[11px] font-normal text-neutral-400">에서 보기 ↗</span>
                  </a>
                </li>
              ))}
            </ul>
            <p className="text-sm text-neutral-700 dark:text-neutral-200">{address || name}</p>
          </div>
        </div>
      </div>

{big && point && <MapModal name={name} address={address} point={point} links={links} onClose={() => setBig(false)} />}

      {/* 몇 번째 장인지 — 눌러서 넘길 수도 있다 */}
      <div className="mt-4 flex justify-center gap-2.5" role="tablist" aria-label="위치 보기 방식">
        {['위치 지도', '다른 지도에서 보기'].map((label, i) => (
          <button
            key={label}
            type="button"
            role="tab"
            aria-selected={page === i}
            aria-label={label}
            onClick={() => setPage(i)}
            className={`h-3 cursor-pointer rounded-full transition-all ${page === i ? 'w-10 bg-orange-500' : 'w-3 bg-neutral-300 hover:bg-neutral-400 dark:bg-neutral-600 dark:hover:bg-neutral-500'}`}
          />
        ))}
      </div>
    </section>
  )
}

/** 네이버지도 · 카카오맵 · 호갱노노에서 보기 링크 */
function mapLinks(name: string, address: string | null, point: { lat: number; lng: number } | null, hogangQuery?: string): ExternalMapLink[] {
  const searchText = address || name
  return [
    {
      key: 'naver',
      label: '네이버지도',
      href: `https://map.naver.com/p/search/${encodeURIComponent(searchText)}`,
      brand: { bg: '#03C75A', fg: '#fff', text: 'N' },
    },
    {
      key: 'kakao',
      label: '카카오맵',
      href: point
        ? `https://map.kakao.com/link/map/${encodeURIComponent(name)},${point.lat},${point.lng}`
        : `https://map.kakao.com/link/search/${encodeURIComponent(searchText)}`,
      brand: { bg: '#FEE500', fg: '#3C1E1E', text: 'K' },
    },
    {
      key: 'hogang',
      label: '호갱노노',
      href: `https://hogangnono.com/search?q=${encodeURIComponent(hogangQuery || searchText)}`,
      brand: { bg: '#7B3FF2', fg: '#fff', text: '호' },
    },
  ]
}

/**
 * 위치 지도 크게 보기 창만 — 아파트 시세 지도의 단지 창에서 작은 지도를 누르면 연다 (직장까지 거리 계산하기 포함).
 * 좌표가 있는 단지만 (지도에 찍힌 단지라 늘 있다)
 */
export function LocationMapModal({
  name,
  address,
  lat,
  lng,
  approx,
  hogangQuery,
  onClose,
}: {
  name: string
  address: string | null
  lat: number
  lng: number
  approx?: boolean
  hogangQuery?: string
  onClose: () => void
}) {
  const point = { lat, lng, approximate: !!approx }
  return <MapModal name={name} address={address} point={point} links={mapLinks(name, address, point, hogangQuery)} onClose={onClose} />
}

/**
 * 지도 크게 보기 — Esc · 닫기 · 바깥을 누르면 닫힌다. 휠로 바로 확대.
 *
 * 머리의 '직장까지 거리 계산하기':
 *  - 로그인 안 했으면 로그인 창
 *  - 로그인했는데 직장이 없으면 직장 주소 저장 창 (로그인 창에서 막 로그인한 경우도 이어서)
 *  - 직장이 있으면 지도에 경로를 그리고 왼쪽 위 카드에 시간·거리
 */
function MapModal({
  name,
  address,
  point,
  links,
  onClose,
}: {
  name: string
  address: string | null
  point: { lat: number; lng: number; approximate: boolean }
  links: ExternalMapLink[]
  onClose: () => void
}) {
  const me = useAuthStore((s) => s.me)
  const openAuthModal = useUiStore((s) => s.openAuthModal)
  /** '직장까지 거리 계산하기' 를 눌렀는지 */
  const [want, setWant] = useState(false)
  /** 직장 주소 창을 직접 열었는지 ('변경') */
  const [picking, setPicking] = useState(false)
  const commute = useCommute(point, want)
  const workplace = commute.workplace
  // 누른 뒤 로그인은 됐는데 직장이 없으면 주소 창 — 로그인 창에서 막 로그인한 경우도 여기로 이어진다
  const showPicker = picking || (want && !!me && !workplace)
  const showCard = want && !!me && !!workplace

  const calculate = () => {
    setWant(true)
    if (!me) openAuthModal('로그인하면 직장까지 거리와 시간을 계산해 드려요.')
  }

  useEffect(() => {
    // 위에 로그인 창이 떠 있으면 그 창이 먼저 — 크게 보기는 닫지 않는다 (직장 주소 창은 스스로 Esc 를 막는다)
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
      <div
        className="flex h-full max-h-[860px] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-2xl dark:border-neutral-800 dark:bg-neutral-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-neutral-200 px-4 py-3 dark:border-neutral-800">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-neutral-900 dark:text-neutral-50">{name}</p>
            <div className="flex min-w-0 items-center gap-2">
              <p className="truncate text-xs text-neutral-500 dark:text-neutral-400">
                {address || '주소 미상'}
                {point.approximate && ' · 근처 위치'}
              </p>
              {/* 주소 오른쪽 — 다른 지도에서 보기 (작은 아이콘) */}
              <span className="flex shrink-0 items-center gap-1">
                {links.map((l) => (
                  <a
                    key={l.key}
                    href={l.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`${l.label}에서 보기`}
                    title={`${l.label}에서 보기`}
                    className="rounded-md transition-transform hover:scale-110 focus-visible:outline-2 focus-visible:outline-orange-500"
                  >
                    <BrandMark {...l.brand} small />
                  </a>
                ))}
              </span>
            </div>
          </div>
          {!showCard && (
            <button
              type="button"
              onClick={calculate}
              className="ml-auto flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg bg-orange-500 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-orange-600 sm:text-sm"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <rect x="3" y="7" width="18" height="13" rx="2" />
                <path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
              </svg>
              직장까지 거리 계산하기
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            autoFocus
            className={`${showCard ? 'ml-auto' : ''} flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100`}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div className="relative min-h-0 flex-1">
          <OnbidLocationMap
            lat={point.lat}
            lng={point.lng}
            approx={point.approximate}
            large
            route={commute.drawn}
            workplace={commute.drawn ? workplace : null}
          />
          {showCard && (
            <CommuteCard
              state={commute}
              approximate={point.approximate}
              onChangeWorkplace={() => setPicking(true)}
              onClose={() => setWant(false)}
            />
          )}
        </div>
        {showPicker && (
          <WorkplaceModal
            current={workplace}
            onSaved={() => {
              setPicking(false)
              setWant(true)
            }}
            onClose={() => {
              setPicking(false)
              // 직장 없이 닫으면 계산도 그만둔다
              if (!useAuthStore.getState().me?.workplace) setWant(false)
            }}
          />
        )}
      </div>
    </div>,
    document.body,
  )
}

interface ExternalMapLink {
  key: string
  label: string
  href: string
  brand: { bg: string; fg: string; text: string }
}

/** 서비스 표시용 둥근 글자 아이콘 (로고 그림 대신 이름 첫 글자). small 은 크게 보기 창 머리의 작은 아이콘 */
function BrandMark({ bg, fg, text, small }: { bg: string; fg: string; text: string; small?: boolean }) {
  return (
    <span
      className={`flex items-center justify-center font-extrabold shadow-sm ${small ? 'h-5 w-5 rounded-md text-[11px]' : 'h-11 w-11 rounded-xl text-lg'}`}
      style={{ background: bg, color: fg }}
      aria-hidden
    >
      {text}
    </span>
  )
}
