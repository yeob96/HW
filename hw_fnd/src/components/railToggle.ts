import type { Map as MapLibreMap } from 'maplibre-gl'
import type { IsoRegions } from './isoMap'
import { type IsoRail, type RailHover, setupIsoRail } from './isoRail'

/**
 * 철도 노선도 버튼 + 마우스를 올린 노선·역 안내 — 공매 지도(OnbidMap)와 같은 것을 createIsoMap 지도(단지·관심·임대·분양·위치)에 붙인다.
 * 버튼은 확대·축소 왼쪽(right 45px), 2D/3D 버튼은 그 왼쪽(80px)으로. 기본은 꺼짐.
 * 노선은 판을 다 올린 뒤에 그려야 판 위에 보이므로 판이 아직이면 {@link RailToggle.onReady} 때 켠다.
 * 색은 고정 값(hex) — 다크 팔레트(dark-palette.css)가 bg-white 를 바꾸지만 옆의 확대·축소 버튼은 늘 흰색이다
 */
export interface RailToggle {
  /** 판(setupIsoRegions)을 다 올렸을 때 — 그 전에 켰으면 지금 그린다 */
  onReady(iso: IsoRegions): void
  setDark(dark: boolean): void
  /** 켜고 끄기 — 지도 위 버튼 대신 바깥 메뉴(아파트 시세 설정 메뉴)에서 */
  setOn(on: boolean): void
  destroy(): void
}

const OFF = 'bg-[#fff] text-[#404040] hover:bg-[#f2f2f2]'
const ON = 'bg-orange-500 text-white hover:bg-orange-600'

const ICON =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<rect x="5" y="3" width="14" height="14" rx="3"/><path d="M5 10h14"/><path d="M9 14h.01M15 14h.01"/><path d="m8 21 1.5-4M16 21l-1.5-4"/></svg>'

/** showButton 이 false 면 지도 위 버튼 없이 노선도만 — 켜고 끄기는 {@link RailToggle.setOn} */
export function mountRailToggle(
  container: HTMLElement,
  map: MapLibreMap,
  dark: boolean,
  iso: () => IsoRegions | null,
  showButton = true,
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

  const button = document.createElement('button')
  button.type = 'button'
  button.innerHTML = ICON
  const render = () => {
    const label = on ? '철도 노선도 끄기' : '철도 노선도 켜기'
    button.title = label
    button.setAttribute('aria-label', label)
    button.setAttribute('aria-pressed', String(on))
    button.className = `iso-map-btn absolute top-[10px] right-[45px] z-40 flex h-[29px] w-[29px] cursor-pointer items-center justify-center rounded-[4px] shadow-[0_0_0_2px_rgba(0,0,0,0.1)] transition-colors ${on ? ON : OFF}`
  }
  render()
  const setOn = (next: boolean) => {
    on = next
    render()
    // 판을 다 올렸으면 바로, 아직이면 onReady 때
    if (ready) ensureRail().setVisible(on)
    setFlat(on, iso())
  }
  button.addEventListener('click', (e) => {
    e.stopPropagation()
    setOn(!on)
  })
  if (showButton) container.appendChild(button)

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
      button.remove()
      tip.remove()
    },
  }
}
