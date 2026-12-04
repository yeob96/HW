import { useCallback, useEffect, useMemo } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { useCurrentUser } from '../store/authStore'
import { useEligibilityStore } from '../store/eligibilityStore'
import { EMPTY_PROFILE, type EligibilityProfile, type Judgement, type Verdict } from './eligibility'

export type VerdictCounts = Record<Verdict, number>

/**
 * 목록 화면에서 쓰는 판정 — 로그인 + "신청 가능한 공고만" 이 켜져 있을 때만 판정한다.
 * keep(x): 불가는 빼고, "확인 필요 제외" 를 켰으면 확인 필요도 뺀다.
 * judge 는 모듈 함수(judgeRental · judgePresale)를 넘긴다 — 매번 새로 만들지 않게.
 */
export function useEligibility<T>(all: T[], judge: (x: T, p: EligibilityProfile) => Judgement) {
  const user = useCurrentUser()
  const { enabled, excludeUnsure, profile, reset } = useEligibilityStore(
    useShallow((s) => ({ enabled: s.enabled, excludeUnsure: s.excludeUnsure, profile: s.profile, reset: s.reset })),
  )
  // 로그아웃하면 고른 조건도 지운다 (저장하지 않는 정보라 남겨 둘 이유가 없다)
  useEffect(() => {
    if (!user && (enabled || profile !== EMPTY_PROFILE)) reset()
  }, [user, enabled, profile, reset])

  const active = enabled && !!user
  const verdicts = useMemo(() => (active ? new Map(all.map((x) => [x, judge(x, profile)])) : null), [active, all, profile, judge])
  const keep = useCallback(
    (x: T) => {
      const v = verdicts?.get(x)?.verdict
      return !v || (v !== '불가' && !(excludeUnsure && v === '확인 필요'))
    },
    [verdicts, excludeUnsure],
  )
  const counts = useMemo<VerdictCounts | null>(() => {
    if (!verdicts) return null
    const c: VerdictCounts = { 가능: 0, '확인 필요': 0, 불가: 0 }
    for (const j of verdicts.values()) c[j.verdict]++
    return c
  }, [verdicts])
  return { active, verdicts, keep, counts }
}
