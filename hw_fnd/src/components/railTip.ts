import { stationName } from '../utils/stationPillar'
import type { RailHover } from './isoRail'

export interface RailTip {
  show(hover: RailHover | null): void
  remove(): void
}

/** 철도 안내 말풍선 — 역 이름과 지나는 노선. 커서 옆, 오른쪽 끝 가까이면 왼쪽에 (공매 지도와 같은 모양) */
export function createRailTip(container: HTMLElement, className = ''): RailTip {
  const tip = document.createElement('div')
  tip.className = `pointer-events-none absolute z-40 max-w-60 rounded-lg bg-white/95 px-2.5 py-1.5 text-xs shadow dark:bg-neutral-900/95 ${className}`
  tip.style.display = 'none'
  container.appendChild(tip)
  return {
    show(hover) {
      if (!hover) {
        tip.style.display = 'none'
        return
      }
      tip.replaceChildren()
      if (hover.station) {
        const p = document.createElement('p')
        p.className = 'mb-1 font-semibold text-neutral-900 dark:text-neutral-50'
        p.textContent = stationName(hover.station)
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
    },
    remove: () => tip.remove(),
  }
}
