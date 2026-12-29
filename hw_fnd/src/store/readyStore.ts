import { create } from 'zustand'
import { persist } from 'zustand/middleware'

/** 준비 목록에서 확인한 것 — 이 브라우저에만 둔다 ("home:JEONSE" → ["before.registry", …]) */
interface ReadyState {
  done: Record<string, string[]>
  toggle: (list: string, item: string) => void
  reset: (list: string) => void
}

export const useReadyStore = create<ReadyState>()(
  persist(
    (set) => ({
      done: {},
      toggle: (list, item) =>
        set((s) => {
          const now = s.done[list] ?? []
          return { done: { ...s.done, [list]: now.includes(item) ? now.filter((x) => x !== item) : [...now, item] } }
        }),
      reset: (list) => set((s) => ({ done: { ...s.done, [list]: [] } })),
    }),
    { name: 'hw-ready' },
  ),
)
