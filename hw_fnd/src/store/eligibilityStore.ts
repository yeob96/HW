import { create } from 'zustand'
import { EMPTY_PROFILE, type EligibilityProfile } from '../utils/eligibility'

/**
 * "신청 가능한 공고만" 상태 — 일부러 persist 하지 않는다 (사용자 조건은 저장하지 않음).
 * 메모리에만 있어 임대·분양 화면을 오가도 남고, 새로고침·로그아웃·탭을 닫으면 사라진다.
 */
interface EligibilityState {
  /** 신청 가능한 공고만 보기 */
  enabled: boolean
  /** 확인 필요인 공고도 빼기 (기본 끔) */
  excludeUnsure: boolean
  profile: EligibilityProfile
  setEnabled: (v: boolean) => void
  setExcludeUnsure: (v: boolean) => void
  patch: (p: Partial<EligibilityProfile>) => void
  reset: () => void
}

export const useEligibilityStore = create<EligibilityState>((set) => ({
  enabled: false,
  excludeUnsure: false,
  profile: EMPTY_PROFILE,
  // 끄면 하위 체크도 처음(끔)으로 — 다시 켜면 확인 필요는 보이게
  setEnabled: (enabled) => set(enabled ? { enabled } : { enabled, excludeUnsure: false }),
  setExcludeUnsure: (excludeUnsure) => set({ excludeUnsure }),
  patch: (p) => set((s) => ({ profile: { ...s.profile, ...p } })),
  reset: () => set({ enabled: false, excludeUnsure: false, profile: EMPTY_PROFILE }),
}))
