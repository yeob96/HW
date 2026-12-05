/** 상단 메뉴 아이콘 (선 아이콘, 글자색을 따른다) */
export type NavIconName = 'apt' | 'jev' | 'rental' | 'presale' | 'auction' | 'analysis' | 'alerts' | 'favorites'

const PATHS: Record<NavIconName, React.ReactNode> = {
  // 아파트 시세 — 건물과 그래프
  apt: (
    <>
      <path d="M4 21V8l6-4v17" />
      <path d="M10 21h10V11l-5-3" />
      <path d="M7 10h.01M7 14h.01M7 18h.01M14 14h2M14 18h2" />
    </>
  ),
  // JEV 검색 — 돋보기
  jev: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </>
  ),
  // 임대주택 공고 — 지붕 아래 문이 난 집
  rental: (
    <>
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5 9v12h14V9" />
      <path d="M10 21v-6h4v6" />
    </>
  ),
  // 분양 — 열쇠
  presale: (
    <>
      <circle cx="8" cy="15" r="4" />
      <path d="m10.8 12.2 8.2-8.2M17 6l2 2M14.5 8.5l2 2" />
    </>
  ),
  // 공매·경매 — 의사봉
  auction: (
    <>
      <path d="m14 13-7.5 7.5a2.1 2.1 0 0 1-3-3L11 10" />
      <path d="m16 16 6-6M8 8l6-6M9 7l8 8M21 11l-8-8" />
    </>
  ),
  // AI 등기분석 — 문서
  analysis: (
    <>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5M9 13h6M9 17h4" />
    </>
  ),
  // 관심 — 하트
  favorites: <path d="M12 20s-7-4.4-9.2-9A5 5 0 0 1 12 6a5 5 0 0 1 9.2 5c-2.2 4.6-9.2 9-9.2 9z" />,
  // 알림 — 종
  alerts: (
    <>
      <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
      <path d="M10.3 21a1.9 1.9 0 0 0 3.4 0" />
    </>
  ),
}

export function NavIcon({ name, size = 20 }: { name: NavIconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {PATHS[name]}
    </svg>
  )
}
