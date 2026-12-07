import type { PopularList } from '../api/client'
import { formatDayRange } from './format'

/** 점수 칸 — "12점" */
export const scoreText = (s: { score: number }) => `${s.score.toLocaleString()}점`

/** 점수 내역 — "조회 3 · 관심 2" */
export const scoreDetail = (s: { views: number; favorites: number }) => `조회 ${s.views.toLocaleString()} · 관심 ${s.favorites.toLocaleString()}`

/** 기간 줄 — "12.01 ~ 12.07 · 변동은 하루 앞 기간과 견줌" (extra 는 시군구 이름처럼 덧붙일 것) */
export function popularRange(d: PopularList<unknown>, extra?: string | null): string | null {
  const range = formatDayRange(d.from, d.to)
  if (!range) return null
  return [range, extra, d.prevTo ? '변동은 하루 앞 기간과 견줌' : null].filter(Boolean).join(' · ')
}
