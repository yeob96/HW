import type { FavoriteType } from '../api/client'

/** 종류별 핀 색 — 목록의 점과 같다 */
export const FAVORITE_COLOR: Record<FavoriteType, string> = {
  COMPLEX: '#2563eb',
  AUCTION: '#ea580c',
  RENTAL: '#16a34a',
  PRESALE: '#9333ea',
  LISTING: '#0891b2',
}

export const FAVORITE_LABEL: Record<FavoriteType, string> = {
  COMPLEX: '아파트',
  AUCTION: '경·공매',
  RENTAL: '임대',
  PRESALE: '분양',
  LISTING: '매물',
}
