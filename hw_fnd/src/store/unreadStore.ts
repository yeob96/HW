import { useEffect } from 'react'
import { create } from 'zustand'
import { fetchInbox } from '../api/client'
import { fetchUnreadChats } from '../api/platform'
import { useAuthStore } from './authStore'

/** 읽지 않은 채팅·알림 수 — 머리줄의 숫자 */
interface UnreadState {
  chat: number
  alerts: number
  refresh: () => Promise<void>
}

export const useUnreadStore = create<UnreadState>((set) => ({
  chat: 0,
  alerts: 0,
  refresh: async () => {
    const me = useAuthStore.getState().me
    if (!me) {
      set({ chat: 0, alerts: 0 })
      return
    }
    const [chat, alerts] = await Promise.allSettled([fetchUnreadChats(), fetchInbox(1)])
    if (useAuthStore.getState().me?.id !== me.id) return
    set((s) => ({
      chat: chat.status === 'fulfilled' ? chat.value : s.chat,
      alerts: alerts.status === 'fulfilled' ? alerts.value.unreadCount : s.alerts,
    }))
  },
}))

const EVERY = 30_000

/** 화면을 옮길 때와 30초마다 다시 센다 — 보고 있지 않은 탭에서는 쉰다 */
export function useUnreadWatch(place: string) {
  const id = useAuthStore((s) => s.me?.id)
  useEffect(() => {
    void useUnreadStore.getState().refresh()
  }, [id, place])
  useEffect(() => {
    if (!id) return
    const timer = setInterval(() => document.visibilityState === 'visible' && void useUnreadStore.getState().refresh(), EVERY)
    return () => clearInterval(timer)
  }, [id])
}
