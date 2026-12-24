import { create } from 'zustand'
import type { Purpose } from '../api/client'
import { isPurpose } from '../utils/purpose'
import { useAuthStore } from './authStore'

const KEY = 'hw-purpose'

function stored(): Purpose | null {
  try {
    const value = localStorage.getItem(KEY)
    return isPurpose(value) ? value : null
  } catch {
    return null
  }
}

interface PurposeState {
  /** 이 브라우저에서 고른 목적 — 로그인 전이거나 회원 정보에 아직 없을 때 쓴다 */
  local: Purpose | null
  setLocal: (purpose: Purpose) => void
}

const usePurposeStore = create<PurposeState>((set) => ({
  local: stored(),
  setLocal: (purpose) => {
    try {
      localStorage.setItem(KEY, purpose)
    } catch {
      /* 저장을 막은 브라우저 — 이번 방문 동안만 쓴다 */
    }
    set({ local: purpose })
  },
}))

/** 지금 목적. 회원 정보에 저장된 것이 먼저다. 고르기 전이면 null */
export function usePurpose(): Purpose | null {
  const saved = useAuthStore((s) => s.me?.purpose)
  const local = usePurposeStore((s) => s.local)
  return isPurpose(saved) ? saved : local
}

/** 목적 바꾸기 — 로그인했으면 회원 정보에도 저장한다 */
export async function choosePurpose(purpose: Purpose): Promise<{ ok: true } | { ok: false; error: string }> {
  if (useAuthStore.getState().me) {
    const saved = await useAuthStore.getState().setPurpose(purpose)
    if (!saved.ok) return saved
  }
  usePurposeStore.getState().setLocal(purpose)
  return { ok: true }
}
