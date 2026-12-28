import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Workplace } from '../api/client'
import { useAuthStore } from './authStore'

/**
 * 다니는 곳 — 매물에서 여기까지 걸리는 시간을 잰다. 회원은 서버(내 정보)에, 로그인하지 않았으면 이 브라우저에만 둔다.
 * 브라우저에 두었던 것은 로그인했을 때 내 정보에 다니는 곳이 없으면 그리로 옮긴다
 */
const useGuestWorkplace = create<{ guest: Workplace | null }>()(persist(() => ({ guest: null as Workplace | null }), { name: 'hw-workplace' }))

export function useWorkplace(): Workplace | null {
  const me = useAuthStore((s) => s.me)
  const guest = useGuestWorkplace((s) => s.guest)
  return me ? (me.workplace ?? null) : guest
}

/** 저장 — null 이면 지운다 */
export async function rememberWorkplace(workplace: Workplace | null): Promise<{ ok: true } | { ok: false; error: string }> {
  if (useAuthStore.getState().me) return useAuthStore.getState().setWorkplace(workplace)
  useGuestWorkplace.setState({ guest: workplace })
  return { ok: true }
}

async function carryOver() {
  const { me, setWorkplace } = useAuthStore.getState()
  const { guest } = useGuestWorkplace.getState()
  if (!me || !guest) return
  // 먼저 비운다 — 두 번 옮기지 않게. 옮기지 못했으면 되돌린다
  useGuestWorkplace.setState({ guest: null })
  if (me.workplace) return
  const saved = await setWorkplace(guest)
  if (!saved.ok) useGuestWorkplace.setState({ guest })
}
useAuthStore.subscribe((s, prev) => {
  if (s.me && s.me.id !== prev.me?.id) void carryOver()
})
