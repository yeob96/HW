import { useState } from 'react'
import { locateAddress } from '../api/client'
import { useLoad } from '../utils/useLoad'
import { OnbidLocationMap } from './OnbidLocationMap'

/**
 * 상세 화면의 '위치' 상자 — 두 장짜리:
 *  1) 우리 지도에 핀 하나 (좌표가 없으면 주소로 찾아서)
 *  2) 네이버지도 · 카카오맵 · 호갱노노에서 보기
 * 아래 점 두 개가 지금 몇 번째 장인지 보여 주고, 제목 옆 > 로 넘긴다.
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
  const searchText = address || name

  const links = [
    {
      key: 'naver',
      label: '네이버지도',
      href: `https://map.naver.com/p/search/${encodeURIComponent(searchText)}`,
      icon: <BrandMark bg="#03C75A" fg="#fff" text="N" />,
    },
    {
      key: 'kakao',
      label: '카카오맵',
      href: point
        ? `https://map.kakao.com/link/map/${encodeURIComponent(name)},${point.lat},${point.lng}`
        : `https://map.kakao.com/link/search/${encodeURIComponent(searchText)}`,
      icon: <BrandMark bg="#FEE500" fg="#3C1E1E" text="K" />,
    },
    {
      key: 'hogang',
      label: '호갱노노',
      href: `https://hogangnono.com/search?q=${encodeURIComponent(hogangQuery || searchText)}`,
      icon: <BrandMark bg="#7B3FF2" fg="#fff" text="호" />,
    },
  ]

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

      <div className="overflow-hidden">
        <div className="flex w-[200%] transition-transform duration-300 ease-out" style={{ transform: `translateX(-${page * 50}%)` }}>
          {/* 1장: 우리 지도 */}
          <div className="w-1/2 shrink-0" aria-hidden={page !== 0} inert={page !== 0}>
            {point ? (
              <div className="mb-3 h-80 lg:h-[26rem] overflow-hidden rounded-lg border border-neutral-200 dark:border-neutral-800">
                <OnbidLocationMap lat={point.lat} lng={point.lng} approx={point.approximate} />
              </div>
            ) : (
              <div className="mb-3 flex h-80 lg:h-[26rem] items-center justify-center rounded-lg border border-dashed border-neutral-300 text-xs text-neutral-400 dark:border-neutral-700">
                {located.loading ? '위치를 찾는 중…' : '지도에서 위치를 찾지 못했어요. > 를 눌러 다른 지도에서 찾아보세요.'}
              </div>
            )}
            <p className="text-sm text-neutral-700 dark:text-neutral-200">{address || '주소 미상'}</p>
            {point?.approximate && <p className="mt-1 text-xs text-neutral-400">정확한 주소로 찾지 못해 근처 위치에 표시했어요.</p>}
            {note && <p className="mt-1 text-xs text-neutral-400">{note}</p>}
          </div>

          {/* 2장: 외부 지도 */}
          <div className="w-1/2 shrink-0" aria-hidden={page !== 1} inert={page !== 1}>
            <ul className="grid h-80 lg:h-[26rem] grid-cols-3 content-center gap-3">
              {links.map((l) => (
                <li key={l.key}>
                  <a
                    href={l.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`${l.label}에서 보기`}
                    className="flex flex-col items-center gap-1.5 rounded-xl border border-neutral-200 px-1 py-4 text-xs font-medium text-neutral-700 transition-colors hover:border-neutral-400 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-200 dark:hover:border-neutral-500 dark:hover:bg-neutral-800"
                  >
                    {l.icon}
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

      {/* 몇 번째 장인지 — 눌러서 넘길 수도 있다 */}
      <div className="mt-3 flex justify-center gap-1.5" role="tablist" aria-label="위치 보기 방식">
        {['위치 지도', '다른 지도에서 보기'].map((label, i) => (
          <button
            key={label}
            type="button"
            role="tab"
            aria-selected={page === i}
            aria-label={label}
            onClick={() => setPage(i)}
            className={`h-1.5 cursor-pointer rounded-full transition-all ${page === i ? 'w-4 bg-orange-500' : 'w-1.5 bg-neutral-300 hover:bg-neutral-400 dark:bg-neutral-600'}`}
          />
        ))}
      </div>
    </section>
  )
}

/** 서비스 표시용 둥근 글자 아이콘 (로고 그림 대신 이름 첫 글자) */
function BrandMark({ bg, fg, text }: { bg: string; fg: string; text: string }) {
  return (
    <span className="flex h-11 w-11 items-center justify-center rounded-xl text-lg font-extrabold shadow-sm" style={{ background: bg, color: fg }} aria-hidden>
      {text}
    </span>
  )
}
