import { useMemo, useState } from 'react'
import { fetchRentalNotices } from '../api/client'
import { currentDefaultRegions } from './defaultRegions'
import { judgeRental } from './eligibility'
import { todayKst } from './noticePlaces'
import { RENTAL_TYPES } from './rentalTone'
import { EMPTY_RENTAL, type RentalFilters, isPrivateRental, matchesRental } from './rentalFilters'
import { useEligibility } from './useEligibility'
import { useLoad } from './useLoad'

/** 로그인한 회원이 정해 둔 기본 지역으로 시작한다 (공고 지역은 시도까지만) */
export const defaultRentalFilters = (): RentalFilters => ({ ...EMPTY_RENTAL, areas: currentDefaultRegions(true) })

/** 임대 공고 전부를 한 번 받아(서버 30분 캐시) 조건으로 거른다 — 공공(마이홈·LH) + 민간(청약홈 공공지원민간임대) */
export function useRentals(filters: RentalFilters) {
  // 화면을 연 날(한국 시간) — 한 번만 잰다
  const [today] = useState(todayKst)
  const { data, loading, error } = useLoad('lh', (signal) => fetchRentalNotices({}, signal))
  const { kinds } = filters
  /** 고른 공급 주체의 공고 */
  const all = useMemo(() => (data?.items ?? []).filter((n) => (isPrivateRental(n) ? kinds.private : kinds.public)), [data, kinds])
  // 공급 유형 칩 — 고정 유형 전부(공고 없으면 흐리게) + 받은 공고에만 있는 유형. 건수는 받은 공고 전체 기준
  const typeCounts = useMemo(() => {
    const c = new Map<string, number>(RENTAL_TYPES.map((t) => [t, 0]))
    for (const n of all) if (n.type) c.set(n.type, (c.get(n.type) ?? 0) + 1)
    return [...c]
  }, [all])
  const suppliers = useMemo(() => [...new Set(all.map((n) => n.supplier).filter((v): v is string => !!v))].sort(), [all])
  // 신청 가능한 공고만 — 로그인 + 켰을 때만 판정 (조건은 저장 안 함)
  const { keep, verdicts, counts } = useEligibility(all, judgeRental)
  const items = useMemo(() => all.filter((n) => matchesRental(n, filters, today) && keep(n)), [all, filters, today, keep])
  return { today, loaded: data != null, loading, error, all, items, verdicts, options: { typeCounts, suppliers, verdictCounts: counts } }
}
export type RentalOptions = ReturnType<typeof useRentals>['options']
