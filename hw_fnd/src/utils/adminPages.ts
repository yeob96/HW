/** 관리자 화면 — 위의 탭과 내 메뉴가 함께 쓴다 */
export const ADMIN_PAGES = [
  { to: '/admin/visits', label: '방문 통계' },
  { to: '/admin/reports', label: '신고 처리' },
  { to: '/admin/brokers', label: '중개사무소 확인' },
] as const
