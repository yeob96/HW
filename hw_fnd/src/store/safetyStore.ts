import { create } from 'zustand'
import type { Against, SafetyTarget } from '../api/safety'
import { useAuthStore } from './authStore'
import { useUiStore } from './uiStore'

/** 신고하거나 차단할 사람 — 회원 id 는 모르므로 보고 있던 것으로 가리킨다 */
export interface Subject {
  type: SafetyTarget
  id: string
  against: Against
  /** 화면에 부를 이름 */
  name: string
  /** 매물 이름이나 글 앞부분 */
  label: string
}

interface SafetyState {
  dialog: { kind: 'report' | 'block'; who: Subject; onBlocked?: () => void } | null
  /** 차단하거나 풀 때마다 오른다 — 목록과 추천이 다시 받는다 */
  version: number
  close: () => void
  changed: () => void
}

export const useSafetyStore = create<SafetyState>((set) => ({
  dialog: null,
  version: 0,
  close: () => set({ dialog: null }),
  changed: () => set((s) => ({ version: s.version + 1 })),
}))

/** 신고 창이나 차단 창을 연다. 로그인하지 않았으면 로그인부터 */
export function openSafety(kind: 'report' | 'block', who: Subject, onBlocked?: () => void) {
  if (!useAuthStore.getState().me) {
    useUiStore.getState().openAuthModal(kind === 'report' ? '로그인하면 신고할 수 있어요.' : '로그인하면 이 사람의 매물과 메시지를 안 볼 수 있어요.')
    return
  }
  useSafetyStore.setState({ dialog: { kind, who, onBlocked } })
}
