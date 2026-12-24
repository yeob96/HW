import type { Map as MapLibreMap } from 'maplibre-gl'
import type { IsoRegions } from './isoMap'
import { type IsoRail, setupIsoRail } from './isoRail'
import { createRailTip } from './railTip'

/**
 * 철도 노선도 + 마우스를 올린 노선·역 안내 — 공매 지도(OnbidMap)와 같은 것을 createIsoMap 지도(단지·관심·임대·분양·위치)에 붙인다.
 * 켜고 끄기는 {@link RailToggle.setOn} — 지도 설정 메뉴(mapToolsDock·아파트 시세 MapToolsMenu)에서. 기본은 꺼짐.
 * 노선은 판을 다 올린 뒤에 그려야 판 위에 보이므로 판이 아직이면 {@link RailToggle.onReady} 때 켠다.
 */
export interface RailToggle {
  /** 판(setupIsoRegions)을 다 올렸을 때 — 그 전에 켰으면 지금 그린다 */
  onReady(iso: IsoRegions): void
  setDark(dark: boolean): void
  /** 켜고 끄기 — 지도 설정 메뉴에서 */
  setOn(on: boolean): void
  destroy(): void
}

export function mountRailToggle(
  container: HTMLElement,
  map: MapLibreMap,
  dark: boolean,
  iso: () => IsoRegions | null,
  /** 판을 띄우지 않기를 따로 맞출 때 (다른 까닭으로도 띄우지 않는 지도) — 없으면 노선도를 켜고 끌 때 판에 바로 */
  onFlat?: (flat: boolean) => void,
): RailToggle {
  const setFlat = (flat: boolean, regions: IsoRegions | null) => (onFlat ? onFlat(flat) : regions?.setFlat(flat))
  let on = false
  let ready = false

  // 역 안내 기둥(stationPillars)에 마우스를 올린 동안은 기둥의 말풍선만
  const tip = createRailTip(container, '[.pillar-hover_&]:hidden')
  let rail: IsoRail | null = null
  const ensureRail = () => (rail ??= setupIsoRail(map, dark, tip.show))
  if (map.loaded()) ensureRail()
  else map.once('load', ensureRail)

  const setOn = (next: boolean) => {
    on = next
    // 판을 다 올렸으면 바로, 아직이면 onReady 때
    if (ready) ensureRail().setVisible(on)
    setFlat(on, iso())
  }

  return {
    onReady(regions) {
      ready = true
      ensureRail().setVisible(on)
      setFlat(on, regions)
    },
    setDark(next) {
      dark = next
      rail?.setDark(next)
    },
    setOn,
    destroy() {
      rail?.destroy()
      tip.remove()
    },
  }
}
