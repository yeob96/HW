import type { Map as MapLibreMap } from 'maplibre-gl'
import { useBigMapStore } from '../store/bigMapStore'
import { useMapViewStore } from '../store/mapViewStore'
import { mountCompass } from './mapCompass'
import type { RailToggle } from './railToggle'

/**
 * 지도 오른쪽 위 톱니(지도 설정) — 누르면 아래로 확대(+)·축소(−)·2D/3D·철도 노선도(모바일은 나침반까지)가 하나씩 주르륵 내려오고,
 * 다시 누르면(또는 바깥을 누르거나 Esc) 차례로 올라가 들어간다. 아파트 시세 화면의 설정 메뉴(MapToolsMenu)와 같은 모양.
 * createIsoMap 이 지도마다 붙인다 (externalControls 가 아니면). 돌려준 함수로 떼어 낸다
 */
export function mountMapToolsDock(container: HTMLElement, map: MapLibreMap, rail: RailToggle, expandable = false): () => void {
  let open = false
  let railOn = false

  const root = document.createElement('div')
  root.className = 'absolute top-2.5 right-2.5 z-40'
  // 메뉴 위 누르기·끌기가 지도로 새지 않게 — 지도 click(작은 위치 지도는 크게 보기를 연다)·끌어 옮기기
  for (const type of ['click', 'dblclick', 'mousedown', 'pointerdown', 'touchstart']) root.addEventListener(type, (e) => e.stopPropagation())

  const gear = document.createElement('button')
  gear.type = 'button'
  gear.title = '지도 설정'
  gear.setAttribute('aria-label', '지도 설정')
  gear.innerHTML =
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="transition-transform duration-300">' +
    '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/>' +
    '<circle cx="12" cy="12" r="3"/></svg>'
  const gearIcon = gear.firstElementChild as SVGSVGElement

  // 아래로 주르륵 — 칸마다 조금씩 늦게. 닫힌 동안은 inert 로 누르기·탭에서 빠진다
  const list = document.createElement('div')
  // 칸은 톱니(32px)보다 조금 작게(28px) 가운데 맞춰 — 작은 위치 지도(높이 224px)에 나침반까지 다 들어가게
  list.className = 'absolute top-full right-0.5 mt-1 flex flex-col gap-1'

  const ICON = (path: string, width = 2.2) =>
    `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`
  const item = (onClick: () => void) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.addEventListener('click', onClick)
    list.appendChild(b)
    return b
  }

  const zoomIn = item(() => map.zoomIn())
  zoomIn.innerHTML = ICON('<path d="M12 5v14M5 12h14"/>')
  zoomIn.title = '확대'
  zoomIn.setAttribute('aria-label', '확대')
  const zoomOut = item(() => map.zoomOut())
  zoomOut.innerHTML = ICON('<path d="M5 12h14"/>')
  zoomOut.title = '축소'
  zoomOut.setAttribute('aria-label', '축소')

  // 2D/3D — 지금 보기를 글자로, 누르면 다른 보기로 (사이트의 모든 판 지도가 같이 바뀐다)
  const view = item(() => useMapViewStore.getState().toggle())
  const railBtn = item(() => {
    railOn = !railOn
    rail.setOn(railOn)
    render()
  })
  railBtn.innerHTML = ICON('<rect x="5" y="3" width="14" height="14" rx="3"/><path d="M5 10h14"/><path d="M9 14h.01M15 14h.01"/><path d="m8 21 1.5-4M16 21l-1.5-4"/>', 2)
  // 지도 크게 보기·작게 보기 — 목록 화면의 지도만 (expandable). 탭을 옮겨도 같이 따른다
  const expand = item(() => {
    useBigMapStore.getState().toggle()
    setOpen(false)
  })
  if (!expandable) expand.style.display = 'none'
  // 나침반 — 모바일에서만 보인다 (데스크톱은 숨는다)
  const compass = item(() => {})
  const removeCompass = mountCompass(map, compass)
  const items = [expand, zoomIn, zoomOut, view, railBtn, compass]

  const BASE =
    'flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border shadow-md backdrop-blur-md transition-[translate,opacity,background-color] duration-200 ease-out'
  const IDLE = 'border-neutral-200 bg-white/85 text-neutral-700 hover:bg-white dark:border-neutral-700 dark:bg-neutral-800/85 dark:text-neutral-100 dark:hover:bg-neutral-800'
  const ACTIVE = 'border-orange-500 bg-orange-500 text-white hover:bg-orange-600'

  function render() {
    const v = useMapViewStore.getState().view
    view.textContent = v === '3d' ? '3D' : '2D'
    const viewLabel = v === '3d' ? '평평한 지도(2D)로 보기' : '기울여 보기(3D)로 보기'
    view.title = viewLabel
    view.setAttribute('aria-label', `지도 보기 ${v.toUpperCase()} — ${viewLabel}`)
    const railLabel = railOn ? '철도 노선도 끄기' : '철도 노선도 켜기'
    railBtn.title = railLabel
    railBtn.setAttribute('aria-label', railLabel)
    railBtn.setAttribute('aria-pressed', String(railOn))

    const big = useBigMapStore.getState().big
    const expandLabel = big ? '지도 작게 보기' : '지도 크게 보기'
    expand.title = expandLabel
    expand.setAttribute('aria-label', expandLabel)
    // 크게: 네 귀퉁이가 밖으로 / 작게: 안으로
    expand.innerHTML = big
      ? ICON('<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>', 2)
      : ICON('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>', 2)

    gear.setAttribute('aria-expanded', String(open))
    gear.className = [
      'flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border shadow-md backdrop-blur-md transition-[opacity,color,border-color] duration-200',
      open
        ? 'border-orange-500 bg-white/95 text-orange-600 opacity-100 dark:border-orange-400 dark:bg-neutral-800/95 dark:text-orange-400'
        : 'border-neutral-200 bg-white/85 text-neutral-600 opacity-80 hover:opacity-100 dark:border-neutral-700 dark:bg-neutral-800/85 dark:text-neutral-300',
    ].join(' ')
    gearIcon.classList.toggle('rotate-90', open)

    list.inert = !open
    list.classList.toggle('pointer-events-none', !open)
    const shown = items.filter((b) => b.style.display !== 'none')
    items.forEach((b) => {
      const i = shown.indexOf(b)
      b.style.transitionDelay = `${Math.max(0, open ? i : shown.length - 1 - i) * 45}ms`
      const active = b === railBtn && railOn
      b.className = [BASE, open ? 'translate-y-0 opacity-100' : '-translate-y-2 opacity-0', active ? ACTIVE : IDLE, b === view ? 'text-[11px] font-bold tracking-tight' : ''].join(' ')
    })
  }

  const setOpen = (next: boolean) => {
    if (open === next) return
    open = next
    render()
  }
  gear.addEventListener('click', () => setOpen(!open))
  // 바깥을 누르면 닫는다 (메뉴 안 누르기는 위에서 막아 여기까지 오지 않는다)
  const onOutside = () => setOpen(false)
  // Esc 는 메뉴만 닫는다 — 지도를 담은 창(크게 보기)까지 닫히지 않게 여기서 멈춘다
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !open) return
    e.stopPropagation()
    setOpen(false)
  }
  document.addEventListener('pointerdown', onOutside)
  document.addEventListener('keydown', onKey)
  const unsubscribeView = useMapViewStore.subscribe(render)
  const unsubscribeBig = useBigMapStore.subscribe(render)
  const unsubscribe = () => {
    unsubscribeView()
    unsubscribeBig()
  }

  render()
  root.append(gear, list)
  container.appendChild(root)
  return () => {
    unsubscribe()
    removeCompass()
    document.removeEventListener('pointerdown', onOutside)
    document.removeEventListener('keydown', onKey)
    root.remove()
  }
}
