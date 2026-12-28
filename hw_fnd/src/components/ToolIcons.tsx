import type { ReactNode } from 'react'

/** 지도 설정(톱니) 단추의 그림들 — 보기 바꾸기·알림·올리기 */
const icon = (path: ReactNode) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {path}
  </svg>
)

export const CardsIcon = () => icon(<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z" />)
export const ListIcon = () => icon(<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" />)
export const CalendarIcon = () =>
  icon(
    <>
      <rect x="4" y="5" width="16" height="16" rx="2" />
      <path d="M4 10h16M8 3v4M16 3v4" />
    </>,
  )
export const BellIcon = () =>
  icon(
    <>
      <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
      <path d="M10.3 21a1.9 1.9 0 0 0 3.4 0" />
    </>,
  )
export const PlusIcon = () => icon(<path d="M12 5v14M5 12h14" />)
export const SearchPlusIcon = () =>
  icon(
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5M11 8v6M8 11h6" />
    </>,
  )
export const ScaleIcon = () => icon(<path d="M12 4v16M8 20h8M5 7h14M5 7l-3 7a3.5 3.5 0 0 0 6 0zM19 7l-3 7a3.5 3.5 0 0 0 6 0z" />)
export const DocCheckIcon = () =>
  icon(
    <>
      <path d="M14 3H6v18h12V7z" />
      <path d="M14 3v4h4M9 14l2 2 4-4" />
    </>,
  )
