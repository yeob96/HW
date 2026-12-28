import { type Mode, modeOf } from '../utils/menus'
import { useAuthStore } from './authStore'

/** 지금 구매자 화면인지 판매자 화면인지 */
export function useMode(): Mode {
  return useAuthStore((s) => modeOf(s.me))
}

/** 화면 바꾸기 — 누르는 순간 바뀌고, 저장하지 못하면 되돌린다 */
export async function switchMode(mode: Mode): Promise<void> {
  const before = useAuthStore.getState().me
  if (!before || modeOf(before) === mode) return
  const purpose = mode === 'SELLER' ? 'SELL' : 'BUY'
  useAuthStore.setState({ me: { ...before, purpose } })
  const saved = await useAuthStore.getState().setPurpose(purpose)
  if (!saved.ok) useAuthStore.setState((s) => (s.me ? { me: { ...s.me, purpose: before.purpose } } : {}))
}
