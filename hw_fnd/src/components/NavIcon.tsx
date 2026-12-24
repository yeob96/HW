import type { MenuKey } from '../utils/purpose'

/** 메뉴 아이콘 (선 아이콘, 글자색을 따른다) */
export type NavIconName = MenuKey | 'jev'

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
  // 중개 매물 — 지도 핀 안의 집
  listings: (
    <>
      <path d="M12 22s7-6.5 7-12a7 7 0 0 0-14 0c0 5.5 7 12 7 12z" />
      <path d="M9 11.500V9.500l3-2.5 3 2.500v2z" />
    </>
  ),
  // 공매 추천 — 오르는 그래프와 별
  invest: (
    <>
      <path d="M3 20h18M4 16l5-5 4 3 7-8" />
      <path d="M16 6h4v4" />
    </>
  ),
  // 내 집·자산 — 집과 지갑
  asset: (
    <>
      <path d="M3 10 12 3l9 7v11H3z" />
      <path d="M21 13h-6a2 2 0 0 0 0 4h6M15.5 15h.01" />
    </>
  ),
  // 집 구하기 — 돋보기 속 집
  buy: (
    <>
      <circle cx="10.5" cy="10.5" r="7.5" />
      <path d="m21 21-5-5M7.5 13.500v-4l3-2.5 3 2.500v4z" />
    </>
  ),
  // 집 내놓기 — 팻말
  sell: (
    <>
      <path d="M6 3v18M6 6h13v8H6" />
      <path d="M10 10h5" />
    </>
  ),
  // 중개 업무 — 서류 가방
  broker: (
    <>
      <path d="M3 8h18v12H3zM9 8V5h6v3" />
      <path d="M3 13h18M12 12v2" />
    </>
  ),
  // 매물 문의 — 말풍선
  inquiries: (
    <>
      <path d="M4 5h16v11H10l-5 4v-4H4z" />
      <path d="M8 9h8M8 12h5" />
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
