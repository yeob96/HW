import { type ReactNode, useState } from 'react'
import { fetchRegionNews } from '../api/client'
import { timeAgo } from '../utils/format'
import { type NewsPlace, newsSource, newsText } from '../utils/regionNews'
import { useLoad } from '../utils/useLoad'

/**
 * 지역 부동산 뉴스 — 아파트 시세 왼쪽 목록 창의 아래 절반. 고른 시군구의 기사를 새것부터, 단추로 붙어 있는 지역 것도 본다.
 *
 * 네이버 뉴스 검색 결과는 받은 순서 그대로 보여 주고, 다른 내용을 섞거나 고치지 않는다 (이용 조건 — 백엔드 NaverNewsClient).
 * 서버에 뉴스 키가 없으면 자리를 줄여 네이버 뉴스 화면으로 가는 링크만 둔다
 */
export function RegionNews({ places, open, onOpen, pager }: { places: NewsPlace[]; open: boolean; onOpen: (open: boolean) => void; /** 휴대폰에서 이 줄 오른쪽에 얹는 목록의 쪽 넘기기 — 목록에 한 줄이라도 더 보이게 */ pager?: ReactNode }) {
  const home = places[0]
  // 다른 시군구를 고르면 그 지역 것부터
  const [picked, setPicked] = useState<{ home: string; code: string } | null>(null)
  const place = (picked?.home === home.code && places.find((p) => p.code === picked.code)) || home
  const { data, error, loading } = useLoad(open ? place.code : null, (signal) => fetchRegionNews(place.code, signal))
  const filled = open && data?.configured !== false

  return (
    <section aria-label="지역 부동산 뉴스" data-news={filled ? 'full' : 'short'} className={`flex min-h-0 flex-col border-t border-neutral-500/25 ${filled ? 'flex-1 basis-0' : 'shrink-0'}`}>
      <div className="flex items-center justify-between gap-2 pr-2 pl-4">
        <button type="button" aria-expanded={open} onClick={() => onOpen(!open)} className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 py-2 text-left text-sm font-bold">
          <span className="truncate">{place.label} 부동산 뉴스</span>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={`shrink-0 opacity-60 transition-transform ${open ? '' : 'rotate-180'}`}>
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
        {!open && pager && <div className="hidden shrink-0 tight:block">{pager}</div>}
        {open && data && !loading && error == null && (
          <a href={data.searchUrl} target="_blank" rel="noopener noreferrer" className="shrink-0 rounded-md px-2 py-1 text-xs text-neutral-600 hover:bg-neutral-500/15 dark:text-neutral-300">
            {data.configured ? '네이버 뉴스 검색 결과' : '네이버 뉴스에서 보기'} ↗
          </a>
        )}
      </div>

      {open && places.length > 1 && (
        <div role="group" aria-label="붙어 있는 지역" className="flex flex-wrap gap-1 px-3 pb-2 tight:flex-nowrap tight:overflow-x-auto tight:[scrollbar-width:none]">
          {places.map((p) => (
            <button
              key={p.code}
              type="button"
              aria-pressed={p.code === place.code}
              onClick={() => setPicked({ home: home.code, code: p.code })}
              className={`h-6 shrink-0 cursor-pointer rounded-full px-2 text-xs transition-colors ${p.code === place.code ? 'bg-orange-500 font-semibold text-white' : 'bg-neutral-500/15 hover:bg-neutral-500/30'}`}
            >
              {p.label}
            </button>
          ))}
        </div>
      )}

      {filled && (
        <ul className={`min-h-0 flex-1 divide-y divide-neutral-500/20 overflow-y-auto overscroll-contain px-2 pb-1 [scrollbar-color:var(--color-neutral-400)_transparent] [scrollbar-width:thin] transition-opacity ${loading && data ? 'opacity-50' : ''}`}>
          {error != null && <li className="px-2 py-5 text-center text-xs text-neutral-500">{error instanceof Error ? error.message : '뉴스를 불러오지 못했습니다.'}</li>}
          {error == null && !data && <li className="px-2 py-5 text-center text-xs text-neutral-500">뉴스를 불러오는 중…</li>}
          {error == null && !loading && data?.items.length === 0 && <li className="px-2 py-5 text-center text-xs text-neutral-500">찾은 기사가 없어요</li>}
          {error == null &&
            data?.items.map((a, i) => (
              <li key={`${i} ${a.originalLink}`}>
                <a href={a.originalLink} target="_blank" rel="noopener noreferrer" className="block rounded-lg px-2 py-2 hover:bg-neutral-500/15">
                  <span className="line-clamp-2 text-sm leading-snug" translate="no">
                    {newsText(a.title).map((t, k) => (t.bold ? <b key={k}>{t.text}</b> : t.text))}
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-neutral-500 dark:text-neutral-400">
                    {[newsSource(a.originalLink), a.publishedAt && timeAgo(a.publishedAt)].filter(Boolean).join(' · ')}
                  </span>
                </a>
              </li>
            ))}
        </ul>
      )}
    </section>
  )
}
