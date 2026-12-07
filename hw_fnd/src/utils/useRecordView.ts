import { useEffect } from 'react'
import { type FavoriteType, recordView } from '../api/client'

/**
 * 상세 화면을 열면 조회 1회를 남긴다 (인기 TOP 10 의 조회 1점). 같은 날 같은 대상은 한 번만.
 * 임대·분양은 이름을 함께 보낸다 — 우리 DB 에 공고가 없어서 순위에 이름을 붙이려면 필요하다
 */
export function useRecordView(type: FavoriteType, id: string | null | undefined, title?: string | null, subtitle?: string | null) {
  useEffect(() => {
    if (id) recordView(type, id, title || subtitle ? { title, subtitle } : undefined)
  }, [type, id, title, subtitle])
}
