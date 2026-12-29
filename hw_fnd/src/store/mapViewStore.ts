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
  /**
   * 미니어처를 잠깐 걷어 둔 것 — 지도를 확대·축소하거나 다니는 곳까지 길을 볼 때. 켜 둔 뜻(miniature)은 그대로라 다음 물건에서는 다시 켜진다.
   * 브라우저에 기억하지 않는다
   */
  miniatureAway: boolean
  setMiniatureAway: (away: boolean) => void
}

/** 지금 미니어처가 보이는지 (3D 보기인지는 따로 본다) */
export const miniatureOn = (s: Pick<MapViewState, 'miniature' | 'miniatureAway'>) => s.miniature && !s.miniatureAway

/** 사이트의 모든 판 지도(공매·단지·관심·공고·위치 지도)가 같이 따른다. 브라우저에 기억한다 */
export const useMapViewStore = create<MapViewState>()(
  persist(
    (set, get) => ({
      view: '3d',
      setView: (view) => set({ view }),
      toggle: () => set({ view: get().view === '3d' ? '2d' : '3d' }),
      miniature: true,
      // 걷어 둔 동안에는 꺼져 보인다 — 그때 누르면 다시 켠다
      toggleMiniature: () => set({ miniature: !miniatureOn(get()), miniatureAway: false }),
      miniatureAway: false,
      setMiniatureAway: (miniatureAway) => set({ miniatureAway }),
    }),
    { name: 'hw-map-view', version: 1, partialize: ({ view, miniature }) => ({ view, miniature }) },
  ),
)
