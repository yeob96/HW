import type { Purpose } from '../api/client'

/**
 * 쓰는 목적별 화면(고르면 가는 곳)과 메뉴. 목적은 보여 주는 차례만 바꾼다 — 어느 화면이든 주소나 "전체 메뉴"로 열 수 있다.
 */
export type MenuKey =
  | 'apt'
  | 'listings'
  | 'rental'
  | 'presale'
  | 'auction'
  | 'invest'
  | 'analysis'
  | 'asset'
  | 'buy'
  | 'sell'
  | 'broker'
  | 'inquiries'
  | 'favorites'
  | 'alerts'

export interface MenuItem {
  to: string
  label: string
}

export const MENUS: Record<MenuKey, MenuItem> = {
  apt: { to: '/apt', label: '아파트 시세' },
  listings: { to: '/listings', label: '중개 매물' },
  rental: { to: '/rental', label: '임대주택 공고' },
  presale: { to: '/presale', label: '분양' },
  auction: { to: '/auction', label: '공매·경매' },
  invest: { to: '/invest', label: '공매 추천·내 물건' },
  analysis: { to: '/analysis', label: '등기 분석' },
  asset: { to: '/asset', label: '내 집·자산' },
  buy: { to: '/buy', label: '집 구하기' },
  sell: { to: '/sell', label: '집 내놓기' },
  broker: { to: '/broker', label: '중개 업무' },
  inquiries: { to: '/inquiries', label: '매물 문의' },
  favorites: { to: '/favorites', label: '관심' },
  alerts: { to: '/alerts', label: '알림' },
}

export interface PurposeInfo {
  label: string
  /** 고르는 화면의 한 줄 설명 */
  summary: string
  /** 고르면 먼저 보이는 화면 */
  home: string
  icon: MenuKey
  menus: MenuKey[]
}

export const PURPOSES: Record<Purpose, PurposeInfo> = {
  ASSET: {
    label: '내 집·자산 관리',
    summary: '지금 집의 시세와 순자산을 보고, 지금보다 나은 집을 제안받아요.',
    home: '/asset',
    icon: 'asset',
    menus: ['asset', 'apt', 'listings', 'favorites', 'alerts'],
  },
  BUY: {
    label: '집 구하기',
    summary: '찾는 조건을 적어 두면 맞는 매물을 알려 드려요. 문의와 가격 제안도 여기서 해요.',
    home: '/buy',
    icon: 'buy',
    menus: ['buy', 'listings', 'apt', 'rental', 'presale', 'inquiries', 'favorites', 'alerts'],
  },
  SELL: {
    label: '집 내놓기',
    summary: '매물을 올리고 중개사에게 맡겨요. 우리 동네에서 찾는 사람이 몇 명인지도 보여요.',
    home: '/sell',
    icon: 'sell',
    menus: ['sell', 'inquiries', 'listings', 'apt', 'alerts'],
  },
  BROKER: {
    label: '중개 업무',
    summary: '중개 의뢰를 받고, 중개 매물과 손님 문의를 한곳에서 관리해요.',
    home: '/broker',
    icon: 'broker',
    menus: ['broker', 'inquiries', 'listings', 'apt', 'alerts'],
  },
  AUCTION: {
    label: '공매 투자',
    summary: '시세보다 싼 공매 물건을 추천받고, 권리조사와 입찰가 계산까지 이어 가요.',
    home: '/invest',
    icon: 'invest',
    menus: ['invest', 'auction', 'analysis', 'apt', 'favorites', 'alerts'],
  },
  EXPLORE: {
    label: '둘러보기',
    summary: '아파트 시세, 매물, 분양·임대 공고, 공매를 자유롭게 찾아봐요.',
    home: '/apt',
    icon: 'apt',
    menus: ['apt', 'listings', 'rental', 'presale', 'auction', 'favorites', 'alerts'],
  },
}

export const PURPOSE_ORDER = Object.keys(PURPOSES) as Purpose[]

export function isPurpose(value: unknown): value is Purpose {
  return typeof value === 'string' && Object.hasOwn(PURPOSES, value)
}

/** 고르기 전이면 둘러보기 메뉴를 보여 준다 */
export function menusOf(purpose: Purpose | null): MenuKey[] {
  return PURPOSES[purpose ?? 'EXPLORE'].menus
}

/** 목적 메뉴에 없는 나머지 — "전체 메뉴" 에 둔다 */
export function otherMenusOf(purpose: Purpose | null): MenuKey[] {
  const shown = menusOf(purpose)
  return (Object.keys(MENUS) as MenuKey[]).filter((k) => !shown.includes(k))
}
