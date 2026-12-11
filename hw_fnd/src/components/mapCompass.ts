import type { IControl, Map as MapLibreMap } from 'maplibre-gl'

/** 모바일 화면 — Tailwind md(768px) 아래 */
const MOBILE = '(max-width: 767px)'

/**
 * 모바일에서만 — 두 손가락으로 지도를 돌리고, 확대·축소(+/−) 아래 주황 나침반 화살표로 방향을 본다.
 * 화살표는 늘 북쪽을 가리키고, 누르면 북쪽이 위로 돌아온다. 2D·3D 모두.
 * 데스크톱 크기로 바뀌면 회전을 끄고 북쪽으로 되돌린 뒤 나침반을 숨긴다 (마우스로는 돌리지 않는다).
 * NavigationControl 다음에 붙여야 그 아래에 놓인다. 판 위로 올려 그린 선·점·글자는 화면 기준(viewport)으로 옮겨 두어 돌려도 맞는다
 */
export class MobileCompass implements IControl {
  private map: MapLibreMap | null = null
  private box: HTMLDivElement | null = null
  private arrow: SVGSVGElement | null = null
  private media: MediaQueryList | null = null

  onAdd(map: MapLibreMap): HTMLElement {
    this.map = map
    const box = document.createElement('div')
    box.className = 'maplibregl-ctrl maplibregl-ctrl-group'
    const button = document.createElement('button')
    button.type = 'button'
    button.title = '북쪽이 위로'
    button.setAttribute('aria-label', '지도 방향 — 누르면 북쪽이 위로')
    // 주황 나침반 바늘 — 위(북)는 주황, 아래(남)는 옅은 주황. 색은 고정값(hex): 다크 팔레트가 뒤집지 않게
    button.innerHTML =
      '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" style="display:block;margin:auto;transition:transform .1s linear">' +
      '<path d="M12 2 L16.5 12 L12 10.5 L7.5 12 Z" fill="#ea580c"/>' +
      '<path d="M12 22 L16.5 12 L12 13.5 L7.5 12 Z" fill="#fdba74"/>' +
      '<circle cx="12" cy="12" r="1.6" fill="#ffffff" stroke="#ea580c" stroke-width="1"/></svg>'
    button.addEventListener('click', (e) => {
      e.stopPropagation()
      map.easeTo({ bearing: 0, duration: 300 })
    })
    box.append(button)
    this.box = box
    this.arrow = button.firstElementChild as SVGSVGElement
    map.on('rotate', this.turn)
    this.media = window.matchMedia(MOBILE)
    this.media.addEventListener('change', this.apply)
    this.apply()
    this.turn()
    return box
  }

  onRemove(): void {
    this.map?.off('rotate', this.turn)
    this.media?.removeEventListener('change', this.apply)
    this.box?.remove()
    this.map = null
  }

  /** 바늘이 늘 북쪽을 가리키게 — 지도가 돈 만큼 거꾸로 */
  private turn = () => {
    if (this.map && this.arrow) this.arrow.style.transform = `rotate(${-this.map.getBearing()}deg)`
  }

  private apply = () => {
    const map = this.map
    if (!map || !this.box) return
    const mobile = this.media?.matches ?? false
    this.box.style.display = mobile ? '' : 'none'
    if (mobile) {
      map.touchZoomRotate.enableRotation()
    } else {
      map.touchZoomRotate.disableRotation()
      if (map.getBearing() !== 0) map.jumpTo({ bearing: 0 })
    }
  }
}
