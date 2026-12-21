import { create } from 'zustand'
import { persist } from 'zustand/middleware'

interface BigMapState {
  /** 목록 화면(임대·분양·공매)의 지도를 크게 — 위 메뉴 줄 아래를 지도가 다 쓰고 검색창·목록을 지도 위에 띄운다 (아파트 시세처럼) */
  big: boolean
  setBig: (big: boolean) => void
  toggle: () => void
}

/** 지도 설정(톱니)의 '지도 크게 보기·작게 보기' — 탭을 옮겨도 같이 따르고 브라우저에 기억한다 */
export const useBigMapStore = create<BigMapState>()(
  persist(
    (set, get) => ({
      big: false,
      setBig: (big) => set({ big }),
      toggle: () => set({ big: !get().big }),
    }),
    { name: 'hw-map-big', version: 1 },
  ),
)
