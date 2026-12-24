import { create } from 'zustand'
import { persist } from 'zustand/middleware'

/** 지도 보기 — 3D 는 비스듬히 내려다본 판(기본), 2D 는 위에서 똑바로 내려다본 평평한 지도 */
export type MapView = '2d' | '3d'

interface MapViewState {
  view: MapView
  setView: (view: MapView) => void
  toggle: () => void
  /** 고른 단지를 미니어처처럼 — 둘레를 흐리게 하고 길에 차를 띄운다 (아파트 시세, 3D 보기에서만) */
  miniature: boolean
  toggleMiniature: () => void
}

/** 사이트의 모든 판 지도(공매·단지·관심·공고·위치 지도)가 같이 따른다. 브라우저에 기억한다 */
export const useMapViewStore = create<MapViewState>()(
  persist(
    (set, get) => ({
      view: '3d',
      setView: (view) => set({ view }),
      toggle: () => set({ view: get().view === '3d' ? '2d' : '3d' }),
      miniature: true,
      toggleMiniature: () => set({ miniature: !get().miniature }),
    }),
    { name: 'hw-map-view', version: 1 },
  ),
)
