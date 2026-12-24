import { useMemo, useState } from 'react'
import { fetchPresales } from '../api/client'
import { currentDefaultRegions } from './defaultRegions'
import { judgePresale } from './eligibility'
import { todayKst } from './noticePlaces'
import { EMPTY_PRESALE, type PresaleFilters, isPublicPresale, matchesPresale } from './presaleFilters'
import { useEligibility } from './useEligibility'
import { useLoad } from './useLoad'

/** 로그인한 회원이 정해 둔 기본 지역으로 시작한다 */
export const defaultPresaleFilters = (): PresaleFilters => ({ ...EMPTY_PRESALE, areas: currentDefaultRegions() })

/** 전국 최근 6개월 분양 공고를 한 번 받아(서버 1시간 캐시) 조건으로 거른다 */
export function usePresales(filters: PresaleFilters) {
  // 화면을 연 날(한국 시간) — 한 번만 잰다
  const [today] = useState(todayKst)
  const { data, loading, error } = useLoad('all', (signal) => fetchPresales('', signal, 2000))
  const { kinds } = filters
  /** 고른 공급 주체의 공고 */
  const all = useMemo(() => (data?.items ?? []).filter((p) => kinds[isPublicPresale(p) ? 'public' : 'private']), [data, kinds])
  const houseTypes = useMemo(() => [...new Set(all.map((p) => p.houseType).filter((v): v is string => !!v))].sort(), [all])
  // 신청 가능한 공고만 — 로그인 + 켰을 때만 판정 (조건은 저장 안 함)
  const { keep, verdicts, counts } = useEligibility(all, judgePresale)
  const items = useMemo(() => all.filter((p) => matchesPresale(p, filters, today) && keep(p)), [all, filters, today, keep])
  return { today, loaded: data != null, loading, error, all, items, verdicts, options: { houseTypes, verdictCounts: counts } }
}
export type PresaleOptions = ReturnType<typeof usePresales>['options']
