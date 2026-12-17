import type { Map as MapLibreMap } from 'maplibre-gl'
import type { IsoRegions } from './isoMap'
import { type IsoRail, type RailHover, setupIsoRail } from './isoRail'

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

  // 안내 — 커서 옆, 오른쪽 끝 가까이면 왼쪽에 (공매 지도와 같은 모양)
  const tip = document.createElement('div')
  tip.className = 'pointer-events-none absolute z-40 max-w-60 rounded-lg bg-white/95 px-2.5 py-1.5 text-xs shadow dark:bg-neutral-900/95'
  tip.style.display = 'none'
  container.appendChild(tip)
  const showTip = (hover: RailHover | null) => {
    if (!hover) {
      tip.style.display = 'none'
      return
    }
    tip.replaceChildren()
    if (hover.station) {
      const p = document.createElement('p')
      p.className = 'mb-1 font-semibold text-neutral-900 dark:text-neutral-50'
      p.textContent = hover.station.endsWith('역') ? hover.station : `${hover.station}역`
      tip.appendChild(p)
    }
    const ul = document.createElement('ul')
    ul.className = 'flex flex-wrap gap-1'
    for (const l of hover.lines) {
      const li = document.createElement('li')
      li.className = 'flex items-center gap-1 whitespace-nowrap text-neutral-700 dark:text-neutral-200'
      const dot = document.createElement('span')
      dot.className = 'h-2.5 w-2.5 shrink-0 rounded-full'
      dot.style.backgroundColor = l.color
      li.append(dot, l.name)
      ul.appendChild(li)
    }
    tip.appendChild(ul)
    tip.style.top = `${hover.y + 14}px`
    tip.style.left = hover.flip ? '' : `${hover.x + 14}px`
    tip.style.right = hover.flip ? `calc(100% - ${hover.x - 14}px)` : ''
    tip.style.display = ''
  }

  let rail: IsoRail | null = null
  const ensureRail = () => (rail ??= setupIsoRail(map, dark, showTip))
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
