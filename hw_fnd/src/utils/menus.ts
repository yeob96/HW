import type { MeView, SellerStatus } from '../api/client'

/**
 * 위 메뉴 — 구매자와 판매자가 다르다. 판매자 화면은 판매자로 등록하고 매물을 올린 사람만 바꿔 쓸 수 있다 (서버의 seller.canSwitch).
 */
export type Mode = 'BUYER' | 'SELLER'

export type MenuKey = 'home' | 'presale' | 'rental' | 'auction' | 'asset' | 'sell' | 'customers' | 'post' | 'chat' | 'favorites' | 'alerts'

export const MENUS: Record<MenuKey, { to: string; label: string }> = {
  home: { to: '/find', label: '매물구하기' },
  presale: { to: '/presale', label: '청약' },
  rental: { to: '/rental', label: '임대' },
  auction: { to: '/auction', label: '공경매' },
  asset: { to: '/asset', label: '부동산 관리' },
  sell: { to: '/sell', label: '매물관리' },
  customers: { to: '/customers', label: '고객관리' },
  post: { to: '/listings/new', label: '매물등록' },
  chat: { to: '/inquiries', label: '채팅하기' },
  favorites: { to: '/favorites', label: '관심' },
  alerts: { to: '/alerts', label: '알림' },
}

export const TABS: Record<Mode, readonly MenuKey[]> = {
  BUYER: ['home', 'presale', 'rental', 'auction', 'asset'],
  SELLER: ['sell', 'customers', 'post', 'chat'],
}

/** 오른쪽 아이콘 — 판매자는 채팅이 탭에 있다 */
export const ICONS: Record<Mode, readonly MenuKey[]> = {
  BUYER: ['favorites', 'chat', 'alerts'],
  SELLER: ['alerts'],
}

/** 화면을 바꾸면 처음 보이는 곳 */
export const HOME_OF: Record<Mode, string> = { BUYER: '/find', SELLER: '/sell' }

/** 어느 주소가 어느 메뉴에 드는지 — 위에서부터 먼저 맞는 것 */
const PLACES: readonly (readonly [RegExp, MenuKey])[] = [
  [/^\/listings\/new\b/, 'post'],
  [/^\/find\/presale\b|^\/presale\b/, 'presale'],
  [/^\/find\/rental\b|^\/rental\b/, 'rental'],
  [/^\/find\/auction\b|^\/(auction|invest|analysis)\b/, 'auction'],
  [/^\/(find|apt|listings|studio|jev)\b/, 'home'],
  [/^\/asset\b/, 'asset'],
  [/^\/sell\b/, 'sell'],
  [/^\/customers\b/, 'customers'],
  [/^\/inquiries\b/, 'chat'],
  [/^\/favorites\b/, 'favorites'],
  [/^\/alerts\b/, 'alerts'],
]

/** 지금 주소의 메뉴. 판매자에게 매물 하나를 보는 화면은 매물관리다 */
export function menuAt(pathname: string, mode: Mode): MenuKey | null {
  if (mode === 'SELLER' && /^\/listings\/(?!new\b)[^/]+/.test(pathname)) return 'sell'
  return PLACES.find(([place]) => place.test(pathname))?.[1] ?? null
}

type Who = Pick<MeView, 'purpose'> & { seller?: SellerStatus | null }

/** 지금 어느 화면을 쓰는지 — 바꿀 수 없는 사람은 늘 구매자 */
export function modeOf(me: Who | null | undefined): Mode {
  return me?.seller?.canSwitch && (me.purpose === 'SELL' || me.purpose === 'BROKER') ? 'SELLER' : 'BUYER'
}

/** 추천 넘겨 보기(/find/…)와 지도로 둘러보기가 짝인 탭 */
export type FindKind = 'home' | 'presale' | 'rental' | 'auction'
export const FIND_MAP: Record<FindKind, string> = { home: '/apt', presale: '/presale', rental: '/rental', auction: '/auction' }
