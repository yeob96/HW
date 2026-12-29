/** 방문 통계에서 세는 화면과 그 이름 — 번호(어느 단지·매물인지)는 ':id' 로 뭉뚱그린다. App.tsx 의 주소를 더하면 여기에도 적는다 */
export const PAGES: Record<string, string> = {
  '/find': '매물구하기 첫 화면',
  '/find/home': '매물 추천',
  '/find/presale': '청약 추천',
  '/find/rental': '임대 추천',
  '/find/auction': '공경매 추천',
  '/apt': '아파트 시세 지도',
  '/apt/:id': '아파트 단지 상세',
  '/listings': '올라온 매물',
  '/studio': '원룸 월세 지도',
  '/listings/new': '매물 등록',
  '/listings/:id': '매물 상세',
  '/listings/:id/edit': '매물 고치기',
  '/presale': '청약 지도·목록',
  '/presale/:id': '청약 공고 상세',
  '/rental': '임대 지도·목록',
  '/rental/:id': '임대 공고 상세',
  '/auction': '공경매 지도·목록',
  '/auction/:id': '공매 물건 상세',
  '/analysis': '등기 권리분석',
  '/invest': '공매 투자',
  '/ready/:kind': '계약·신청 준비',
  '/jev': 'JEV 점수 검색',
  '/asset': '부동산 관리',
  '/favorites': '관심',
  '/inquiries': '채팅 목록',
  '/inquiries/:id': '채팅방',
  '/alerts': '알림',
  '/profile': '회원정보',
  '/sell': '판매자 매물관리',
  '/customers': '판매자 고객관리',
  '/legal/:id': '약관·처리방침',
  '/none': '없는 주소',
}

/** 세지 않는 곳 — 다른 화면으로 넘어가는 주소, 로그인 왕복, 관리자, 점검용 */
export const UNCOUNTED = ['/', '/buy', '/broker', '/purpose', '/auth/callback', '/ai/connect', '/admin', '/admin/visits', '/admin/brokers', '/admin/reports', '/health', '/TEST']

const PATTERNS = Object.keys(PAGES)
  .filter((p) => p.includes(':id'))
  .map((page) => ({ page, at: new RegExp(`^${page.replace(':id', '[^/]+')}$`) }))

/** 주소 → 화면. 세지 않는 곳이면 null */
export function pageOf(pathname: string): string | null {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
  if (UNCOUNTED.includes(path)) return null
  if (path in PAGES) return path
  return PATTERNS.find((p) => p.at.test(path))?.page ?? '/none'
}

const SOURCES: readonly (readonly [RegExp, string])[] = [
  [/(^|\.)naver\.com$/, '네이버'],
  [/(^|\.)google\.[a-z.]+$|^com\.google\./, '구글'],
  [/(^|\.)daum\.net$/, '다음'],
  [/(^|\.)kakao(corp)?\.com$|^kakaotalk$/, '카카오'],
  [/(^|\.)bing\.com$/, '빙'],
  [/(^|\.)(instagram|facebook)\.com$/, '인스타그램·페이스북'],
  [/(^|\.)youtube\.com$/, '유튜브'],
]

/** 들어온 곳의 이름 — 모르는 곳은 도메인 그대로 */
export const sourceName = (host: string | null) => (host == null ? '바로 들어옴' : (SOURCES.find(([at]) => at.test(host))?.[1] ?? host))

/** 같은 이름(네이버 검색·네이버 블로그…)끼리 더해 많은 순으로 */
export function sourcesByName(sources: { name: string | null; visitors: number }[]): { name: string; visitors: number }[] {
  const sum = new Map<string, number>()
  for (const s of sources) sum.set(sourceName(s.name), (sum.get(sourceName(s.name)) ?? 0) + s.visitors)
  return [...sum].map(([name, visitors]) => ({ name, visitors })).sort((a, b) => b.visitors - a.visitors)
}
