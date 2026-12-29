import { fetchListings } from '../api/platform'
import type { NextAction } from '../components/journey/PanelActions'
import { useLoad } from './useLoad'

/**
 * 아파트 단지의 다음 할 일 — 올라온 매물이 있으면 그 매물을 보러 가고, 없으면(null) 담아 두고 새 매물 알림을 기다린다.
 * id 가 null 이면 묻지 않는다
 */
export function useComplexNext(id: string | null): NextAction | null | undefined {
  const { data, loading, error } = useLoad(id, (signal) => fetchListings({ complexId: id, size: 1 }, signal))
  if (loading) return undefined
  return id && error == null && data?.total ? { label: `이 단지 매물 ${data.total}건 보기`, to: `/listings?complexId=${encodeURIComponent(id)}` } : null
}
